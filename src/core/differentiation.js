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

/**
 * 浮点分辨率守卫。
 *
 * 当 |h| 小于 x 的 ulp 时，x + h 在双精度下就等于 x，
 * 差商变成 0/h = 0 —— 这是一个**假的 0**，不是「导数为 0」。
 * 所有差商入口都必须先过这一关。
 */
function stepVanishes(x, h) {
  return x + h === x || x - h === x
}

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
    if (stepVanishes(X, step)) {
      return failQuotient('Δx 已小于该点的浮点分辨率：x ± Δx 与 x 相等，差商无意义', { side, h: step, fx })
    }
    const a = probe(evaluate, X + step)
    const b = probe(evaluate, X - step)
    if (a === null || b === null) {
      return failQuotient('函数在 x ± Δx 处取不到值', { side, h: step, fx, evals: 3 })
    }
    const dy = a - b
    const quotient = dy / (2 * step)
    if (!isNum(dy) || !isNum(quotient)) {
      return failQuotient('差商出现 NaN / Infinity（函数值或步长溢出）', { side, h: step, fx, f1: a, f2: b, evals: 3 })
    }
    return {
      ok: true,
      side,
      h: step,
      fx,
      f1: a,
      f2: b,
      dy,
      quotient,
      reason: '',
      evals: 3
    }
  }

  const dir = side === 'left' ? -1 : 1
  if (stepVanishes(X, step)) {
    return failQuotient('Δx 已小于该点的浮点分辨率：x + Δx 与 x 相等，差商无意义', { side, h: step, fx })
  }
  const other = probe(evaluate, X + dir * step)
  if (other === null) {
    return failQuotient('函数在邻近点取不到值', { side, h: step, fx, evals: 2 })
  }

  const dy = side === 'right' ? other - fx : fx - other
  const quotient = dy / step
  if (!isNum(dy) || !isNum(quotient)) {
    return failQuotient('差商出现 NaN / Infinity（函数值或步长溢出）', { side, h: step, fx, f1: other, evals: 2 })
  }

  return {
    ok: true,
    side,
    h: step,
    fx,
    f1: side === 'right' ? other : fx,
    f2: side === 'right' ? fx : other,
    dy,
    quotient,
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
  if (stepVanishes(X, H)) {
    return { ok: false, x0: X, y0: probe(evaluate, X), x1: X + H, y1: null, dy: null, slope: null, reason: 'Δx 已小于该点的浮点分辨率：P 与 Q 在双精度下重合' }
  }

  const y0 = probe(evaluate, X)
  const y1 = probe(evaluate, X + H)
  if (y0 === null || y1 === null) {
    return { ok: false, x0: X, y0, x1: X + H, y1, dy: null, slope: null, reason: '函数在 P 或 Q 处取不到值' }
  }
  const dy = y1 - y0
  const slope = dy / H
  if (!isNum(dy) || !isNum(slope)) {
    return { ok: false, x0: X, y0, x1: X + H, y1, dy: null, slope: null, reason: '割线斜率出现 NaN / Infinity' }
  }
  return {
    ok: true,
    x0: X,
    y0,
    x1: X + H,
    y1,
    dy,
    slope,
    reason: ''
  }
}

// ---------------------------------------------------------------- 内部工具

/**
 * 对一组「步长按 2 倍递减」的差商做 Richardson 外推。
 *
 * 中心差商 D(h) = f'(x) + c₂h² + c₄h⁴ + …，所以
 *   R₁ = 2D(h/2) − D(h) 消掉 h² 项，
 *   R  = (4R₂ − R₁)/3 再消掉 h⁴ 项。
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

function envelope(arr) {
  let m = 0
  for (const v of arr) {
    if (!isNum(v)) continue
    const a = Math.abs(v)
    if (a > m) m = a
  }
  return m
}

function allSameSign(arr) {
  let pos = false
  let neg = false
  for (const v of arr) {
    if (!isNum(v) || v === 0) continue
    if (v > 0) pos = true
    else neg = true
  }
  return !(pos && neg)
}

/**
 * 分析一列差商 {h_k, d_k}（h 单调递减，d_k 是同一侧/同一种差分格式的结果）。
 *
 * **不用任何绝对大小阈值。** 「无界」的唯一含义是「随 h → 0 一直在变大」，
 * 所以判据全部是**跨尺度**的：
 *
 *  1. 收敛：存在一段相邻三个差商相对变化 ≤ 1e-2 的窗口 ⇒ 取该窗口做 Richardson 外推。
 *     （在整条序列里找相对变化最小的窗口，而不是只看最后三个 ——
 *     最后几个往往已经掉进浮点相消的噪声里。）
 *  2. 极限为 0：序列不收敛，但 |d| 的上界随 h 减小而趋于 0。
 *     |d| ≤ ε 对所有足够小的 h 成立 ⇒ |极限| ≤ ε，所以「0 ± ε」是**有依据的**结论。
 *  3. 无界：包络在增长（末尾三分之一的最小值都远大于开头的包络）。
 *     用「最小值」而不是「最大值」判，才不会把 sin(5000x) 这种
 *     差商在 0 附近来回穿过、但上界始终有限的序列误判成发散。
 *  4. 其余：振荡，不收敛。
 *
 * @returns {{status:'converged'|'zero'|'diverging'|'oscillatory'|'insufficient',
 *            value:number|null, error:number|null, window:number,
 *            envelopeFirst:number|null, envelopeLast:number|null,
 *            sameSign:boolean, note:string}}
 */
function analyzeSequence(hs, ds, fscale = 0) {
  const n = ds.length
  const empty = {
    status: 'insufficient',
    value: null,
    error: null,
    window: -1,
    envelopeFirst: null,
    envelopeLast: null,
    sameSign: true,
    note: ''
  }
  if (n < 3) return empty

  const m = Math.max(2, Math.floor(n / 3))
  const envelopeFirst = envelope(ds.slice(0, m))
  const envelopeLast = envelope(ds.slice(-m))
  const tail = ds.slice(-m)

  // ---- ① 逐窗口外推，用「相邻外推值之差」挑最可信的那个窗口
  //
  // 不能只挑「三个差商相对差最小」的窗口：序列最末端掉进浮点噪声以后，
  // 连续三个噪声值经常恰好几乎相等，相对差为 0，外推出来的却是个
  // 只对噪声成立的结果（sin(0.7) 曾因此给出 2.8e-12 的假精度）。
  // 正确做法是看**外推值本身**是否稳定：
  //   - 窗口太粗：截断误差大，相邻外推值差别大；
  //   - 窗口太细：舍入误差大，相邻外推值差别也大；
  // 取「相邻外推值之差」最小的那个窗口，正好落在两者之间。
  const extrapolations = []
  for (let k = 2; k < n; k++) {
    const win = ds.slice(k - 2, k + 1)
    if (!win.every(isNum)) continue
    const { value } = richardsonFromSequence(win)
    if (isNum(value)) extrapolations.push({ k, value })
  }

  // 相邻外推值之差还要加上一个**舍入噪声下限**：
  // 在 h 很小的窗口里，差商本身已经只剩噪声，两个外推值可能碰巧逐位相同
  // （差为 0），那并不是收敛，只是噪声冻结。噪声量级约为 ε·|f|/h，
  // 把它计入「差」之后，真正的甜点（截断误差与舍入误差相当处）才会胜出。
  const noiseAt = (k) => {
    const h = hs[k]
    if (!(fscale > 0) || !(h > 0)) return 0
    return (4 * Number.EPSILON * fscale) / h
  }

  let pick = null
  let bestScore = Infinity
  for (let i = 1; i < extrapolations.length; i++) {
    const raw = Math.abs(extrapolations[i].value - extrapolations[i - 1].value)
    const score = raw + noiseAt(extrapolations[i].k)
    if (score < bestScore) {
      bestScore = score
      pick = { ...extrapolations[i], delta: raw, noise: noiseAt(extrapolations[i].k) }
    }
  }

  if (pick && isNum(pick.value)) {
    const mag = Math.max(Math.abs(pick.value), Number.MIN_VALUE)
    if (pick.delta <= 1e-2 * mag) {
      return {
        status: 'converged',
        value: pick.value,
        error: Math.max(pick.delta, pick.noise),
        window: pick.k,
        envelopeFirst,
        envelopeLast,
        sameSign: allSameSign(tail),
        note: ''
      }
    }
  }

  // ---- ② 上界趋于 0 ⇒ 极限是 0
  // 判据：末尾包络 ≤ 开头包络的 1/4，且末尾包络本身已经很小（相对整个序列的尺度）。
  const firstMag = Math.max(envelopeFirst, Number.MIN_VALUE)
  if (
    envelopeLast > 0 &&
    envelopeLast <= 0.25 * envelopeFirst &&
    envelopeLast <= 1e-6 * Math.max(1, firstMag)
  ) {
    return {
      status: 'zero',
      value: 0,
      error: envelopeLast,
      window: n - 1,
      envelopeFirst,
      envelopeLast,
      sameSign: allSameSign(tail),
      note: '差商在正负之间摆动，但幅度随 Δx 减小而趋于 0，因此极限为 0（误差不超过末尾幅度）'
    }
  }

  // ---- ③ 无界：末尾的**最小值**都在增长
  const minTail = Math.min(...tail.filter(isNum).map(Math.abs))
  if (envelopeLast >= 4 * firstMag && minTail >= 0.5 * firstMag) {
    return {
      status: 'diverging',
      value: null,
      error: null,
      window: n - 1,
      envelopeFirst,
      envelopeLast,
      sameSign: allSameSign(tail),
      note: '差商随 Δx 减小而持续增大，没有上界'
    }
  }

  // ---- ④ 其余一律当作振荡
  return {
    status: 'oscillatory',
    value: null,
    error: null,
    window: -1,
    envelopeFirst,
    envelopeLast,
    sameSign: allSameSign(tail),
    note: '差商随 Δx 减小不收敛'
  }
}

/**
 * 生成一列差商：h 每次减半，直到浮点再也无法把 x + h 与 x 区分开。
 *
 * @param {(h:number)=>{ok:boolean, quotient?:number, evals?:number}|null} sample
 *        返回 null 表示「这个步长不用再试了」（例如已经落到浮点分辨率以下）
 */
function collectSequence(sample, h0, maxSteps = 34) {
  const hs = []
  const ds = []
  let evals = 0
  let fscale = 0
  let h = h0
  for (let i = 0; i < maxSteps; i++) {
    const r = sample(h)
    if (r === null) break
    evals += r.evals ?? 1
    if (isNum(r.scale)) fscale = Math.max(fscale, Math.abs(r.scale))
    if (r.ok && isNum(r.quotient)) {
      hs.push(h)
      ds.push(r.quotient)
    }
    h /= 2
    if (!(h > 0)) break
  }
  return { hs, ds, evals, fscale }
}

// ---------------------------------------------------------------- 自适应导数

/**
 * Ridders / Richardson 自适应中心差分。
 *
 * 为什么不用固定步长：固定 h 的差商只是「某个尺度下的平均斜率」，
 * h 大时有截断误差，h 小时有浮点相消。这里在**一整个尺度范围**上采样，
 * 找到差商真正稳定的那一段再做外推；找不到稳定段就如实说「不收敛」。
 *
 * 特别地：Richardson 表算出一个有限数字**不等于**收敛。
 * sin(1000x) 在 0 处就是反例 —— 从 h₀ = 0.1 起步时整段都落在振荡区，
 * 外推表能给出 16.7 这种「看起来像数」的结果，但它没有任何意义。
 * 所以最终结论由 analyzeSequence 的跨尺度一致性给出。
 *
 * @returns {{ok:boolean, value:number|null, error:number|null,
 *            evals:number, converged:boolean, reason:string,
 *            status?:string}}
 */
export function richardsonDerivative(evaluate, x, opts = {}) {
  const X = Number(x)
  const h0 = Math.abs(Number(opts.h0 ?? 0.1))
  const maxSteps = Math.max(6, Math.min(48, Math.round(opts.steps ?? 34)))

  if (!isNum(X) || !(h0 > 0)) {
    return { ok: false, value: null, error: null, evals: 0, converged: false, reason: '基准点或初始步长无效' }
  }
  // 中心差商用的是 f(x ± h)，但「在 x 处可导」的前提是 f 在 x 处有定义。
  // 不检查这一条，就会给一个「函数在那里根本没有值」的点算出漂亮的导数。
  if (probe(evaluate, X) === null) {
    return { ok: false, value: null, error: null, evals: 1, converged: false, reason: '函数在该点无定义' }
  }

  const { hs, ds, evals, fscale } = collectSequence(
    (h) => {
      if (stepVanishes(X, h)) return null
      const a = probe(evaluate, X + h)
      const b = probe(evaluate, X - h)
      if (a === null || b === null) return { ok: false, evals: 2 }
      const q = (a - b) / (2 * h)
      const scale = Math.max(Math.abs(a), Math.abs(b))
      return isNum(q)
        ? { ok: true, quotient: q, evals: 2, scale }
        : { ok: false, evals: 2, scale }
    },
    h0,
    maxSteps
  )

  if (ds.length < 3) {
    return { ok: false, value: null, error: null, evals, converged: false, reason: '基准点两侧取不到足够的函数值' }
  }

  const a = analyzeSequence(hs, ds, fscale)
  if (a.status === 'converged') {
    return { ok: true, value: a.value, error: a.error, evals, converged: true, status: a.status, reason: '' }
  }
  if (a.status === 'zero') {
    return { ok: true, value: 0, error: a.error, evals, converged: true, status: a.status, reason: a.note }
  }
  return {
    ok: false,
    value: null,
    error: null,
    evals,
    converged: false,
    status: a.status,
    reason:
      a.status === 'diverging'
        ? '中心差商随 Δx 减小而增大，没有有限极限'
        : '中心差商在多个尺度上都不稳定，无法给出可靠的导数'
  }
}

/**
 * 依次尝试几个初始步长，返回**跨尺度一致**的那个结果。
 *
 * 只试一个 h₀ 是不够的：h₀ 太大会整段落在振荡区（sin(1000x)），
 * h₀ 太小会整段掉进浮点噪声（高阶函数）。所以从大到小试一串，
 * 优先取「收敛且误差最小」的；全都不收敛就如实失败。
 */
export function adaptiveDerivative(evaluate, x, opts = {}) {
  const base = Math.abs(Number(opts.h0 ?? 0.1))
  // 步长阶梯从 O(1) 开始往下走，**不能只从调用方给的小 h₀ 往下走**。
  // 原因：|f| 很大时（1e9 + x），小步长会被相消吃光 ——
  // h = 1e-2 时 f(x+h) − f(x) 的误差是 ulp(1e9)/h ≈ 1.2e-5，
  // 而 h = 1 时同样的误差只有 1.2e-7。窗口太小反而更不准。
  const anchor = Math.max(base, 1)
  const ladder = [1, 0.1, 0.01, 1e-3, 1e-4].map((k) => anchor * k)
  const tried = []
  let evals = 0

  for (const h0 of ladder) {
    const r = richardsonDerivative(evaluate, x, { ...opts, h0 })
    evals += r.evals
    tried.push(r)
    if (r.ok && r.converged) {
      // 找到了一个收敛结果就先用它；继续往下试一步，看更小的 h₀ 是否给出
      // 同一个值 —— 两个尺度给同一个数，才叫「跨尺度一致」。
      const next = richardsonDerivative(evaluate, x, { ...opts, h0: h0 * 0.1 })
      evals += next.evals
      if (next.ok && next.converged && isNum(next.value)) {
        const mag = Math.max(Math.abs(r.value), Math.abs(next.value), Number.MIN_VALUE)
        if (Math.abs(r.value - next.value) <= 1e-2 * mag) {
          return { ...r, value: next.error < r.error ? next.value : r.value, evals }
        }
        // 两个尺度不一致 ⇒ 这个点对步长太敏感，不能当成可靠结果
        return {
          ok: false,
          value: null,
          error: null,
          evals,
          converged: false,
          status: 'unstable',
          reason: '中心差商在不同步长下给出不同结果，无法确认收敛'
        }
      }
      return { ...r, evals }
    }
  }

  const last = tried[tried.length - 1]
  return {
    ok: false,
    value: null,
    error: null,
    evals,
    converged: false,
    status: last?.status ?? 'insufficient',
    reason: last?.reason || '所有初始步长都无法求值'
  }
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
 *  - 'ok'          收敛到有限值（附误差估计；极限为 0 时 kind = 'zero'）
 *  - 'infinite'    差商无界增长（垂直切线 / 无穷间断）
 *  - 'oscillatory' 差商随 h 减小不收敛
 *  - 'undefined'   该侧根本取不到函数值（定义域边界）
 *
 * 两个曾经的坑，这里都堵上了：
 *  1. 原来用「差商绝对值 > 1e10 就算无界」——那是错的，
 *     1e11·x 的导数就是 1e11，它完全正常。现在只看跨尺度增长趋势。
 *  2. 原来把初始窗口固定在 1e-2。对 log(x) 在 x = 1e-5 这种
 *     「离定义域边界只有 1e-5」的点，整个窗口都跨在定义域外面，
 *     于是被误判成「该侧无定义」。现在初始步长会先按 |x| 收一收，
 *     采样过程中遇到定义域外的点也只是跳过并继续缩小，不会立刻下结论。
 */
export function oneSidedDerivative(evaluate, x, side, opts = {}) {
  const X = Number(x)
  const dir = side === 'left' ? -1 : 1
  const base = Math.abs(Number(opts.h0 ?? 1e-2))
  const maxSteps = Math.max(6, Math.min(48, Math.round(opts.steps ?? 34)))

  if (!isNum(X) || !(base > 0)) return failOne('基准点或初始步长无效')

  const fx = probe(evaluate, X)
  if (fx === null) return failOne('函数在该点无定义', 'undefined', { evals: 1 })

  // 离 0 很近时，窗口必须比 |x| 更小，否则整段都落在定义域外
  const h0 = Math.abs(X) > 1e-9 ? Math.min(base, Math.abs(X) / 4) : base

  let vanished = 0
  const { hs, ds, evals, fscale } = collectSequence(
    (h) => {
      const xh = X + dir * h
      if (xh === X) {
        vanished++
        return null
      }
      const fh = probe(evaluate, xh)
      // 该步长落到定义域外：记一次求值，继续缩小步长再试
      if (fh === null) return { ok: false, evals: 1 }
      // 左导数是 [f(x) − f(x−h)]/h，右导数是 [f(x+h) − f(x)]/h。
      // 两者差一个符号，除以 dir 正好统一 —— 不能都写成 (f(x+h) − f(x))/h，
      // 否则 |x| 在 0 处的左导数会被算成 +1。
      const q = (fh - fx) / (dir * h)
      const scale = Math.max(Math.abs(fh), Math.abs(fx))
      return isNum(q)
        ? { ok: true, quotient: q, evals: 1, scale }
        : { ok: false, evals: 1, scale }
    },
    h0,
    maxSteps
  )

  if (ds.length < 3) {
    // 全部步长都因为 x ± h === x 而作废 ⇒ 分辨率不足，而不是没有定义
    if (vanished > 0 && ds.length === 0) {
      return failOne('Δx 已小于该点的浮点分辨率：x ± Δx 与 x 相等，差商无法计算', 'resolution', { evals })
    }
    return failOne('该侧没有足够的函数值', 'undefined', { evals })
  }

  const a = analyzeSequence(hs, ds, fscale)

  if (a.status === 'converged' || a.status === 'zero') {
    return {
      ok: true,
      status: 'ok',
      kind: a.status === 'zero' ? 'zero' : 'finite',
      value: a.value,
      error: a.error,
      sign: Math.sign(a.value) || 0,
      slope: null,
      sequence: ds.slice(),
      evals,
      note: a.note,
      reason: ''
    }
  }

  if (a.status === 'diverging') {
    return {
      ok: false,
      status: 'infinite',
      kind: 'infinite',
      value: null,
      error: null,
      sign: Math.sign(ds[ds.length - 1]) || 1,
      sameSign: a.sameSign,
      slope: null,
      sequence: ds.slice(),
      evals,
      reason: a.sameSign
        ? '差商随 Δx 减小而无界增长（垂直切线）'
        : '差商随 Δx 减小而无界增长，且两侧符号相反（尖点）'
    }
  }

  if (a.status === 'oscillatory') {
    return {
      ok: false,
      status: 'oscillatory',
      kind: 'oscillatory',
      value: null,
      error: null,
      sign: 0,
      spread: a.envelopeLast,
      slope: null,
      sequence: ds.slice(),
      evals,
      reason: '差商随 Δx 减小不收敛（振荡），该侧导数不存在'
    }
  }

  return failOne('该侧没有足够的函数值', 'undefined', { evals })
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
 *  - 'uncertain'  有限采样无法判断
 *
 * 判据全部是**跨尺度**的。这里没有任何「|f| > 1e8 就算无穷间断」这类
 * 绝对大小阈值 —— 那种判据在数学上不成立：常数函数 1e9 既连续又处处可导，
 * exp(x) 在 x = 21 处（f ≈ 1.3e9）同样连续可导。
 */
const CONT_LEVELS = 48

/** 某一层窗口的左右差；一侧取不到值时返回 null */
function levelDiff(level) {
  return level.l !== null && level.r !== null ? Math.abs(level.r - level.l) : null
}

/**
 * 左右差是否随窗口收缩而下降。
 *
 * 只要求「最后比最初小一半以上」，不要求全程单调 ——
 * 很陡但连续的函数（tanh(1e6·x)）在粗窗口下会有一段完全看不出变化的
 * 平台，直到窗口缩到过渡宽度以内才开始下降。要求全程单调会把这段平台
 * 判成跳跃，那正是之前的错误。
 */
function shrinksWithWindow(seq) {
  const s = seq.filter(isNum)
  if (s.length < 2) return false
  const first = s[0]
  const last = s[s.length - 1]
  if (last === 0 || first === 0) return true
  return last <= 0.5 * first
}

/**
 * 一侧的 |f| 是否随窗口收缩而无界增长。
 *
 * 三个条件缺一不可：
 *  ① 单调不减（容许 2% 抖动）—— 排除振荡；
 *  ② 总体至少翻倍 —— 排除「只是比较大」的常值函数（1e9 的常数函数就在这里被排除）；
 *  ③ 增量不衰减 —— 排除「趋于有限值」的连续函数（tanh(1e6·x) 在这里被排除）。
 *
 * 这里**没有**任何「|f| > 1e8 就算无穷」的绝对阈值：
 * 那种判据会把 exp(x) 在 x = 21（f ≈ 1.3e9）判成无穷间断。
 */
function growsWithoutBound(vals) {
  const v = vals.filter(isNum).map(Math.abs)
  if (v.length < 4) return false
  const tail = v.slice(-Math.min(v.length, 10))
  for (let i = 1; i < tail.length; i++) {
    if (tail[i] < 0.98 * tail[i - 1]) return false
  }
  const first = tail[0]
  const last = tail[tail.length - 1]
  if (!(last >= 2 * first)) return false
  const inc = []
  for (let i = 1; i < tail.length; i++) inc.push(tail[i] - tail[i - 1])
  const maxInc = Math.max(...inc)
  if (!(maxInc > 0)) return false
  return inc[inc.length - 1] >= 0.3 * maxInc
}

export function inspectContinuity(evaluate, x, opts = {}) {
  const X = Number(x)
  if (!isNum(X)) {
    return { ok: false, kind: 'undefined', at: null, left: null, right: null, near: null, far: null, evals: 0, reason: '基准点不是有效数字' }
  }

  const h = Math.max(Math.abs(Number(opts.h ?? 1e-4)), 1e-12)
  const at = probe(evaluate, X)
  let evals = 1

  // 窗口 h → h/4 → h/16 → …，最多 48 层（覆盖到 h ≈ 1e-33）。
  // 一直缩到「左右差开始稳定下降」为止：跳跃函数永远不下降，
  // 所以它会把 48 层全部走完 —— 这是有限采样能给出的最强证据。
  const levels = []
  for (let k = 0; k < CONT_LEVELS; k++) {
    const hk = h / Math.pow(4, k)
    if (!isNum(hk) || hk <= 0 || stepVanishes(X, hk)) break
    const l = probe(evaluate, X - hk)
    const r = probe(evaluate, X + hk)
    evals += 2
    levels.push({ h: hk, l, r })
    if (levels.length >= 5 && shrinksWithWindow(levels.map(levelDiff))) break
  }

  const base = {
    ok: true,
    at,
    left: levels[0]?.l ?? null,
    right: levels[0]?.r ?? null,
    farLeft: levels[1]?.l ?? null,
    farRight: levels[1]?.r ?? null,
    evals,
    h
  }

  const hasL = levels.some((v) => v.l !== null)
  const hasR = levels.some((v) => v.r !== null)

  if (!hasL && !hasR) {
    return { ...base, ok: false, kind: 'undefined', near: null, far: null, reason: '两侧都取不到函数值' }
  }

  // ① 无穷间断：只看跨尺度增长趋势，不看数值大小本身
  if (growsWithoutBound(levels.map((v) => v.l)) || growsWithoutBound(levels.map((v) => v.r))) {
    return { ...base, kind: 'infinite', near: null, far: null, reason: '|f| 随窗口收缩而无界增长' }
  }

  // ② 只有一侧有值。注意：**必须是所有层都只有一侧**。
  //    初始窗口跨在定义域边界上（log 在 1e-5、sqrt 在 1e-8）时，
  //    缩小窗口后另一侧就能取到值，那就不是边界点。
  if (!hasL || !hasR) {
    if (at === null) {
      return { ...base, kind: 'boundary', near: null, far: null, reason: '只有一侧有定义' }
    }
    return {
      ...base,
      kind: 'boundary',
      definedSide: hasL ? 'left' : 'right',
      near: null,
      far: null,
      reason: '定义域边界，只有一侧有定义'
    }
  }

  const both = levels.filter((v) => v.l !== null && v.r !== null)
  const diffSeq = both.map(levelDiff)
  const near = diffSeq.length ? diffSeq[0] : null
  const far = diffSeq.length > 1 ? diffSeq[diffSeq.length - 1] : null

  if (both.length < 2) {
    return { ...base, kind: 'uncertain', near, far, reason: '两侧同时可用的窗口太少，无法判断连续性' }
  }

  const shrinks = shrinksWithWindow(diffSeq)

  if (at === null) {
    if (shrinks) {
      return { ...base, kind: 'removable', near, far, reason: '左右极限存在且相等，但函数值缺失' }
    }
    return { ...base, kind: 'jump', near, far, reason: '左右极限不相等' }
  }

  if (!shrinks) {
    return { ...base, kind: 'jump', near, far, reason: '左右极限不相等' }
  }

  // ③ 连续。再确认函数值本身是否等于极限（函数值被单独改动过 ⇒ 可去间断）。
  //    判据同样是跨尺度的：|f(x) − f(x±h)| 不随窗口收缩 ⇒ 极限 ≠ 函数值。
  const dev = (v) => Math.max(Math.abs(at - v.l), Math.abs(at - v.r))
  const dCoarse = dev(both[0])
  const dFine = dev(both[both.length - 1])
  const localScale = Math.max(
    Math.abs(at),
    Math.abs(both[0].l),
    Math.abs(both[0].r),
    Math.abs(both[both.length - 1].l),
    Math.abs(both[both.length - 1].r),
    Number.MIN_VALUE
  )
  if (dCoarse > 1e-6 * localScale && dFine > 0.5 * dCoarse) {
    return { ...base, kind: 'removable', near, far, reason: '函数值不等于该点的极限' }
  }

  return { ...base, kind: 'continuous', near, far, reason: '' }
}

// ---------------------------------------------------------------- 可导性判定

/**
 * 检查导函数在 x 处是否连续（不是函数 f 的连续性）。
 *
 * 返回三态，**允许 null**：
 *  - true   偏离量随邻域缩小稳定塌到舍入噪声量级 ⇒ 导函数连续
 *  - false  偏离量不随邻域缩小，稳定停在某一量级 ⇒ 导函数不连续
 *  - null   数值上无法可靠判断（尺度不足、定义域受限、噪声淹没、饱和）
 *
 * 为什么不能只比两个固定邻域：
 *  v0.3.1 用「x±1e-2 与 x±1e-3 的差商偏离量」比较，且差商步长固定为
 *  max(1e-7, |x|·1e-5)。这有两个致命缺陷：
 *
 *  1. **差商步长与函数量级脱钩**。1e9 + x 的 |f| ≈ 1e9，ulp ≈ 1.2e-7，
 *     用 h = 1e-7 做中心差商，分子 f(x+h) − f(x−h) = 2e-7 只跨了 1.7 个 ulp，
 *     结果被舍入噪声完全支配（得到 0 或 2），于是「导函数恒为 1 且连续」
 *     被判成不连续。
 *  2. **邻域尺度与函数特征尺度脱钩**。tanh(1e6·x) 的导函数在 0 处连续，
 *     但它在 |x| ≲ 1e-6 之内就从 1e6 掉到 0。用 1e-2、1e-3 两个邻域去看，
 *     两处的导数都已经饱和到 0，与 f′(0) = 1e6 的偏离量恒为 1e6 —— 看起来
 *     像「跳变」，其实是采样尺度根本没进到过渡区。
 *
 * 现在的做法：
 *  - 邻域取 13 档几何阶梯 d = 1e-2 … 1e-14，逐档把 d 缩小 10 倍；
 *  - 每档在 x−d 与 x+d 两侧各用**两个**差分步长：
 *      · 粗步长 h = d/2 —— 分子跨的 ulp 多，抗舍入噪声，适合 |f| 很大的函数；
 *      · 细步长 h = d²/64 —— 窗口相对 d 极小（h/d = d/64），测的是 x±d 处的
 *        **局部**导数，而不是 [x−d, x+d] 上的区间平均。这一点是必需的：
 *        x²sin(1/x) 的导函数在 x 附近的振荡尺度是 x²，d/32 这种「与 d 成正比」
 *        的窗口仍然会把 cos(1/x) 平均掉，看起来像连续；只有 h ≪ d² 才分辨得出。
 *    两个步长各自减去自己的舍入噪声下限 8ε·|f|/(2h)；分母在舍入噪声里
 *    分不清（|q| 不超过噪声）的差商直接丢弃，不参与判断；
 *  - 用「末尾三档的中位数」与「开头三档的中位数」比较，判断偏离量是否收缩；
 *  - 分辨率守卫：采样点在双精度下必须真的互不相同，否则该档/该步长跳过；
 *  - 饱和守卫：最小尺度上差商仍远小于该点导数 ⇒ 尺度没分辨出局部变化，
 *    这种情况与「导数跳变」在数值上不可区分，返回 null 而不是 false。
 */
export function checkDerivativeContinuity(evaluate, x, derivative, opts = {}) {
  const X = Number(x)
  const blank = (note, rows = []) => ({
    continuous: null,
    deviation: rows.length ? rows[0].dev : null,
    scaled: rows.length ? rows[rows.length - 1].dev : null,
    samples: rows.map((r) => r.dev),
    rows,
    note
  })

  if (!isNum(X) || !isNum(derivative)) return blank('参数无效：需要有限的 x 与导数值。')
  if (typeof evaluate !== 'function') return blank('缺少可求值的函数。')

  const f = evaluate
  const D = Math.abs(derivative)
  const d0 = Math.abs(Number(opts.d0 ?? 1)) || 1
  const levels = Math.max(6, Math.floor(Number(opts.levels ?? 18)))

  const rows = []
  for (let k = 0; k < levels; k += 1) {
    const d = d0 * Math.pow(10, -k)
    // 分辨率守卫：邻域端点必须在双精度下真的离开 x
    if (X - d === X || X + d === X) continue

    // 在 p 处用步长 h 做中心差商。返回 null 表示这个步长「测不出东西」：
    // 采样点重合、函数无定义，或者差商整个埋在舍入噪声里。
    const slopeAt = (p, h) => {
      const p1 = p - h
      const p2 = p + h
      if (p1 === p2 || p1 === p || p2 === p) return null
      const a = f(p1)
      const b = f(p2)
      if (!isNum(a) || !isNum(b)) return null
      const q = (b - a) / (2 * h)
      if (!isNum(q)) return null
      const fscale = Math.max(Math.abs(a), Math.abs(b))
      // 分子绝对误差 ~ε·|f|，除以 2h 之后放大成差商的噪声下限
      const noise = (8 * Number.EPSILON * fscale) / (2 * h)
      // 分辨率必须显著低于关心的量级，否则这个差商说明不了任何事。
      // 1e9 + x 在 h 很小时分子只跨了 1 个 ulp，|q| 会随机落在 0 或 2 上 ——
      // 这种差商不能用，否则「导函数恒为 1」会被读成「导函数在跳」。
      if (!(noise <= 0.1 * Math.max(D, Math.abs(q)))) return null
      return { q, noise }
    }

    // 一侧的偏离量：粗/细两个步长各自扣掉噪声后取较大者。
    //  - `fine`  细步长是否可用：细步长是唯一能测到 x±d 处「局部」导数的那一档，
    //            它退化（d² 小到采样点重合或淹没在噪声里）时，剩下的粗步长会把
    //            振荡平均成 O(d)，看起来像「偏离量在收缩」，必须能识别出来。
    //  - `agree` 两个步长是否互相印证。若它们在同一侧读出完全不同的斜率，
    //            说明函数在尺度 d 上不平滑，粗步长的读数是区间平均，不可信。
    const sideDev = (p) => {
      const coarse = slopeAt(p, d / 2)
      const fine = slopeAt(p, (d * d) / 64)
      if (!coarse && !fine) return null
      let dev = 0
      let qmag = 0
      for (const s of [coarse, fine]) {
        if (!s) continue
        qmag = Math.max(qmag, Math.abs(s.q))
        dev = Math.max(dev, Math.max(0, Math.abs(s.q - derivative) - s.noise))
      }
      const agree =
        coarse && fine
          ? Math.abs(coarse.q - fine.q) <= 4 * (coarse.noise + fine.noise)
          : null
      return { dev, qmag, fine: Boolean(fine), agree }
    }

    const left = sideDev(X - d)
    const right = sideDev(X + d)
    if (!left || !right) continue
    rows.push({
      d,
      dev: Math.max(left.dev, right.dev),
      qmag: Math.max(left.qmag, right.qmag),
      fine: left.fine && right.fine,
      // 任一侧出现「粗/细不一致」就认为该档的粗步长不可信
      agree: left.agree === false || right.agree === false ? false : left.agree || right.agree
    })
  }

  if (rows.length < 5) {
    // 特例：导数本身是 0，且函数在最大邻域内取值完全不变 —— 局部是常数，导函数当然连续。
    if (D === 0) {
      const a = f(X - d0)
      const b = f(X + d0)
      const c = f(X)
      if (isNum(a) && isNum(b) && a === c && b === c) {
        return {
          continuous: true,
          deviation: 0,
          scaled: 0,
          samples: [],
          rows,
          note: '函数在该点邻域内取常数值，导函数恒为 0，因而连续。'
        }
      }
    }
    return blank(
      '可用的采样尺度不足（受浮点分辨率、定义域或舍入噪声限制），无法判断导函数是否连续。',
      rows
    )
  }

  const qmag = rows.reduce((m, r) => Math.max(m, r.qmag), 0)
  const scale = Math.max(D, qmag, Number.MIN_VALUE)
  for (const r of rows) r.rel = r.dev / scale

  const median = (arr) => {
    const s = [...arr].sort((p, q) => p - q)
    const m = s.length >> 1
    return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2
  }

  // 判定用哪些档：
  //  - 若所有档的粗/细步长都互相印证，粗步长可信，全阶梯可用（大 |f| 的平滑函数
  //    在深处只剩粗步长可用，这时正是靠它把偏离量压到噪声以下）；
  //  - 若出现过粗/细不一致（例如 x²sin(1/x)，粗步长把 cos(1/x) 平均掉了），
  //    则只用细步长仍可用的那些档，否则深处的粗步长读数会伪造出「在收缩」。
  const coarseTrusted = rows.every((r) => r.agree !== false)
  const core = rows.filter((r) => r.fine)
  const useRows = !coarseTrusted && core.length >= 3 ? core : rows
  const k = Math.min(3, Math.max(1, Math.floor(useRows.length / 2)))
  const headMed = median(useRows.slice(0, k).map((r) => r.rel))
  const tailMed = median(useRows.slice(-k).map((r) => r.rel))

  const base = {
    deviation: rows[0].dev,
    scaled: rows[rows.length - 1].dev,
    samples: rows.map((r) => r.dev),
    rows
  }

  // 饱和守卫：最小尺度上差商仍远小于该点导数 ⇒ 函数在采样尺度上「看起来是常数」，
  // 此时「导函数在这里跳变」与「尺度根本没进到过渡区」数值上不可区分，只能不下结论。
  const last = useRows[useRows.length - 1]
  if (D > 0 && last.qmag <= 1e-2 * D) {
    return {
      ...base,
      continuous: null,
      note: '在可用的最小尺度上，局部差商仍远小于该点的导数：采样尺度没有分辨出函数的局部变化，无法据此判断导函数是否连续。'
    }
  }

  if (tailMed <= Math.max(0.05 * headMed, 1e-6)) {
    return {
      ...base,
      continuous: true,
      note: '随采样邻域缩小，局部差商与该点导数的偏离量持续降到舍入噪声量级 ⇒ 导函数在该点连续。'
    }
  }
  if (tailMed >= 0.3 * headMed && tailMed >= 1e-3) {
    return {
      ...base,
      continuous: false,
      note: '随采样邻域缩小，局部差商与该点导数的偏离量始终停在同一量级，不趋于 0 ⇒ 导函数在该点不连续。'
    }
  }
  return {
    ...base,
    continuous: null,
    note: '偏离量随尺度的变化既不稳定趋于 0，也不稳定停在某一量级，无法可靠判断。'
  }
}

// ---------------------------------------------------------------- 补定义

/**
 * 把「补定义」包到一个求值函数上。
 *
 * 补定义只改变**一个点**的取值，不是给一段区间赋值。所以这里用严格相等
 * `x === patch.x`，绝不能用 `|x − patch.x| < ε`：
 *
 *  - ε 取得太小（1e-12）时，在 |x| 很大的地方 ulp 已经大于 ε，补定义根本
 *    落不到那个点上（例如 x = 1e6 时 ulp ≈ 1.2e-10）；
 *  - ε 取得够大时，又会把一整段区间都改成补定义值 —— 那已经不是在「补一个
 *    点」，而是换了一个函数。x²sin(1/x) 在 0 处补定义后，x = ±5e-13 处的
 *    函数值必须是 NaN（原函数在那里无定义），不能是补定义值。
 *
 * 绘图需要「让孤立点看得见」的容差，那是绘图层的职责，必须与数学求值分离，
 * 不能混进这里。
 */
export function withPatch(evaluate, patch) {
  if (typeof evaluate !== 'function') return evaluate
  const px = Number(patch?.x)
  const py = Number(patch?.y)
  if (!Number.isFinite(px) || !Number.isFinite(py)) return evaluate
  return (x) => (x === px ? py : evaluate(x))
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
 *  - 'resolution-limited'      （浮点分辨率不足，无法计算差商）
 */
export function classifyPoint(evaluate, x, opts = {}) {
  const X = Number(x)
  // 初始窗口取 O(1)。窗口太小对 |f| 很大的函数是灾难：
  // 1e9 + x 在 h = 1e-2 时，f(x+h) − f(x) 被 ulp(1e9) 吃掉了 1e-5 的相对精度。
  // 单侧导数会把这个窗口连续减半 26 次，够小的地方它自己会走到。
  const h0 = Math.abs(Number(opts.h0 ?? 1))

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

  if (L === 'resolution' || R === 'resolution') {
    // 差商算不出来不是因为「附近没有函数值」，而是因为 x ± Δx 在双精度下
    // 就等于 x（ulp 太大）。这是**数值分辨率**的限制，不是数学结论。
    return pack('uncertain', 'resolution-limited', {
      confidence: 'low',
      notes: [
        `该点 x ≈ ${X} 的量级使 x ± Δx 在双精度下等于 x（ulp ≈ ${Math.abs(X) * Number.EPSILON}），任何差商都会得到 0。`,
        '这是浮点分辨率的限制，不是数学上的孤立点，也不是「导数为 0」。'
      ]
    })
  }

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

  // 两侧都无界：还要看**增长方向**。
  // 同号（∛x 在 0 处两侧都 → +∞）是竖直切线；
  // 异号（两侧朝相反方向竖直）是尖点式的竖直切线，性质不同，不能混为一谈。
  if (L === 'infinite' && R === 'infinite') {
    const sameSign = left.sign === 0 || right.sign === 0 || left.sign === right.sign
    return pack('not-differentiable', sameSign ? 'vertical-tangent' : 'cusp', {
      notes: [
        sameSign
          ? '左右差商同号，且都随 Δx 减小而无界增长：切线竖直，不存在有限的导数。'
          : '左右差商异号，且都随 Δx 减小而无界增长：两侧朝相反方向竖直，该点不可导。'
      ]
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
  // 相对尺度只取**导数自身**的量级。
  // 曾经把 |f(x)| 也塞进来：1 + 1e-6·|x| 在 0 处 fx = 1，
  // 于是容差被抬到 1e-5，左右导数相差 2e-6 的尖角直接被判成「可导，导数 0」——
  // 函数整体上下平移就改变了可导性，这显然荒谬。
  const scale = Math.max(Math.abs(left.value), Math.abs(right.value), Number.MIN_VALUE)
  const errL = isNum(left.error) ? left.error : 0
  const errR = isNum(right.error) ? right.error : 0
  // |f(x)| 只用来估计**浮点噪声**（差商的分辨率约 ε·|f|/h），不参与相对尺度。
  const roundoff = 64 * Number.EPSILON * Math.max(Math.abs(fx ?? 0), scale)

  // 判等阈值里**没有固定的绝对下限**。
  // 原来写的是 Math.max(1, |L|, |R|) 再配 1e-5 —— 1e-8·|x| 在 0 处
  // 左右导数相差 2e-8，被那个 1e-5 直接吞掉，于是「尖角」被判成「可导」。
  //
  // 现在只有两条：**相对于导数自身量级**的 1e-5，以及两个误差估计之和。
  // 相对下限是浮点本身的极限：单侧差商是 O(h) 收敛的，即使做了外推，
  // 左右两个估计的差异也很难压到 1e-6 以下（exp(x) 在 x=21 处就是如此）。
  // 相对差小于 1e-5 的「尖角」在双精度下与光滑点无法区分，这是方法的边界，
  // 不是被放宽松的断言。
  const tol = Math.max(1e-5 * scale, 4 * (errL + errR), roundoff)

  if (diff > tol) {
    return pack('not-differentiable', 'corner', {
      notes: [
        `左导数 ≈ ${left.value}，右导数 ≈ ${right.value}，两者不相等。`,
        '左右导数存在但不相等 ⇒ 该点不可导（尖角）。'
      ]
    })
  }

  const sideMean = (left.value + right.value) / 2
  const sideErr = Math.max(errL, errR)
  const adaptive = adaptiveDerivative(evaluate, X, { h0: Math.min(0.1, Math.max(1e-3, h0)) })

  let derivative = null
  let derivativeError = null
  let confidence = 'high'
  const notes = []

  if (adaptive.ok) {
    const mag = Math.max(Math.abs(adaptive.value), Math.abs(sideMean), Number.MIN_VALUE)
    const gap = Math.abs(adaptive.value - sideMean)
    // 中心差商与左右导数必须互相印证。
    // 只因为 Richardson 外推凑出一个有限值就宣布「收敛成功」是不可靠的：
    // sin(1000·x) 在 0 处曾因此得到 273，而左右导数都是 1000.017。
    if (gap > Math.max(2e-2 * mag, 8 * sideErr)) {
      const alt = adaptiveDerivative(evaluate, X, {
        h0: Math.min(0.5, Math.max(1e-4, h0 * 10))
      })
      if (alt.ok && Math.abs(alt.value - sideMean) <= Math.max(2e-2 * mag, 8 * sideErr)) {
        derivative = alt.value
        derivativeError = alt.error
      } else {
        return pack('uncertain', 'unreliable', {
          confidence: 'low',
          notes: [
            `中心差商 ≈ ${adaptive.value}，左右导数 ≈ ${sideMean}，两者严重不一致。`,
            '有限采样无法确认导数，该点按「不确定」处理，不给出具体数值。'
          ]
        })
      }
    } else {
      derivative = adaptive.value
      derivativeError = adaptive.error
    }
  } else {
    // 中心差商不收敛，但左右导数一致 ⇒ 数学上仍可导，只是数值证据弱一些
    derivative = sideMean
    derivativeError = sideErr
    confidence = 'low'
    notes.push('中心差商在该点不收敛，导数取自左右导数的平均（误差估计偏保守）。')
  }

  const dCont = checkDerivativeContinuity(evaluate, X, derivative, opts)

  if (dCont.continuous === false) {
    notes.push('f 在该点可导，但导函数在这里不连续 —— 可导不蕴含导函数连续。')
  }

  // 相对误差只在导数本身明显大于误差棒时才有意义。
  // 导数恰好为 0（例如 x² 在 0 处，估计 0 ± 7e-15）时用相对误差会得到
  // 「无穷大」，把极好的估计标成 low —— 这是尺度选择的错误，不是精度不够。
  const relErr = isNum(derivativeError)
    ? Math.abs(derivative) > derivativeError
      ? derivativeError / Math.abs(derivative)
      : 0
    : null
  if (relErr !== null && relErr > 0.1) confidence = 'low'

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
    confidence,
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
 *
 * **参照值从哪来，是这里最容易出错的地方。**
 *
 * 旧实现只要调用方没给解析导数，就拿 adaptiveDerivative 的结果当参照值。
 * 于是在 |x| 的 0 处，中心差商恒等于 0，自适应算法也返回 0，
 * 界面上就出现了一条「误差 = |差商 − 0|」的曲线 —— 看上去像模像样，
 * 实际上那个「真实导数 0」根本不存在。学生只会学到一个错误结论。
 *
 * 现在的规则：
 *  - 调用方给了解析导数（预设提供，且已确认在该点有定义）⇒ referenceSource = 'exact'
 *  - 调用方明确告知该点可导（opts.differentiable === true）⇒ 才用数值结果当参照值，
 *    referenceSource = 'adaptive'，并在界面上标明「不是解析值」
 *  - 其余情况一律 reference = null。差商本身照常展示（学生需要看到
 *    左右差商各自怎么变），但不给误差、不给最优步长、不给「真实导数」。
 *
 * @param {(x:number)=>number} evaluate
 * @param {number} x
 * @param {number[]} hs
 * @param {{reference?:number, differentiable?:boolean}} [opts]
 */
export function sweepQuotient(evaluate, x, hs, opts = {}) {
  const exact = isNum(opts.reference) ? opts.reference : null
  let reference = exact
  let referenceSource = exact !== null ? 'exact' : 'none'
  let reason = ''

  if (exact === null) {
    const verdict = opts.differentiable
    if (verdict === true) {
      const a = adaptiveDerivative(evaluate, x, { h0: 0.1 })
      if (a.ok) {
        reference = a.value
        referenceSource = 'adaptive'
      } else {
        reason = '数值导数本身不收敛，无法给出参照值'
      }
    } else if (verdict === false) {
      reason =
        '该点不可导（或函数在此无定义），差商没有可以比较的真实导数，因此不画误差曲线、也不给「最优 Δx」。中心差商能算出一个数，并不代表导数存在。'
    } else {
      reason = '尚未确认该点可导，因此不提供参照值。'
    }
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

  return {
    rows,
    reference,
    referenceSource,
    hasReference: reference !== null,
    reason
  }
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
    isolated: [],
    evals: 0,
    dx: 0,
    count: 0,
    reason
  }
}

/**
 * 按 null 切段。
 *
 * 只有一个点的「段」不丢弃 —— 那是真实存在但被两侧断点夹住的孤立值，
 * 为了画线方便把它删掉，等于凭空改写了导函数。这里把它单独放进
 * `isolated`，绘图层可以画成一个点。
 */
function buildCurve(xs, ys, kinds, count) {
  const segments = []
  const breaks = []
  const isolated = []
  let cur = null
  let runStart = -1

  const flush = () => {
    if (!cur) return
    if (cur.xs.length >= 2) segments.push(cur)
    else if (cur.xs.length === 1) isolated.push({ x: cur.xs[0], y: cur.ys[0] })
    cur = null
  }

  for (let i = 0; i < count; i++) {
    if (ys[i] === null) {
      flush()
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
  flush()
  if (runStart >= 0) breaks.push({ x: xs[runStart], kind: kinds[runStart] })

  return { segments, breaks, isolated }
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
  const h = Math.max(dx * 0.5, Number.MIN_VALUE)
  const breakAt = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []

  // 先粗扫一遍拿到函数在显示区间上的量级。
  // 所有「跳变」判据都以这个量级为参照，**不以 1 为参照** ——
  // 否则 1e-8·sin(x) 和 1e8·sin(x) 会得到完全不同的绘图结果。
  let amplitude = 0
  const coarse = 33
  for (let i = 0; i < coarse; i++) {
    const x = xmin + ((xmax - xmin) * i) / (coarse - 1)
    const v = probe(evaluate, x)
    if (v === null) continue
    const a = Math.abs(v)
    if (a > amplitude) amplitude = a
  }
  const amp = amplitude > 0 ? amplitude : Number.MIN_VALUE

  const xs = new Array(count)
  const ys = new Array(count).fill(null)
  const kinds = new Array(count).fill('ok')
  let evals = coarse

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
    const fL4 = probe(evaluate, x - h / 4)
    const fR4 = probe(evaluate, x + h / 4)
    evals += 6
    if (fL === null || fR === null || fL2 === null || fR2 === null || fL4 === null || fR4 === null) {
      kinds[i] = 'undefined'
      continue
    }

    // 间断判据：左右差必须**不随窗口缩小而缩小**。
    // 连续函数（哪怕很陡）在 h → h/2 → h/4 时差值也跟着减半；
    // 跳跃函数的差值几乎不变。三层同时不变才算跳跃 ——
    // 只看一层会把 sin(20x) 这种「网格分辨不了但确实连续」的曲线切成碎渣。
    const span1 = Math.abs(fR - fL)
    const span2 = Math.abs(fR2 - fL2)
    const span3 = Math.abs(fR4 - fL4)
    if (
      span1 > 1e-9 * amp &&
      span2 > 0.7 * span1 &&
      span3 > 0.7 * span2
    ) {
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
    // 下限用差商自身的量级，而不是固定的 1e-3 ——
    // 否则 1e-8·|x| 的尖角会因为「差商太小」而被当成光滑点。
    const diff1 = Math.abs(fw1 - bw1)
    const diff2 = Math.abs(fw2 - bw2)
    const magQ = Math.max(Math.abs(bw1), Math.abs(fw1), Math.abs(bw2), Math.abs(fw2), Number.MIN_VALUE)
    if (diff1 > 1e-3 * magQ && diff2 > 0.7 * diff1) {
      kinds[i] = 'corner'
      continue
    }

    const d = (bw1 + fw1) / 2
    // 不再用 |d| > 1e12 这种绝对上限：1e11·x 的导数就是 1e11，
    // 它完全正常。只拦真正的 NaN / Infinity。
    if (!isNum(d)) {
      kinds[i] = 'blowup'
      continue
    }

    ys[i] = d
  }

  // 按 null 切段
  const { segments, breaks, isolated } = buildCurve(xs, ys, kinds, count)

  return {
    ok: true,
    xs,
    ys,
    kinds,
    segments,
    breaks,
    isolated,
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

  // 同 sampleDerivative：跳变判据以函数自身的量级为参照，不以 1 为参照。
  let amplitude = 0
  const coarse = 33
  for (let i = 0; i < coarse; i++) {
    const x = xmin + ((xmax - xmin) * i) / (coarse - 1)
    const v = probe(evaluate, x)
    if (v === null) continue
    const a = Math.abs(v)
    if (a > amplitude) amplitude = a
  }
  const amp = amplitude > 0 ? amplitude : Number.MIN_VALUE

  const xs = new Array(count)
  const ys = new Array(count).fill(null)
  const kinds = new Array(count).fill('ok')
  let evals = coarse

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

    // 与上一个可取值的点相比跳变太大 ⇒ 这里不连续，断开而不是连一条竖线。
    // 参照量级取 max(全局振幅, |v|, |prev|)，避免把「数值大但连续」的
    // 导函数（例如 1e6·cos x）误切成碎段。
    const prev = i > 0 ? ys[i - 1] : null
    if (prev !== null) {
      const span = Math.abs(v - prev)
      const scale = Math.max(amp, Math.abs(v), Math.abs(prev))
      if (span > 0.5 * scale && span > 1e-9 * amp) {
        kinds[i] = 'jump'
        continue
      }
    }

    ys[i] = v
  }

  const { segments, breaks, isolated } = buildCurve(xs, ys, kinds, count)

  return {
    ok: true,
    xs,
    ys,
    kinds,
    segments,
    breaks,
    isolated,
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
 *   误差 = Δy − dy
 *
 * 注意误差的量级：一般可微函数只保证 Δy − dy = o(Δx)，
 * 不能写成 O(Δx²)。只有 f 在 x 处二阶可导（f″ 存在）时才有
 *   Δy − dy = ½f″(x)(Δx)² + o((Δx)²)，
 * 界面上的「误差 ∝ Δx²」必须连同这个前提一起说。
 *
 * 浮点边界：
 *  - x + Δx === x 时，真实增量在双精度下无法表示，Δy 恒为 0 —— 这是
 *    分辨率不足，不是「函数没变」，必须明确报错，不能给出 error = 0；
 *  - 增量或线性主部出现 NaN / Infinity 时同样报错。
 *
 * @returns {{ok:boolean, x:number, dx:number, f0:number|null, f1:number|null,
 *            dy:number|null, dyLinear:number|null, error:number|null,
 *            relativeError:number|null, derivative:number|null, reason:string,
 *            degraded:boolean}}
 */
export function linearApproximation(evaluate, x, dx, derivative) {
  const X = Number(x)
  const H = Number(dx)
  const D = isNum(derivative) ? derivative : null

  const fail = (reason, extra = {}) => ({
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
    reason,
    degraded: false,
    ...extra
  })

  if (!isNum(X) || !isNum(H)) return fail('基准点或 Δx 不是有效数字')

  const f0 = probe(evaluate, X)
  if (f0 === null) return fail('函数在该点无定义', { f0 })

  if (H === 0) {
    // Δx = 0 时 Δy 与 dy 都是**恒等**的 0（不是浮点误差，也不是近似值）。
    return {
      ok: true,
      x: X,
      dx: 0,
      f0,
      f1: f0,
      dy: 0,
      dyLinear: 0,
      error: 0,
      relativeError: null,
      derivative: D,
      reason: 'Δx = 0：Δy 与 dy 恒等于 0',
      degraded: false
    }
  }

  if (stepVanishes(X, H)) {
    return fail('Δx 已小于该点的浮点分辨率：x + Δx 在双精度下等于 x，Δy 无法测量', { f0 })
  }

  const f1 = probe(evaluate, X + H)
  if (f1 === null) return fail('f(x + Δx) 取不到值', { f0 })

  const dy = f1 - f0
  const dyLinear = D === null ? null : D * H
  if (!isNum(dy)) return fail('Δy 出现 NaN / Infinity', { f0, f1 })
  if (dyLinear !== null && !isNum(dyLinear)) {
    return fail('线性主部 f′(x)·Δx 出现 NaN / Infinity', { f0, f1 })
  }

  const error = dyLinear === null ? null : dy - dyLinear
  if (error !== null && !isNum(error)) {
    return fail('Δy − dy 出现 NaN / Infinity', { f0, f1, dy, dyLinear })
  }

  // 相消：Δy 被舍入成 0，但线性主部明显不为 0。
  // 这时 Δy 的绝对值已经没有意义，误差曲线在这一段不可信。
  const cancelled = dy === 0 && dyLinear !== null && dyLinear !== 0

  const relativeError = error === null || dy === 0 ? null : Math.abs(error / dy)

  return {
    ok: error !== null,
    x: X,
    dx: H,
    f0,
    f1,
    dy,
    dyLinear,
    error,
    relativeError,
    derivative: D,
    reason: cancelled ? 'Δy 在双精度下被舍入成 0（相消），这一点的误差不可信' : '',
    degraded: cancelled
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
