/**
 * ============================================================
 * 数学内核 · 导数与微分
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM，可被 `node --test` 直接加载。
 *
 * 这个文件只回答三个问题：
 *   1. 差商是多少（前向 / 后向 / 中心，h 由调用方给）；
 *   2. 这一点到底可不可导（左右导数、连续性、垂直切线、振荡）；
 *   3. 数值结果有多可信（误差估计、定义域边界、不收敛）。
 *
 * 几条硬约定，和 integration.js / accumulation.js 保持一致：
 *  - 不把某个固定步长下的差商当成真实导数。所有「导数」都经过
 *    Richardson 外推，并附带误差估计；估不出误差时宁可说「不确定」。
 *  - Δx = 0 时**不进入除法**，直接返回失败（差商在该点没有定义）。
 *  - 判断可导性必须分别看左右两侧。中心差分在 |x| 的尖点处会算出 0，
 *    但 |x| 在 0 处根本不可导 —— 只看中心差分会得到完全错误的结论。
 *  - 不连续 / 无定义 / 垂直切线 / 振荡是四种不同的「不可导」，
 *    不能合并成一个「不可导」了事，否则学生不知道到底发生了什么。
 * ============================================================
 */

import { derivative as mathDerivative, parse } from 'mathjs'

import { normalize } from './expression.js'

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** 差商方向 */
export const QUOTIENT_SIDES = ['left', 'right', 'central']

/** 默认的 h 扫描范围（对数等距） */
export const DEFAULT_H_FROM = 1
export const DEFAULT_H_TO = 1e-10
export const DEFAULT_H_STEPS = 13

/** 求值 + 兜底：抛错、NaN、Infinity 一律当作「取不到值」 */
export function probe(evaluate, x) {
  if (!isNum(x)) return null
  try {
    const v = evaluate(x)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

function failQuotient(reason, extra = {}) {
  return {
    ok: false,
    side: '',
    h: null,
    fx: null,
    f1: null,
    f2: null,
    dy: null,
    quotient: null,
    reason,
    evals: 0,
    ...extra
  }
}

// ---------------------------------------------------------------- 差商

/**
 * 单侧 / 中心差商。h 必须为正数；方向由 side 决定。
 *
 * @param {(x:number)=>number} evaluate
 * @param {number} x
 * @param {number} h 正步长
 * @param {{side?:'left'|'right'|'central'}} [opts]
 * @returns {{ok:boolean, side:string, h:number|null, fx:number|null,
 *            f1:number|null, f2:number|null, dy:number|null,
 *            quotient:number|null, reason:string, evals:number}}
 */
export function differenceQuotient(evaluate, x, h, opts = {}) {
  const X = Number(x)
  const H = Number(h)
  const side = QUOTIENT_SIDES.includes(opts.side) ? opts.side : 'right'

  if (!isNum(X)) return failQuotient('基准点不是有效数字')
  if (!isNum(H)) return failQuotient('步长 Δx 不是有效数字')
  if (H === 0) {
    // 这里必须显式拦下：差商的分母是 Δx，Δx = 0 时它没有定义。
    return failQuotient('Δx = 0 时差商没有定义（不能除以 0）')
  }

  const step = Math.abs(H)
  const fx = probe(evaluate, X)
  if (fx === null) return failQuotient('函数在该点无定义', { side, h: step })

  if (side === 'central') {
    const a = probe(evaluate, X + step)
    const b = probe(evaluate, X - step)
    if (a === null || b === null) {
      return failQuotient('函数在 x ± Δx 处取不到值', { side, h: step, fx, evals: 3 })
    }
    return {
      ok: true,
      side,
      h: step,
      fx,
      f1: a,
      f2: b,
      dy: a - b,
      quotient: (a - b) / (2 * step),
      reason: '',
      evals: 3
    }
  }

  const dir = side === 'left' ? -1 : 1
  const other = probe(evaluate, X + dir * step)
  if (other === null) {
    return failQuotient('函数在邻近点取不到值', { side, h: step, fx, evals: 2 })
  }

  return {
    ok: true,
    side,
    h: step,
    fx,
    f1: side === 'right' ? other : fx,
    f2: side === 'right' ? fx : other,
    dy: side === 'right' ? other - fx : fx - other,
    quotient: (side === 'right' ? other - fx : fx - other) / step,
    reason: '',
    evals: 2
  }
}

/**
 * 割线斜率：P = (x, f(x))，Q = (x + h, f(x + h))。
 * h **可以带符号** —— 负号表示 Q 在 P 左侧，这正是「从左侧逼近」。
 *
 * @returns {{ok:boolean, x0:number|null, y0:number|null, x1:number|null,
 *            y1:number|null, dy:number|null, slope:number|null, reason:string}}
 */
export function secantQuotient(evaluate, x, h) {
  const X = Number(x)
  const H = Number(h)
  if (!isNum(X)) return { ok: false, x0: null, y0: null, x1: null, y1: null, dy: null, slope: null, reason: '基准点不是有效数字' }
  if (!isNum(H)) return { ok: false, x0: null, y0: null, x1: null, y1: null, dy: null, slope: null, reason: 'Δx 不是有效数字' }
  if (H === 0) {
    return { ok: false, x0: X, y0: probe(evaluate, X), x1: X, y1: probe(evaluate, X), dy: 0, slope: null, reason: 'Δx = 0：P 与 Q 重合，割线没有定义' }
  }

  const y0 = probe(evaluate, X)
  const y1 = probe(evaluate, X + H)
  if (y0 === null || y1 === null) {
    return { ok: false, x0: X, y0, x1: X + H, y1, dy: null, slope: null, reason: '函数在 P 或 Q 处取不到值' }
  }
  return {
    ok: true,
    x0: X,
    y0,
    x1: X + H,
    y1,
    dy: y1 - y0,
    slope: (y1 - y0) / H,
    reason: ''
  }
}

// ---------------------------------------------------------------- 内部工具

/**
 * 对一组「步长按 2 倍递减」的差商做 Richardson 外推。
 *
 * 前向差商 D(h) = f'(x) + c₁h + c₂h² + …，所以
 *   R₁ = 2D(h/2) − D(h) 消掉 h 项，
 *   R  = (4R₂ − R₁)/3 再消掉 h² 项。
 * 误差用 |R − R₂| 估计 —— 这是估计，不是严格上界。
 */
function richardsonFromSequence(ds) {
  const n = ds.length
  if (n < 3) return { value: ds[n - 1] ?? null, error: null }
  const d1 = ds[n - 3]
  const d2 = ds[n - 2]
  const d3 = ds[n - 1]
  const r1 = 2 * d2 - d1
  const r2 = 2 * d3 - d2
  let value = (4 * r2 - r1) / 3
  let error = Math.abs(value - r2)
  const mag = Math.max(Math.abs(d1), Math.abs(d2), Math.abs(d3))
  // 外推值离三个原始差商太远 ⇒ 说明序列本身不可靠，退回到最细步长
  if (!isNum(value) || Math.abs(value) > 10 * mag + 1e-9) {
    value = d3
    error = Math.abs(d3 - d2)
  }
  return { value, error }
}

/**
 * 对 log|D| 关于 log h 做最小二乘，返回斜率。
 *  - 平滑函数：斜率 ≈ 0（差商收敛到有限值）
 *  - 垂直切线：斜率 ≈ −2/3（如 cbrt）
 *  - 跳跃间断：斜率 ≈ −1（差商 ~ 1/h）
 */
function growthSlope(hs, ds) {
  const pts = []
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i]
    if (isNum(d) && d !== 0 && hs[i] > 0) pts.push([Math.log(hs[i]), Math.log(Math.abs(d))])
  }
  if (pts.length < 2) return null
  const tail = pts.slice(-4)
  let sx = 0
  let sy = 0
  for (const [x, y] of tail) {
    sx += x
    sy += y
  }
  const mx = sx / tail.length
  const my = sy / tail.length
  let num = 0
  let den = 0
  for (const [x, y] of tail) {
    num += (x - mx) * (y - my)
    den += (x - mx) * (x - mx)
  }
  if (!(den > 0)) return null
  return num / den
}

function sequenceSpread(ds) {
  if (!ds.length) return 0
  let lo = Infinity
  let hi = -Infinity
  for (const d of ds) {
    if (!isNum(d)) continue
    if (d < lo) lo = d
    if (d > hi) hi = d
  }
  if (!isNum(lo) || !isNum(hi)) return 0
  return hi - lo
}

// ---------------------------------------------------------------- 自适应导数

/**
 * Ridders / Richardson 自适应中心差分。
 *
 * 为什么不用固定步长：固定 h 的差商只是「某个尺度下的平均斜率」，
 * h 大时有截断误差，h 小时有浮点相消。Ridders 在多个 h 上做外推，
 * 并给出误差估计，能同时避开这两端。
 *
 * @returns {{ok:boolean, value:number|null, error:number|null,
 *            evals:number, converged:boolean, reason:string}}
 */
export function richardsonDerivative(evaluate, x, opts = {}) {
  const X = Number(x)
  const h0 = Math.abs(Number(opts.h0 ?? 0.1))
  const con = Number(opts.con ?? 1.4)
  const ntab = Math.max(2, Math.min(16, Math.round(opts.ntab ?? 10)))
  const safe = Number(opts.safe ?? 2)

  if (!isNum(X) || !(h0 > 0) || !(con > 1)) {
    return { ok: false, value: null, error: null, evals: 0, converged: false, reason: '基准点或初始步长无效' }
  }

  let evals = 0
  let h = h0

  const firstRow = () => {
    const a = probe(evaluate, X + h)
    const b = probe(evaluate, X - h)
    evals += 2
    if (a === null || b === null) return null
    return (a - b) / (2 * h)
  }

  const D = []
  let seed = firstRow()
  if (seed === null) {
    // 初始 h 太大，落到了定义域外：缩小一个数量级再试
    h = h0 / 10
    seed = firstRow()
    if (seed === null) {
      return { ok: false, value: null, error: null, evals, converged: false, reason: '基准点两侧取不到函数值' }
    }
  }
  D[0] = [seed]

  let err = Infinity
  let best = null

  for (let i = 1; i < ntab; i++) {
    h /= con
    const raw = firstRow()
    if (raw === null) break
    D[i] = [raw]
    let fac = con * con
    for (let j = 1; j <= i; j++) {
      const prevRow = D[i - 1][j - 1]
      if (prevRow === undefined) break
      const val = (D[i][j - 1] * fac - prevRow) / (fac - 1)
      D[i][j] = val
      fac *= con * con
      const errt = Math.max(Math.abs(val - D[i][j - 1]), Math.abs(val - prevRow))
      if (errt <= err) {
        err = errt
        best = val
      }
    }
    if (D[i][i] !== undefined && D[i - 1][i - 1] !== undefined) {
      if (Math.abs(D[i][i] - D[i - 1][i - 1]) >= safe * err) break
    }
  }

  if (!isNum(best)) {
    return { ok: false, value: null, error: null, evals, converged: false, reason: '外推表没有产生有效结果' }
  }
  return {
    ok: true,
    value: best,
    error: isNum(err) ? err : null,
    evals,
    converged: isNum(err) && err < Infinity,
    reason: ''
  }
}

/** 依次尝试几个初始步长，返回第一个成功的外推结果 */
export function adaptiveDerivative(evaluate, x, opts = {}) {
  const base = Math.abs(Number(opts.h0 ?? 0.1))
  for (const factor of [1, 0.1, 0.01]) {
    const r = richardsonDerivative(evaluate, x, { ...opts, h0: base * factor })
    if (r.ok) return r
  }
  return { ok: false, value: null, error: null, evals: 0, converged: false, reason: '所有初始步长都无法求值' }
}

// ---------------------------------------------------------------- 单侧导数

function failOne(reason, status = 'undefined', extra = {}) {
  return {
    ok: false,
    status,
    kind: status,
    value: null,
    error: null,
    sign: 0,
    slope: null,
    sequence: [],
    evals: 0,
    reason,
    ...extra
  }
}

/**
 * 单侧导数。左右必须分开算 —— 中心差分在 |x| 的 0 处会给出 0，
 * 而左右导数其实是 −1 与 +1。
 *
 * 返回的 status 有四种：
 *  - 'ok'          收敛到有限值（附误差估计）
 *  - 'infinite'    差商无界增长（垂直切线 / 无穷间断）
 *  - 'oscillatory' 差商随 h 减小不收敛
 *  - 'undefined'   该侧根本取不到函数值（定义域边界）
 */
export function oneSidedDerivative(evaluate, x, side, opts = {}) {
  const X = Number(x)
  const dir = side === 'left' ? -1 : 1
  const h0 = Math.abs(Number(opts.h0 ?? 1e-2))
  const steps = Math.max(3, Math.min(12, Math.round(opts.steps ?? 8)))

  if (!isNum(X) || !(h0 > 0)) return failOne('基准点或初始步长无效')

  const fx = probe(evaluate, X)
  if (fx === null) return failOne('函数在该点无定义', 'undefined', { evals: 1 })

  const hs = []
  const ds = []
  let h = h0
  let evals = 1
  for (let i = 0; i < steps; i++) {
    const fh = probe(evaluate, X + dir * h)
    evals++
    if (fh !== null) {
      hs.push(h)
      // 左导数是 [f(x) − f(x−h)]/h，右导数是 [f(x+h) − f(x)]/h。
      // 两者差一个符号，除以 dir 正好统一 —— 不能都写成 (f(x+h) − f(x))/h，
      // 否则 |x| 在 0 处的左导数会被算成 +1。
      ds.push((fh - fx) / (dir * h))
    }
    h /= 2
  }

  if (ds.length < 3) {
    return failOne('该侧没有足够的函数值', 'undefined', { evals })
  }

  const slope = growthSlope(hs, ds)
  const last = ds[ds.length - 1]
  const lastMag = Math.abs(last)
  const growing = slope !== null && slope < -0.3
  const huge = lastMag > 1e10

  if (growing || huge) {
    return {
      ok: false,
      status: 'infinite',
      kind: 'infinite',
      value: null,
      error: null,
      sign: Math.sign(last) || 1,
      slope,
      sequence: ds.slice(),
      evals,
      reason: '差商随 h 减小而无界增长（垂直切线或无穷间断）'
    }
  }

  const tail = ds.slice(-4)
  const spread = sequenceSpread(tail)
  const scale = Math.max(1, Math.abs(last))
  if (spread > 0.5 * scale && (slope === null || slope > -0.3)) {
    return {
      ok: false,
      status: 'oscillatory',
      kind: 'oscillatory',
      value: null,
      error: null,
      sign: 0,
      slope,
      spread,
      sequence: ds.slice(),
      evals,
      reason: '差商随 h 减小不收敛（振荡），该侧导数不存在'
    }
  }

  const { value, error } = richardsonFromSequence(ds)
  if (!isNum(value)) return failOne('外推失败', 'undefined', { evals })
  return {
    ok: true,
    status: 'ok',
    kind: 'finite',
    value,
    error: isNum(error) ? error : null,
    sign: Math.sign(value) || 0,
    slope,
    sequence: ds.slice(),
    evals,
    reason: ''
  }
}

// ---------------------------------------------------------------- 连续性

/**
 * 判断函数在 x 处的连续性。
 *
 * kind:
 *  - 'continuous' 连续
 *  - 'jump'       跳跃间断（左右极限都存在但不相等）
 *  - 'removable'  可去间断（极限存在，但函数值缺失或不等于极限）
 *  - 'infinite'   无穷间断（|f| 随 h → 0 无界增长）
 *  - 'boundary'   定义域边界（只有一侧有定义）
 *  - 'undefined'  两侧都取不到值
 */
export function inspectContinuity(evaluate, x, opts = {}) {
  const X = Number(x)
  if (!isNum(X)) {
    return { ok: false, kind: 'undefined', at: null, left: null, right: null, near: null, far: null, evals: 0, reason: '基准点不是有效数字' }
  }

  const h = Math.max(Math.abs(Number(opts.h ?? 1e-4)), Math.abs(X) * 1e-12, 1e-12)
  const at = probe(evaluate, X)
  const l1 = probe(evaluate, X - h)
  const r1 = probe(evaluate, X + h)
  const l2 = probe(evaluate, X - 10 * h)
  const r2 = probe(evaluate, X + 10 * h)
  const nearL = probe(evaluate, X - h / 10)
  const nearR = probe(evaluate, X + h / 10)
  // 再往内缩两个数量级：用来区分「跳跃」与「连续但很陡」。
  // 跳跃的左右差在 h 缩小时**不变**；连续函数的左右差会随 h 一起缩小。
  const innerL = probe(evaluate, X - h / 100)
  const innerR = probe(evaluate, X + h / 100)
  const evals = 9

  const base = { ok: true, at, left: l1, right: r1, farLeft: l2, farRight: r2, evals, h }

  if (l1 === null && r1 === null) {
    return { ...base, ok: false, kind: 'undefined', near: null, far: null, reason: '两侧都取不到函数值' }
  }

  const grows = (a, b) => a !== null && b !== null && Math.abs(b) > 3 * Math.abs(a) + 1e-9
  const huge = (v) => v !== null && Math.abs(v) > 1e8
  const infinite = grows(l1, nearL) || grows(r1, nearR) || huge(l1) || huge(r1)

  const bothSides = l1 !== null && r1 !== null

  if (at === null) {
    if (!bothSides) return { ...base, kind: 'boundary', near: null, far: null, reason: '只有一侧有定义' }
    if (infinite) return { ...base, kind: 'infinite', near: null, far: null, reason: '|f| 无界增长' }
    const scale = Math.max(1, Math.abs(l1), Math.abs(r1))
    if (Math.abs(r1 - l1) <= 1e-5 * scale) {
      return { ...base, kind: 'removable', near: Math.abs(r1 - l1), far: null, reason: '左右极限存在且相等，但函数值缺失' }
    }
    return { ...base, kind: 'jump', near: Math.abs(r1 - l1), far: null, reason: '左右极限不相等' }
  }

  if (!bothSides) {
    if (infinite) return { ...base, kind: 'infinite', near: null, far: null, reason: '|f| 无界增长' }
    return {
      ...base,
      kind: 'boundary',
      definedSide: l1 !== null ? 'left' : 'right',
      near: null,
      far: null,
      reason: '定义域边界，只有一侧有定义'
    }
  }

  if (infinite) return { ...base, kind: 'infinite', near: null, far: null, reason: '|f| 无界增长' }

  const near = Math.abs(r1 - l1)
  const far = l2 !== null && r2 !== null ? Math.abs(r2 - l2) : null
  const scale = Math.max(1, Math.abs(at), Math.abs(l1), Math.abs(r1))
  const significant = near > 1e-5 * scale

  // 真正的判据：窗口从 h 缩到 h/100 时，左右差有没有跟着缩小。
  //   - 连续（包括 cbrt 这种垂直切线）：差 ∝ h^α，会明显缩小
  //   - 跳跃：差 ≈ 常数，几乎不变
  const inner = innerL !== null && innerR !== null ? Math.abs(innerR - innerL) : null
  const shrinks = inner !== null && inner < 0.6 * near

  if (significant && !shrinks) {
    return { ...base, kind: 'jump', near, far, reason: '左右极限不相等' }
  }

  // 函数值是否「不随 h 缩小而靠近极限」。
  // 连续函数（包括 cbrt 这种在 0 处竖直的函数）f(x±h) → f(x)，差值会缩小；
  // 只有函数值被单独改动过（可去间断）时，差值才保持不变。
  const devBig = Math.max(Math.abs(at - l1), Math.abs(at - r1))
  const devSmall =
    innerL !== null && innerR !== null
      ? Math.max(Math.abs(at - innerL), Math.abs(at - innerR))
      : null
  if (devBig > 1e-4 * scale && devSmall !== null && devSmall > 0.6 * devBig) {
    return { ...base, kind: 'removable', near, far, reason: '函数值不等于该点的极限' }
  }
  return { ...base, kind: 'continuous', near, far, reason: '' }
}

// ---------------------------------------------------------------- 可导性判定

/**
 * 检查导函数在 x 处是否连续（不是函数 f 的连续性）。
 *
 * 做法：比较 x±d 处的导数与 x 处导数的偏离量，并在 d 缩小 10 倍后重看。
 *  - 平滑函数：偏离量随 d 一起缩小（约 10 倍）
 *  - 导函数振荡（如 x²sin(1/x) 在 0 附近）：偏离量不随 d 缩小
 */
export function checkDerivativeContinuity(evaluate, x, derivative, opts = {}) {
  const X = Number(x)
  if (!isNum(X) || !isNum(derivative)) {
    return { continuous: null, deviation: null, scaled: null, samples: [] }
  }

  const dev = (d) => {
    // 固定一个「足够小」的步长去量 x±d 处的导数。
    // 若跟着 d 一起缩小，遇到 x²sin(1/x) 这种振荡导函数时会被平均掉，
    // 反而看不出导函数在原点附近根本没有极限。
    const h = Math.max(1e-7, Math.abs(X) * 1e-5)
    const a = differenceQuotient(evaluate, X - d, h, { side: 'central' })
    const b = differenceQuotient(evaluate, X + d, h, { side: 'central' })
    if (!a.ok || !b.ok) return null
    return Math.max(Math.abs(a.quotient - derivative), Math.abs(b.quotient - derivative))
  }

  const d1 = Math.abs(Number(opts.d1 ?? 1e-2))
  const d2 = Math.abs(Number(opts.d2 ?? 1e-3))
  const v1 = dev(d1)
  const v2 = dev(d2)

  if (v1 === null || v2 === null) {
    return { continuous: null, deviation: v1 ?? v2, scaled: null, samples: [] }
  }

  const threshold = 0.35 * v1 + 1e-3
  return {
    continuous: v2 <= threshold,
    deviation: v1,
    scaled: v2,
    samples: [v1, v2]
  }
}

/**
 * 判定某一点的可导性。这是 UI 唯一的数学入口。
 *
 * status:
 *  - 'differentiable'          可导
 *  - 'differentiable-one-sided' 定义域端点，单侧可导（有限）
 *  - 'not-differentiable'      不可导
 *  - 'undefined'               函数在该点无定义
 *  - 'uncertain'               数值上无法可靠判断
 *
 * reason:
 *  - 'smooth' | 'corner' | 'vertical-tangent' | 'cusp' | 'oscillatory'
 *  - 'discontinuous' | 'removable-gap' | 'domain-boundary'
 *  - 'infinite-discontinuity' | 'isolated' | 'unreliable'
 */
export function classifyPoint(evaluate, x, opts = {}) {
  const X = Number(x)
  const h0 = Math.abs(Number(opts.h0 ?? 1e-2))

  if (!isNum(X)) {
    return {
      ok: false,
      x: X,
      fx: null,
      status: 'undefined',
      reason: 'invalid',
      derivative: null,
      derivativeError: null,
      left: null,
      right: null,
      leftKind: 'undefined',
      rightKind: 'undefined',
      continuity: null,
      derivativeContinuous: null,
      confidence: 'low',
      notes: ['基准点不是有效数字']
    }
  }

  const fx = probe(evaluate, X)
  const continuity = inspectContinuity(evaluate, X, opts)

  if (fx === null) {
    const reason =
      continuity.kind === 'boundary'
        ? 'domain-boundary'
        : continuity.kind === 'removable'
          ? 'removable-gap'
          : continuity.kind === 'infinite'
            ? 'infinite-discontinuity'
            : 'undefined'
    const notes = []
    if (reason === 'domain-boundary') notes.push('该点不在定义域内，函数在这里没有值。')
    if (reason === 'removable-gap') notes.push('左右极限存在且相等，但函数在该点没有定义；补上定义后才谈得上导数。')
    if (reason === 'infinite-discontinuity') notes.push('函数在该点附近无界，不连续，因此不可导。')
    if (reason === 'undefined') notes.push('函数在该点及其两侧都取不到值，不在定义域内。')
    return {
      ok: false,
      x: X,
      fx: null,
      status: 'undefined',
      reason,
      derivative: null,
      derivativeError: null,
      left: null,
      right: null,
      leftKind: 'undefined',
      rightKind: 'undefined',
      continuity,
      derivativeContinuous: null,
      confidence: 'high',
      notes
    }
  }

  if (continuity.kind === 'jump' || continuity.kind === 'removable' || continuity.kind === 'infinite') {
    const reason =
      continuity.kind === 'jump'
        ? 'discontinuous'
        : continuity.kind === 'removable'
          ? 'removable-gap'
          : 'infinite-discontinuity'
    return {
      ok: false,
      x: X,
      fx,
      status: 'not-differentiable',
      reason,
      derivative: null,
      derivativeError: null,
      left: null,
      right: null,
      leftKind: 'undefined',
      rightKind: 'undefined',
      continuity,
      derivativeContinuous: null,
      confidence: 'high',
      notes: [
        continuity.kind === 'jump'
          ? '函数在该点跳跃间断：不连续 ⇒ 不可导。'
          : continuity.kind === 'removable'
            ? '函数值不等于该点的极限：不连续 ⇒ 不可导。'
            : '函数在该点附近无界：不连续 ⇒ 不可导。'
      ]
    }
  }

  const left = oneSidedDerivative(evaluate, X, 'left', { h0 })
  const right = oneSidedDerivative(evaluate, X, 'right', { h0 })
  const L = left.status
  const R = right.status

  const pack = (status, reason, extra = {}) => ({
    ok: status === 'differentiable' || status === 'differentiable-one-sided',
    x: X,
    fx,
    status,
    reason,
    derivative: null,
    derivativeError: null,
    left: left.value,
    right: right.value,
    leftKind: L,
    rightKind: R,
    continuity,
    derivativeContinuous: null,
    confidence: 'high',
    notes: [],
    ...extra
  })

  if (L === 'undefined' && R === 'undefined') {
    return pack('not-differentiable', 'isolated', {
      notes: ['该点附近没有可用的函数值，无法计算差商。']
    })
  }

  if (L === 'undefined' || R === 'undefined') {
    const one = L === 'undefined' ? right : left
    const sideName = L === 'undefined' ? '右' : '左'
    if (one.status === 'infinite') {
      return pack('not-differentiable', 'vertical-tangent', {
        notes: [`定义域端点：只有${sideName}导数，且${sideName}导数无界（垂直切线），所以该点不可导。`]
      })
    }
    if (one.status === 'oscillatory') {
      return pack('not-differentiable', 'oscillatory', {
        confidence: 'high',
        notes: [`定义域端点：${sideName}差商不收敛（振荡），该点不可导。`]
      })
    }
    if (one.status === 'ok') {
      return pack('differentiable-one-sided', 'one-sided', {
        derivative: one.value,
        derivativeError: one.error,
        notes: [`定义域端点：只有${sideName}导数（≈ ${one.value}）。在定义域内部，导数按双侧定义。`]
      })
    }
    return pack('uncertain', 'unreliable', {
      confidence: 'low',
      notes: ['一侧导数无法可靠估计。']
    })
  }

  if (L === 'infinite' && R === 'infinite') {
    return pack('not-differentiable', 'vertical-tangent', {
      notes: ['左右差商都无界增长，切线是竖直的，导数为无穷大 —— 不存在的有限导数。']
    })
  }

  if (L === 'infinite' || R === 'infinite') {
    return pack('not-differentiable', 'cusp', {
      notes: ['一侧差商有限、另一侧无界：切线在两侧不对称，该点不可导。']
    })
  }

  if (L === 'oscillatory' || R === 'oscillatory') {
    return pack('not-differentiable', 'oscillatory', {
      notes: ['差商随 h 减小不收敛：割线在多个方向之间来回摆动，导数不存在。']
    })
  }

  if (L !== 'ok' || R !== 'ok') {
    return pack('uncertain', 'unreliable', {
      confidence: 'low',
      notes: ['左右导数无法可靠估计。']
    })
  }

  const diff = Math.abs(right.value - left.value)
  const scale = Math.max(1, Math.abs(left.value), Math.abs(right.value))
  const tol = Math.max(1e-5, 1e-4 * scale, 4 * ((left.error ?? 0) + (right.error ?? 0)))

  if (diff > tol) {
    return pack('not-differentiable', 'corner', {
      notes: [
        `左导数 ≈ ${left.value}，右导数 ≈ ${right.value}，两者不相等。`,
        '左右导数存在但不相等 ⇒ 该点不可导（尖角）。'
      ]
    })
  }

  const adaptive = adaptiveDerivative(evaluate, X, { h0: Math.min(0.1, Math.max(1e-3, h0)) })
  const derivative = adaptive.ok ? adaptive.value : (left.value + right.value) / 2
  const derivativeError = adaptive.ok
    ? adaptive.error
    : Math.max(left.error ?? 0, right.error ?? 0)

  const dCont = checkDerivativeContinuity(evaluate, X, derivative, opts)

  const notes = []
  if (dCont.continuous === false) {
    notes.push('f 在该点可导，但导函数在这里不连续 —— 可导不蕴含导函数连续。')
  }

  return {
    ok: true,
    x: X,
    fx,
    status: 'differentiable',
    reason: 'smooth',
    derivative,
    derivativeError,
    left: left.value,
    right: right.value,
    leftKind: L,
    rightKind: R,
    continuity,
    derivativeContinuous: dCont.continuous,
    confidence: derivativeError !== null && derivativeError > 0.1 * Math.max(1, Math.abs(derivative)) ? 'low' : 'high',
    notes
  }
}

// ---------------------------------------------------------------- h 扫描

/** 生成一组按对数等距的 h（从大到小） */
export function hSchedule(from = DEFAULT_H_FROM, to = DEFAULT_H_TO, steps = DEFAULT_H_STEPS) {
  const out = []
  if (!(from > 0) || !(to > 0) || steps < 2) return out
  const a = Math.log10(from)
  const b = Math.log10(to)
  for (let i = 0; i < steps; i++) out.push(Math.pow(10, a + ((b - a) * i) / (steps - 1)))
  return out
}

/**
 * 对一串 h 计算前向 / 后向 / 中心差商及其误差。
 * 误差的参照值优先用解析导数（预设提供），否则用自适应外推结果。
 * 参照值本身也是数值结果，界面上会注明。
 */
export function sweepQuotient(evaluate, x, hs, opts = {}) {
  let reference = isNum(opts.reference) ? opts.reference : null
  let referenceSource = isNum(opts.reference) ? 'exact' : 'adaptive'
  if (reference === null) {
    const a = adaptiveDerivative(evaluate, x, { h0: 0.1 })
    reference = a.ok ? a.value : null
  }

  const rows = hs.map((h) => {
    const f = differenceQuotient(evaluate, x, h, { side: 'right' })
    const b = differenceQuotient(evaluate, x, h, { side: 'left' })
    const c = differenceQuotient(evaluate, x, h, { side: 'central' })
    const err = (r) => (r.ok && isNum(reference) ? Math.abs(r.quotient - reference) : null)
    return {
      h,
      forward: f.ok ? f.quotient : null,
      backward: b.ok ? b.quotient : null,
      central: c.ok ? c.quotient : null,
      errorForward: err(f),
      errorBackward: err(b),
      errorCentral: err(c)
    }
  })

  return { rows, reference, referenceSource }
}

// ---------------------------------------------------------------- 导函数曲线

function emptyDerivativeCurve(reason) {
  return {
    ok: false,
    xs: [],
    ys: [],
    kinds: [],
    segments: [],
    breaks: [],
    evals: 0,
    dx: 0,
    count: 0,
    reason
  }
}

/**
 * 在显示区间上采样导函数。
 *
 * 每个点用「后向差商 + 前向差商」两把尺子：
 *  - 两者相差很大 ⇒ 这里是尖角，导数不存在，断开；
 *  - 函数值在邻点之间跳变 ⇒ 间断，断开；
 *  - 取不到函数值 ⇒ 断开。
 * 断开处一定留 null，绘图层按 null 切段，**不会用直线跨过不可导点**。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{xmin:number, xmax:number, count?:number, breakAt?:number[]}} opts
 */
export function sampleDerivative(evaluate, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const count = Math.max(9, Math.min(2001, Math.round(opts.count ?? 401)))

  if (!isNum(xmin) || !isNum(xmax) || !(xmax > xmin)) {
    return emptyDerivativeCurve('显示区间无效')
  }

  const dx = (xmax - xmin) / (count - 1)
  const h = Math.max(dx * 0.5, 1e-9)
  const breakAt = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []

  const xs = new Array(count)
  const ys = new Array(count).fill(null)
  const kinds = new Array(count).fill('ok')
  let evals = 0

  for (let i = 0; i < count; i++) {
    const x = i === count - 1 ? xmax : xmin + i * dx
    xs[i] = x

    if (breakAt.some((b) => Math.abs(x - b) <= dx * 0.75)) {
      kinds[i] = 'break'
      continue
    }

    const fx = probe(evaluate, x)
    evals++
    if (fx === null) {
      kinds[i] = 'undefined'
      continue
    }

    const fL = probe(evaluate, x - h)
    const fR = probe(evaluate, x + h)
    const fL2 = probe(evaluate, x - h / 2)
    const fR2 = probe(evaluate, x + h / 2)
    evals += 4
    if (fL === null || fR === null || fL2 === null || fR2 === null) {
      kinds[i] = 'undefined'
      continue
    }

    // 邻点之间跳变 ⇒ 间断。用相对判据，避免把陡峭的连续函数误判。
    const span = Math.abs(fR - fL)
    const scale = Math.max(1, Math.abs(fL), Math.abs(fR), Math.abs(fx))
    if (span > 0.5 * scale && span > 1e-3) {
      kinds[i] = 'jump'
      continue
    }

    const bw1 = (fx - fL) / h
    const fw1 = (fR - fx) / h
    const bw2 = (fx - fL2) / (h / 2)
    const fw2 = (fR2 - fx) / (h / 2)
    if (!isNum(bw1) || !isNum(fw1) || !isNum(bw2) || !isNum(fw2)) {
      kinds[i] = 'undefined'
      continue
    }

    // 尖角判据：把步长减半再看「前向差商 − 后向差商」。
    // 光滑函数这个差 ∝ h，减半后会跟着减半；尖角处它是个常数，几乎不变。
    const diff1 = Math.abs(fw1 - bw1)
    const diff2 = Math.abs(fw2 - bw2)
    if (diff1 > 1e-3 && diff2 > 0.7 * diff1) {
      kinds[i] = 'corner'
      continue
    }

    const d = (bw1 + fw1) / 2
    if (!isNum(d) || Math.abs(d) > 1e12) {
      kinds[i] = 'blowup'
      continue
    }

    ys[i] = d
  }

  // 按 null 切段
  const segments = []
  const breaks = []
  let cur = null
  let runStart = -1
  for (let i = 0; i < count; i++) {
    if (ys[i] === null) {
      if (cur && cur.xs.length >= 2) segments.push(cur)
      cur = null
      if (runStart < 0) runStart = i
      continue
    }
    if (runStart >= 0) {
      breaks.push({ x: xs[Math.floor((runStart + i - 1) / 2)], kind: kinds[runStart] })
      runStart = -1
    }
    if (!cur) cur = { xs: [], ys: [] }
    cur.xs.push(xs[i])
    cur.ys.push(ys[i])
  }
  if (cur && cur.xs.length >= 2) segments.push(cur)
  if (runStart >= 0) breaks.push({ x: xs[runStart], kind: kinds[runStart] })

  return {
    ok: true,
    xs,
    ys,
    kinds,
    segments,
    breaks,
    evals,
    dx,
    count,
    reason: ''
  }
}

/**
 * 直接采样一个「已经算好的函数」的值（不做任何差分）。
 *
 * 用途：把符号求导得到的 f′(x) 画出来。这条曲线**必须直接求值**，
 * 不能再对它做一次数值差分 —— 因为符号导数常常是分段常值
 * （例如 |x| 的符号导数是 |x|/x，在 ±1 之间跳），
 * 对常值函数做中心差分只会得到 0，画出来是一条假的水平线。
 *
 * 断开规则与 sampleDerivative 一致：不可取值、落在指定断点邻域、
 * 或与邻点发生跳变，都记为 null，绘图层据此切段。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{xmin:number, xmax:number, count?:number, breakAt?:number[]}} opts
 */
export function sampleValues(evaluate, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const count = Math.max(9, Math.min(2001, Math.round(opts.count ?? 401)))

  if (!isNum(xmin) || !isNum(xmax) || !(xmax > xmin)) {
    return emptyDerivativeCurve('显示区间无效')
  }

  const dx = (xmax - xmin) / (count - 1)
  const breakAt = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []

  const xs = new Array(count)
  const ys = new Array(count).fill(null)
  const kinds = new Array(count).fill('ok')
  let evals = 0

  for (let i = 0; i < count; i++) {
    const x = i === count - 1 ? xmax : xmin + i * dx
    xs[i] = x

    if (breakAt.some((b) => Math.abs(x - b) <= dx * 0.75)) {
      kinds[i] = 'break'
      continue
    }

    const v = probe(evaluate, x)
    evals++
    if (v === null) {
      kinds[i] = 'undefined'
      continue
    }
    if (Math.abs(v) > 1e12) {
      kinds[i] = 'blowup'
      continue
    }

    // 与上一个可取值的点相比跳变太大 ⇒ 这里不连续，断开而不是连一条竖线
    const prev = i > 0 ? ys[i - 1] : null
    if (prev !== null) {
      const span = Math.abs(v - prev)
      const scale = Math.max(1, Math.abs(v), Math.abs(prev))
      if (span > 0.5 * scale && span > 1e-3) {
        kinds[i] = 'jump'
        continue
      }
    }

    ys[i] = v
  }

  const segments = []
  const breaks = []
  let cur = null
  let runStart = -1
  for (let i = 0; i < count; i++) {
    if (ys[i] === null) {
      if (cur && cur.xs.length >= 2) segments.push(cur)
      cur = null
      if (runStart < 0) runStart = i
      continue
    }
    if (runStart >= 0) {
      breaks.push({ x: xs[Math.floor((runStart + i - 1) / 2)], kind: kinds[runStart] })
      runStart = -1
    }
    if (!cur) cur = { xs: [], ys: [] }
    cur.xs.push(xs[i])
    cur.ys.push(ys[i])
  }
  if (cur && cur.xs.length >= 2) segments.push(cur)
  if (runStart >= 0) breaks.push({ x: xs[runStart], kind: kinds[runStart] })

  return {
    ok: true,
    xs,
    ys,
    kinds,
    segments,
    breaks,
    evals,
    dx,
    count,
    reason: ''
  }
}

// ---------------------------------------------------------------- 微分与线性近似
/**
 * Δy 与 dy 的对比。
 *
 *   Δy = f(x + Δx) − f(x)     真实增量
 *   dy = f′(x)·Δx             线性主部
 *   误差 = Δy − dy            ≈ ½f″(x)(Δx)²
 *
 * @returns {{ok:boolean, x:number, dx:number, f0:number|null, f1:number|null,
 *            dy:number|null, dyLinear:number|null, error:number|null,
 *            relativeError:number|null, derivative:number|null, reason:string}}
 */
export function linearApproximation(evaluate, x, dx, derivative) {
  const X = Number(x)
  const H = Number(dx)
  const D = isNum(derivative) ? derivative : null

  if (!isNum(X) || !isNum(H)) {
    return {
      ok: false,
      x: X,
      dx: H,
      f0: null,
      f1: null,
      dy: null,
      dyLinear: null,
      error: null,
      relativeError: null,
      derivative: D,
      reason: '基准点或 Δx 不是有效数字'
    }
  }

  const f0 = probe(evaluate, X)
  const f1 = probe(evaluate, X + H)
  if (f0 === null) {
    return { ok: false, x: X, dx: H, f0, f1, dy: null, dyLinear: null, error: null, relativeError: null, derivative: D, reason: '函数在该点无定义' }
  }

  const dy = f1 === null ? null : f1 - f0
  const dyLinear = D === null ? null : D * H
  const error = dy === null || dyLinear === null ? null : dy - dyLinear
  const relativeError = error === null || Math.abs(dy) < 1e-14 ? null : Math.abs(error / dy)

  return {
    ok: dy !== null && dyLinear !== null,
    x: X,
    dx: H,
    f0,
    f1,
    dy,
    dyLinear,
    error,
    relativeError,
    derivative: D,
    reason: dy === null ? 'f(x + Δx) 取不到值' : ''
  }
}

// ---------------------------------------------------------------- 符号求导

/**
 * 尝试对表达式做符号求导，并用数值差分**独立验证**结果。
 *
 * 只信任通过验证的符号导数：mathjs 对 abs / sign / cbrt 这类函数
 * 有时会给出形式正确、但在个别点失效的式子，直接展示会误导学生。
 *
 * @param {string} raw 用户输入的表达式
 * @param {{params?:{a:number,b:number,c:number}, evaluate?:(x:number)=>number}} [opts]
 * @returns {{ok:boolean, tex:string, evaluate:((x:number)=>number)|null, reason:string}}
 */
export function symbolicDerivative(raw, opts = {}) {
  const params = opts.params ?? { a: 1, b: 1, c: 0 }
  const evaluateF = opts.evaluate

  const { text } = normalize(raw)
  if (!text) return { ok: false, tex: '', evaluate: null, reason: '表达式为空' }

  let node
  try {
    node = parse(text)
  } catch {
    return { ok: false, tex: '', evaluate: null, reason: '表达式无法解析' }
  }

  let dnode
  try {
    dnode = mathDerivative(node, 'x')
  } catch {
    return { ok: false, tex: '', evaluate: null, reason: '该表达式不支持符号求导' }
  }

  let compiled
  try {
    compiled = dnode.compile()
  } catch {
    return { ok: false, tex: '', evaluate: null, reason: '符号导数无法编译' }
  }

  const scope = { x: 0, a: params.a ?? 1, b: params.b ?? 1, c: params.c ?? 0 }
  const evaluate = (x) => {
    scope.x = x
    try {
      const v = compiled.evaluate(scope)
      return isNum(v) ? v : NaN
    } catch {
      return NaN
    }
  }

  let tex = ''
  try {
    tex = dnode.toTex({ parenthesis: 'auto', implicit: 'hide' })
  } catch {
    tex = ''
  }

  if (typeof evaluateF === 'function') {
    const probes = [-1.37, -0.43, 0.61, 1.29, 2.13]
    let checked = 0
    let agree = 0
    for (const x of probes) {
      const num = differenceQuotient(evaluateF, x, 1e-5, { side: 'central' })
      const sym = evaluate(x)
      if (num.ok && isNum(sym)) {
        checked++
        if (Math.abs(num.quotient - sym) <= 1e-3 * Math.max(1, Math.abs(num.quotient))) agree++
      }
    }
    if (checked === 0) {
      return { ok: false, tex, evaluate: null, reason: '符号导数在样本点上取不到值，已弃用' }
    }
    if (agree < Math.ceil(checked * 0.6)) {
      return { ok: false, tex, evaluate: null, reason: `符号导数与数值差分不一致（${agree}/${checked} 个样本），已弃用` }
    }
  }

  return { ok: true, tex, evaluate, reason: '' }
}
