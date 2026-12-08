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
    discontinuities: [],
    domain: [],
    roots: [],
    extrema: [],
    yRange: [NaN, NaN]
  })
}

export function useFunctionPlotter() {
  const boardEl = ref(null)
  const board = shallowRef(null)

  const curves = reactive([createCurve('a*sin(b*x+c)', 0)])
  const params = reactive({ a: 1.6, b: 1, c: 0 })
  const view = reactive({ xmin: -7, xmax: 7, ymin: -4, ymax: 4 })
  const grid = ref(true)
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
        curve.geometry = null
        curve.discontinuities = []
        curve.domain = []
        curve.roots = []
        curve.extrema = []
        continue
      }

      const evaluate = createEvaluator(curve.compiled, params)
      // 分母零点单独求根，弥补采样无法命中单点奇点的问题
      const denominators = (curve.denCompiled ?? []).map((c) => createEvaluator(c, params))
      const built = buildCurve(evaluate, { ...v, count, denominators })

      curve.geometry = markRaw({ segments: built.segments, evaluate, dx: built.dx })
      curve.discontinuities = built.discontinuities.map((d) => ({
        x: d.x,
        type: d.type,
        label: d.label,
        left: d.left,
        right: d.right,
        defined: d.defined
      }))
      curve.domain = built.domain.map((iv) => [iv[0], iv[1]])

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

  onBeforeUnmount(unmount)

  return {
    // 状态
    boardEl,
    board,
    curves,
    params,
    view,
    grid,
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
    zoom,
    resetView,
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
