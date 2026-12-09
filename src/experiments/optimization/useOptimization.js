/**
 * ============================================================
 * 最优化建模 · 实验控制器
 * ------------------------------------------------------------
 * 两种模式：
 *  A. 数学极值探究（mode = 'math'）—— 给定 f，观察 f′ / f″ / 驻点 / 极值
 *  B. 实际最优化建模（mode = 'model'）—— 给定案例，列目标函数与约束，找最优解
 *
 * 几个关键约定：
 *  1. **解析解与数值优化是两条独立路径**。解析解来自 cases.js 的手推公式，
 *     数值解来自 globalSearch（密集采样 + 三分搜索），两者只在最后对照。
 *  2. 所有临界点都只是**数值候选点**。面板会如实说明「不能宣称找到了全部极值」。
 *  3. 参数变化即重算；不做「把上一次的最优解当缓存」这种事。
 * ============================================================
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  classifyCriticalPoint,
  compareCandidates,
  createFeasible,
  findCriticalPoints,
  globalSearch,
  goldenSection,
  ternarySearch,
  verifyOptimum
} from '../../core/optimization.js'

import { defaultCaseParams, caseById, cases } from './cases.js'
import { mathPresetById, mathPresets } from './mathPresets.js'

export const STORAGE_KEY = 'calculus-lab:optimization:v1'

export const META = {
  title: '最优化建模：从实际问题到最优解',
  subtitle: '先写目标函数，再用导数找候选，最后比较候选',
  modes: [
    { key: 'model', label: '实际最优化建模', hint: '把现实翻成函数' },
    { key: 'math', label: '数学极值探究', hint: '把判别法用透' }
  ],
  sampleCount: 420,
  speedOptions: [0.25, 0.5, 1, 2],
  defaultSpeed: 1
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useOptimization() {
  /* ---------------------------------------------------------- 模式 */

  const mode = ref('model')

  /* ---------------------------------------------------------- 建模案例 */

  const caseId = ref(cases[0].id)
  const currentCase = computed(() => caseById(caseId.value) ?? cases[0])
  const params = reactive({ ...defaultCaseParams(cases[0]) })
  /** 案例里「带盖 / 无盖」这类开关参数 */
  const isLidded = computed(() => Number(params.lid ?? 1) >= 0.5)

  /* ---------------------------------------------------------- 极值预设 */

  const mathId = ref(mathPresets[0].id)
  const currentMath = computed(() => mathPresetById(mathId.value) ?? mathPresets[0])

  /* ---------------------------------------------------------- 视图与游标 */

  const view = reactive({ xmin: -3, xmax: 3 })
  const cursorX = ref(0)
  const playing = ref(false)
  const speed = ref(META.defaultSpeed)

  const show = reactive({
    feasible: true,
    candidates: true,
    derivative: false,
    tangent: true,
    labels: true
  })

  function toggleShow(key) {
    if (key in show) show[key] = !show[key]
  }

  /* ---------------------------------------------------------- 统一的「当前问题」抽象 */

  /**
   * 不管哪种模式，都归约成同一个结构：
   *  { f, df, xmin, xmax, scale, sense, feasible, analytic, meta }
   */
  const problem = computed(() => {
    if (mode.value === 'math') {
      const p = currentMath.value
      return {
        mode: 'math',
        presetId: p.id,
        name: p.name,
        f: p.f,
        df: p.analyticDf,
        sense: p.sense,
        feasible: createFeasible({ segments: [[p.domain[0], p.domain[1]]] }),
        analytic: null,
        scaleLabel: '',
        variable: 'x',
        unit: '',
        valueUnit: ''
      }
    }
    const c = currentCase.value
    const p = { ...params }
    const f = (x) => c.f(x, p)
    return {
      mode: 'model',
      caseId: c.id,
      name: c.name,
      f,
      df: (x) => {
        const d = c.df
        if (typeof d !== 'function') return NaN
        const v = d(x, p)
        return Number.isFinite(v) ? v : NaN
      },
      sense: c.sense,
      feasible: createFeasible({ segments: c.domainOf(p), excluded: c.excludedOf?.() ?? [] }),
      analytic: c.analyticOf(p),
      scaleLabel: c.symbol,
      variable: c.varSymbol,
      unit: c.varUnit,
      valueUnit: c.unit,
      caseDef: c,
      params: p
    }
  })

  /* ---------------------------------------------------------- 临界点与候选 */

  /** 数值临界点（每次参数变化都重算；结果本身是缓存的） */
  const critical = computed(() => {
    const pr = problem.value
    const segs = pr.feasible.segments
    if (!segs.length) return { points: [], reliable: false, note: '可行域为空。', sampled: 0 }
    const out = []
    const notes = []
    let reliable = true
    for (const [a, b] of segs) {
      const r = findCriticalPoints(pr.f, a, b, { count: 600 })
      out.push(...r.points)
      if (!r.reliable) reliable = false
      if (r.note) notes.push(r.note)
    }
    out.sort((p, q) => p.x - q.x)
    return { points: out, reliable, note: notes[0] ?? '', sampled: segs.length * 600 }
  })

  /** 每个临界点的分类（极小 / 极大 / 不是极值 / 无法判定） */
  const classified = computed(() => {
    const pr = problem.value
    const span = pr.feasible.segments.length
      ? pr.feasible.segments[pr.feasible.segments.length - 1][1] - pr.feasible.segments[0][0]
      : 2
    return critical.value.points.map((pt) => {
      const cls = classifyCriticalPoint(pr.f, pt.x, { span })
      // 注意：classifyCriticalPoint 返回的 kind 是「极小 / 极大 / 不是极值」，
      // 而临界点自己的 kind 是「驻点 / 不可导点」。两者含义不同，不能互相覆盖，
      // 否则 |x| 在 0 处会被误标成驻点。这里把可导性单独存进 derivKind。
      return {
        ...pt,
        derivKind: pt.kind,
        ...cls,
        kind: cls.kind
      }
    })
  })

  /** 候选最优（内点临界点 + 端点，逐个比较） */
  const comparison = computed(() => {
    const pr = problem.value
    if (pr.feasible.empty) {
      return { candidates: [], best: null, note: '可行域为空，没有候选点。' }
    }
    return compareCandidates(pr.f, pr.feasible, classified.value, pr.sense)
  })

  /** 独立数值优化（密集采样 + 三分搜索，与解析解完全无关） */
  const numericOptimum = computed(() => {
    const pr = problem.value
    if (pr.feasible.empty) return { ok: false, best: null, local: [], note: '可行域为空。' }
    return globalSearch(pr.f, pr.feasible, { sense: pr.sense, count: 600 })
  })

  /** 解析解 vs 数值优化的对照 */
  const verification = computed(() => {
    const pr = problem.value
    if (!pr.analytic) return null
    return verifyOptimum(
      { x: pr.analytic.x, y: pr.analytic.y },
      numericOptimum.value.best,
      { f: pr.f }
    )
  })

  /* ---------------------------------------------------------- 交叉验证：黄金分割 */

  /**
   * 在「已知最优解附近」用黄金分割再算一次 —— 这是第三种独立方法。
   * 它假设区间内单峰，所以区间取可行域中真正包含最优解的那一段，
   * 并在结果里如实说明这个前提。
   */
  const goldenCheck = computed(() => {
    const pr = problem.value
    const best = comparison.value.best
    if (!best) return null
    const seg = pr.feasible.segmentAt(best.x)
    if (!seg) return null
    const sense = pr.sense === 'min' ? 'min' : 'max'
    const g = sense === 'min'
      ? goldenSection(pr.f, seg[0], seg[1], { tol: 1e-12 })
      : (() => {
          // 求极大：对 −f 做黄金分割
          const neg = (x) => -pr.f(x)
          const r = goldenSection(neg, seg[0], seg[1], { tol: 1e-12 })
          return r.ok ? { ...r, x: r.x, y: pr.f(r.x) } : r
        })()
    const t = ternarySearch(pr.f, seg[0], seg[1], { sense, tol: 1e-12 })
    return {
      golden: g.ok ? { x: g.x, y: pr.f(g.x), iterations: g.iterations } : null,
      ternary: t.ok ? { x: t.x, y: t.y, iterations: t.iterations } : null,
      note: '黄金分割与三分搜索都要求区间内单峰；如果函数多峰，它们只能找到所在的某一个峰。'
    }
  })

  /* ---------------------------------------------------------- 当前游标读数 */

  const current = computed(() => {
    const pr = problem.value
    const x = clamp(cursorX.value, view.xmin, view.xmax)
    const y = pr.f(x)
    const d = pr.df(x)
    return {
      x,
      y: Number.isFinite(y) ? y : null,
      d: Number.isFinite(d) ? d : null,
      inFeasible: pr.feasible.contains(x)
    }
  })

  /** 与最优值的差距（相对） */
  const gap = computed(() => {
    const best = comparison.value.best
    const cur = current.value
    if (!best || !Number.isFinite(best.y) || !Number.isFinite(cur.y)) return null
    const denom = Math.abs(best.y) > 1e-12 ? Math.abs(best.y) : 1
    return {
      absolute: Math.abs(cur.y - best.y),
      relative: Math.abs(cur.y - best.y) / denom,
      isBest: Math.abs(cur.y - best.y) <= 1e-9 * Math.max(1, Math.abs(best.y))
    }
  })

  /* ---------------------------------------------------------- 参数与预设 */

  function setParam(key, value) {
    const next = Number(value)
    if (!Number.isFinite(next)) return
    const schema = currentCase.value.paramSchema ?? []
    const item = schema.find((s) => s.key === key)
    params[key] = item ? clamp(next, item.min, item.max) : next
    syncViewToProblem()
    scheduleSave()
  }

  function resetParams() {
    const c = currentCase.value
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultCaseParams(c))
    resetCursor()
    syncViewToProblem()
    scheduleSave()
  }

  function applyCase(id) {
    const c = caseById(id)
    if (!c) return
    caseId.value = c.id
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultCaseParams(c))
    syncViewToProblem()
    resetCursor()
    scheduleSave()
  }

  function applyMathPreset(id) {
    const p = mathPresetById(id)
    if (!p) return
    mathId.value = p.id
    syncViewToProblem()
    resetCursor()
    scheduleSave()
  }

  function setMode(next) {
    if (next !== 'model' && next !== 'math') return
    mode.value = next
    syncViewToProblem()
    resetCursor()
    scheduleSave()
  }

  /* ---------------------------------------------------------- 视图 */

  function syncViewToProblem() {
    const pr = problem.value
    const segs = pr.feasible.segments
    if (!segs.length) return
    let lo = segs[0][0]
    let hi = segs[segs.length - 1][1]
    // 数学模式多留一点余量，让端点与极值同时可见
    const pad = (hi - lo) * (mode.value === 'math' ? 0.35 : 0.12)
    if (mode.value === 'math') {
      lo -= pad
      hi += pad
    } else {
      lo = Math.max(0, lo - pad)
      hi += pad
    }
    view.xmin = lo
    view.xmax = hi
  }

  function zoomX(factor, center = null) {
    const c = Number.isFinite(center) ? center : (view.xmin + view.xmax) / 2
    const half = ((view.xmax - view.xmin) / 2) * factor
    view.xmin = c - half
    view.xmax = c + half
  }

  function panX(dx) {
    view.xmin += dx
    view.xmax += dx
  }

  function resetView() {
    syncViewToProblem()
  }

  function setCursor(x) {
    const v = Number(x)
    if (!Number.isFinite(v)) return
    cursorX.value = v
  }

  function resetCursor() {
    const pr = problem.value
    const best = comparison.value.best
    if (best && Number.isFinite(best.x)) cursorX.value = best.x
    else if (pr.feasible.segments.length) cursorX.value = pr.feasible.segments[0][0]
  }

  /** 跳到最优解 */
  function goToBest() {
    const best = comparison.value.best
    if (best && Number.isFinite(best.x)) cursorX.value = best.x
  }

  /** 跳到下一个候选点 */
  function nextCandidate(dir = 1) {
    const pts = comparison.value.candidates
    if (!pts.length) return
    const xs = pts.map((p) => p.x).sort((a, b) => a - b)
    const cur = cursorX.value
    if (dir > 0) {
      const next = xs.find((x) => x > cur + 1e-9)
      cursorX.value = next ?? xs[0]
    } else {
      const prev = [...xs].reverse().find((x) => x < cur - 1e-9)
      cursorX.value = prev ?? xs[xs.length - 1]
    }
  }

  /* ---------------------------------------------------------- 播放（沿可行域扫描） */

  let raf = 0
  let lastTs = 0

  function tick(ts) {
    if (!playing.value) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.2, (ts - lastTs) / 1000)
    lastTs = ts
    const span = view.xmax - view.xmin
    const step = (dt * speed.value * span) / 6
    let next = cursorX.value + step
    if (next > view.xmax) next = view.xmin
    cursorX.value = next
    raf = requestAnimationFrame(tick)
  }

  function play() {
    if (playing.value) return
    playing.value = true
    lastTs = 0
    if (typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(tick)
  }

  function pause() {
    playing.value = false
    if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf)
    raf = 0
    lastTs = 0
  }

  function togglePlay() {
    if (playing.value) pause()
    else play()
  }

  function stepOnce(dir = 1) {
    pause()
    const span = view.xmax - view.xmin
    cursorX.value = clamp(cursorX.value + (dir * span) / 200, view.xmin, view.xmax)
  }

  /** 动画「走到最优解」：把游标从当前位置平滑移到最优点 */
  function animateToBest() {
    const best = comparison.value.best
    if (!best || !Number.isFinite(best.x)) return
    pause()
    const from = cursorX.value
    const to = best.x
    const dur = 700
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur)
      // easeOutCubic
      const e = 1 - Math.pow(1 - k, 3)
      cursorX.value = from + (to - from) * e
      if (k < 1 && typeof requestAnimationFrame !== 'undefined') {
        raf = requestAnimationFrame(step)
      }
    }
    if (typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(step)
  }

  /* ---------------------------------------------------------- 退化判断 */

  const degeneracy = computed(() => {
    const pr = problem.value
    if (pr.feasible.empty) return { degenerate: true, reason: '可行域为空：当前参数下没有合法的选择。' }
    if (pr.feasible.measure <= 1e-12) return { degenerate: true, reason: '可行域退化成一个点。' }
    if (mode.value === 'model') {
      const r = currentCase.value.degenerateOf?.(pr.params)
      if (r) return { degenerate: true, reason: r }
    }
    return { degenerate: false, reason: '' }
  })

  /* ---------------------------------------------------------- 实验记录 */

  const records = ref([])

  function addRecord() {
    const pr = problem.value
    const best = comparison.value.best
    records.value = [
      ...records.value,
      {
        mode: mode.value,
        name: pr.name,
        x: current.value.x,
        y: current.value.y,
        d: current.value.d,
        bestX: best?.x ?? null,
        bestY: best?.y ?? null,
        gap: gap.value?.relative ?? null,
        params: pr.params ? { ...pr.params } : {},
        presetId: pr.mode === 'math' ? pr.presetId : pr.caseId
      }
    ]
  }

  function clearRecords() {
    records.value = []
  }

  function removeRecord(i) {
    records.value = records.value.filter((_, k) => k !== i)
  }

  /* ---------------------------------------------------------- 持久化 */

  let saveTimer = 0
  let suppressSave = false

  function snapshot() {
    return {
      v: 1,
      mode: mode.value,
      caseId: caseId.value,
      mathId: mathId.value,
      params: { ...params },
      cursorX: cursorX.value,
      speed: speed.value,
      show: { ...show },
      view: { xmin: view.xmin, xmax: view.xmax }
    }
  }

  function scheduleSave() {
    if (suppressSave || !canStore()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* 隐私模式 / 配额满：静默失败 */
      }
    }, 320)
  }

  function restore() {
    if (!canStore()) return false
    let raw = null
    try {
      raw = localStorage.getItem(STORAGE_KEY)
    } catch {
      return false
    }
    if (!raw) return false
    let saved = null
    try {
      saved = JSON.parse(raw)
    } catch {
      return false
    }
    if (!saved || saved.v !== 1) return false

    suppressSave = true
    if (saved.mode === 'math' || saved.mode === 'model') mode.value = saved.mode
    const c = caseById(saved.caseId)
    if (c) {
      caseId.value = c.id
      for (const key of Object.keys(params)) delete params[key]
      Object.assign(params, defaultCaseParams(c))
      for (const item of c.paramSchema ?? []) {
        const val = Number(saved.params?.[item.key])
        if (Number.isFinite(val)) params[item.key] = clamp(val, item.min, item.max)
      }
    }
    const mp = mathPresetById(saved.mathId)
    if (mp) mathId.value = mp.id
    if (Number.isFinite(saved.cursorX)) cursorX.value = saved.cursorX
    if (Number.isFinite(saved.speed) && saved.speed > 0) speed.value = saved.speed
    if (saved.show) for (const k of Object.keys(show)) if (k in saved.show) show[k] = Boolean(saved.show[k])
    if (Number.isFinite(saved.view?.xmin) && Number.isFinite(saved.view?.xmax) && saved.view.xmax > saved.view.xmin) {
      view.xmin = saved.view.xmin
      view.xmax = saved.view.xmax
    } else {
      syncViewToProblem()
    }
    suppressSave = false
    return true
  }

  function clearStorage() {
    if (!canStore()) return
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  watch([cursorX, speed], () => scheduleSave())
  watch(() => ({ ...view }), () => scheduleSave(), { deep: true })

  function dispose() {
    pause()
    clearTimeout(saveTimer)
  }

  onBeforeUnmount(dispose)

  /* ---------------------------------------------------------- 导出 */

  return {
    // 模式与数据源
    META,
    mode,
    setMode,
    cases,
    caseId,
    currentCase,
    applyCase,
    presets: mathPresets,
    mathId,
    currentMath,
    applyMathPreset,
    params,
    isLidded,
    setParam,
    resetParams,
    // 问题与结论
    problem,
    critical,
    classified,
    comparison,
    numericOptimum,
    verification,
    goldenCheck,
    degeneracy,
    // 游标
    cursorX,
    current,
    gap,
    setCursor,
    resetCursor,
    goToBest,
    nextCandidate,
    animateToBest,
    // 播放
    playing,
    play,
    pause,
    togglePlay,
    stepOnce,
    speed,
    // 视图
    view,
    zoomX,
    panX,
    resetView,
    syncViewToProblem,
    // 显示
    show,
    toggleShow,
    // 记录
    records,
    addRecord,
    clearRecords,
    removeRecord,
    // 存档
    restore,
    clearStorage,
    dispose
  }
}

/** 供测试使用的纯函数式入口（不依赖 Vue 响应式） */
export function analyzeCase(id, paramsOverride = {}) {
  const c = caseById(id)
  if (!c) return null
  const p = { ...defaultCaseParams(c), ...paramsOverride }
  const f = (x) => c.f(x, p)
  const feasible = createFeasible({ segments: c.domainOf(p), excluded: c.excludedOf?.() ?? [] })
  const segs = feasible.segments
  if (!segs.length) return { caseDef: c, params: p, feasible, critical: [], comparison: null }
  const pts = []
  for (const [a, b] of segs) pts.push(...findCriticalPoints(f, a, b, { count: 600 }).points)
  const classified = pts.map((pt) => {
    const cls = classifyCriticalPoint(f, pt.x, { span: segs[0][1] - segs[0][0] })
    return { ...pt, derivKind: pt.kind, ...cls, kind: cls.kind }
  })
  const cmp = compareCandidates(f, feasible, classified, c.sense)
  const numeric = globalSearch(f, feasible, { sense: c.sense, count: 600 })
  const analytic = c.analyticOf(p)
  const verify = verifyOptimum(analytic, numeric.best, { f })
  return { caseDef: c, params: p, feasible, critical: classified, comparison: cmp, numeric, analytic, verify }
}

/** 供测试使用的极值预设定性分析 */
export function analyzeMathPreset(id) {
  const p = mathPresetById(id)
  if (!p) return null
  const known = (p.knownCritical ?? []).filter((k) => k.kind === 'singular').map((k) => k.x)
  const cr = findCriticalPoints(p.f, p.domain[0], p.domain[1], { count: 800, known })
  const pts = cr.points.map((pt) => {
    const cls = classifyCriticalPoint(p.f, pt.x, { span: p.domain[1] - p.domain[0] })
    return { ...pt, derivKind: pt.kind, ...cls, kind: cls.kind }
  })
  const feasible = createFeasible({ segments: [[p.domain[0], p.domain[1]]] })
  const cmp = compareCandidates(p.f, feasible, pts, p.sense === 'max' ? 'max' : 'min')
  return { preset: p, critical: pts, comparison: cmp, reliable: cr.reliable, note: cr.note }
}
