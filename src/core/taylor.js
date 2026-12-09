/**
 * ============================================================
 * 数学内核 · 泰勒多项式与逼近误差
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM。
 *
 * 设计原则（与 differentiation.js 一致）：
 *  1. **系数只在有解析来源时才给。** 每个预设自带手推的麦克劳林系数与余项估计函数；
 *     任意表达式走 math.js 的高阶符号求导（symbolicTaylor），失败就如实报错，
 *     绝不用数值差商去冒充「n 阶导数」—— 高阶差商的舍入噪声会大到离谱。
 *  2. **误差 = |f − Tₙ|，逐点算，但只在 f 有定义的点上算。**
 *     f 在 x 处无定义时误差也「无定义」，不当成 0。
 *  3. **「近似好不好」用的是局部判据。** 远离展开点时误差本来就大，
 *     这不叫失败；界面必须把「展开半径」和「有效视窗」分开讲。
 *  4. 余项只给**估计**，并且明确它依赖的区间。拉格朗日余项
 *     Rₙ(x) = f⁽ⁿ⁺¹⁾(ξ)(x−x₀)ⁿ⁺¹/(n+1)! 里的 ξ 未知，
 *     数值上只能在同一区间上取 |f⁽ⁿ⁺¹⁾| 的上界（本内核用密集采样的最大值，
 *     并标注这是**采样上界**，不是严格上界）。
 * ============================================================
 */

import { parse, derivative as mathDerivative } from 'mathjs'

import { compileExpression } from './expression.js'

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

/** 阶乘（n ≤ 170 以内可用双精度；超过返回 Infinity，由调用方处理） */
export function factorial(n) {
  const k = Math.round(Number(n))
  if (!isNum(k) || k < 0) return NaN
  if (k > 170) return Infinity
  let f = 1
  for (let i = 2; i <= k; i += 1) f *= i
  return f
}

/**
 * 由一个系数数组构造多项式求值（秦九韶）。
 * coefs[i] 是 x^i 的系数（麦克劳林展开，x₀ = 0）。
 */
export function evalPoly(coefs, x) {
  let acc = 0
  for (let i = coefs.length - 1; i >= 0; i -= 1) acc = acc * x + coefs[i]
  return acc
}

/** 多项式在 x₀ 处展开（Taylor 形式）：直接按 (x−x₀)^k 累加，避免二项式展开的舍入 */
export function evalPolyAt(coefs, x, x0 = 0) {
  const u = x - x0
  let acc = 0
  let p = 1
  for (let i = 0; i < coefs.length; i += 1) {
    acc += coefs[i] * p
    p *= u
  }
  return acc
}

/**
 * 取系数数组的前 n 阶（含 n 项）。
 * @param {number[]} coefs
 * @param {number} n 最高次数
 */
export function truncate(coefs, n) {
  const k = Math.max(0, Math.round(n))
  const out = coefs.slice(0, k + 1)
  while (out.length < k + 1) out.push(0)
  return out
}

/**
 * 误差剖面：在 [xmin, xmax] 上逐点算 |f(x) − Tₙ(x)|。
 *
 * 约定：
 *  - f(x) 取不到值（NaN / 抛错）→ 该点误差为 null（不是 0，也不是大数）；
 *  - 多项式永远有值，所以误差只在 f 无定义处「缺席」。
 *
 * @param {(x:number)=>number} f
 * @param {number[]} coefs
 * @param {{xmin:number, xmax:number, x0?:number, count?:number}} opts
 */
export function errorProfile(f, coefs, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const x0 = Number(opts.x0 ?? 0)
  const count = Math.max(9, Math.min(2001, Math.round(opts.count ?? 241)))
  if (!isNum(xmin) || !isNum(xmax) || !(xmax > xmin)) {
    return { xs: [], errs: [], maxErr: null, maxAt: null }
  }
  const xs = []
  const errs = []
  let maxErr = null
  let maxAt = null
  for (let i = 0; i < count; i += 1) {
    const x = xmin + ((xmax - xmin) * i) / (count - 1)
    xs.push(x)
    let fv = null
    try {
      const v = f(x)
      fv = isNum(v) ? v : null
    } catch {
      fv = null
    }
    if (fv === null) {
      errs.push(null)
      continue
    }
    const t = evalPolyAt(coefs, x, x0)
    const e = Math.abs(fv - t)
    errs.push(isNum(e) ? e : null)
    if (isNum(e) && (maxErr === null || e > maxErr)) {
      maxErr = e
      maxAt = x
    }
  }
  return { xs, errs, maxErr, maxAt }
}

/**
 * 在一点处算误差与相对尺度。
 * 返回的 `scale` 是 |f| 与 |Tₙ| 的较大者，用来判断「绝对误差 1e-3」到底算不算小。
 */
export function errorAt(f, coefs, x, x0 = 0) {
  let fv = null
  try {
    const v = f(x)
    fv = isNum(v) ? v : null
  } catch {
    fv = null
  }
  if (fv === null) return { f: null, t: null, err: null, scale: null }
  const t = evalPolyAt(coefs, x, x0)
  const err = Math.abs(fv - t)
  const scale = Math.max(Math.abs(fv), Math.abs(t), Number.MIN_VALUE)
  return { f: fv, t, err, scale }
}

/**
 * 余项上界的**采样估计**。
 *
 * Rₙ(x) 的拉格朗日形式需要 f⁽ⁿ⁺¹⁾(ξ) 在 x 与 x₀ 之间某点的值；
 * 我们不知道 ξ，只能用 f⁽ⁿ⁺¹⁾ 在该区间上的采样最大值代替。
 * 因此这是一个「采样上界」：它可能偏小（采样没打到峰值），不会偏大。
 *
 * @param {(x:number)=>number} fNext 该函数的第 n+1 阶导数（解析或符号求得的）
 * @param {{xmin:number, xmax:number, count?:number}} opts
 */
export function sampledRemainderBound(fNext, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const count = Math.max(9, Math.min(4001, Math.round(opts.count ?? 401)))
  if (!isNum(xmin) || !isNum(xmax) || !(xmax > xmin)) return { bound: null, maxAbs: null, at: null }
  let maxAbs = null
  let at = null
  for (let i = 0; i < count; i += 1) {
    const x = xmin + ((xmax - xmin) * i) / (count - 1)
    let v = null
    try {
      const y = fNext(x)
      v = isNum(y) ? Math.abs(y) : null
    } catch {
      v = null
    }
    if (v === null) continue
    if (maxAbs === null || v > maxAbs) {
      maxAbs = v
      at = x
    }
  }
  return { bound: maxAbs, maxAbs, at }
}

/**
 * 在一点处直接给出「拉格朗日余项形式的误差估计」：
 * |Rₙ(x)| ≤ M·|x−x₀|ⁿ⁺¹/(n+1)!，M 是采样上界。
 */
export function lagrangeEstimate(fNext, x, x0, n, opts = {}) {
  const lo = Math.min(x, x0)
  const hi = Math.max(x, x0)
  if (!(hi > lo)) return { bound: 0, M: null }
  const { bound: M, at } = sampledRemainderBound(fNext, { ...opts, xmin: lo, xmax: hi })
  if (M === null) return { bound: null, M: null, at: null }
  const fac = factorial(n + 1)
  if (!Number.isFinite(fac)) return { bound: Infinity, M, at }
  const bound = (M * Math.pow(Math.abs(x - x0), n + 1)) / fac
  return { bound: Number.isFinite(bound) ? bound : Infinity, M, at }
}

/* ================================================================== */
/* 任意表达式的符号泰勒系数                                            */
/* ================================================================== */

/**
 * 用 math.js 的高阶符号求导给出麦克劳林系数。
 *
 * 明确的能力边界：
 *  - 只做**有限阶**符号求导；求导失败（或结果含未定义符号）就返回失败，
 *    不在数值上强行凑一个「n 阶导数」。
 *  - 系数在 x₀ 处求值，若该点无定义（例如 ln x 在 0），该项记为 NaN 并报出。
 *
 * @param {string} raw
 * @param {number} order
 * @param {{x0?:number}} [opts]
 */
export function symbolicTaylor(raw, order, opts = {}) {
  const x0 = Number(opts.x0 ?? 0)
  const n = Math.max(0, Math.min(20, Math.round(Number(order) || 0)))
  const src = String(raw ?? '').trim()
  if (!src) return { ok: false, reason: 'empty', message: '表达式为空', coefs: [] }

  let node
  try {
    node = parse(src)
  } catch (e) {
    return { ok: false, reason: 'parse', message: e.message, coefs: [] }
  }

  const scope = { x: x0 }
  const coefs = []
  const bad = []
  let cur = node
  for (let k = 0; k <= n; k += 1) {
    if (k > 0) {
      try {
        cur = mathDerivative(cur, 'x')
      } catch (e) {
        return {
          ok: false,
          reason: 'derivative',
          message: `第 ${k} 阶符号求导失败：${e.message}`,
          coefs
        }
      }
    }
    let v = null
    try {
      const val = cur.evaluate(scope)
      v = typeof val === 'number' && Number.isFinite(val) ? val : null
    } catch {
      v = null
    }
    if (v === null) {
      bad.push(k)
      coefs.push(NaN)
    } else {
      const fac = factorial(k)
      coefs.push(Number.isFinite(fac) ? v / fac : Infinity)
    }
  }
  // 高阶导数可能迅速变复杂；这里的节点数只是粗略提示，不参与判定
  return {
    ok: bad.length === 0,
    reason: bad.length ? 'undefined-at-point' : 'ok',
    message: bad.length ? `第 ${bad.join('、')} 阶导数在 x₀ 处无定义` : '',
    coefs,
    badOrders: bad
  }
}

/**
 * 把符号系数转成可调用的求值函数，附带编译状态。
 */
export function compileTaylor(raw, order, opts = {}) {
  const r = symbolicTaylor(raw, order, opts)
  if (!r.ok && r.reason === 'parse') return { ...r, poly: null }
  const coefs = r.coefs.map((c) => (Number.isFinite(c) ? c : 0))
  return { ...r, coefs, poly: (x) => evalPolyAt(coefs, x, Number(opts.x0 ?? 0)) }
}

/** 把表达式编译成 f(x)（复用 expression.js 的校验与求值器） */
export function compileFn(raw) {
  const r = compileExpression(raw)
  if (!r || !r.ok) {
    return { f: null, error: r?.message ?? '表达式无法编译', node: null }
  }
  const scope = { x: 0, a: 1, b: 1, c: 0 }
  const f = (x) => {
    scope.x = x
    try {
      const v = r.compiled.evaluate(scope)
      return typeof v === 'number' ? v : NaN
    } catch {
      return NaN
    }
  }
  return { f, error: null, node: r.node }
}

export { parse }
