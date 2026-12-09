/**
 * ============================================================
 * 函数极限 · 实验控制器
 * ------------------------------------------------------------
 * 约定：
 *  1. 解析结论（status / value / left / right）与数值观察分开存，互不覆盖。
 *  2. ε-δ 一侧：解析 δ 与「有限采样找反例」是两条独立路径。
 *  3. 逼近动画只改「逼近距离 h」这一个量，其余读数全部由它重新求值。
 * ============================================================
 */

import { computed, reactive, ref, shallowRef } from 'vue'

import {
  approachSamples,
  buildApproachGeometry,
  buildLimitGeometry,
  combineSides,
  createFunctionLimit,
  estimateOneSided,
  findCounterexamples,
  functionLimitById,
  functionLimitPresets
} from '../../core/functionLimit.js'

export const STORAGE_KEY = 'calculus-lab:function-limit:v1'

export const META = {
  title: '函数极限：左右极限与 ε-δ',
  subtitle: '去心邻域里发生的事，与 f(x₀) 的值无关',
  modes: [
    { key: 'approach', label: '左右逼近', hint: '看两侧是否收敛到同一个值' },
    { key: 'epsilon', label: 'ε-δ', hint: '给定 ε 找 δ，检查有没有反例' }
  ]
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

/* ================================================================== */
/* 纯函数分析（测试与控制器共用）                                      */
/* ================================================================== */

/**
 * 分析一条预设：解析结论 + 数值估计 + 两者是否一致。
 * 数值一侧只调用 f，不读预设里的 value / left / right。
 */
export function analyzeLimit(id, opts = {}) {
  const p = functionLimitById(id)
  if (!p) return null
  const hStart = opts.hStart ?? 0.5
  const ls = approachSamples(p.f, p.x0, 'left', { hStart })
  const rs = approachSamples(p.f, p.x0, 'right', { hStart })
  const leftEst = estimateOneSided(ls, opts)
  const rightEst = estimateOneSided(rs, opts)
  const both = combineSides(leftEst, rightEst)

  // 数值估计与解析结论的一致性（只在解析给出有限值时才比）
  const near = (a, b, tol = 5e-3) =>
    Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b))
  const agree = {
    left: Number.isFinite(p.left) && Number.isFinite(leftEst.value) ? near(leftEst.value, p.left) : null,
    right: Number.isFinite(p.right) && Number.isFinite(rightEst.value) ? near(rightEst.value, p.right) : null,
    value: Number.isFinite(p.value) && Number.isFinite(both.value) ? near(both.value, p.value) : null,
    // 定义域端点（只有单侧）在解析侧写成 finite，在数值侧写成 one-sided ——
    // 这两者说的是同一件事，不能算不一致。
    status:
      both.status === p.status ||
      (p.status === 'finite' && (both.status === 'finite' || both.status === 'one-sided'))
  }
  return {
    id: p.id,
    preset: p,
    analytic: {
      status: p.status,
      value: p.value,
      left: p.left,
      right: p.right,
      at: p.at,
      definedAtX0: isNumLocal(p.at)
    },
    numeric: { left: leftEst, right: rightEst, both },
    agree
  }
}

const isNumLocal = (v) => typeof v === 'number' && Number.isFinite(v)

/* ================================================================== */
/* 控制器                                                            */
/* ================================================================== */

export function useFunctionLimit() {
  const presetId = ref(functionLimitPresets[0].id)
  const preset = computed(() => functionLimitById(presetId.value) ?? functionLimitPresets[0])

  const mode = ref('approach')

  /* ---------------------------------------------------------- 视窗 */

  const xRadius = ref(1)
  const view = computed(() => [preset.value.x0 - xRadius.value, preset.value.x0 + xRadius.value])

  /* ---------------------------------------------------------- 逼近 */

  const leftH = ref(0.4)
  const rightH = ref(0.4)
  const animating = ref(false)
  let animTimer = null

  const numericLeft = computed(() =>
    estimateOneSided(approachSamples(preset.value.f, preset.value.x0, 'left', { hStart: Math.max(leftH.value, 1e-12) }))
  )
  const numericRight = computed(() =>
    estimateOneSided(approachSamples(preset.value.f, preset.value.x0, 'right', { hStart: Math.max(rightH.value, 1e-12) }))
  )
  const numericBoth = computed(() => combineSides(numericLeft.value, numericRight.value))

  function startApproach() {
    stopApproach()
    animating.value = true
    leftH.value = xRadius.value * 0.8
    rightH.value = xRadius.value * 0.8
    const tick = () => {
      if (!animating.value) return
      leftH.value *= 0.9
      rightH.value *= 0.9
      if (leftH.value < xRadius.value * 1e-7) {
        animating.value = false
        return
      }
      animTimer = setTimeout(tick, 60)
    }
    tick()
  }

  function stopApproach() {
    animating.value = false
    if (animTimer) clearTimeout(animTimer)
    animTimer = null
  }

  function resetApproach() {
    stopApproach()
    leftH.value = xRadius.value * 0.4
    rightH.value = xRadius.value * 0.4
  }

  /* ---------------------------------------------------------- ε-δ */

  const eps = ref(0.2)
  const delta = ref(0.2)
  const autoDelta = ref(true)

  const analyticDelta = computed(() => preset.value.deltaFor(eps.value))

  /** 自动模式：δ 跟随解析值（没有解析值时给一个保守候选） */
  const effectiveDelta = computed(() => {
    if (!autoDelta.value) return delta.value
    const a = analyticDelta.value
    if (a.ok) return a.delta
    return delta.value
  })

  /** L：解析极限值；解析给不出时退回数值估计 */
  const refL = computed(() => {
    const p = preset.value
    if (isNumLocal(p.value)) return p.value
    if (Number.isFinite(numericBoth.value.value)) return numericBoth.value.value
    return null
  })

  const counter = computed(() => {
    const L = refL.value
    const d = effectiveDelta.value
    if (!isNumLocal(L) || !(d > 0)) return null
    return findCounterexamples(preset.value.f, preset.value.x0, d, eps.value, L)
  })

  function setDeltaAuto() {
    autoDelta.value = true
  }
  function setDelta(v) {
    const next = Number(v)
    if (!Number.isFinite(next) || next <= 0) return
    autoDelta.value = false
    delta.value = next
  }

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 360 })
  const geometry = shallowRef(null)

  function rebuild() {
    geometry.value = buildLimitGeometry({
      f: preset.value.f,
      x0: preset.value.x0,
      view: view.value,
      eps: eps.value,
      delta: mode.value === 'epsilon' ? effectiveDelta.value : null,
      L: refL.value,
      box: { width: box.width, height: box.height }
    })
  }

  const approach = computed(() => {
    const g = geometry.value
    if (!g) return { left: [], right: [] }
    return buildApproachGeometry({
      f: preset.value.f,
      x0: preset.value.x0,
      leftH: leftH.value,
      rightH: rightH.value,
      geo: g,
      count: 9
    })
  })

  function resize(w, h) {
    if (w > 60) box.width = Math.round(w)
    if (h > 60) box.height = Math.round(h)
    rebuild()
  }

  function setPreset(id) {
    if (!functionLimitById(id)) return
    stopApproach()
    presetId.value = id
    resetApproach()
    autoDelta.value = true
    // 让 ε 与视窗随预设调整到合理范围：渐近线类需要更小的 ε
    rebuild()
  }

  function setRadius(v) {
    const next = Number(v)
    if (!Number.isFinite(next) || next <= 0) return
    xRadius.value = clamp(next, 1e-4, 10)
    leftH.value = Math.min(leftH.value, xRadius.value)
    rightH.value = Math.min(rightH.value, xRadius.value)
    rebuild()
  }

  function setEps(v) {
    const next = Number(v)
    if (!Number.isFinite(next) || next <= 0) return
    eps.value = next
    rebuild()
  }

  function setMode(m) {
    mode.value = m
    rebuild()
  }

  /* ---------------------------------------------------------- 持久化 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, presetId: presetId.value, mode: mode.value, eps: eps.value, radius: xRadius.value })
      )
    } catch {
      /* 忽略 */
    }
  }

  function restore() {
    if (!canStore()) return false
    let saved = null
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return false
      saved = JSON.parse(raw)
    } catch {
      return false
    }
    if (!saved || saved.v !== 1) return false
    suppress = true
    if (functionLimitById(saved.presetId)) presetId.value = saved.presetId
    if (saved.mode === 'approach' || saved.mode === 'epsilon') mode.value = saved.mode
    if (Number(saved.eps) > 0) eps.value = Number(saved.eps)
    if (Number(saved.radius) > 0) xRadius.value = clamp(Number(saved.radius), 1e-4, 10)
    resetApproach()
    rebuild()
    suppress = false
    return true
  }

  function reset() {
    suppress = true
    presetId.value = functionLimitPresets[0].id
    mode.value = 'approach'
    eps.value = 0.2
    xRadius.value = 1
    autoDelta.value = true
    resetApproach()
    suppress = false
    rebuild()
  }

  rebuild()

  return {
    META,
    presets: functionLimitPresets,
    presetId,
    preset,
    mode,
    setMode,
    view,
    xRadius,
    setRadius,
    leftH,
    rightH,
    animating,
    startApproach,
    stopApproach,
    resetApproach,
    numericLeft,
    numericRight,
    numericBoth,
    eps,
    setEps,
    delta,
    autoDelta,
    effectiveDelta,
    analyticDelta,
    refL,
    counter,
    setDelta,
    setDeltaAuto,
    geometry,
    approach,
    box,
    resize,
    rebuild,
    setPreset,
    persist,
    restore,
    reset
  }
}
