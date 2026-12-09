/**
 * ============================================================
 * 数学内核 · 原函数族与换元积分
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM。
 *
 * 两条必须守住的规矩：
 *
 *  1. **不定积分只在自己的定义区间上有意义。** 1/x 的两条支路各带一个常数，
 *     界面不能把它们连成一条曲线，也不能把「原函数族」写成「一条曲线上下平移」
 *     而不说清它属于哪一段定义域。
 *  2. **换元的三个同步项缺一不可**：x → u 的映射、dx = φ′(t)dt 的微分因子、
 *     定积分的上下限。只换被积函数不换微分因子，是换元法最常见也是最致命的错误 ——
 *     它会让结果差一个因子，而且看起来「还挺像对的」。
 * ============================================================
 */

import { adaptiveSimpson } from './integration.js'

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** 数值格式化 */
export function fmt(v, digits = 4) {
  if (v === null || v === undefined) return '—'
  if (typeof v !== 'number' || Number.isNaN(v)) return '无定义'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '−∞'
  const a = Math.abs(v)
  if (a === 0) return '0'
  if (a >= 1e5 || a < 1e-4) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(digits)))
}

/** 安全求值 */
export function probe(fn, x) {
  if (typeof fn !== 'function') return null
  try {
    const v = fn(x)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

/**
 * 由 f 与手推的原函数 F 给出「族」的曲线采样。
 *
 * @param {(x:number)=>number} F 原函数（**不带**常数）
 * @param {{lo:number, hi:number, count?:number}} opts
 * @returns {{xs:number[], ys:Map<number, (number|null)[]>}}
 */
export function familySamples(F, C0, opts = {}) {
  const lo = Number(opts.lo)
  const hi = Number(opts.hi)
  const count = Math.max(9, Math.min(1201, Math.round(opts.count ?? 241)))
  if (!isNum(lo) || !isNum(hi) || !(hi > lo)) return { xs: [], ys: [] }
  const xs = []
  for (let i = 0; i < count; i += 1) xs.push(lo + ((hi - lo) * i) / (count - 1))
  const ys = xs.map((x) => {
    const v = probe(F, x)
    return v === null ? null : v + C0
  })
  return { xs, ys }
}

/**
 * 常数 C 的合理范围：让整族曲线都落在视窗附近。
 * 不用固定 ±10 —— 被积函数的量级差别很大。
 */
export function familyRange(F, lo, hi, opts = {}) {
  const { ys } = familySamples(F, 0, { lo, hi, count: 201 })
  const vals = ys.filter(isNum).sort((a, b) => a - b)
  if (!vals.length) return { min: -2, max: 2, span: 4 }
  const q = (r) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(r * (vals.length - 1))))]
  const min = q(0)
  const max = q(1)
  const span = Math.max(max - min, 1e-9)
  return { min, max, span }
}

/* ================================================================== */
/* 换元积分                                                            */
/* ================================================================== */

/**
 * 计算换元的三个同步项，并对「漏掉 Jacobian」这件事给出量化对照。
 *
 * 记号：原积分 ∫ f(x) dx，取 x = φ(t)，则 dx = φ′(t) dt，
 *       ∫ f(φ(t))·φ′(t) dt。
 *
 * @param {object} spec
 * @param {(x:number)=>number} spec.f      原被积函数
 * @param {(t:number)=>number} spec.phi    x = φ(t)
 * @param {(t:number)=>number} spec.dphi   φ′(t)（微分因子）
 * @param {number} [spec.a]  原下限
 * @param {number} [spec.b]  原上限
 * @param {(t:number)=>number} [spec.tOfX] 反函数 t = φ⁻¹(x)，用于给上限
 * @param {{lo:number, hi:number, count?:number}} spec.range  画图区间（x 或 t）
 */
export function substitutionReport(spec) {
  const { f, phi, dphi, tOfX } = spec
  const hasDefinite = isNum(spec.a) && isNum(spec.b)
  const out = {
    hasDefinite,
    a: spec.a,
    b: spec.b,
    t0: null,
    t1: null,
    steps: [],
    notes: []
  }

  // 1) 上下限：x 的上下限映射到 t 的上下限
  if (hasDefinite && typeof tOfX === 'function') {
    out.t0 = tOfX(spec.a)
    out.t1 = tOfX(spec.b)
    if (!isNum(out.t0) || !isNum(out.t1)) {
      out.notes.push('反函数在原端点处取不到值：这一组换元不覆盖整个区间，定积分不能直接换限。')
      out.t0 = null
      out.t1 = null
    }
  }

  // 2) 三种数值结果，用来暴露「漏掉微分因子」
  const integrandPlain = (x) => probe(f, x) // 原被积函数
  const integrandWithJac = (t) => {
    const x = probe(phi, t)
    const d = probe(dphi, t)
    if (x === null || d === null) return null
    const fv = probe(f, x)
    return fv === null ? null : fv * d
  }
  const integrandNoJac = (t) => {
    const x = probe(phi, t)
    if (x === null) return null
    return probe(f, x)
  }

  if (hasDefinite && isNum(out.t0) && isNum(out.t1)) {
    const rOriginal = adaptiveSimpson(integrandPlain, spec.a, spec.b, {})
    const rSub = adaptiveSimpson(integrandWithJac, out.t0, out.t1, {})
    const rNoJac = adaptiveSimpson(integrandNoJac, out.t0, out.t1, {})
    out.original = { value: rOriginal.value, ok: rOriginal.ok }
    out.substituted = { value: rSub.value, ok: rSub.ok }
    out.missingJacobian = { value: rNoJac.value, ok: rNoJac.ok }
    // 两条路径（原积分 / 换元后积分）必须一致；漏掉微分因子的那个会明显不同
    out.agree = isNum(out.original.value) && isNum(out.substituted.value)
      ? Math.abs(out.original.value - out.substituted.value) <=
        1e-8 * Math.max(1, Math.abs(out.original.value))
      : null
    out.jacobianMatters = isNum(out.original.value) && isNum(out.missingJacobian.value)
      ? Math.abs(out.missingJacobian.value - out.original.value) > 1e-6 * Math.max(1, Math.abs(out.original.value))
      : null
  }

  // 3) 对应关系：x ↔ t 的采样点，供双图联动
  const rng = spec.range ?? { lo: spec.t0 ?? 0, hi: spec.t1 ?? 1 }
  const n = Math.max(9, Math.min(801, Math.round(rng.count ?? 121)))
  const ts = []
  for (let i = 0; i < n; i += 1) ts.push(rng.lo + ((rng.hi - rng.lo) * i) / (n - 1))
  out.pairs = ts.map((t) => {
    const x = probe(phi, t)
    return {
      t,
      x,
      dxdt: probe(dphi, t),
      // 换元后的被积函数 f(φ(t))·φ′(t)
      g: x === null ? null : (() => {
        const fv = probe(f, x)
        const d = probe(dphi, t)
        return fv === null || d === null ? null : fv * d
      })(),
      fAtX: x === null ? null : probe(f, x)
    }
  })
  return out
}

/**
 * 换元的合法性检查（只覆盖教学预设里出现的几类）：
 *  - φ 在区间上单调（否则 x ↔ t 不唯一，换元不可逆）；
 *  - φ′ 在区间上不为 0（否则 dx = φ′dt 把区间压扁）；
 *  - φ 的取值落在 f 的定义域内。
 */
export function checkSubstitution(spec) {
  const rng = spec.range ?? { lo: 0, hi: 1 }
  const n = 401
  const reasons = []
  const ts = []
  for (let i = 0; i < n; i += 1) ts.push(rng.lo + ((rng.hi - rng.lo) * i) / (n - 1))
  const xs = ts.map((t) => probe(spec.phi, t))
  const ds = ts.map((t) => probe(spec.dphi, t))
  if (xs.some((v) => v === null)) reasons.push('φ(t) 在区间上有取不到值的点')
  if (ds.some((v) => v === null)) reasons.push("φ′(t) 在区间上有取不到值的点（换元会压扁区间）")
  /**
   * φ′ 的零点只作为**提示**，不作为「不可逆」的证明。
   *
   * 反例：φ(t) = t³ 在 [−1, 1] 上 φ′(0) = 0，但它**严格单调、处处可逆**
   * （反函数 t = ∛x）。所以「内部 φ′ = 0 ⇒ 不可逆」是错的结论。
   *
   * 真正能下结论的是**单调性**：φ 单调时换元合法，与 φ′ 是否为 0 无关。
   * 这里把 φ′ 的零点单独报成 `jacobianVanishes`（提示），
   * 合法性判定只看 monotone / 定义域。
   */
  const dAbs = ds.filter((v) => v !== null).map(Math.abs).sort((a, b) => a - b)
  const dScale = dAbs.length ? dAbs[dAbs.length - 1] : 0
  const dTol = Math.max(dScale * 1e-9, Number.EPSILON)
  const jacVanishes = ds.some((v) => v !== null && Math.abs(v) <= dTol)
  // 单调性：相邻差分同号
  const diffs = []
  for (let i = 1; i < xs.length; i += 1) if (xs[i] !== null && xs[i - 1] !== null) diffs.push(xs[i] - xs[i - 1])
  if (diffs.some((d) => d > 0) && diffs.some((d) => d < 0)) reasons.push('φ 在区间上不单调：x 与 t 不是一一对应')
  const badDomain = xs.filter((x) => x !== null && probe(spec.f, x) === null)
  if (badDomain.length) reasons.push('换元后的点落到了 f 的定义域之外')
  return {
    ok: reasons.length === 0,
    reasons,
    monotone: !(diffs.some((d) => d > 0) && diffs.some((d) => d < 0)),
    /** 提示而已：φ′ 在区间上出现过 0（不构成失败理由，见上方注释） */
    jacobianVanishes: jacVanishes,
    // 兼容旧字段名；语义已改为「出现过 0」，不再等于「不可逆」
    jacobianZero: jacVanishes,
    domainOk: badDomain.length === 0,
    note: jacVanishes
      ? 'φ′ 在区间上出现过 0。这**不**意味着不可逆：t³ 的导数是 0 却仍严格单调。判定只能靠单调性。'
      : ''
  }
}

/* ================================================================== */
/* 旋转体与弧长                                                        */
/* ================================================================== */

/**
 * 圆盘法：V = π ∫ [f(x)]² dx。
 *
 * 截面积用 πf² 而不是 (πf)²，且**处处非负**（f² ≥ 0）。
 * f(x) 无定义的点直接跳过 —— 由 adaptiveSimpson 报 invalidAt，不在这里补 0。
 */
export function diskVolume(f, a, b, opts = {}) {
  const g = (x) => {
    const v = probe(f, x)
    return v === null ? null : v * v
  }
  const r = adaptiveSimpson(g, a, b, opts)
  return { ...r, volume: r.ok ? Math.PI * r.value : null }
}

/**
 * 圆环法：V = π ∫ [R(x)² − r(x)²] dx。
 *
 * 内外半径顺序必须由调用方保证（R ≥ r）；这里再做一次检查，
 * 若某点 R < r，返回 `swapped: true` 并给出提示 —— 但**不擅自交换**，
 * 因为交换会掩盖模型本身写错的事实。
 */
export function washerVolume(Rfn, rfn, a, b, opts = {}) {
  /**
   * 内外半径必须**处处**满足 R ≥ r ≥ 0。
   *
   * 早期版本只是在被积函数里记一个 swapped 标志，照旧返回 ok:true 与一个可能为负的体积 ——
   * 那等于「算出了一个错误的数，还宣称它有效」。现在：
   *  - 任一点半径为负 / 取不到值 / 内外颠倒，整次计算就**失败**（ok:false，volume:null）；
   *  - 同时把违规的采样点记下来，供界面标注；
   *  - 绝不擅自交换内外半径 —— 那会掩盖模型本身写错的事实。
   */
  const bad = []
  const tol = Math.max(1e-12, Math.abs(Number(opts.eps ?? 1e-12)))
  const g = (x) => {
    const R = probe(Rfn, x)
    const r = probe(rfn, x)
    if (R === null || r === null) {
      bad.push({ x, reason: 'undefined' })
      return null
    }
    if (!(R >= 0) || !(r >= 0)) {
      bad.push({ x, reason: 'negative', R, r })
      return null
    }
    if (R < r - tol) {
      bad.push({ x, reason: 'swapped', R, r })
      return null
    }
    return R * R - r * r
  }
  const res = adaptiveSimpson(g, a, b, opts)
  const invalid = bad.length > 0 || !res.ok || !Number.isFinite(res.value) || res.value < 0
  const first = bad[0] ?? null
  return {
    ...res,
    ok: res.ok && !invalid,
    status: invalid ? 'invalid-constraint' : res.status,
    volume: res.ok && !invalid ? Math.PI * res.value : null,
    invalidConstraint: invalid,
    violations: bad.slice(0, 8),
    violationCount: bad.length,
    swapped: first?.reason === 'swapped',
    negativeRadius: bad.some((b2) => b2.reason === 'negative'),
    note: invalid
      ? first?.reason === 'swapped'
        ? '区间上有 R(x) < r(x)：模型写反了，这不是数值问题。'
        : first?.reason === 'negative'
          ? '出现了负半径：半径必须非负。'
          : '半径在某些点取不到值。'
      : ''
  }
}

/**
 * 弧长：L = ∫ √(1 + f′(x)²) dx。
 */
export function arcLength(f, df, a, b, opts = {}) {
  const g = (x) => {
    const d = probe(df, x)
    if (d === null) return null
    if (probe(f, x) === null) return null
    return Math.sqrt(1 + d * d)
  }
  const r = adaptiveSimpson(g, a, b, opts)
  return { ...r, length: r.ok ? r.value : null }
}

/**
 * 绕 x 轴旋转的曲面面积：S = 2π ∫ f(x)·√(1 + f′(x)²) dx。
 *
 * 半径是 **f(x)**，不是 f(x)² —— 面积是一维量，体积才是平方。
 * f(x) < 0 时面积仍然按 |f| 计（绕轴旋转不会因为曲线在下方而变负）。
 */
export function surfaceArea(f, df, a, b, opts = {}) {
  let negative = false
  const g = (x) => {
    const y = probe(f, x)
    const d = probe(df, x)
    if (y === null || d === null) return null
    if (y < 0) negative = true
    return Math.abs(y) * Math.sqrt(1 + d * d)
  }
  const r = adaptiveSimpson(g, a, b, opts)
  return {
    ...r,
    area: r.ok ? 2 * Math.PI * r.value : null,
    negativeRadius: negative,
    note: negative ? '曲线上有 f(x) < 0 的部分：面积按 |f| 计（半径不能为负）。' : ''
  }
}

/**
 * 折线逼近：把 [a, b] 均分成 n 段，用折线长度逼近弧长。
 * 这是「弧长为什么是那个积分」的直观来源。
 */
export function polylineLength(f, a, b, n) {
  const k = Math.max(1, Math.min(2000, Math.round(n)))
  const dx = (b - a) / k
  let len = 0
  let ok = true
  let prev = null
  const points = []
  for (let i = 0; i <= k; i += 1) {
    const x = a + i * dx
    const y = probe(f, x)
    points.push({ x, y })
    if (y === null) {
      ok = false
      prev = null
      continue
    }
    if (prev !== null) len += Math.hypot(dx, y - prev)
    prev = y
  }
  return { length: ok ? len : null, points, ok, dx }
}

/**
 * 圆盘 / 圆环的「伪三维」几何：把 0..2π 的旋转角度切成若干片，
 * 每一片给出内半径、外半径与轴向位置，由绘图层画成椭圆截面的柱片。
 */
export function revolveShells(profiles, opts = {}) {
  const slices = Math.max(4, Math.min(120, Math.round(opts.slices ?? 24)))
  const span = opts.span ?? { a: 0, b: 1 }
  const out = []
  for (let i = 0; i < slices; i += 1) {
    const x0 = span.a + ((span.b - span.a) * i) / slices
    const x1 = span.a + ((span.b - span.a) * (i + 1)) / slices
    const xm = (x0 + x1) / 2
    const p = profiles(xm)
    if (!p) continue
    out.push({ x0, x1, xm, rIn: p.rIn, rOut: p.rOut })
  }
  return { slices, shells: out }
}

/**
 * 由截面积函数积分得到的体积，与「逐片体积求和」对比。
 * 前者是精确积分（同一核），后者是教学用的直观近似 —— 两者不是独立验证，必须标注。
 */
export function shellSum(shells) {
  let sum = 0
  for (const s of shells) {
    const w = s.x1 - s.x0
    sum += Math.PI * (s.rOut * s.rOut - s.rIn * s.rIn) * w
  }
  return sum
}
