/**
 * 欧拉法与数值解精度 · 控制器（与方向场共用 core/ode.js 与 OdePlot.vue）
 */
import { computed, reactive, ref } from 'vue'

import { compareWithExact, eulerSolve, eulerStability, fmt, linearizeLogistic, slopeField } from '../../core/ode.js'
import { makeScale, padRange, ticksOf, toPolylines } from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:euler-method:v1'

export const META = {
  title: '欧拉法与数值解精度',
  subtitle: '步长决定精度，也决定数值解会不会崩'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useEulerMethod() {
  const presetId = ref('growth')
  const preset = computed(() => presetById(presetId.value))

  /** 步长（滑块：对数刻度由 UI 处理，这里存真实值） */
  const h = ref(0.25)
  const showField = ref(false)

  /** 数值解 */
  const numeric = computed(() =>
    eulerSolve(preset.value.field, {
      x0: preset.value.x0,
      y0: preset.value.y0,
      xEnd: preset.value.xEnd,
      h: h.value,
      maxSteps: 20000
    })
  )

  /** 解析解曲线 */
  const exactCurve = computed(() => {
    const p = preset.value
    const v = p.view
    const xs = []
    const ys = []
    const count = 401
    for (let i = 0; i < count; i += 1) {
      const x = v.xmin + ((v.xmax - v.xmin) * i) / (count - 1)
      xs.push(x)
      let y = null
      try {
        const r = p.exact(x)
        y = Number.isFinite(r) ? r : null
      } catch {
        y = null
      }
      ys.push(y)
    }
    return { xs, ys }
  })

  /** 与解析解的误差（跳过定义域外的点） */
  const error = computed(() => compareWithExact(numeric.value.points, preset.value.exact))

  /** 终端值对照：数值解末点 vs 解析解在同一点的取值 */
  const terminal = computed(() => {
    const pts = numeric.value.points
    if (!pts.length) return null
    const last = pts[pts.length - 1]
    let ex = null
    try {
      const v = preset.value.exact(last.x)
      ex = Number.isFinite(v) ? v : null
    } catch {
      ex = null
    }
    return { x: last.x, y: last.y, exact: ex, err: ex === null ? null : Math.abs(last.y - ex) }
  })

  /**
   * 稳定性：**只对衰减方程与线性化后的 Logistic 有意义**。
   *  - decay：直接套 y′ = −λy 的判据；
   *  - linearized：先在平衡点处线性化得到 λ，再用同一判据；
   *  - growth（y′ = y）：没有这个限制，返回 notApplicable。
   */
  const stability = computed(() => {
    const p = preset.value
    if (p.stabilityMode === 'growth') {
      return {
        applies: false,
        z: null,
        factor: null,
        absR: null,
        stable: null,
        region: 'not-applicable',
        note: 'y′ = y 是增长方程，放大因子 1 + h > 1 与真解同向增长，不存在「稳定域」问题。'
      }
    }
    if (p.stabilityMode === 'linearized') {
      const { r, K, yStar } = p.linearize
      const lin = linearizeLogistic(r, K, yStar)
      // 线性化后 u′ ≈ f′(y*)·u，衰减要求 f′(y*) < 0，λ = |f′(y*)|
      const lambda = Math.abs(lin.slope)
      const res = eulerStability(lambda, h.value)
      return {
        ...res,
        applies: true,
        linearized: true,
        lambda,
        lin,
        note: `${lin.note} 取 λ = |f′(y*)| = ${fmt(lambda, 3)}；${res.note}`
      }
    }
    const lambda = p.stableLambda
    return { ...eulerStability(lambda, h.value), applies: true, lambda }
  })

  /** 步长减半后误差缩小几倍（一阶方法应接近 2） */
  const halving = computed(() => {
    const p = preset.value
    const solve = (hh) => {
      const r = eulerSolve(p.field, { x0: p.x0, y0: p.y0, xEnd: p.xEnd, h: hh, maxSteps: 20000 })
      const e = compareWithExact(r.points, p.exact)
      return e.maxAbs
    }
    const e1 = solve(h.value)
    const e2 = solve(h.value / 2)
    if (e1 === null || e2 === null) return null
    if (e1 < 1e-14) return { ratio: null, note: '误差已到浮点精度' }
    return { ratio: e1 / e2, note: '' }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 380 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 14
    const padB = 30
    const v = preset.value.view
    const yr = padRange(v.ymin, v.ymax, 0.04)
    const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
    const sy = makeScale(yr.min, yr.max, H - padB, padT)
    const pts = numeric.value.points
    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: v.xmin, max: v.xmax, a: sx },
      y: { min: yr.min, max: yr.max, a: sy },
      exact: toPolylines(exactCurve.value.xs, exactCurve.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      numeric: toPolylines(
        pts.map((p) => p.x),
        pts.map((p) => p.y),
        sx,
        sy,
        yr.min,
        yr.max
      )[0] ?? '',
      nodes: pts.map((p) => ({ px: sx.to(p.x), py: sy.to(p.y) })),
      ticks: {
        x: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) })),
        y: ticksOf(yr.min, yr.max, 6).map((t) => ({ v: t, py: sy.to(t) }))
      }
    }
  }

  function resize(w, hh) {
    if (w > 160) box.width = Math.round(w)
    if (hh > 140) box.height = Math.round(hh)
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    h.value = p.h0
  }
  function setH(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n) || !(n > 0)) return
    h.value = Math.min(p.hRange.hi, Math.max(p.hRange.lo, n))
  }
  function toggleField() {
    showField.value = !showField.value
  }

  const fieldPoints = computed(() => {
    if (!showField.value) return []
    const v = preset.value.view
    return slopeField(preset.value.field, { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax, nx: 21, ny: 13 }).points
  })

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, h: h.value }))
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
    if (presets.some((p) => p.id === saved.presetId)) presetId.value = saved.presetId
    if (Number.isFinite(Number(saved.h)) && Number(saved.h) > 0) h.value = Number(saved.h)
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'growth'
    h.value = 0.25
    showField.value = false
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    h,
    setH,
    showField,
    toggleField,
    fieldPoints,
    numeric,
    exactCurve,
    error,
    terminal,
    stability,
    halving,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
