/**
 * ============================================================
 * 数学内核 · 变上限积分 F(x) = ∫_a^x f(t) dt
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM。
 * 只接受 evaluate(x) 回调，绝不使用绘图采样 / 裁剪后的数据。
 *
 * 与 integration.js 共用同一套「宁可说不确定，也不给错数」的约定：
 *  1. 某一段算不出来时，该点及**该方向上它之后的所有点**都是「未知」，
 *     不是 0，也不是前一段的值。累积量一旦断了，后面就不可能有值。
 *  2. 差商与数值导数一律独立计算，绝不用 f(x) 冒充 F′(x) ——
 *     那会让「验证基本定理」变成「假设基本定理」。
 *  3. 所有容差都是相对量；不设绝对阈值去合并点。
 * ============================================================
 */

// 显式写 .js 后缀：内核要能被 node --test 直接加载，不能依赖打包器的后缀补全
import { adaptiveSimpson, detectSingularities, makeBudget } from './integration.js'

/** 默认采样点数（F 曲线的横向分辨率） */
export const DEFAULT_SAMPLES = 401

/** 一张累积表的默认求值预算 */
export const DEFAULT_BUDGET = 60000

/** 单段积分的默认精度 */
const SEG_RELTOL = 1e-10
const SEG_ABSTOL = 1e-14

/** 差商 / 差分类计算要更严，否则小 h 下的相消误差会盖住真实误差 */
const DERIV_RELTOL = 1e-12
const DERIV_ABSTOL = 1e-15

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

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

/**
 * 单段积分。
 *
 * @returns {{value:number|null, error:number|null, status:'ok'|'gap'|'exhausted', evals:number}}
 *   `gap` 表示这一段根本算不出来（无定义 / 溢出 / 未收敛），
 *   `exhausted` 表示预算用完 —— 两者都要转成「未知」，但提示文案不同。
 */
export function integrateBetween(evaluate, a, b, opts = {}) {
  const A = Number(a)
  const B = Number(b)
  if (!isNum(A) || !isNum(B)) {
    return { value: null, error: null, status: 'gap', evals: 0, reason: 'invalid' }
  }
  if (A === B) return { value: 0, error: 0, status: 'ok', evals: 0, reason: '' }

  // 段内先粗扫几个点：函数在这里根本没定义的话，没必要去烧预算
  const PRE = 6
  let preEvals = 0
  for (let i = 1; i < PRE; i++) {
    preEvals++
    if (probe(evaluate, A + ((B - A) * i) / PRE) === null) {
      return { value: null, error: null, status: 'gap', evals: preEvals, reason: 'undefined' }
    }
  }

  const r = adaptiveSimpson(evaluate, A, B, {
    budget: opts.budget,
    relTol: opts.relTol ?? SEG_RELTOL,
    absTol: opts.absTol ?? SEG_ABSTOL,
    maxDepth: opts.maxDepth
  })

  if (r.ok && isNum(r.value)) {
    return {
      value: r.value,
      error: isNum(r.error) ? r.error : 0,
      status: 'ok',
      evals: r.evals + preEvals,
      reason: ''
    }
  }

  // 预算耗尽有两种完全不同的原因，不能混为一谈：
  //   a) 函数在段内无界（如 1/x 跨过 0）—— 积分真的不存在；
  //   b) 只是这一段太难算 —— 加大预算还有救。
  // 用奇点探测区分，代价只在失败时才付。
  if (r.status === 'exhausted' && opts.diagnose !== false) {
    const sing = detectSingularities(evaluate, A, B, { scanCount: 81 })
    if (sing.singularities.some((s) => s.integrable === false)) {
      return {
        value: null,
        error: null,
        status: 'gap',
        evals: r.evals + preEvals + sing.evals,
        reason: 'divergent'
      }
    }
  }

  return {
    value: null,
    error: null,
    status: r.status === 'exhausted' ? 'exhausted' : 'gap',
    evals: r.evals + preEvals,
    reason: r.status
  }
}

function emptyTable(lower, xmin, xmax, reason) {
  return {
    ok: false,
    lower,
    xmin,
    xmax,
    xs: [],
    values: [],
    errors: [],
    statuses: [],
    anchor: -1,
    evals: 0,
    truncated: false,
    broken: false,
    reason
  }
}

/**
 * 建立累积积分表：一次扫描算出整条 F(x) 曲线。
 *
 * 关键点：F 只依赖 (f, 下限, x 的取值范围)，**与当前积分上限 x 无关**。
 * 所以拖动上限时不需要重算这张表 —— 这是本实验不卡顿的根本原因。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{lower:number, xmin:number, xmax:number, count?:number,
 *          budget?:number|object, relTol?:number, absTol?:number}} opts
 */
export function buildAccumulation(evaluate, opts = {}) {
  const lower = Number(opts.lower)
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const count = Math.max(3, Math.min(4001, Math.round(opts.count ?? DEFAULT_SAMPLES)))

  if (!isNum(lower) || !isNum(xmin) || !isNum(xmax) || !(xmax > xmin)) {
    return emptyTable(lower, xmin, xmax, '积分下限或区间不是有效数字')
  }

  const budget = opts.budget && typeof opts.budget === 'object' ? opts.budget : makeBudget(opts.budget ?? DEFAULT_BUDGET)
  const seg = {
    budget,
    relTol: opts.relTol ?? SEG_RELTOL,
    absTol: opts.absTol ?? SEG_ABSTOL
  }

  // ---- 1. 均匀网格 ----
  const xs = new Array(count)
  for (let i = 0; i < count; i++) xs[i] = xmin + ((xmax - xmin) * i) / (count - 1)
  xs[count - 1] = xmax

  // ---- 2. 把下限插进网格，保证 F(lower) = 0 是精确的 ----
  let anchor = -1
  if (lower >= xmin && lower <= xmax) {
    let ins = xs.findIndex((x) => x >= lower)
    if (ins < 0) ins = xs.length - 1
    if (Math.abs(xs[ins] - lower) < 1e-15) {
      xs[ins] = lower
      anchor = ins
    } else {
      xs.splice(ins, 0, lower)
      anchor = ins
    }
  }

  const n = xs.length
  const values = new Array(n).fill(null)
  const errors = new Array(n).fill(null)
  const statuses = new Array(n).fill('gap')

  let evals = 0
  let truncated = false

  if (anchor < 0) {
    // 下限落在显示区间之外：先算出最近端点的 F，再向另一端累积。
    // 这时「整条曲线」都是相对这个端点平移出来的，仍然正确，只是多一次积分。
    const endIdx = lower < xmin ? 0 : n - 1
    const r = integrateBetween(evaluate, lower, xs[endIdx], seg)
    evals += r.evals
    if (r.status !== 'ok') {
      return {
        ...emptyTable(lower, xmin, xmax, '下限到显示区间端点之间无法积分'),
        xs,
        values,
        errors,
        statuses,
        anchor: endIdx,
        evals,
        truncated: r.status === 'exhausted'
      }
    }
    values[endIdx] = r.value
    errors[endIdx] = r.error
    statuses[endIdx] = 'ok'
    anchor = endIdx
  } else {
    values[anchor] = 0
    errors[anchor] = 0
    statuses[anchor] = 'ok'
  }

  // ---- 3. 向右累积 ----
  let carry = values[anchor]
  let carryErr = errors[anchor]
  let dead = false
  for (let i = anchor + 1; i < n; i++) {
    if (dead) {
      statuses[i] = 'gap'
      continue
    }
    const r = integrateBetween(evaluate, xs[i - 1], xs[i], seg)
    evals += r.evals
    if (r.status !== 'ok') {
      // 断了就是断了：后面的 F 值不可能再恢复，全部留空
      dead = true
      statuses[i] = r.status === 'exhausted' ? 'exhausted' : 'gap'
      if (r.status === 'exhausted') truncated = true
      continue
    }
    carry += r.value
    carryErr += r.error
    values[i] = carry
    errors[i] = carryErr
    statuses[i] = 'ok'
  }

  // ---- 4. 向左累积（反向积分，取负号）----
  carry = values[anchor]
  carryErr = errors[anchor]
  dead = false
  for (let i = anchor - 1; i >= 0; i--) {
    if (dead) {
      statuses[i] = 'gap'
      continue
    }
    const r = integrateBetween(evaluate, xs[i], xs[i + 1], seg)
    evals += r.evals
    if (r.status !== 'ok') {
      dead = true
      statuses[i] = r.status === 'exhausted' ? 'exhausted' : 'gap'
      if (r.status === 'exhausted') truncated = true
      continue
    }
    carry -= r.value
    carryErr += r.error
    values[i] = carry
    errors[i] = carryErr
    statuses[i] = 'ok'
  }

  const broken = statuses.some((s) => s !== 'ok')

  return {
    ok: true,
    lower,
    xmin,
    xmax,
    xs,
    values,
    errors,
    statuses,
    anchor,
    evals,
    truncated,
    broken,
    reason: ''
  }
}

/**
 * 查询任意 x 处的 F(x)：先取表中最接近的已知点，再补一段尾积分。
 *
 * 这样拖动上限时每次只需要一次「很短的」积分，而不是从下限重新算一遍。
 * 如果 x 落在断口之后，最近已知点可能在断口的另一侧 —— 那次尾积分会穿过
 * 算不出来的区域，从而返回 gap，正是我们想要的结果。
 *
 * @returns {{value:number|null, error:number|null, status:'ok'|'gap'|'exhausted', evals:number}}
 */
export function accumulationAt(table, evaluate, x, opts = {}) {
  const X = Number(x)
  if (!table || !table.ok || !isNum(X)) {
    return { value: null, error: null, status: 'gap', evals: 0 }
  }

  const xs = table.xs
  const n = xs.length
  const seg = {
    budget: makeBudget(opts.budget ?? 4000),
    relTol: opts.relTol ?? SEG_RELTOL,
    absTol: opts.absTol ?? SEG_ABSTOL
  }

  // 表外：老老实实从下限积一次（不常见，x 被限制在显示区间内）
  if (X < xs[0] || X > xs[n - 1]) {
    const r = integrateBetween(evaluate, table.lower, X, seg)
    return { value: r.value, error: r.error, status: r.status, evals: r.evals }
  }

  // 二分定位
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= X) lo = mid
    else hi = mid
  }

  const cands = [lo, hi].filter((i) => table.statuses[i] === 'ok')
  if (cands.length === 0) {
    return { value: null, error: null, status: 'gap', evals: 0 }
  }
  const i = cands.reduce(
    (best, c) => (Math.abs(xs[c] - X) < Math.abs(xs[best] - X) ? c : best),
    cands[0]
  )

  if (Math.abs(xs[i] - X) < 1e-15) {
    return { value: table.values[i], error: table.errors[i], status: 'ok', evals: 0 }
  }

  const r = integrateBetween(evaluate, xs[i], X, seg)
  if (r.status !== 'ok') {
    return { value: null, error: null, status: r.status, evals: r.evals }
  }
  return {
    value: table.values[i] + r.value,
    error: (table.errors[i] ?? 0) + r.error,
    status: 'ok',
    evals: r.evals
  }
}

/**
 * 差商 [F(x+h) − F(x)] / h。
 *
 * 这里**分别独立地**算出 F(x+h) 与 F(x)，再相减除以 h ——
 * 不是把 f(x) 抄过来充数，也不是用「薄条面积 / h」这种等价变形绕过去。
 * 好处是：h 小到一定程度后，两个大数相减的相消误差会真实地显现出来，
 * 学生能看到「h 不是越小越好」，而不是看到一个被算法美化过的 0。
 */
export function differenceQuotient(evaluate, lower, x, h, opts = {}) {
  const L = Number(lower)
  const X = Number(x)
  const H = Number(h)

  if (!isNum(L) || !isNum(X) || !isNum(H) || H === 0) {
    return {
      ok: false,
      F0: null,
      F1: null,
      quotient: null,
      fx: null,
      error: null,
      reason: 'h 不能为 0，且下限 / 当前点必须是有效数字',
      evals: 0
    }
  }

  const seg = {
    budget: makeBudget(opts.budget ?? 20000),
    relTol: opts.relTol ?? DERIV_RELTOL,
    absTol: opts.absTol ?? DERIV_ABSTOL
  }

  const f0 = integrateBetween(evaluate, L, X, seg)
  const f1 = integrateBetween(evaluate, L, X + H, seg)
  const fx = probe(evaluate, X)

  if (f0.status !== 'ok' || f1.status !== 'ok') {
    return {
      ok: false,
      F0: f0.value,
      F1: f1.value,
      quotient: null,
      fx,
      error: null,
      reason: f0.status === 'exhausted' || f1.status === 'exhausted'
        ? '求值预算不足，无法计算差商'
        : 'F(x) 或 F(x+h) 所在区间无法积分，差商不存在',
      evals: f0.evals + f1.evals
    }
  }

  const quotient = (f1.value - f0.value) / H
  return {
    ok: true,
    F0: f0.value,
    F1: f1.value,
    quotient,
    fx,
    error: isNum(fx) ? Math.abs(quotient - fx) : null,
    reason: '',
    evals: f0.evals + f1.evals
  }
}

/**
 * F 在 x 处的中心差分导数 (F(x+h) − F(x−h)) / (2h)。
 *
 * 数学上它恒等于 (1/2h)∫_{x−h}^{x+h} f，所以直接积这一小段即可 ——
 * 这样既不会把「从下限积到 x」的累积误差放大 1/(2h) 倍，
 * 也避免了两个几乎相等的 F 相减。注意它仍然**没有引用 f(x)**，
 * 是 f 在一个小窗口上的平均值，不是把 f(x) 抄过来。
 */
export function centralDerivative(evaluate, lower, x, h, opts = {}) {
  const X = Number(x)
  const H = Math.abs(Number(h))

  if (!isNum(X) || !isNum(H) || H === 0) {
    return { ok: false, slope: null, fx: null, defect: null, reason: '步长无效', evals: 0 }
  }

  const seg = {
    budget: makeBudget(opts.budget ?? 12000),
    relTol: opts.relTol ?? DERIV_RELTOL,
    absTol: opts.absTol ?? DERIV_ABSTOL
  }

  const strip = integrateBetween(evaluate, X - H, X + H, seg)
  const fx = probe(evaluate, X)

  if (strip.status !== 'ok') {
    return {
      ok: false,
      slope: null,
      fx,
      defect: null,
      reason: 'F 在 x±h 处无法积分，切线不存在',
      evals: strip.evals
    }
  }

  const slope = strip.value / (2 * H)
  return {
    ok: true,
    slope,
    fx,
    defect: isNum(fx) ? Math.abs(slope - fx) : null,
    reason: '',
    evals: strip.evals
  }
}

/** 生成一组 h（按对数等距），用于观察差商随 h 的变化 */
export function hSchedule(from = 1, to = 1e-10, steps = 11) {
  const out = []
  if (!(from > 0) || !(to > 0) || steps < 2) return out
  const a = Math.log10(from)
  const b = Math.log10(to)
  for (let i = 0; i < steps; i++) {
    out.push(Math.pow(10, a + ((b - a) * i) / (steps - 1)))
  }
  return out
}

/**
 * 差商扫描：对一串 h 分别算差商与误差。
 * 结果用于画「误差随 h 先降后升」的经典图 —— 下降是截断误差在减小，
 * 上升是浮点相消在放大。
 */
export function ftcSweep(evaluate, lower, x, hs, opts = {}) {
  const rows = []
  for (const h of hs) {
    const r = differenceQuotient(evaluate, lower, x, h, opts)
    rows.push({
      h,
      quotient: r.quotient,
      fx: r.fx,
      error: r.error,
      ok: r.ok,
      status: r.ok ? 'ok' : 'gap'
    })
  }
  return rows
}

/** f(x) 的符号 ⇒ F 的单调性 */
export function classifyTrend(fx, eps = 1e-12) {
  if (!isNum(fx)) return 'unknown'
  if (fx > eps) return 'increasing'
  if (fx < -eps) return 'decreasing'
  return 'stationary'
}

/**
 * 左右导数。
 *
 * 存在间断点时，中心差分给出的只是「左右导数的平均」，看起来可能恰好等于 f(x)，
 * 从而让人误以为定理成立。必须把两侧分开算，才能看出 F′ 根本不存在。
 */
export function oneSidedDerivatives(evaluate, lower, x, d = 1e-4, opts = {}) {
  const L = Number(lower)
  const X = Number(x)
  const D = Math.abs(Number(d))
  if (!isNum(L) || !isNum(X) || !(D > 0)) {
    return { ok: false, left: null, right: null, gap: null }
  }

  const seg = {
    budget: makeBudget(opts.budget ?? 12000),
    relTol: opts.relTol ?? DERIV_RELTOL,
    absTol: opts.absTol ?? DERIV_ABSTOL
  }

  const at = integrateBetween(evaluate, L, X, seg)
  const left = integrateBetween(evaluate, L, X - D, seg)
  const right = integrateBetween(evaluate, L, X + D, seg)

  if (at.status !== 'ok' || left.status !== 'ok' || right.status !== 'ok') {
    return { ok: false, left: null, right: null, gap: null }
  }

  const dl = (at.value - left.value) / D
  const dr = (right.value - at.value) / D
  return { ok: true, left: dl, right: dr, gap: Math.abs(dr - dl) }
}

/**
 * 判断 x 附近 f 是否疑似不连续。
 *
 * 判据不是「差值大不大」（那会把陡峭的连续函数也算进去），而是
 * 「差值在放大 10 倍窗口后是否同比例变大」：
 *   - 跳跃间断：近处差 ≈ 远处差（窗口放大 10 倍，差不变）
 *   - 连续函数：远处差 ≈ 10 × 近处差
 */
export function detectJump(evaluate, x, dx = 1e-4) {
  const X = Number(x)
  const D = Math.abs(Number(dx))
  if (!isNum(X) || !(D > 0)) {
    return { ok: false, left: null, at: null, right: null, near: null, far: null, discontinuous: false }
  }

  const at = probe(evaluate, X)
  const left = probe(evaluate, X - D)
  const right = probe(evaluate, X + D)
  const farL = probe(evaluate, X - 10 * D)
  const farR = probe(evaluate, X + 10 * D)

  const diffs = [left, right].filter(isNum)
  const near = diffs.length === 2 ? Math.abs(right - left) : null
  const far = isNum(farL) && isNum(farR) ? Math.abs(farR - farL) : null

  const scale = Math.max(1, Math.abs(left ?? 0), Math.abs(right ?? 0), Math.abs(at ?? 0))
  const significant = isNum(near) && near > 1e-6 * scale
  // 窗口放大 10 倍，差值却没怎么变大 ⇒ 这不是「变陡」，是「断开」
  const notGrowing = isNum(far) ? !(far > 3 * near) : true

  return {
    ok: isNum(near),
    left,
    at,
    right,
    near,
    far,
    discontinuous: significant && notGrowing
  }
}

/**
 * 一次性给出当前点所需的全部读数。
 * UI 只消费这个对象，不再自己算数学。
 */
export function inspectPoint(evaluate, table, x, opts = {}) {
  const X = Number(x)
  const h = Math.abs(Number(opts.h ?? 1e-4))
  // 判断「f 由正变负」需要一个可观测的邻域，不能只差一个 h
  const w = Math.abs(Number(opts.turnWindow ?? 1e-3))

  const at = accumulationAt(table, evaluate, X, opts)
  const fx = probe(evaluate, X)
  const der = centralDerivative(evaluate, opts.lower, X, h, opts)
  const jump = detectJump(evaluate, X, Math.max(h, 1e-6))

  const fLeft = probe(evaluate, X - w)
  const fRight = probe(evaluate, X + w)
  let turn = null
  if (isNum(fLeft) && isNum(fRight)) {
    if (fLeft > 0 && fRight < 0) turn = 'max'
    else if (fLeft < 0 && fRight > 0) turn = 'min'
  }

  return {
    x: X,
    F: at.value,
    FError: at.error,
    FStatus: at.status,
    f: fx,
    slope: der.slope,
    slopeStatus: der.ok ? 'ok' : 'gap',
    defect: der.defect,
    trend: classifyTrend(fx),
    fLeft,
    fRight,
    turn,
    jump,
    // 基本定理是否「看起来成立」：F′ 与 f 的差要小到可以归因于数值误差。
    // f 在该点不连续时直接判否 —— 此时中心差分只是把左右导数平均了，
    // 数值上可能碰巧等于 f(x)（如 sign(x) 于 0），但那不是定理成立。
    ftcHolds: jump.discontinuous
      ? false
      : isNum(der.slope) && isNum(fx)
        ? Math.abs(der.slope - fx) <= Math.max(1e-5, 1e-4 * Math.abs(fx))
        : null,
    evals: at.evals + der.evals
  }
}
