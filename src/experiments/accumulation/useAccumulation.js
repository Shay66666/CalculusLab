/**
 * ============================================================
 * 变上限积分与微积分基本定理 · 实验逻辑
 * ------------------------------------------------------------
 * 控制器：把表达式层、变上限积分内核、双画板绘图层串起来。
 * UI 组件里不出现任何数学或绘图细节。
 *
 * 关键约定（也是本实验不卡顿的原因）：
 *  1. F(x) 曲线只依赖 (f, 下限, 显示区间)，**与当前积分上限 x 无关**。
 *     所以拖动上限时绝不重算整条曲线，只补一次极短的尾积分。
 *  2. 累积表按 (表达式|参数|下限|x 范围|点数) 缓存，命中即复用。
 *  3. 曲线在算不出来的区间**断开**，绝不填 0。
 *  4. 切线与差商都独立计算，绝不把 f(x) 抄给 F′(x)。
 * ============================================================
 */

import { computed, markRaw, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  DEFAULT_SAMPLES,
  accumulationAt,
  buildAccumulation,
  differenceQuotient,
  ftcSweep,
  hSchedule,
  inspectPoint,
  oneSidedDerivatives,
  probe
} from '@/core/accumulation'
import { sampleCurve } from '@/core/analysis'
import { compileExpression, createEvaluator } from '@/core/expression'
import { clipSegments, splitBySign } from '@/core/integration'
import {
  applyGrid,
  createBoard,
  niceStep,
  observeView,
  setReadableMode,
  setView
} from '@/graphics/board'
import { AccumulationPainter, linkBoardsX } from '@/graphics/accumulationPainter'

import { presetById, presets } from './presets'

export const STORAGE_KEY = 'calculus-lab:accumulation:v1'

export const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' }
]

/** 切线用的中心差分步长：固定值，保证切线稳定且足够准 */
const TANGENT_H = 1e-5

/** f 曲线采样点数（上图） */
const SAMPLE_COUNT = 1201

/** 累积表点数（下图） */
const ACC_SAMPLES = DEFAULT_SAMPLES

/** 分析防抖 */
const ANALYSIS_DELAY = 110

/** 存档防抖 */
const SAVE_DELAY = 450

/** 播放时每一步占视窗宽度的比例 */
const STEP_RATIO = 1 / 90

/** 单步停留时间（毫秒，1× 速度） */
const STEP_MS = 90

const DEFAULTS = {
  expr: 'x^2',
  params: { a: 1, b: 1, c: 0 },
  lower: 0,
  x: 1.6,
  h: 0.4,
  view: { xmin: -2.2, xmax: 2.6, ymin: -1.2, ymax: 5.4 },
  viewF: { xmin: -2.2, xmax: 2.6, ymin: -2.4, ymax: 7 },
  show: { f: true, region: true, F: true, tangent: true, secant: true, point: true },
  grid: true,
  speed: 1
}

function hasStorage() {
  try {
    return typeof localStorage !== 'undefined'
  } catch {
    return false
  }
}

function isViewLike(v) {
  return (
    v &&
    Number.isFinite(v.xmin) &&
    Number.isFinite(v.xmax) &&
    Number.isFinite(v.ymin) &&
    Number.isFinite(v.ymax) &&
    v.xmax > v.xmin &&
    v.ymax > v.ymin
  )
}

/** 把累积表裁剪成 [from, to] 上的若干折线段；断口处一定分开 */
function accumulationSegments(table, evaluate, from, to) {
  if (!table?.ok || !Number.isFinite(from) || !Number.isFinite(to)) return []
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  if (hi - lo < 1e-12) return []

  const pts = []
  const a = accumulationAt(table, evaluate, lo)
  pts.push({ x: lo, y: a.status === 'ok' ? a.value : null })
  for (let i = 0; i < table.xs.length; i++) {
    const x = table.xs[i]
    if (x <= lo || x >= hi) continue
    pts.push({ x, y: table.statuses[i] === 'ok' ? table.values[i] : null })
  }
  const b = accumulationAt(table, evaluate, hi)
  pts.push({ x: hi, y: b.status === 'ok' ? b.value : null })

  const segs = []
  let cur = null
  for (const p of pts) {
    if (p.y === null) {
      if (cur && cur.xs.length >= 2) segs.push(cur)
      cur = null
      continue
    }
    if (!cur) cur = { xs: [], ys: [] }
    cur.xs.push(p.x)
    cur.ys.push(p.y)
  }
  if (cur && cur.xs.length >= 2) segs.push(cur)
  return segs
}

export function useAccumulation() {
  // ---------------------------------------------------------- 状态

  const expr = ref(DEFAULTS.expr)
  const params = reactive({ ...DEFAULTS.params })
  /** 固定积分下限 a */
  const lower = ref(DEFAULTS.lower)
  /** 积分上限 x（可拖动） */
  const x = ref(DEFAULTS.x)
  /** 差商步长 h */
  const h = ref(DEFAULTS.h)

  const view = reactive({ ...DEFAULTS.view })
  const viewF = reactive({ ...DEFAULTS.viewF })
  const show = reactive({ ...DEFAULTS.show })
  const grid = ref(DEFAULTS.grid)

  const compileState = reactive({ status: 'ok', message: '', hint: '', tex: '', usedParams: [] })

  const animation = reactive({ playing: false, speed: DEFAULTS.speed, startX: DEFAULTS.x })
  const perf = reactive({ rebuildMs: 0, accumulationMs: 0, evals: 0, cached: false })

  const topEl = ref(null)
  const bottomEl = ref(null)
  const boardF = shallowRef(null)
  const boardX = shallowRef(null)

  const table = shallowRef(null)
  const point = shallowRef(null)
  const sweep = shallowRef([])
  const computing = ref(false)
  const activePresetId = ref('parabola')

  let painter = null
  let evaluator = null
  let compiled = null
  let disposed = false
  let rafRebuild = 0
  let rafAnim = 0
  let lastTs = 0
  let acc = 0
  let analysisTimer = 0
  let saveTimer = 0
  let sweepTimer = 0
  let disposeTop = null
  let disposeBottom = null
  let disposeLink = null
  let suppressSave = false

  /** 累积表缓存：同一个 key 直接复用 */
  const cache = new Map()
  const CACHE_MAX = 8

  // ---------------------------------------------------------- 编译

  function recompile() {
    const r = compileExpression(expr.value, null)
    if (!r.ok) {
      compiled = null
      evaluator = null
      compileState.status = 'error'
      compileState.message = r.message
      compileState.hint = r.hint ?? ''
      compileState.tex = ''
      compileState.usedParams = []
      return false
    }
    compiled = r.compiled
    evaluator = createEvaluator(compiled, params)
    compileState.status = 'ok'
    compileState.message = ''
    compileState.hint = ''
    compileState.tex = r.tex ?? ''
    compileState.usedParams = r.usedParams ?? []
    return true
  }

  // ---------------------------------------------------------- 累积表

  function accKey() {
    return [
      expr.value,
      params.a,
      params.b,
      params.c,
      lower.value,
      view.xmin.toFixed(6),
      view.xmax.toFixed(6),
      ACC_SAMPLES
    ].join('|')
  }

  /**
   * 重建累积表。命中缓存时直接复用 —— 这是拖动上限不重算的关键。
   * 计算本身放在 setTimeout(0) 里，先让出一帧，避免滑块输入被卡住。
   */
  function runAccumulation() {
    if (disposed) return
    if (!evaluator || compileState.status !== 'ok') {
      table.value = null
      point.value = null
      sweep.value = []
      scheduleRebuild()
      return
    }

    const key = accKey()
    const hit = cache.get(key)
    if (hit) {
      table.value = hit
      perf.cached = true
      perf.accumulationMs = 0
      refreshPoint()
      scheduleSweep()
      scheduleRebuild()
      return
    }

    perf.cached = false
    computing.value = true
    const t0 = performance.now()

    // 让出一帧再算，避免「输入还没响应就开始算」
    setTimeout(() => {
      if (disposed) return
      const t = buildAccumulation(evaluator, {
        lower: lower.value,
        xmin: view.xmin,
        xmax: view.xmax,
        count: ACC_SAMPLES
      })
      perf.accumulationMs = Math.round((performance.now() - t0) * 10) / 10
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
      cache.set(key, t)
      table.value = t
      computing.value = false
      refreshPoint()
      scheduleSweep()
      scheduleRebuild()
    }, 0)
  }

  // ---------------------------------------------------------- 当前点读数

  /**
   * 当前点的全部读数。
   * 注意切线斜率用固定的 TANGENT_H，差商用用户调的 h —— 两者目的不同，不能混用。
   */
  function refreshPoint() {
    if (!evaluator || !table.value?.ok) {
      point.value = null
      return
    }
    const info = inspectPoint(evaluator, table.value, x.value, {
      lower: lower.value,
      h: TANGENT_H
    })
    const q = differenceQuotient(evaluator, lower.value, x.value, h.value)
    const side = info.jump?.discontinuous
      ? oneSidedDerivatives(evaluator, lower.value, x.value, 1e-4)
      : null

    point.value = {
      ...info,
      quotient: q.quotient,
      quotientError: q.error,
      quotientOk: q.ok,
      quotientReason: q.reason,
      F1: q.F1,
      side,
      // 差商终点，用于画割线
      secantTo: q.ok ? { x: x.value + h.value, y: q.F1 } : null
    }
  }

  function scheduleSweep() {
    if (disposed) return
    clearTimeout(sweepTimer)
    sweepTimer = setTimeout(() => {
      if (disposed || !evaluator) return
      sweep.value = ftcSweep(evaluator, lower.value, x.value, hSchedule(1, 1e-10, 13))
    }, 180)
  }

  // ---------------------------------------------------------- 重绘

  function rebuildNow() {
    if (!painter || disposed) return
    const t0 = performance.now()

    if (!evaluator || compileState.status !== 'ok') {
      painter.setFunction([])
      painter.setRegion(null)
      painter.setAccumulation([])
      painter.setMarkers({ lower: null, x: null, view: { ...view } })
      painter.setHandle({ x: null, visible: false })
      painter.setTangent(null)
      boardF.value?.update()
      boardX.value?.update()
      perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
      return
    }

    // ---- 上图：f 曲线 ----
    const sampled = sampleCurve(evaluator, {
      xmin: view.xmin,
      xmax: view.xmax,
      yMin: view.ymin,
      yMax: view.ymax,
      count: SAMPLE_COUNT
    })
    painter.setFunction(sampled.segments)

    // ---- 上图：面积（只覆盖 [下限, 上限]）----
    const lo = Math.min(lower.value, x.value)
    const hi = Math.max(lower.value, x.value)
    painter.setRegion(splitBySign(clipSegments(sampled.segments, lo, hi)))
    painter.setMarkers({ lower: lower.value, x: x.value, view: { ...view } })
    painter.setHandle({ x: x.value, onChange: onUpperDrag })

    // ---- 下图：F 曲线 ----
    const segs = accumulationSegments(table.value, evaluator, lower.value, x.value)
    painter.setAccumulation(segs)

    // ---- 下图：切线 / 割线 ----
    const p = point.value
    if (p && p.FStatus === 'ok') {
      painter.setTangent({
        x: p.x,
        y: p.F,
        slope: p.slopeStatus === 'ok' ? p.slope : null,
        lower: lower.value,
        secant: p.secantTo ? { x1: p.x, y1: p.F, x2: p.secantTo.x, y2: p.secantTo.y } : null
      })
    } else {
      painter.setTangent(null)
    }

    boardF.value?.update()
    boardX.value?.update()
    perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
    perf.evals = (table.value?.evals ?? 0) + (p?.evals ?? 0)
  }

  function scheduleRebuild() {
    if (disposed || rafRebuild) return
    rafRebuild = requestAnimationFrame(() => {
      rafRebuild = 0
      rebuildNow()
    })
  }

  // ---------------------------------------------------------- 操作

  function scheduleAnalysis() {
    if (disposed) return
    clearTimeout(analysisTimer)
    analysisTimer = setTimeout(() => {
      runAccumulation()
    }, ANALYSIS_DELAY)
  }

  /** 表达式 / 参数 / 下限 / 视窗变了：整条曲线都要重算 */
  function recomputeAll() {
    pause()
    cache.clear()
    if (!recompile()) {
      table.value = null
      point.value = null
      sweep.value = []
      scheduleRebuild()
      return
    }
    runAccumulation()
  }

  function setExpr(v) {
    if (v === expr.value) return
    expr.value = v
    activePresetId.value = ''
    recomputeAll()
  }

  function setLower(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    if (Math.abs(next - lower.value) < 1e-12) return
    lower.value = next
    activePresetId.value = ''
    recomputeAll()
  }

  /** 拖动上限：只重算当前点 + 重画，**不碰累积表** */
  function setX(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    if (Math.abs(next - x.value) < 1e-12) return
    x.value = next
    refreshPoint()
    scheduleSweep()
    scheduleRebuild()
  }

  function setH(v) {
    const next = Math.abs(Number(v))
    if (!Number.isFinite(next) || next === 0) return
    if (Math.abs(next - h.value) < 1e-15) return
    h.value = next
    refreshPoint()
    scheduleSweep()
    scheduleRebuild()
  }

  function onUpperDrag(v) {
    // 限制在显示区间内，避免拖出画布后手柄丢失
    const lo = Math.min(view.xmin, view.xmax)
    const hi = Math.max(view.xmin, view.xmax)
    const clamped = Math.min(hi, Math.max(lo, Number(v)))
    setX(clamped)
  }

  // ---------------------------------------------------------- 动画

  function stepSpan() {
    return Math.max(1e-6, (view.xmax - view.xmin) * STEP_RATIO)
  }

  function stepForward() {
    setX(Math.min(view.xmax, x.value + stepSpan()))
  }

  function stepBack() {
    setX(Math.max(view.xmin, x.value - stepSpan()))
  }

  function animLoop(ts) {
    if (!animation.playing || disposed) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(120, ts - lastTs)
    lastTs = ts
    acc += dt * animation.speed

    if (acc >= STEP_MS) {
      acc = 0
      const next = x.value + stepSpan()
      if (next >= view.xmax) {
        setX(view.xmax)
        animation.playing = false
        rafAnim = 0
        return
      }
      setX(next)
    }
    rafAnim = requestAnimationFrame(animLoop)
  }

  function play() {
    if (animation.playing || disposed) return
    if (x.value >= view.xmax - 1e-9) setX(animation.startX)
    animation.playing = true
    lastTs = 0
    acc = 0
    rafAnim = requestAnimationFrame(animLoop)
  }

  function pause() {
    if (!animation.playing) return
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
    setX(animation.startX)
  }

  function setSpeed(v) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) animation.speed = n
  }

  // ---------------------------------------------------------- 视图

  function sizeBoard(b, el) {
    const node = b?.containerObj
    if (!node) return
    const host = node.parentElement ?? node
    const w = host.clientWidth
    const hgt = host.clientHeight
    if (w < 2 || hgt < 2) return
    node.style.width = `${w}px`
    node.style.height = `${hgt}px`
    b.resizeContainer(w, hgt, false)
    applyTicks(b, w, hgt)
  }

  function applyTicks(b, w, hgt) {
    if (!b) return
    const v = b === boardX.value ? viewF : view
    const width = w ?? b.containerObj?.clientWidth ?? 800
    const height = hgt ?? b.containerObj?.clientHeight ?? 300
    const stepX = niceStep(v.xmax - v.xmin, Math.max(4, Math.round(width / 82)))
    const stepY = niceStep(v.ymax - v.ymin, Math.max(3, Math.round(height / 52)))
    try {
      b.defaultAxes?.x?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: stepX })
      b.defaultAxes?.y?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: stepY })
      b.grids?.forEach((g) => g.setAttribute({ majorStep: [stepX, stepY] }))
    } catch {
      /* 没有默认坐标轴时忽略 */
    }
  }

  function resize() {
    if (boardF.value) sizeBoard(boardF.value, topEl.value)
    if (boardX.value) sizeBoard(boardX.value, bottomEl.value)
    scheduleRebuild()
  }

  function zoom(factor) {
    // 只缩放横轴：纵轴各自有合适的量程，跟着缩放会把 f 或 F 挤出画面
    for (const [b, v] of [
      [boardF.value, view],
      [boardX.value, viewF]
    ]) {
      if (!b) continue
      const cx = (v.xmin + v.xmax) / 2
      const hx = ((v.xmax - v.xmin) / 2) * factor
      v.xmin = cx - hx
      v.xmax = cx + hx
      setView(b, { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax })
      applyTicks(b)
    }
    cache.clear()
    scheduleAnalysis()
  }

  function resetView() {
    Object.assign(view, DEFAULTS.view)
    Object.assign(viewF, DEFAULTS.viewF)
    if (boardF.value) {
      setView(boardF.value, view)
      applyTicks(boardF.value)
    }
    if (boardX.value) {
      setView(boardX.value, viewF)
      applyTicks(boardX.value)
    }
    cache.clear()
    scheduleAnalysis()
  }

  function toggleShow(key) {
    if (!(key in show)) return
    show[key] = !show[key]
    painter?.setShow({ ...show })
    scheduleRebuild()
  }

  function toggleGrid() {
    grid.value = !grid.value
    if (boardF.value) applyGrid(boardF.value, grid.value)
    if (boardX.value) applyGrid(boardX.value, grid.value)
  }

  function setReadable(on) {
    if (boardF.value) setReadableMode(boardF.value, on)
    if (boardX.value) setReadableMode(boardX.value, on)
  }

  // ---------------------------------------------------------- 预设

  function applyPreset(id) {
    const p = presetById(id)
    if (!p) return
    pause()
    suppressSave = true

    expr.value = p.expr
    Object.assign(params, { a: 1, b: 1, c: 0 }, p.params ?? {})
    lower.value = p.lower
    x.value = p.x
    h.value = p.h ?? DEFAULTS.h
    if (isViewLike(p.view)) Object.assign(view, p.view)
    if (isViewLike(p.viewF)) Object.assign(viewF, p.viewF)
    activePresetId.value = p.id
    animation.startX = p.x

    if (boardF.value) {
      setView(boardF.value, view)
      applyTicks(boardF.value)
    }
    if (boardX.value) {
      setView(boardX.value, viewF)
      applyTicks(boardX.value)
    }

    recomputeAll()
    refreshPoint()
    scheduleSweep()
    scheduleRebuild()

    setTimeout(() => {
      suppressSave = false
    }, 0)
  }

  function resetAll() {
    pause()
    suppressSave = true
    const p = presets[0]
    expr.value = p.expr
    Object.assign(params, { a: 1, b: 1, c: 0 })
    lower.value = p.lower
    x.value = p.x
    h.value = DEFAULTS.h
    Object.assign(view, DEFAULTS.view)
    Object.assign(viewF, DEFAULTS.viewF)
    Object.assign(show, DEFAULTS.show)
    grid.value = DEFAULTS.grid
    animation.speed = DEFAULTS.speed
    animation.startX = p.x
    activePresetId.value = p.id

    if (boardF.value) {
      setView(boardF.value, view)
      applyGrid(boardF.value, grid.value)
      applyTicks(boardF.value)
    }
    if (boardX.value) {
      setView(boardX.value, viewF)
      applyGrid(boardX.value, grid.value)
      applyTicks(boardX.value)
    }
    if (hasStorage()) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }

    recomputeAll()
    refreshPoint()
    scheduleSweep()
    scheduleRebuild()

    setTimeout(() => {
      suppressSave = false
    }, 0)
  }

  // ---------------------------------------------------------- 存档

  function snapshot() {
    return {
      v: 1,
      expr: expr.value,
      params: { a: params.a, b: params.b, c: params.c },
      lower: lower.value,
      x: x.value,
      h: h.value,
      view: { ...view },
      viewF: { ...viewF },
      show: { ...show },
      grid: grid.value,
      speed: animation.speed,
      preset: activePresetId.value
    }
  }

  function readSaved() {
    if (!hasStorage()) return null
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return null
      const data = JSON.parse(raw)
      return data && data.v === 1 ? data : null
    } catch {
      return null
    }
  }

  function scheduleSave() {
    if (disposed || suppressSave || !hasStorage()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* ignore */
      }
    }, SAVE_DELAY)
  }

  function applySaved(saved) {
    if (!saved) return
    if (typeof saved.expr === 'string' && saved.expr.trim()) expr.value = saved.expr
    if (saved.params) {
      for (const key of ['a', 'b', 'c']) {
        if (Number.isFinite(saved.params[key])) params[key] = saved.params[key]
      }
    }
    if (Number.isFinite(saved.lower)) lower.value = saved.lower
    if (Number.isFinite(saved.x)) x.value = saved.x
    if (Number.isFinite(saved.h) && saved.h > 0) h.value = saved.h
    if (isViewLike(saved.view)) Object.assign(view, saved.view)
    if (isViewLike(saved.viewF)) Object.assign(viewF, saved.viewF)
    if (saved.show) Object.assign(show, saved.show)
    if (typeof saved.grid === 'boolean') grid.value = saved.grid
    if (Number.isFinite(saved.speed)) animation.speed = saved.speed
    activePresetId.value = typeof saved.preset === 'string' ? saved.preset : ''
    animation.startX = x.value
  }

  // ---------------------------------------------------------- 生命周期

  function mount(top, bottom) {
    topEl.value = top
    bottomEl.value = bottom
    if (!top || !bottom) return

    const bf = createBoard(top, { grid: grid.value })
    const bx = createBoard(bottom, { grid: grid.value })
    boardF.value = bf
    boardX.value = bx
    if (import.meta.env.DEV) {
      window.__accTopBoard = bf
      window.__accBottomBoard = bx
    }

    painter = new AccumulationPainter(bf, bx)
    painter.setShow({ ...show })

    sizeBoard(bf, top)
    sizeBoard(bx, bottom)
    setView(bf, view)
    setView(bx, viewF)
    applyTicks(bf)
    applyTicks(bx)

    disposeLink = linkBoardsX(bf, bx)

    disposeTop = observeView(bf, (v) => {
      view.xmin = v.xmin
      view.xmax = v.xmax
      view.ymin = v.ymin
      view.ymax = v.ymax
      // 横轴变了 ⇒ 累积表的定义域变了，必须重算
      cache.clear()
      scheduleAnalysis()
      scheduleRebuild()
    })

    disposeBottom = observeView(bx, (v) => {
      viewF.xmin = v.xmin
      viewF.xmax = v.xmax
      viewF.ymin = v.ymin
      viewF.ymax = v.ymax
      scheduleRebuild()
    })

    recompile()
    runAccumulation()
    refreshPoint()
    scheduleSweep()
    rebuildNow()
  }

  function unmount() {
    if (disposed) return
    disposed = true
    pause()
    clearTimeout(analysisTimer)
    clearTimeout(sweepTimer)
    clearTimeout(saveTimer)
    if (hasStorage() && !suppressSave) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* ignore */
      }
    }
    if (rafRebuild) cancelAnimationFrame(rafRebuild)
    disposeLink?.()
    disposeTop?.()
    disposeBottom?.()
    painter?.destroy()
    painter = null
    boardF.value = null
    boardX.value = null
  }

  // ---------------------------------------------------------- 监听

  watch(params, () => {
    activePresetId.value = ''
    recomputeAll()
  })

  watch(
    () => [
      expr.value,
      params.a,
      params.b,
      params.c,
      lower.value,
      x.value,
      h.value,
      view.xmin,
      view.xmax,
      view.ymin,
      view.ymax,
      grid.value,
      animation.speed,
      show.f,
      show.region,
      show.F,
      show.tangent,
      show.secant,
      show.point
    ],
    scheduleSave
  )

  applySaved(readSaved())

  onBeforeUnmount(unmount)

  // ---------------------------------------------------------- 派生

  const hasF = computed(() => Number.isFinite(point.value?.F))
  const status = computed(() => {
    if (compileState.status === 'error') return 'invalid'
    if (!table.value) return 'pending'
    if (!table.value.ok) return 'invalid'
    return table.value.broken ? 'broken' : 'ok'
  })

  /** 解析的 F(x)：只有表达式、参数、下限都还停在预设上时才成立 */
  const exact = computed(() => {
    const p = presetById(activePresetId.value)
    if (!p || typeof p.exactF !== 'function') return null
    if (p.expr !== expr.value) return null
    if (Math.abs((p.lower ?? 0) - lower.value) > 1e-12) return null
    for (const key of ['a', 'b', 'c']) {
      if (Math.abs((p.params?.[key] ?? 1) - params[key]) > 1e-12) return null
    }
    if (!Number.isFinite(x.value)) return null
    return { value: p.exactF(x.value), tex: p.exactTex ?? '' }
  })

  const currentPreset = computed(() => presetById(activePresetId.value))

  /** f 的符号 ⇒ F 的单调性，用一句中文说清楚 */
  const trendText = computed(() => {
    const p = point.value
    if (!p) return ''
    if (p.turn === 'max') return 'f 由正变负 ⇒ F 取局部极大'
    if (p.turn === 'min') return 'f 由负变正 ⇒ F 取局部极小'
    if (p.trend === 'increasing') return 'f > 0 ⇒ F 递增'
    if (p.trend === 'decreasing') return 'f < 0 ⇒ F 递减'
    if (p.trend === 'stationary') return 'f = 0 ⇒ F 的切线水平'
    return 'f 在该点取不到值'
  })

  return {
    // 状态
    topEl,
    bottomEl,
    boardF,
    boardX,
    expr,
    params,
    lower,
    x,
    h,
    view,
    viewF,
    show,
    grid,
    compileState,
    animation,
    perf,
    table,
    point,
    sweep,
    computing,
    activePresetId,
    currentPreset,
    // 派生
    hasF,
    status,
    exact,
    trendText,
    // 操作
    mount,
    unmount,
    setExpr,
    setLower,
    setX,
    setH,
    onUpperDrag,
    toggleShow,
    toggleGrid,
    setReadable,
    zoom,
    resetView,
    resize,
    applyPreset,
    resetAll,
    play,
    pause,
    togglePlay,
    reset,
    stepForward,
    stepBack,
    setSpeed
  }
}

/** 供界面直接调用的常量 */
export const META = { TANGENT_H, STEP_RATIO, ACC_SAMPLES }
export { probe }
