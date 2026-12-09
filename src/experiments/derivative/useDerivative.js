/**
 * ============================================================
 * 导数的定义与几何意义 · 实验逻辑
 * ------------------------------------------------------------
 * 控制器：把表达式层、导数内核、双画板绘图层串起来。
 * UI 组件里不出现任何数学或绘图细节。
 *
 * 几个关键约定：
 *  1. 「当前点的可导性」只依赖 (f, x₀)，**与 Δx 无关**；
 *     Δx 只影响割线斜率与线性近似。所以拖动 Δx 时不重算判定。
 *  2. 导函数曲线在不可导点**断开**，绝不跨过尖角 / 间断点连线。
 *  3. 符号求导必须通过数值差分的独立验证才会显示。
 *  4. Δx 永远不为 0：拖到 P 上会被钳到 1e-7，动画也停在 1e-7。
 * ============================================================
 */

import { computed, markRaw, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  adaptiveDerivative,
  classifyPoint,
  hSchedule,
  linearApproximation,
  secantQuotient,
  sweepQuotient,
  symbolicDerivative,
  sampleDerivative,
  sampleValues,
  withPatch
} from '@/core/differentiation'
import { sampleCurve } from '@/core/analysis'
import { compileExpression, createEvaluator } from '@/core/expression'
import {
  applyGrid,
  createBoard,
  niceStep,
  observeView,
  setReadableMode,
  setView
} from '@/graphics/board'
import { DerivativePainter, linkBoardsX } from '@/graphics/derivativePainter'

import { presetById, presets } from './presets'

export const STORAGE_KEY = 'calculus-lab:derivative:v1'

export const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' }
]

/** Δx 的下限：再小就只剩浮点相消，且绝不能等于 0 */
export const H_MIN = 1e-7

/** Δx 的上限（相对视窗宽度） */
const H_MAX_RATIO = 0.45

/** f 曲线采样点数 */
const SAMPLE_COUNT = 1201

/** 导函数曲线采样点数 */
const DF_SAMPLES = 401

const ANALYSIS_DELAY = 70
const CURVE_DELAY = 140
const SWEEP_DELAY = 220
const SAVE_DELAY = 450

const DEFAULTS = {
  expr: 'x^2',
  params: { a: 1, b: 1, c: 0 },
  x0: 1,
  h: 1,
  direction: 1,
  patch: false,
  view: { xmin: -2.6, xmax: 3.4, ymin: -1.5, ymax: 12.2 },
  viewDf: { xmin: -2.6, xmax: 3.4, ymin: -6, ymax: 7.4 },
  show: { f: true, secant: true, tangent: true, delta: true, df: true, symbolic: true, point: true },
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

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v))
}

export function useDerivative() {
  // ---------------------------------------------------------- 状态

  const expr = ref(DEFAULTS.expr)
  const params = reactive({ ...DEFAULTS.params })
  /** 基准点 P 的横坐标 */
  const x0 = ref(DEFAULTS.x0)
  /** Δx 的绝对值（永远 > 0） */
  const h = ref(DEFAULTS.h)
  /** +1：Q 在 P 右侧；−1：Q 在 P 左侧 */
  const direction = ref(DEFAULTS.direction)
  /** 补定义开关（仅对声明了 patch 的预设有效） */
  const patchOn = ref(DEFAULTS.patch)

  const view = reactive({ ...DEFAULTS.view })
  const viewDf = reactive({ ...DEFAULTS.viewDf })
  const show = reactive({ ...DEFAULTS.show })
  const grid = ref(DEFAULTS.grid)

  const compileState = reactive({ status: 'ok', message: '', hint: '', tex: '', usedParams: [] })
  const animation = reactive({ playing: false, speed: DEFAULTS.speed, startH: DEFAULTS.h })
  const perf = reactive({ rebuildMs: 0, evals: 0, cached: false })

  const topEl = ref(null)
  const bottomEl = ref(null)
  const boardF = shallowRef(null)
  const boardDf = shallowRef(null)

  const point = shallowRef(null)
  const quotient = shallowRef(null)
  const linear = shallowRef(null)
  const sweep = shallowRef({ rows: [], reference: null, referenceSource: 'adaptive' })
  const symbolic = shallowRef(null)
  const dfCurve = shallowRef(null)
  const dfSymbolicCurve = shallowRef(null)

  const activePresetId = ref('parabola')
  const patchPoint = ref(null)
  const presetFn = shallowRef(null)

  let painter = null
  let evaluator = null
  let compiled = null
  let disposed = false
  let rafRebuild = 0
  let rafAnim = 0
  let lastTs = 0
  let animT = 0
  let analysisTimer = 0
  let curveTimer = 0
  let sweepTimer = 0
  let saveTimer = 0
  let disposeTop = null
  let disposeBottom = null
  let disposeLink = null
  let suppressSave = false

  // ---------------------------------------------------------- 求值器

  function signedH() {
    return direction.value * h.value
  }

  function buildEvaluator() {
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
    compileState.status = 'ok'
    compileState.message = ''
    compileState.hint = ''
    compileState.tex = r.tex ?? ''
    compileState.usedParams = r.usedParams ?? []

    const base = createEvaluator(compiled, params)
    const custom = presetFn.value
    const patch = patchOn.value ? patchPoint.value : null

    // 数学求值一律走严格相等：补定义只作用于**那一个点**。
    // 这里曾经写的是 |x − patch.x| < 1e-12，在 x 的量级很小时会把一整段
    // 区间都换成补定义值（x²sin(1/x) 在 ±5e-13 处本该无定义）。
    evaluator = withPatch(custom ? (x) => custom(x, params) : base, patch)
    return true
  }

  // ---------------------------------------------------------- 当前点

  function refreshQuotient() {
    if (!evaluator) {
      quotient.value = null
      linear.value = null
      return
    }
    const q = secantQuotient(evaluator, x0.value, signedH())
    quotient.value = q
    const d = point.value?.derivative ?? null
    linear.value = linearApproximation(evaluator, x0.value, signedH(), d)
  }

  function refreshPoint() {
    if (!evaluator) {
      point.value = null
      refreshQuotient()
      return
    }
    point.value = classifyPoint(evaluator, x0.value)
    refreshQuotient()
  }

  function schedulePoint() {
    if (disposed) return
    clearTimeout(analysisTimer)
    analysisTimer = setTimeout(() => {
      if (disposed) return
      refreshPoint()
      scheduleRebuild()
    }, ANALYSIS_DELAY)
  }

  // ---------------------------------------------------------- 曲线

  function breakAtList() {
    const p = presetById(activePresetId.value)
    return p?.breaks ?? []
  }

  function scheduleCurves() {
    if (disposed) return
    clearTimeout(curveTimer)
    curveTimer = setTimeout(() => {
      if (disposed) return
      rebuildCurves()
    }, CURVE_DELAY)
  }

  function rebuildCurves() {
    if (!evaluator) {
      dfCurve.value = null
      dfSymbolicCurve.value = null
      scheduleRebuild()
      return
    }
    const breaks = breakAtList()
    dfCurve.value = sampleDerivative(evaluator, {
      xmin: view.xmin,
      xmax: view.xmax,
      count: DF_SAMPLES,
      breakAt: breaks
    })
    const sym = symbolic.value
    // 符号导数直接求值：它常常是分段常值，再做一次差分只会得到 0
    dfSymbolicCurve.value = sym?.ok
      ? sampleValues(sym.evaluate, {
          xmin: view.xmin,
          xmax: view.xmax,
          count: DF_SAMPLES,
          breakAt: breaks
        })
      : null
    scheduleRebuild()
  }

  function refreshSymbolic() {
    if (!evaluator) {
      symbolic.value = null
      return
    }
    const s = symbolicDerivative(expr.value, { params, evaluate: evaluator })
    symbolic.value = s
  }

  // ---------------------------------------------------------- 重绘

  function rebuildNow() {
    if (!painter || disposed) return
    const t0 = performance.now()

    if (!evaluator) {
      painter.setFunction([])
      painter.setIsolated([])
      painter.setDerivative({ numeric: [], symbolic: [] })
      painter.setFrame({ x0: null })
      painter.setHandles({ x0: null, h: null, visible: false })
      boardF.value?.update()
      boardDf.value?.update()
      perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
      return
    }

    const sampled = sampleCurve(evaluator, {
      xmin: view.xmin,
      xmax: view.xmax,
      yMin: view.ymin,
      yMax: view.ymax,
      count: SAMPLE_COUNT
    })
    painter.setFunction(sampled.segments)

    // 补定义点是**孤立点**：数学上只有那一个 x 有值，两侧都无定义，
    // 折线画不出来，必须单独用实心点标出，否则补定义在图上等于没发生。
    const pp = patchOn.value ? patchPoint.value : null
    painter.setIsolated(
      pp && Number.isFinite(pp.y) && pp.x >= view.xmin && pp.x <= view.xmax
        ? [{ x: pp.x, y: pp.y }]
        : []
    )

    painter.setView({ ...view }, { ...viewDf })
    painter.setDerivative({
      numeric: dfCurve.value?.segments ?? [],
      symbolic: dfSymbolicCurve.value?.segments ?? []
    })

    const q = quotient.value
    const p = point.value
    const derivative = p?.derivative ?? null

    painter.setFrame({
      x0: x0.value,
      h: signedH(),
      fx: q?.y0 ?? null,
      fq: q?.y1 ?? null,
      slope: derivative,
      derivative,
      vertical: p?.reason === 'vertical-tangent'
    })

    painter.setHandles({ x0: x0.value, h: signedH(), visible: true })

    boardF.value?.update()
    boardDf.value?.update()
    perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
    perf.evals = (dfCurve.value?.evals ?? 0) + (p?.continuity?.evals ?? 0)
  }

  function scheduleRebuild() {
    if (disposed || rafRebuild) return
    rafRebuild = requestAnimationFrame(() => {
      rafRebuild = 0
      rebuildNow()
    })
  }

  // ---------------------------------------------------------- 操作

  function recomputeAll() {
    if (!buildEvaluator()) {
      point.value = null
      quotient.value = null
      linear.value = null
      symbolic.value = null
      dfCurve.value = null
      dfSymbolicCurve.value = null
      scheduleRebuild()
      return
    }
    refreshSymbolic()
    refreshPoint()
    rebuildCurves()
    scheduleSweep()
    scheduleRebuild()
  }

  function setExpr(v) {
    const next = String(v ?? '')
    if (next === expr.value) return
    pause()
    expr.value = next
    activePresetId.value = ''
    presetFn.value = null
    patchPoint.value = null
    patchOn.value = false
    recomputeAll()
  }

  /**
   * 补定义点的**吸附**容差（单位：x 轴长度）。
   *
   * 这是界面交互的容差，不是数学上的容差：补定义在数学上只作用于
   * x === patch.x 这一个点（见 withPatch），但让用户用鼠标或滑块精确
   * 落在那个点上是不可能的，所以拖到附近时把切点吸过去。
   * 绘图 / 交互的容差与数学求值的容差必须分开，不能共用同一个数。
   */
  function patchSnapTolerance() {
    return Math.max(1e-12, (view.xmax - view.xmin) / 2000)
  }

  function snapToPatch(v) {
    const p = patchPoint.value
    if (!p || !patchOn.value) return v
    return Math.abs(v - p.x) <= patchSnapTolerance() ? p.x : v
  }

  function setX0(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    const clamped = snapToPatch(clamp(next, view.xmin, view.xmax))
    if (Math.abs(clamped - x0.value) < 1e-12) return
    x0.value = clamped
    // **不要在这里清空 activePresetId。**
    // 预设身份（表达式、解析导数、已知断点、补定义点）属于「函数」，
    // 切点位置属于「这次要看哪里」—— 两件事必须分开。
    // 清空身份会让「补定义」信息在刷新页面后丢失，
    // 也会让已经手推好的解析导数突然不可用。
    // 需要判断「当前点是否还在预设点上」时用 atPresetPoint。
    refreshQuotient()
    schedulePoint()
    scheduleSweep()
    scheduleRebuild()
  }

  function hMax() {
    return Math.max(H_MIN * 10, (view.xmax - view.xmin) * H_MAX_RATIO)
  }

  function setH(v) {
    const next = Math.abs(Number(v))
    // Δx = 0 时差商没有定义：这里直接拒绝，而不是让它进入除法
    if (!Number.isFinite(next) || next === 0) return
    const clamped = clamp(next, H_MIN, hMax())
    if (Math.abs(clamped - h.value) < 1e-15) return
    h.value = clamped
    refreshQuotient()
    scheduleRebuild()
  }

  function setDirection(dir) {
    const next = Number(dir) >= 0 ? 1 : -1
    if (next === direction.value) return
    direction.value = next
    refreshQuotient()
    scheduleRebuild()
  }

  function toggleDirection() {
    setDirection(-direction.value)
  }

  function onDragP(v) {
    setX0(Number(v))
  }

  function onDragQ(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    const delta = next - x0.value
    if (Math.abs(delta) < H_MIN) {
      // Q 拖到 P 上：保持一个最小间隔，绝不产生 Δx = 0
      h.value = H_MIN
      refreshQuotient()
      scheduleRebuild()
      return
    }
    direction.value = delta >= 0 ? 1 : -1
    h.value = clamp(Math.abs(delta), H_MIN, hMax())
    refreshQuotient()
    scheduleRebuild()
  }

  function togglePatch() {
    if (!patchPoint.value) return
    patchOn.value = !patchOn.value
    // 打开补定义时，若切点已经停在补定义点附近，把它吸到那个点上，
    // 否则「补了定义却看不到任何变化」—— 数学上补定义只作用于一个点。
    if (patchOn.value) {
      const snapped = snapToPatch(x0.value)
      if (snapped !== x0.value) x0.value = snapped
    }
    recomputeAll()
  }

  // ---------------------------------------------------------- 动画（Δx 缩小）

  function play() {
    if (animation.playing || disposed || !evaluator) return
    if (h.value <= H_MIN * 1.2) h.value = animation.startH
    animation.playing = true
    lastTs = 0
    animT = 0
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

  function animLoop(ts) {
    if (!animation.playing || disposed) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(80, ts - lastTs)
    lastTs = ts
    animT += (dt * animation.speed) / 2400 // 2.4 秒走完一个数量级过程

    const from = animation.startH
    const ratio = H_MIN / Math.max(H_MIN, from)
    const next = from * Math.pow(ratio, Math.min(1, animT))

    if (animT >= 1 || next <= H_MIN) {
      h.value = H_MIN
      animation.playing = false
      rafAnim = 0
      refreshQuotient()
      scheduleRebuild()
      return
    }

    h.value = next
    refreshQuotient()
    scheduleRebuild()
    rafAnim = requestAnimationFrame(animLoop)
  }

  function reset() {
    pause()
    h.value = animation.startH
    direction.value = 1
    refreshQuotient()
    scheduleRebuild()
  }

  function setSpeed(v) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) animation.speed = n
  }

  function stepShrink() {
    pause()
    setH(h.value / 1.6)
  }

  function stepGrow() {
    pause()
    setH(h.value * 1.6)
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
    const v = b === boardDf.value ? viewDf : view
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
    if (boardDf.value) sizeBoard(boardDf.value, bottomEl.value)
    scheduleRebuild()
  }

  function zoom(factor) {
    for (const [b, v] of [
      [boardF.value, view],
      [boardDf.value, viewDf]
    ]) {
      if (!b) continue
      const cx = (v.xmin + v.xmax) / 2
      const hx = ((v.xmax - v.xmin) / 2) * factor
      v.xmin = cx - hx
      v.xmax = cx + hx
      setView(b, { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax })
      applyTicks(b)
    }
    scheduleCurves()
  }

  /** 局部放大：把视窗收到当前点附近，用来看「局部线性」 */
  function zoomLocal() {
    const p = point.value
    const q = quotient.value
    const fx = q?.y0
    const d = p?.derivative
    if (!Number.isFinite(x0.value) || !Number.isFinite(fx)) return

    const halfX = 0.35
    const slope = Number.isFinite(d) ? Math.abs(d) : 1
    const halfY = Math.max(0.08, halfX * Math.max(1, slope) * 1.6)

    view.xmin = x0.value - halfX
    view.xmax = x0.value + halfX
    view.ymin = fx - halfY
    view.ymax = fx + halfY

    const dh = Math.max(0.5, halfY * 2)
    const cy = Number.isFinite(d) ? d : 0
    viewDf.xmin = view.xmin
    viewDf.xmax = view.xmax
    viewDf.ymin = cy - dh
    viewDf.ymax = cy + dh

    if (boardF.value) {
      setView(boardF.value, view)
      applyTicks(boardF.value)
    }
    if (boardDf.value) {
      setView(boardDf.value, viewDf)
      applyTicks(boardDf.value)
    }
    scheduleCurves()
  }

  function resetView() {
    const p = presetById(activePresetId.value)
    Object.assign(view, isViewLike(p?.view) ? p.view : DEFAULTS.view)
    Object.assign(viewDf, isViewLike(p?.viewDf) ? p.viewDf : DEFAULTS.viewDf)
    if (boardF.value) {
      setView(boardF.value, view)
      applyTicks(boardF.value)
    }
    if (boardDf.value) {
      setView(boardDf.value, viewDf)
      applyTicks(boardDf.value)
    }
    scheduleCurves()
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
    if (boardDf.value) applyGrid(boardDf.value, grid.value)
  }

  function setReadable(on) {
    if (boardF.value) setReadableMode(boardF.value, on)
    if (boardDf.value) setReadableMode(boardDf.value, on)
  }

  // ---------------------------------------------------------- 预设

  function applyPreset(id) {
    const p = presetById(id)
    if (!p) return
    pause()
    suppressSave = true

    expr.value = p.expr
    Object.assign(params, { a: 1, b: 1, c: 0 }, p.params ?? {})
    presetFn.value = typeof p.fn === 'function' ? markRaw(p.fn) : null
    patchPoint.value = p.patch ? { ...p.patch } : null
    patchOn.value = false
    x0.value = p.x0
    h.value = p.h ?? 1
    direction.value = 1
    if (isViewLike(p.view)) Object.assign(view, p.view)
    if (isViewLike(p.viewDf)) Object.assign(viewDf, p.viewDf)
    activePresetId.value = p.id
    animation.startH = h.value

    if (boardF.value) {
      setView(boardF.value, view)
      applyTicks(boardF.value)
    }
    if (boardDf.value) {
      setView(boardDf.value, viewDf)
      applyTicks(boardDf.value)
    }

    recomputeAll()

    // 预设本身也是一次用户操作，必须落盘。
    // 不能只靠 setTimeout 解除 suppressSave —— Vue 的 watcher 在微任务里跑，
    // 早于 setTimeout，那样这次改动永远不会被写进 localStorage。
    suppressSave = false
    scheduleSave()
  }

  function resetAll() {
    pause()
    suppressSave = true
    const p = presets[0]

    expr.value = p.expr
    Object.assign(params, { a: 1, b: 1, c: 0 })
    presetFn.value = null
    patchPoint.value = null
    patchOn.value = false
    x0.value = p.x0
    h.value = p.h ?? 1
    direction.value = 1
    Object.assign(view, DEFAULTS.view)
    Object.assign(viewDf, DEFAULTS.viewDf)
    Object.assign(show, DEFAULTS.show)
    grid.value = DEFAULTS.grid
    animation.speed = DEFAULTS.speed
    animation.startH = h.value
    activePresetId.value = p.id

    if (boardF.value) {
      setView(boardF.value, view)
      applyGrid(boardF.value, grid.value)
      applyTicks(boardF.value)
    }
    if (boardDf.value) {
      setView(boardDf.value, viewDf)
      applyGrid(boardDf.value, grid.value)
      applyTicks(boardDf.value)
    }
    if (hasStorage()) {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
    }

    recomputeAll()

    // 恢复默认会清空存档，所以这里只解除抑制、不主动写回，
    // 保持「没有自定义状态」的语义；之后任何改动都会重新存档。
    suppressSave = false
  }

  // ---------------------------------------------------------- h 扫描

  function scheduleSweep() {
    if (disposed) return
    clearTimeout(sweepTimer)
    sweepTimer = setTimeout(() => {
      if (disposed || !evaluator) return
      const ex = exactDerivativeAt(x0.value)
      const reference = Number.isFinite(ex) ? ex : undefined
      // 没有解析参照值时，**不能**拿自适应差分的结果冒充真实导数：
      // |x| 在 0 处中心差商恒为 0，自适应算法也会返回 0，
      // 于是会画出一条「误差 = |差商 − 0|」的曲线，看起来像模像样，
      // 实际上那个「真实导数 0」根本不存在。
      // 只有可导性判定明确为「可导」时才允许用数值参照值。
      const st = point.value?.status
      const differentiable = st === 'differentiable' || st === 'differentiable-one-sided'
      sweep.value = sweepQuotient(evaluator, x0.value, hSchedule(1, 1e-12, 13), {
        reference,
        differentiable: Number.isFinite(ex) ? undefined : differentiable
      })
    }, SWEEP_DELAY)
  }

  // ---------------------------------------------------------- 存档

  function snapshot() {
    return {
      v: 1,
      expr: expr.value,
      params: { a: params.a, b: params.b, c: params.c },
      x0: x0.value,
      h: h.value,
      direction: direction.value,
      patch: patchOn.value,
      view: { ...view },
      viewDf: { ...viewDf },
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
    if (Number.isFinite(saved.x0)) x0.value = saved.x0
    if (Number.isFinite(saved.h) && saved.h > 0) h.value = Math.max(H_MIN, saved.h)
    if (saved.direction === -1 || saved.direction === 1) direction.value = saved.direction
    if (isViewLike(saved.view)) Object.assign(view, saved.view)
    if (isViewLike(saved.viewDf)) Object.assign(viewDf, saved.viewDf)
    if (saved.show) Object.assign(show, saved.show)
    if (typeof saved.grid === 'boolean') grid.value = saved.grid
    if (Number.isFinite(saved.speed)) animation.speed = saved.speed

    const preset = presetById(saved.preset)
    if (preset) {
      activePresetId.value = preset.id
      presetFn.value = typeof preset.fn === 'function' ? markRaw(preset.fn) : null
      patchPoint.value = preset.patch ? { ...preset.patch } : null
      patchOn.value = Boolean(saved.patch) && Boolean(preset.patch)
    } else {
      activePresetId.value = ''
    }
    animation.startH = h.value
  }

  // ---------------------------------------------------------- 生命周期

  function mount(top, bottom) {
    topEl.value = top
    bottomEl.value = bottom
    if (!top || !bottom) return

    const bf = createBoard(top, { grid: grid.value })
    const bd = createBoard(bottom, { grid: grid.value })
    boardF.value = bf
    boardDf.value = bd
    if (import.meta.env.DEV) {
      window.__derivTopBoard = bf
      window.__derivBottomBoard = bd
    }

    painter = new DerivativePainter(bf, bd)
    painter.setShow({ ...show })

    sizeBoard(bf, top)
    sizeBoard(bd, bottom)
    setView(bf, view)
    setView(bd, viewDf)
    applyTicks(bf)
    applyTicks(bd)

    disposeLink = linkBoardsX(bf, bd)

    disposeTop = observeView(bf, (v) => {
      view.xmin = v.xmin
      view.xmax = v.xmax
      view.ymin = v.ymin
      view.ymax = v.ymax
      scheduleCurves()
      scheduleRebuild()
    })

    disposeBottom = observeView(bd, (v) => {
      viewDf.xmin = v.xmin
      viewDf.xmax = v.xmax
      viewDf.ymin = v.ymin
      viewDf.ymax = v.ymax
      scheduleRebuild()
    })

    recomputeAll()
    rebuildNow()
  }

  function unmount() {
    if (disposed) return
    disposed = true
    pause()
    clearTimeout(analysisTimer)
    clearTimeout(curveTimer)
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
    boardDf.value = null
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
      x0.value,
      h.value,
      direction.value,
      patchOn.value,
      view.xmin,
      view.xmax,
      view.ymin,
      view.ymax,
      grid.value,
      animation.speed,
      show.f,
      show.secant,
      show.tangent,
      show.delta,
      show.df,
      show.symbolic,
      show.point
    ],
    scheduleSave
  )

  applySaved(readSaved())

  onBeforeUnmount(unmount)

  // ---------------------------------------------------------- 派生

  const status = computed(() => {
    if (compileState.status === 'error') return 'invalid'
    const p = point.value
    if (!p) return 'pending'
    return p.status
  })

  /** 当前预设的解析导数（只在表达式 / 参数仍与预设一致时成立） */
  function exactDerivativeAt(x) {
    const p = presetById(activePresetId.value)
    if (!p || typeof p.exactDf !== 'function') return null
    if (p.expr !== expr.value) return null
    for (const key of ['a', 'b', 'c']) {
      if (Math.abs((p.params?.[key] ?? 1) - params[key]) > 1e-12) return null
    }
    if (patchPoint.value && x === patchPoint.value.x) {
      // 补定义点上的导数是**手推的严格结论**，只在这个点补了定义时才成立。
      // 没有打开补定义 ⇒ 函数在那里仍然无定义 ⇒ 没有导数。
      const known = p.known?.derivativeAtPatch
      if (!patchOn.value) return null
      return Number.isFinite(known) ? known : null
    }
    const v = p.exactDf(x)
    return Number.isFinite(v) ? v : null
  }

  const exact = computed(() => {
    const v = exactDerivativeAt(x0.value)
    if (v === null) return null
    const p = presetById(activePresetId.value)
    return { value: v, tex: p?.exactDfTex ?? '' }
  })

  const currentPreset = computed(() => presetById(activePresetId.value))

  /**
   * 当前切点是否正好落在预设自带的基准点上。
   *
   * 预设身份（activePresetId）与切点位置是两件事：
   * 拖动切点只改变位置，不改变「现在用的是哪个预设」。
   */
  const atPresetPoint = computed(() => {
    const p = currentPreset.value
    if (!p) return false
    return Math.abs(x0.value - p.x0) < 1e-9
  })

  const canPatch = computed(() => Boolean(patchPoint.value))

  const statusText = computed(() => {
    const p = point.value
    if (compileState.status === 'error') return '表达式有误'
    if (!p) return '待计算'
    switch (p.status) {
      case 'differentiable':
        return '可导'
      case 'differentiable-one-sided':
        return '单侧可导'
      case 'not-differentiable':
        return '不可导'
      case 'undefined':
        return '无定义'
      default:
        return '无法判定'
    }
  })

  const reasonText = computed(() => {
    const p = point.value
    if (!p) return ''
    switch (p.reason) {
      case 'smooth':
        return '函数在该点光滑，切线存在'
      case 'corner':
        return '左右导数存在但不相等（尖角）'
      case 'vertical-tangent':
        return '差商无界增长，切线竖直，没有有限导数'
      case 'cusp':
        return '两侧差商一个有限、一个无界'
      case 'oscillatory':
        return '差商随 Δx 减小不收敛（振荡）'
      case 'discontinuous':
        return '函数在该点不连续'
      case 'removable-gap':
        return '函数值缺失或与极限不相等'
      case 'infinite-discontinuity':
        return '函数在该点附近无界'
      case 'domain-boundary':
        return '该点不在定义域内'
      case 'one-sided':
        return '定义域端点，只有单侧导数'
      case 'isolated':
        return '该点附近没有可用的函数值'
      case 'undefined':
        return '该点不在定义域内'
      default:
        return '数值上无法可靠判断'
    }
  })

  return {
    // 状态
    topEl,
    bottomEl,
    boardF,
    boardDf,
    expr,
    params,
    x0,
    h,
    direction,
    patchOn,
    view,
    viewDf,
    show,
    grid,
    compileState,
    animation,
    perf,
    point,
    quotient,
    linear,
    sweep,
    symbolic,
    dfCurve,
    dfSymbolicCurve,
    activePresetId,
    currentPreset,
    atPresetPoint,
    patchPoint,
    // 派生
    status,
    statusText,
    reasonText,
    exact,
    canPatch,
    // 操作
    mount,
    unmount,
    setExpr,
    setX0,
    setH,
    setDirection,
    toggleDirection,
    onDragP,
    onDragQ,
    togglePatch,
    toggleShow,
    toggleGrid,
    setReadable,
    zoom,
    zoomLocal,
    resetView,
    resize,
    applyPreset,
    resetAll,
    play,
    pause,
    togglePlay,
    reset,
    setSpeed,
    stepShrink,
    stepGrow
  }
}

/** 供界面直接调用的常量 */
export const META = { H_MIN, DF_SAMPLES, SAMPLE_COUNT }
export { adaptiveDerivative }
