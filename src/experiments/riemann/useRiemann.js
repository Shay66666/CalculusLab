/**
 * ============================================================
 * 黎曼和与定积分 · 实验逻辑
 * ------------------------------------------------------------
 * 控制器：把表达式层、积分内核、绘图层串起来，向 UI 暴露一组
 * 响应式状态与操作。UI 组件里不出现任何数学或绘图细节。
 *
 * 关键约定：
 *  1. 积分上下限在内部叫 lower / upper，在界面上叫 α / β，
 *     绝不使用 a、b —— 那是函数参数的名字，混用会让学生彻底糊涂。
 *  2. 数值积分只用 evaluate(x) 的原始值，不碰绘图采样 / 裁剪后的数据。
 *  3. 参考积分只在「函数或上下限」变化时重算；分割数 n 变化不影响它。
 * ============================================================
 */

import { computed, markRaw, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import { sampleCurve } from '@/core/analysis'
import { compileExpression, createEvaluator } from '@/core/expression'
import {
  MAX_PARTITIONS,
  METHOD_IDS,
  MIN_PARTITIONS,
  analyzeIntegral,
  clipSegments,
  riemannSum,
  splitBySign
} from '@/core/integration'
import {
  applyGrid,
  createBoard,
  getView,
  niceStep,
  observeView,
  setReadableMode,
  setView
} from '@/graphics/board'
import { RiemannPainter } from '@/graphics/riemannPainter'

import { presetById, presets } from './presets'

export const STORAGE_KEY = 'calculus-lab:riemann:v1'

export const SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' }
]

/** 播放时分割数的增长序列：小 n 密、大 n 疏，视觉上「细分」的感觉更均匀 */
export const N_SCHEDULE = [
  1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 19, 22, 26, 30, 35, 40, 48, 56, 66, 78, 92, 108, 128,
  150, 175, 205, 240, 280, 330, 390, 450, 500
]

/** 误差曲线的采样分割数 */
const ERROR_NS = [
  1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30, 36, 44, 52, 64, 78, 94, 114, 138, 168, 204, 248,
  300, 360, 430, 500
]

/** 曲线采样点数 */
const SAMPLE_COUNT = 1201

/** 单步动画停留时间（毫秒，1× 速度） */
const STEP_MS = 300

/** 分析防抖 */
const ANALYSIS_DELAY = 120

/** 存档防抖 */
const SAVE_DELAY = 450

const DEFAULTS = {
  expr: 'x^2',
  params: { a: 1, b: 1, c: 0 },
  lower: 0,
  upper: 2,
  method: 'left',
  n: 4,
  view: { xmin: -1, xmax: 3.2, ymin: -0.9, ymax: 4.8 },
  show: { curve: true, region: true, approx: true, samples: true },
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

export function useRiemann() {
  // ---------------------------------------------------------- 状态

  const expr = ref(DEFAULTS.expr)
  const params = reactive({ ...DEFAULTS.params })
  /** 积分下限（界面显示为 α） */
  const lower = ref(DEFAULTS.lower)
  /** 积分上限（界面显示为 β） */
  const upper = ref(DEFAULTS.upper)
  const method = ref(DEFAULTS.method)
  const n = ref(DEFAULTS.n)

  const view = reactive({ ...DEFAULTS.view })
  const show = reactive({ ...DEFAULTS.show })
  const grid = ref(DEFAULTS.grid)

  const compileState = reactive({
    status: 'ok',
    message: '',
    hint: '',
    tex: '',
    usedParams: []
  })

  const animation = reactive({ playing: false, speed: DEFAULTS.speed, startN: DEFAULTS.n })
  const perf = reactive({ rebuildMs: 0, analysisMs: 0, evals: 0 })

  const boardEl = ref(null)
  const board = shallowRef(null)
  const analysis = shallowRef(null)
  const approx = shallowRef(null)
  const errorSeries = shallowRef(null)
  const errorBusy = ref(false)
  const activePresetId = ref('parabola')

  let painter = null
  let evaluator = null
  let denCompiled = []
  let compiled = null
  let disposed = false
  let rafRebuild = 0
  let rafAnim = 0
  let lastTs = 0
  let acc = 0
  let analysisTimer = 0
  let saveTimer = 0
  let errorTimer = 0
  let disposeView = null
  let suppressSave = false

  // ---------------------------------------------------------- 编译

  function recompile() {
    const r = compileExpression(expr.value, null)
    if (!r.ok) {
      compiled = null
      evaluator = null
      denCompiled = []
      compileState.status = 'error'
      compileState.message = r.message
      compileState.hint = r.hint ?? ''
      compileState.tex = ''
      compileState.usedParams = []
      return false
    }
    compiled = r.compiled
    denCompiled = r.denominators ?? []
    evaluator = createEvaluator(compiled, params)
    compileState.status = 'ok'
    compileState.message = ''
    compileState.hint = ''
    compileState.tex = r.tex ?? ''
    compileState.usedParams = r.usedParams ?? []
    return true
  }

  // ---------------------------------------------------------- 数值计算

  let lastAnalysisKey = ''
  let lastApproxKey = ''

  const analysisKey = () =>
    [expr.value, params.a, params.b, params.c, lower.value, upper.value].join('|')
  const approxKey = () =>
    [analysisKey(), n.value, method.value].join('|')

  function runAnalysis(force = false) {
    if (disposed) return
    if (!evaluator) {
      analysis.value = null
      lastAnalysisKey = ''
      return
    }
    const key = analysisKey()
    if (!force && key === lastAnalysisKey && analysis.value) return
    lastAnalysisKey = key
    const t0 = performance.now()
    const res = analyzeIntegral(evaluator, lower.value, upper.value)
    perf.analysisMs = Math.round((performance.now() - t0) * 10) / 10
    analysis.value = markRaw(res)
  }

  function runApprox(force = false) {
    if (!evaluator) {
      approx.value = null
      lastApproxKey = ''
      return
    }
    const key = approxKey()
    if (!force && key === lastApproxKey && approx.value) return
    lastApproxKey = key
    approx.value = markRaw(riemannSum(evaluator, lower.value, upper.value, n.value, method.value))
  }

  /** 误差收敛序列（四种方法一起算，用于方法对比） */
  function computeErrorSeries() {
    if (!evaluator || !analysis.value) return null
    const reference = analysis.value.value
    if (!Number.isFinite(reference)) return null

    const out = { ns: [], methods: {}, reference, floor: 1e-13 }
    for (const m of METHOD_IDS) out.methods[m] = []

    for (const k of ERROR_NS) {
      out.ns.push(k)
      for (const m of METHOD_IDS) {
        const r = riemannSum(evaluator, lower.value, upper.value, k, m)
        if (!Number.isFinite(r.value)) {
          out.methods[m].push(null)
          continue
        }
        const e = Math.abs(r.value - reference)
        // 参考值本身有 ~1e-12 量级的误差，再小的「误差」只是噪声
        out.methods[m].push(e < out.floor ? 0 : e)
      }
    }
    return out
  }

  function scheduleErrorSeries() {
    if (disposed) return
    clearTimeout(errorTimer)
    errorTimer = setTimeout(() => {
      errorBusy.value = true
      // 让出一帧再算，避免和重建抢时间
      requestAnimationFrame(() => {
        errorSeries.value = computeErrorSeries()
        errorBusy.value = false
      })
    }, 60)
  }

  // ---------------------------------------------------------- 绘图

  function rebuildNow() {
    const b = board.value
    if (!b || disposed) return
    const t0 = performance.now()

    if (!evaluator || compileState.status !== 'ok') {
      painter?.setFunction([])
      painter?.setRegion(null)
      painter?.setApproximation([], method.value)
      painter?.setSamples([])
      b.update()
      perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
      return
    }

    // 画图用采样（可能被裁剪）；数学计算用的是 evaluate 本身，两者互不干扰
    const sampled = sampleCurve(evaluator, {
      xmin: view.xmin,
      xmax: view.xmax,
      yMin: view.ymin,
      yMax: view.ymax,
      count: SAMPLE_COUNT
    })

    painter?.setFunction(sampled.segments)
    // 真值区域只覆盖积分区间 [α, β]，所以先裁剪再按符号切分
    const lo = Math.min(lower.value, upper.value)
    const hi = Math.max(lower.value, upper.value)
    painter?.setRegion(splitBySign(clipSegments(sampled.segments, lo, hi)))

    const ap = approx.value
    painter?.setApproximation(ap?.parts ?? [], method.value)

    // 分割数不大时才画采样点，否则画面会糊成一片
    const parts = (ap?.parts ?? []).filter((p) => p.valid)
    if (parts.length > 0 && parts.length <= 40) {
      painter?.setSamples(
        parts.map((p) =>
          p.kind === 'trapezoid'
            ? { x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2 }
            : { x: p.sampleX, y: p.height }
        )
      )
    } else {
      painter?.setSamples([])
    }

    painter?.setHandles({
      a: lower.value,
      b: upper.value,
      view: { ...view },
      labels: { a: 'α', b: 'β' },
      onChange: onBoundaryDrag
    })

    b.update()
    perf.rebuildMs = Math.round((performance.now() - t0) * 10) / 10
    perf.evals = (analysis.value?.evals ?? 0) + (approx.value?.evals ?? 0)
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
    analysisTimer = setTimeout(() => {
      runAnalysis()
      scheduleErrorSeries()
      scheduleRebuild()
    }, ANALYSIS_DELAY)
  }

  /** 函数 / 上下限变了：分析 + 近似 + 重画 */
  function recomputeAll() {
    pause()
    if (!recompile()) {
      analysis.value = null
      approx.value = null
      errorSeries.value = null
      scheduleRebuild()
      return
    }
    runAnalysis()
    runApprox()
    scheduleErrorSeries()
    scheduleRebuild()
  }

  /** 只改分割数 / 方法：参考积分不变，重算和式即可 */
  function recomputeApprox() {
    runApprox()
    scheduleRebuild()
  }

  // ---------------------------------------------------------- 边界拖拽

  function onBoundaryDrag(which, x) {
    if (!Number.isFinite(x)) return
    const lo = Math.min(view.xmin, view.xmax)
    const hi = Math.max(view.xmin, view.xmax)
    const clamped = Math.min(hi, Math.max(lo, x))
    if (which === 'a') {
      if (Math.abs(clamped - lower.value) < 1e-12) return
      lower.value = clamped
    } else {
      if (Math.abs(clamped - upper.value) < 1e-12) return
      upper.value = clamped
    }
    // 拖拽时只重算和式，参考积分用防抖稍后补
    runApprox()
    scheduleRebuild()
    scheduleAnalysis()
  }

  // ---------------------------------------------------------- 动画

  function stepForward() {
    const cur = n.value
    const next = N_SCHEDULE.find((v) => v > cur)
    n.value = next ?? MAX_PARTITIONS
    recomputeApprox()
  }

  function stepBack() {
    const cur = n.value
    let prev = N_SCHEDULE[0]
    for (const v of N_SCHEDULE) {
      if (v < cur) prev = v
    }
    n.value = prev
    recomputeApprox()
  }

  function animLoop(ts) {
    if (!animation.playing || disposed) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(120, ts - lastTs)
    lastTs = ts
    acc += dt * animation.speed

    if (acc >= STEP_MS) {
      acc = 0
      const idx = N_SCHEDULE.findIndex((v) => v > n.value)
      if (idx < 0) {
        animation.playing = false
        rafAnim = 0
        return
      }
      n.value = N_SCHEDULE[idx]
      runApprox()
      scheduleRebuild()
    }
    rafAnim = requestAnimationFrame(animLoop)
  }

  function play() {
    if (animation.playing || disposed) return
    if (n.value >= MAX_PARTITIONS) n.value = animation.startN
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
    n.value = animation.startN
    recomputeApprox()
  }

  function setSpeed(v) {
    animation.speed = v
  }

  function setN(value) {
    pause()
    const v = Math.round(Number(value))
    if (!Number.isFinite(v)) return
    n.value = Math.min(MAX_PARTITIONS, Math.max(MIN_PARTITIONS, v))
    recomputeApprox()
  }

  function setMethod(id) {
    if (!METHOD_IDS.includes(id) || id === method.value) return
    method.value = id
    recomputeApprox()
  }

  function setLower(v) {
    if (!Number.isFinite(v)) return
    lower.value = v
    recomputeAll()
  }

  function setUpper(v) {
    if (!Number.isFinite(v)) return
    upper.value = v
    recomputeAll()
  }

  function swapLimits() {
    const t = lower.value
    lower.value = upper.value
    upper.value = t
    recomputeAll()
  }

  function setExpr(value) {
    const next = String(value ?? '').slice(0, 240)
    if (next === expr.value) return
    expr.value = next
    activePresetId.value = ''
    recomputeAll()
  }

  // ---------------------------------------------------------- 视图

  function toggleShow(key) {
    if (!(key in show)) return
    show[key] = !show[key]
    painter?.setShow({ [key]: show[key] })
  }

  function toggleGrid() {
    grid.value = !grid.value
    if (board.value) applyGrid(board.value, grid.value)
  }

  function setReadable(on) {
    if (board.value) setReadableMode(board.value, !!on)
  }

  /**
   * 定积分实验必须同时看清「横向的积分区间」和「纵向的矩形高度」，
   * 若强制等比缩放（v0.1.1 函数绘制实验的做法），宽扁的画布会把
   * 区间横向拉长、纵向压扁，矩形几乎看不出高度。
   * 因此这里不做等比校正：视窗完全由预设给出，窗口大小变化只拉伸、不重算。
   */
  function sizeBoard(b) {
    const el = b?.containerObj
    if (!el) return
    const host = el.parentElement ?? el
    const w = host.clientWidth
    const h = host.clientHeight
    if (w < 2 || h < 2) return
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    b.resizeContainer(w, h, false)
    applyTicks(b, w, h)
  }

  /**
   * 横纵两轴分别按「每 70px 左右一个刻度」取步长。
   * 不用 applyScale：那个函数强制两轴同一步长（为了正方形网格），
   * 而本实验的视窗本来就不是等比的，硬凑会让某一轴只剩两三个刻度。
   */
  function applyTicks(b, w, h) {
    if (!b) return
    const el = b.containerObj
    const width = w ?? el?.clientWidth ?? 800
    const height = h ?? el?.clientHeight ?? 400
    const stepX = niceStep(view.xmax - view.xmin, Math.max(4, Math.round(width / 78)))
    const stepY = niceStep(view.ymax - view.ymin, Math.max(3, Math.round(height / 56)))
    try {
      b.defaultAxes?.x?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: stepX })
      b.defaultAxes?.y?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: stepY })
      b.grids?.forEach((g) => g.setAttribute({ majorStep: [stepX, stepY] }))
    } catch {
      /* 没有默认坐标轴时忽略 */
    }
  }

  function zoom(factor) {
    const b = board.value
    if (!b) return
    const cx = (view.xmin + view.xmax) / 2
    const cy = (view.ymin + view.ymax) / 2
    const hx = ((view.xmax - view.xmin) / 2) * factor
    const hy = ((view.ymax - view.ymin) / 2) * factor
    // 不用动画：JSXGraph 的动画式 setBoundingBox 会被紧随其后的 resizeContainer
    // 打断，停在中途，导致 view 状态和画板真实视窗对不上。
    setView(b, { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy }, false)
    Object.assign(view, getView(b))
    applyTicks(b)
  }

  /** @param {{xmin:number,xmax:number,ymin:number,ymax:number}} target */
  function resetView(target = DEFAULTS.view) {
    const b = board.value
    if (!b) return
    if (!isViewLike(target)) return
    setView(
      b,
      { xmin: target.xmin, xmax: target.xmax, ymin: target.ymin, ymax: target.ymax },
      false
    )
    Object.assign(view, getView(b))
    applyTicks(b)
  }

  function resize() {
    const b = board.value
    if (!b) return
    sizeBoard(b)
    Object.assign(view, getView(b))
    scheduleRebuild()
  }
  // ---------------------------------------------------------- 预设

  function applyPreset(preset) {
    const p = typeof preset === 'string' ? presetById(preset) : preset
    if (!p) return
    pause()
    expr.value = p.expr
    Object.assign(params, p.params ?? { a: 1, b: 1, c: 0 })
    lower.value = p.a
    upper.value = p.b
    method.value = p.method ?? 'left'
    n.value = Math.min(MAX_PARTITIONS, Math.max(MIN_PARTITIONS, p.n ?? 4))
    animation.startN = n.value
    activePresetId.value = p.id
    recompile()
    resetView(p.view)
    runAnalysis()
    runApprox()
    scheduleErrorSeries()
    scheduleRebuild()
  }

  // ---------------------------------------------------------- 持久化

  function snapshot() {
    return {
      v: 1,
      expr: expr.value,
      params: { a: params.a, b: params.b, c: params.c },
      lower: lower.value,
      upper: upper.value,
      method: method.value,
      n: n.value,
      view: { xmin: view.xmin, xmax: view.xmax, ymin: view.ymin, ymax: view.ymax },
      show: { ...show },
      grid: grid.value,
      speed: animation.speed,
      preset: activePresetId.value
    }
  }

  function scheduleSave() {
    if (!hasStorage() || suppressSave) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* 容量超限或被禁用：静默放弃，保存失败不影响使用 */
      }
    }, SAVE_DELAY)
  }

  function applySaved(data) {
    if (!data || typeof data !== 'object') return false
    let touched = false

    if (typeof data.expr === 'string' && data.expr.trim()) {
      expr.value = data.expr.slice(0, 240)
      touched = true
    }
    if (data.params) {
      for (const key of ['a', 'b', 'c']) {
        if (Number.isFinite(data.params[key])) params[key] = data.params[key]
      }
    }
    if (Number.isFinite(data.lower)) lower.value = data.lower
    if (Number.isFinite(data.upper)) upper.value = data.upper
    if (METHOD_IDS.includes(data.method)) method.value = data.method
    if (Number.isFinite(data.n)) {
      n.value = Math.min(MAX_PARTITIONS, Math.max(MIN_PARTITIONS, Math.round(data.n)))
      animation.startN = n.value
    }
    if (isViewLike(data.view)) Object.assign(view, data.view)
    if (data.show && typeof data.show === 'object') {
      for (const key of Object.keys(show)) {
        if (typeof data.show[key] === 'boolean') show[key] = data.show[key]
      }
    }
    if (typeof data.grid === 'boolean') grid.value = data.grid
    if (SPEED_OPTIONS.some((o) => o.value === data.speed)) animation.speed = data.speed
    if (typeof data.preset === 'string') activePresetId.value = data.preset

    return touched
  }

  function readSaved() {
    if (!hasStorage()) return null
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return null
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  /** 一键回到干净状态：清存档 + 复位所有参数 */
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

    expr.value = DEFAULTS.expr
    Object.assign(params, DEFAULTS.params)
    lower.value = DEFAULTS.lower
    upper.value = DEFAULTS.upper
    method.value = DEFAULTS.method
    n.value = DEFAULTS.n
    animation.startN = DEFAULTS.n
    animation.speed = DEFAULTS.speed
    grid.value = DEFAULTS.grid
    Object.assign(show, DEFAULTS.show)
    activePresetId.value = 'parabola'

    recompile()
    resetView(DEFAULTS.view)
    runAnalysis()
    runApprox()
    errorSeries.value = null
    scheduleErrorSeries()
    painter?.setShow({ ...show })
    rebuildNow()

    setTimeout(() => {
      suppressSave = false
    }, 0)
  }

  // ---------------------------------------------------------- 派生数据

  const hasReference = computed(() => Number.isFinite(analysis.value?.value))
  const status = computed(() => analysis.value?.status ?? (compileState.status === 'error' ? 'invalid' : 'pending'))
  const exact = computed(() => {
    const p = presets.find((x) => x.id === activePresetId.value)
    if (!p || !Number.isFinite(p.exact)) return null
    // 只有「表达式、参数、上下限」都还停在预设上，精确值才成立
    if (p.expr !== expr.value) return null
    if (Math.abs(p.a - lower.value) > 1e-12 || Math.abs(p.b - upper.value) > 1e-12) return null
    for (const key of ['a', 'b', 'c']) {
      if (Math.abs((p.params?.[key] ?? 1) - params[key]) > 1e-12) return null
    }
    return p.exact
  })

  const approxError = computed(() => {
    const a = analysis.value
    const ap = approx.value
    if (!a || !ap || !Number.isFinite(a.value) || !Number.isFinite(ap.value)) return null
    return Math.abs(ap.value - a.value)
  })

  const currentPreset = computed(() => presets.find((p) => p.id === activePresetId.value) ?? null)

  /**
   * 同一分割数下四种方法的近似值（用于误差面板的方法对比）。
   * 只做 4 次 O(n) 的和式计算，n ≤ 500 时开销可以忽略。
   */
  const methodValues = computed(() => {
    // 显式读一遍依赖，保证 computed 会跟着这些字段失效
    const key = approxKey()
    const a = analysis.value
    if (!a || !evaluator) return null
    const ref = Number.isFinite(a.value) ? a.value : null
    const values = {}
    for (const id of METHOD_IDS) {
      const r = riemannSum(evaluator, lower.value, upper.value, n.value, id)
      values[id] = {
        value: Number.isFinite(r.value) ? r.value : null,
        error: ref !== null && Number.isFinite(r.value) ? Math.abs(r.value - ref) : null
      }
    }
    return { key, values }
  })

  // ---------------------------------------------------------- 生命周期

  function mount(el) {
    boardEl.value = el
    if (!el) return
    const b = createBoard(el, { grid: grid.value })
    board.value = b
    if (import.meta.env.DEV) window.__riemannBoard = b

    painter = new RiemannPainter(b)
    painter.setShow({ ...show })

    sizeBoard(b)
    setView(b, { xmin: view.xmin, xmax: view.xmax, ymin: view.ymin, ymax: view.ymax })
    applyTicks(b)

    disposeView = observeView(b, (v) => {
      Object.assign(view, v)
      scheduleRebuild()
    })

    recompile()
    runAnalysis()
    runApprox()
    scheduleErrorSeries()
    rebuildNow()
  }

  function unmount() {
    if (disposed) return
    disposed = true
    pause()
    clearTimeout(analysisTimer)
    clearTimeout(errorTimer)
    clearTimeout(saveTimer)
    if (hasStorage() && !suppressSave) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* ignore */
      }
    }
    if (rafRebuild) cancelAnimationFrame(rafRebuild)
    disposeView?.()
    painter?.destroy()
    painter = null
    board.value = null
  }

  // ---------------------------------------------------------- 监听

  watch(params, () => {
    recomputeAll()
  })

  // 直接改 n / method（滑块、下拉）也要重算和式；runApprox 内部有 key 去重，
  // 所以 setN / setMethod 里主动调一次也不会重复算。
  watch([n, method], () => {
    recomputeApprox()
  })

  watch([lower, upper], () => {
    // setLower / setUpper / 拖拽 已经主动重算过，这里只兜底
    scheduleAnalysis()
  })

  watch(
    () => [
      expr.value,
      params.a,
      params.b,
      params.c,
      lower.value,
      upper.value,
      method.value,
      n.value,
      view.xmin,
      view.xmax,
      view.ymin,
      view.ymax,
      grid.value,
      animation.speed,
      show.curve,
      show.region,
      show.approx,
      show.samples
    ],
    scheduleSave
  )

  applySaved(readSaved())

  onBeforeUnmount(unmount)

  return {
    // 状态
    boardEl,
    board,
    expr,
    params,
    lower,
    upper,
    method,
    n,
    view,
    show,
    grid,
    compileState,
    animation,
    perf,
    analysis,
    approx,
    errorSeries,
    errorBusy,
    activePresetId,
    currentPreset,
    // 派生
    hasReference,
    status,
    exact,
    approxError,
    methodValues,
    // 操作
    mount,
    unmount,
    setExpr,
    setN,
    setMethod,
    setLower,
    setUpper,
    swapLimits,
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
