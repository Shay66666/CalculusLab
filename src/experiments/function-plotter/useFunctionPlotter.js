/**
 * ============================================================
 * 动态函数绘制 · 实验逻辑
 * ------------------------------------------------------------
 * 这一层是“实验的控制器”：它把表达式层、数值分析层、绘图层
 * 串起来，并暴露给 UI 一组响应式状态与操作。
 * UI 组件里不应出现任何数学或绘图细节。
 * ============================================================
 */

import { computed, markRaw, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import { compileExpression, createEvaluator } from '@/core/expression'
import { buildCurve, analyzeCurve } from '@/core/analysis'
import { nodeToTex } from '@/core/latex'
import { CurvePainter } from '@/graphics/curvePainter'
import {
  applyScale,
  createBoard,
  fitToContainer,
  getView,
  observeView,
  pointerCoords,
  setReadableMode,
  setView
} from '@/graphics/board'

export const CURVE_COLORS = [
  '#2f5fe0',
  '#e8590c',
  '#0b8a6a',
  '#9c36b5',
  '#c2255c',
  '#b8860b'
]

export const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' }
]

/** 1× 速度下扫完整幅图所需时间（毫秒） */
const BASE_DURATION = 4200

/** 分析（零点/极值）的防抖延迟 */
const ANALYSIS_DELAY = 140

/** 单个曲线最多绘制多少个间断点标记（防止高频振荡把画面刷满） */
const MAX_MARKERS = 48

/** 单个曲线最多绘制多少条垂直渐近线 */
const MAX_ASYMPTOTES = 24

let uid = 0

function createCurve(expr, colorIndex = 0) {
  return reactive({
    id: `curve-${++uid}`,
    expr,
    color: CURVE_COLORS[colorIndex % CURVE_COLORS.length],
    width: 2.2,
    visible: true,
    status: 'ok',
    error: null,
    notes: [],
    tex: '',
    usedParams: [],
    compiled: null,
    denCompiled: [],
    geometry: null,
    /** 非 soft 间断点（真正把曲线切开的那些） */
    discontinuities: [],
    /** 定义域边界（不切曲线，但决定区间开闭） */
    boundaries: [],
    /** [{a, b, closedA, closedB}] */
    domain: [],
    roots: [],
    extrema: [],
    yRange: [NaN, NaN],
    /** 无法可靠分类的间断点个数：只作提示，不参与断线 */
    uncertainCount: 0,
    /** 采样分辨率不足（如高频振荡），数值结论不可靠 */
    unstable: false,
    markerCount: 0,
    asymptoteCount: 0
  })
}

/** 把内核返回的间断点裁剪成 UI 需要的最小字段 */
function toDiscRecord(d) {
  return {
    x: d.x,
    type: d.type,
    label: d.label,
    left: d.left,
    right: d.right,
    defined: d.defined,
    value: d.value,
    confidence: d.confidence,
    soft: d.soft
  }
}

/** 判断两个 y 值是否在显示精度内视为同一点 */
function nearlySame(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))
}

/**
 * 由间断点列表推导"该画哪些圆点"。
 *
 *  可去间断点：极限点被挖掉 ⇒ 空心圆；若函数值被单独定义 ⇒ 再补一个实心圆
 *  跳跃间断点：两侧极限各一个空心圆，函数值（若有）一个实心圆
 *  无穷间断点：不画圆点，改画垂直渐近线
 *  定义域边界：函数在该点取到有限值 ⇒ 实心圆（如 sqrt(x) 在 0 处）
 *
 * soft 候选（置信度低、可能只是采样伪影）一律不画，避免误导。
 */
function buildMarkers(built) {
  const out = []
  const push = (x, y, filled) => {
    if (out.length >= MAX_MARKERS) return
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    out.push({ x, y, filled })
  }

  for (const d of built.discontinuities) {
    if (d.soft) continue

    const lv = d.left?.kind === 'finite' ? d.left.value : NaN
    const rv = d.right?.kind === 'finite' ? d.right.value : NaN
    const val = d.defined && Number.isFinite(d.value) ? d.value : NaN

    if (d.type === 'removable') {
      const lim = Number.isFinite(lv) ? lv : rv
      if (!Number.isFinite(lim)) continue
      if (Number.isFinite(val) && !nearlySame(val, lim)) {
        push(d.x, lim, false)
        push(d.x, val, true)
      } else if (Number.isFinite(val)) {
        push(d.x, val, true)
      } else {
        push(d.x, lim, false)
      }
      continue
    }

    if (d.type === 'jump') {
      if (!nearlySame(lv, val)) push(d.x, lv, false)
      if (!nearlySame(rv, val)) push(d.x, rv, false)
      push(d.x, val, true)
    }
  }

  for (const b of built.boundaries ?? []) {
    if (!b.defined || !Number.isFinite(b.value)) continue
    push(b.x, b.value, true)
  }

  return out
}

/** 只有"确认为无穷间断点"的位置才画垂直渐近线 */
function buildAsymptotes(built) {
  const out = []
  for (const d of built.discontinuities) {
    if (out.length >= MAX_ASYMPTOTES) break
    if (d.soft || d.type !== 'infinite') continue
    out.push({ x: d.x })
  }
  return out
}

// ------------------------------------------------------------ 状态持久化

const STORAGE_KEY = 'calculus-lab:function-plotter:v1'

/** 恢复默认值时的基准状态 */
const DEFAULTS = {
  expr: 'a*sin(b*x+c)',
  params: { a: 1.6, b: 1, c: 0 },
  view: { xmin: -7, xmax: 7, cy: 0 },
  speed: 1,
  grid: true,
  showAsymptotes: true
}

function hasStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    // Safari 隐私模式下访问 localStorage 会直接抛异常
    return false
  }
}

function readSaved() {
  if (!hasStorage()) return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}

function isViewLike(v) {
  return (
    v &&
    [v.xmin, v.xmax, v.ymin, v.ymax].every((n) => Number.isFinite(n)) &&
    v.xmax > v.xmin &&
    v.ymax > v.ymin
  )
}

export function useFunctionPlotter() {
  const boardEl = ref(null)
  const board = shallowRef(null)

  const curves = reactive([createCurve('a*sin(b*x+c)', 0)])
  const params = reactive({ a: 1.6, b: 1, c: 0 })
  const view = reactive({ xmin: -7, xmax: 7, ymin: -4, ymax: 4 })
  const grid = ref(true)
  /** 是否显示垂直渐近线辅助线 */
  const showAsymptotes = ref(true)
  const selectedId = ref(curves[0].id)

  const animation = reactive({
    playing: false,
    progress: 1,
    speed: 1
  })

  const cursor = reactive({
    active: false,
    x: 0,
    y: 0,
    value: NaN,
    defined: false
  })

  const perf = reactive({ lastMs: 0, samples: 0, rebuilds: 0 })

  /** id → CurvePainter */
  const painters = new Map()

  let rafRebuild = 0
  let rafAnim = 0
  let resizeRaf = 0
  let rafCursor = 0
  let analysisTimer = 0
  let saveTimer = 0
  let suppressSave = false
  let lastTs = 0
  let disposeView = null
  let disposed = false

  const selected = computed(
    () => curves.find((c) => c.id === selectedId.value) ?? curves[0] ?? null
  )

  const readyCurves = computed(() => curves.filter((c) => c.visible && c.status === 'ok'))

  // ------------------------------------------------------------ 编译

  function recompile(curve) {
    const result = compileExpression(curve.expr, nodeToTex)
    if (!result.ok) {
      curve.status = 'error'
      curve.error = {
        code: result.code,
        message: result.message,
        hint: result.hint
      }
      curve.tex = ''
      curve.compiled = null
      curve.denCompiled = []
      curve.usedParams = []
      curve.notes = []
      return
    }
    curve.status = 'ok'
    curve.error = null
    curve.tex = result.tex
    curve.notes = result.notes
    curve.usedParams = result.usedParams
    curve.compiled = markRaw(result.compiled)
    curve.denCompiled = markRaw((result.denominators ?? []).map((node) => node.compile()))
  }

  // ------------------------------------------------------------ 采样与绘制

  function sampleCount() {
    const w = board.value?.containerObj?.clientWidth ?? 900
    return Math.min(1600, Math.max(420, Math.round(w * 1.15)))
  }

  function rebuildNow() {
    const b = board.value
    if (!b || disposed) return

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0
    const v = { xmin: view.xmin, xmax: view.xmax, yMin: view.ymin, yMax: view.ymax }
    const count = sampleCount()

    for (const curve of curves) {
      let painter = painters.get(curve.id)
      if (!painter) {
        painter = new CurvePainter(b, { color: curve.color, width: curve.width })
        painters.set(curve.id, painter)
      }
      painter.setStyle({ color: curve.color, width: curve.width })

      if (!curve.visible || curve.status !== 'ok' || !curve.compiled) {
        painter.setData([], view, false)
        painter.setMarkers([], false)
        painter.setAsymptotes([], false)
        curve.geometry = null
        curve.discontinuities = []
        curve.boundaries = []
        curve.domain = []
        curve.roots = []
        curve.extrema = []
        curve.uncertainCount = 0
        curve.markerCount = 0
        curve.asymptoteCount = 0
        continue
      }

      const evaluate = createEvaluator(curve.compiled, params)
      // 分母零点单独求根，弥补采样无法命中单点奇点的问题
      const denominators = (curve.denCompiled ?? []).map((c) => createEvaluator(c, params))
      const built = buildCurve(evaluate, { ...v, count, denominators })

      curve.geometry = markRaw({ segments: built.segments, evaluate, dx: built.dx })
      curve.discontinuities = built.discontinuities.map(toDiscRecord)
      curve.boundaries = built.boundaries.map(toDiscRecord)
      // 开闭由内核判定（端点是否取到有限值 + 内侧极限是否发散），UI 不再猜
      curve.domain = built.domain.map((iv) => ({
        a: iv.a,
        b: iv.b,
        closedA: iv.closedA,
        closedB: iv.closedB
      }))
      curve.uncertainCount = built.uncertainCount

      const markers = buildMarkers(built)
      const asymptotes = buildAsymptotes(built)
      curve.markerCount = markers.length
      curve.asymptoteCount = asymptotes.length

      painter.setMarkers(markers, false)
      painter.setAsymptotes(asymptotes, false)
      painter.setAsymptoteVisible(showAsymptotes.value, false)
      painter.setData(built.segments, view, false)
      painter.setProgress(animation.progress, false)
    }

    b.update()

    if (t0) perf.lastMs = Math.round((performance.now() - t0) * 10) / 10
    perf.samples = count
    perf.rebuilds += 1

    scheduleAnalysis()
  }

  function scheduleRebuild() {
    if (disposed || rafRebuild) return
    rafRebuild = requestAnimationFrame(() => {
      rafRebuild = 0
      rebuildNow()
    })
  }

  function scheduleAnalysis() {
    if (disposed) return
    clearTimeout(analysisTimer)
    analysisTimer = setTimeout(runAnalysis, ANALYSIS_DELAY)
  }

  function runAnalysis() {
    if (disposed) return
    for (const curve of curves) {
      if (!curve.geometry || curve.status !== 'ok' || !curve.visible) continue
      const res = analyzeCurve(curve.geometry.evaluate, curve.geometry.segments, view)
      curve.roots = res.roots.map((r) => ({ x: r.x, y: r.y }))
      curve.extrema = res.extrema.map((e) => ({ x: e.x, y: e.y, kind: e.kind }))
      curve.yRange = res.yRange
    }
  }

  // ------------------------------------------------------------ 动画

  function applyProgress() {
    for (const painter of painters.values()) painter.setProgress(animation.progress, false)
    board.value?.update()
  }

  function animLoop(ts) {
    if (!animation.playing || disposed) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(80, ts - lastTs)
    lastTs = ts
    const duration = BASE_DURATION / animation.speed
    animation.progress = Math.min(1, animation.progress + dt / duration)
    applyProgress()
    if (animation.progress >= 1) {
      animation.playing = false
      rafAnim = 0
      return
    }
    rafAnim = requestAnimationFrame(animLoop)
  }

  function play() {
    if (animation.playing) return
    if (animation.progress >= 0.999) animation.progress = 0
    animation.playing = true
    lastTs = 0
    rafAnim = requestAnimationFrame(animLoop)
  }

  function pause() {
    animation.playing = false
    if (rafAnim) cancelAnimationFrame(rafAnim)
    rafAnim = 0
    lastTs = 0
  }

  function togglePlay() {
    if (animation.playing) pause()
    else play()
  }

  function reset() {
    pause()
    animation.progress = 0
    applyProgress()
    play()
  }

  function seek(p) {
    pause()
    animation.progress = Math.max(0, Math.min(1, p))
    applyProgress()
  }

  function setSpeed(v) {
    animation.speed = v
  }

  // ------------------------------------------------------------ 曲线管理

  function addCurve(expr = 'x^2') {
    if (curves.length >= 6) return
    const curve = createCurve(expr, curves.length)
    recompile(curve)
    curves.push(curve)
    selectedId.value = curve.id
    scheduleRebuild()
    return curve
  }

  function removeCurve(id) {
    if (curves.length <= 1) return
    const index = curves.findIndex((c) => c.id === id)
    if (index < 0) return
    const painter = painters.get(id)
    if (painter) {
      painter.destroy()
      painters.delete(id)
    }
    curves.splice(index, 1)
    if (selectedId.value === id) {
      selectedId.value = curves[Math.min(index, curves.length - 1)]?.id ?? null
    }
    scheduleRebuild()
  }

  function toggleVisible(id) {
    const curve = curves.find((c) => c.id === id)
    if (!curve) return
    curve.visible = !curve.visible
    scheduleRebuild()
  }

  function selectCurve(id) {
    selectedId.value = id
  }

  function setCurveExpr(id, expr) {
    const curve = curves.find((c) => c.id === id)
    if (!curve) return
    curve.expr = expr
    recompile(curve)
    scheduleRebuild()
  }

  // ------------------------------------------------------------ 视图

  function toggleGrid() {
    grid.value = !grid.value
  }

  function toggleAsymptotes() {
    showAsymptotes.value = !showAsymptotes.value
    for (const painter of painters.values()) painter.setAsymptoteVisible(showAsymptotes.value, false)
    board.value?.update()
  }

  /** 投影模式：放大坐标轴刻度字号 */
  function setReadable(on) {
    if (board.value) setReadableMode(board.value, !!on)
  }

  // ------------------------------------------------------------ 持久化

  function snapshot() {
    return {
      v: 1,
      params: { a: params.a, b: params.b, c: params.c },
      view: { xmin: view.xmin, xmax: view.xmax, ymin: view.ymin, ymax: view.ymax },
      speed: animation.speed,
      grid: grid.value,
      showAsymptotes: showAsymptotes.value,
      curves: curves.map((c) => ({ expr: c.expr, width: c.width, visible: c.visible }))
    }
  }

  function scheduleSave() {
    if (!hasStorage() || suppressSave) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* 容量超限或被禁用时静默放弃：保存失败不影响使用 */
      }
    }, 450)
  }

  /** 把读到的存档写回状态。任何字段不合法就整条跳过，不做"半恢复"。 */
  function applySaved(data) {
    if (!data) return false
    let touched = false

    if (data.params) {
      for (const key of ['a', 'b', 'c']) {
        if (Number.isFinite(data.params[key])) {
          params[key] = data.params[key]
          touched = true
        }
      }
    }

    if (isViewLike(data.view)) {
      Object.assign(view, {
        xmin: data.view.xmin,
        xmax: data.view.xmax,
        ymin: data.view.ymin,
        ymax: data.view.ymax
      })
      touched = true
    }

    if (SPEED_OPTIONS.some((o) => o.value === data.speed)) animation.speed = data.speed
    if (typeof data.grid === 'boolean') grid.value = data.grid
    if (typeof data.showAsymptotes === 'boolean') showAsymptotes.value = data.showAsymptotes

    if (Array.isArray(data.curves) && data.curves.length) {
      const restored = []
      for (const item of data.curves.slice(0, 6)) {
        if (!item || typeof item.expr !== 'string' || !item.expr.trim()) continue
        const curve = createCurve(item.expr.slice(0, 240), restored.length)
        if (Number.isFinite(item.width)) curve.width = Math.min(6, Math.max(1, item.width))
        curve.visible = item.visible !== false
        restored.push(curve)
      }
      if (restored.length) {
        curves.splice(0, curves.length, ...restored)
        selectedId.value = restored[0].id
        touched = true
      }
    }

    return touched
  }

  /**
   * 恢复默认值：清空存档 + 重置参数、视图、函数列表。
   * 这是"课堂翻车"时的兜底按钮，必须一次回到干净状态。
   */
  function resetAll() {
    pause()
    suppressSave = true
    if (hasStorage()) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }

    Object.assign(params, DEFAULTS.params)
    grid.value = DEFAULTS.grid
    showAsymptotes.value = DEFAULTS.showAsymptotes
    animation.speed = DEFAULTS.speed

    for (const painter of painters.values()) painter.destroy()
    painters.clear()
    curves.splice(0, curves.length, createCurve(DEFAULTS.expr, 0))
    selectedId.value = curves[0].id
    curves.forEach(recompile)

    resetView(DEFAULTS.view)
    animation.progress = 0
    rebuildNow()
    play()

    // 让这次重置不要立刻把默认值又写回存档
    setTimeout(() => {
      suppressSave = false
    }, 0)
  }

  function zoom(factor) {
    if (!board.value) return
    const b = board.value
    const cx = (view.xmin + view.xmax) / 2
    const cy = (view.ymin + view.ymax) / 2
    const hx = ((view.xmax - view.xmin) / 2) * factor
    const hy = ((view.ymax - view.ymin) / 2) * factor
    setView(b, { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy }, true)
  }

  function resetView(target = { xmin: -7, xmax: 7, cy: 0 }) {
    const b = board.value
    if (!b) return
    const el = b.containerObj
    const w = el?.clientWidth || 900
    const h = el?.clientHeight || 500
    const halfX = (target.xmax - target.xmin) / 2
    const cx = (target.xmin + target.xmax) / 2
    const cy = target.cy ?? 0
    const unitPerPx = (target.xmax - target.xmin) / w
    const halfY = (unitPerPx * h) / 2
    setView(
      b,
      { xmin: cx - halfX, xmax: cx + halfX, ymin: cy - halfY, ymax: cy + halfY },
      true
    )
  }

  // ------------------------------------------------------------ 预设

  function resize() {
    if (resizeRaf || disposed) return
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0
      const b = board.value
      if (!b) return
      fitToContainer(b, view)
      Object.assign(view, getView(b))
      applyScale(b, view)
      scheduleRebuild()
    })
  }

  function applyPreset(preset) {
    const first = curves[0]
    if (!first) return
    Object.assign(params, preset.params)
    first.expr = preset.expr
    first.visible = true
    recompile(first)
    selectedId.value = first.id
    // 删除多余的曲线，保持课堂演示的干净画面
    while (curves.length > 1) removeCurve(curves[curves.length - 1].id)
    resetView(preset.view)
    animation.progress = 0
    rebuildNow()
    play()
  }

  // ------------------------------------------------------------ 光标

  function handlePointer(evt) {
    if (rafCursor) return
    rafCursor = requestAnimationFrame(() => {
      rafCursor = 0
      const b = board.value
      if (!b) return
      const coords = pointerCoords(b, evt)
      if (!coords) {
        cursor.active = false
        return
      }
      cursor.active = true
      cursor.x = coords.x
      cursor.y = coords.y
      const curve = selected.value
      if (curve?.geometry?.evaluate) {
        const y = curve.geometry.evaluate(coords.x)
        cursor.value = y
        cursor.defined = Number.isFinite(y)
      } else {
        cursor.value = NaN
        cursor.defined = false
      }
    })
  }

  function handleLeave() {
    cursor.active = false
  }

  // ------------------------------------------------------------ 生命周期

  function mount(el) {
    boardEl.value = el
    if (!el) return
    const b = createBoard(el, { grid: grid.value })
    board.value = b
    if (import.meta.env.DEV) window.__labBoard = b

    fitToContainer(b, { xmin: view.xmin, xmax: view.xmax, ymin: view.ymin, ymax: view.ymax })
    Object.assign(view, getView(b))
    applyScale(b, view)

    disposeView = observeView(b, (v) => {
      Object.assign(view, v)
      applyScale(b, v)
      scheduleRebuild()
    })

    b.on('move', handlePointer)
    b.on('down', handlePointer)
    el.addEventListener('pointerleave', handleLeave)

    curves.forEach(recompile)
    rebuildNow()
    animation.progress = 0
    play()
  }

  function unmount() {
    disposed = true
    pause()
    clearTimeout(analysisTimer)
    // 防抖中的存档立刻落盘，避免"刚改完就切走"丢状态
    clearTimeout(saveTimer)
    if (hasStorage() && !suppressSave) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* ignore */
      }
    }
    if (rafRebuild) cancelAnimationFrame(rafRebuild)
    if (rafCursor) cancelAnimationFrame(rafCursor)
    if (resizeRaf) cancelAnimationFrame(resizeRaf)
    disposeView?.()
    boardEl.value?.removeEventListener('pointerleave', handleLeave)
    for (const painter of painters.values()) painter.destroy()
    painters.clear()
    board.value = null
  }

  // ------------------------------------------------------------ 监听

  watch(
    () => curves.map((c) => c.expr),
    () => {
      curves.forEach(recompile)
      scheduleRebuild()
    }
  )

  watch(
    () => curves.map((c) => `${c.visible}|${c.color}|${c.width}`),
    () => scheduleRebuild()
  )

  watch(params, () => scheduleRebuild(), { deep: true })

  // 任何会改变"课堂状态"的字段都进存档（防抖写入，避免拖滑块时疯狂写盘）
  watch(
    () => [
      params.a,
      params.b,
      params.c,
      view.xmin,
      view.xmax,
      view.ymin,
      view.ymax,
      grid.value,
      showAsymptotes.value,
      animation.speed,
      curves.map((c) => `${c.expr}|${c.visible}|${c.width}`).join(';')
    ],
    scheduleSave
  )

  // 启动时恢复上次状态（参数、视图、函数列表、开关）
  applySaved(readSaved())

  onBeforeUnmount(unmount)

  return {
    // 状态
    boardEl,
    board,
    curves,
    params,
    view,
    grid,
    showAsymptotes,
    animation,
    cursor,
    perf,
    selected,
    selectedId,
    readyCurves,
    // 操作
    mount,
    unmount,
    addCurve,
    removeCurve,
    toggleVisible,
    selectCurve,
    setCurveExpr,
    toggleGrid,
    toggleAsymptotes,
    setReadable,
    zoom,
    resetView,
    resetAll,
    applyPreset,
    resize,
    play,
    pause,
    togglePlay,
    reset,
    seek,
    setSpeed
  }
}
