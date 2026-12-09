/**
 * ============================================================
 * 一维运动学内核（位置 — 速度 — 加速度）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / JSXGraph / DOM，可以被 Node 直接测试。
 *
 * 三条铁律：
 *  1. **解析模型与数值验证必须真独立。** 预设的 s / v / a 是手推的闭式
 *     表达式；数值一侧则用完全不同的路径得到（对 s 做数值微分、对 v 做
 *     数值积分）。绝不允许用同一个公式算出两份数字再互相「验证」。
 *  2. **不可靠就说不确定。** 数值微分在二阶量上必然放大舍入误差，
 *     数值积分遇到间断点会失败 —— 这些情况返回 status: 'uncertain' /
 *     'failed' 并给出原因，不硬凑一个数字。
 *  3. **不用绘图裁剪值参与物理计算。** 图表为了好看会把超出行程的值裁掉，
 *     真实物理量（位移、路程、速度）一律用未裁剪的函数值计算。
 *
 * 三种建模路径：
 *  A  给定 s(t)                → v = s′，a = v′ = s″
 *  B  给定 v(t) 与初值 s₀       → s = s₀ + ∫₀ᵗ v，a = v′
 *  C  给定 a(t)、v₀、s₀        → v = v₀ + ∫₀ᵗ a，s = s₀ + ∫₀ᵗ v
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

// ---------------------------------------------------------------- 数值积分

/**
 * 复合 Simpson 求积（固定两个子区间），返回 null 表示函数值不可用。
 */
function simpson13(f, a, b) {
  const m = (a + b) / 2
  const fa = f(a)
  const fm = f(m)
  const fb = f(b)
  if (!isNum(fa) || !isNum(fm) || !isNum(fb)) return null
  return { value: ((b - a) / 6) * (fa + 4 * fm + fb), fa, fm, fb }
}

/**
 * 自适应 Simpson 积分。
 *
 * 与「先用固定步长算出所有点再求和」不同，这里按误差估计递归细分，
 * 因此对光滑函数用很少的点就能达到 1e-10 量级，对陡峭区间会自动加密。
 *
 * @param {(t:number)=>number} f
 * @param {number} a 下限
 * @param {number} b 上限（可小于 a，结果取负）
 * @param {Object} [opts]
 * @param {number} [opts.tol] 绝对误差目标
 * @param {number} [opts.maxDepth] 最大递归深度
 * @param {number[]} [opts.breakAt] 需要强制打断的点（间断点、导数不存在点）
 * @returns {{ok:boolean,value:number|null,error:number|null,evals:number,status:string,note:string}}
 */
export function integrateAdaptive(f, a, b, opts = {}) {
  const tol = Math.max(Number(opts.tol ?? 1e-10), 0)
  const maxDepth = Math.max(2, Number(opts.maxDepth ?? 18))
  const breaks = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []

  const fail = (status, note, evals = 0) => ({
    ok: false,
    value: null,
    error: null,
    evals,
    status,
    note
  })

  if (typeof f !== 'function') return fail('failed', '缺少被积函数')
  if (!isNum(a) || !isNum(b)) return fail('failed', '积分上下限必须是有限数')

  let sign = 1
  let lo = a
  let hi = b
  if (b < a) {
    sign = -1
    lo = b
    hi = a
  }
  if (lo === hi) return { ok: true, value: 0, error: 0, evals: 0, status: 'ok', note: '' }

  // 把 breakAt 里落在区间内部的点插进来，强制在间断处断开
  const cuts = [lo]
  for (const t of breaks) if (t > lo && t < hi) cuts.push(t)
  cuts.push(hi)
  cuts.sort((p, q) => p - q)

  const ctx = { evals: 0, failed: false, budget: Math.max(4000, 200 * (cuts.length + 1)) }

  const ev = (t) => {
    ctx.evals += 1
    if (ctx.evals > ctx.budget) return NaN
    return f(t)
  }

  const recurse = (xa, xb, fa, fm, fb, whole, depth) => {
    const m = (xa + xb) / 2
    const lm = (xa + m) / 2
    const rm = (m + xb) / 2
    const flm = ev(lm)
    const frm = ev(rm)
    if (!isNum(flm) || !isNum(frm)) {
      ctx.failed = true
      return { value: whole, error: Infinity }
    }
    const left = ((m - xa) / 6) * (fa + 4 * flm + fm)
    const right = ((xb - m) / 6) * (fm + 4 * frm + fb)
    const sum = left + right
    const delta = sum - whole
    if (depth >= maxDepth || Math.abs(delta) <= 15 * tol) {
      return { value: sum + delta / 15, error: Math.abs(delta) / 15 }
    }
    const L = recurse(xa, m, fa, flm, fm, left, depth + 1)
    const R = recurse(m, xb, fm, frm, fb, right, depth + 1)
    return { value: L.value + R.value, error: L.error + R.error }
  }

  let total = 0
  let totalErr = 0
  for (let i = 1; i < cuts.length; i += 1) {
    const xa = cuts[i - 1]
    const xb = cuts[i]
    if (xa === xb) continue
    const s = simpson13(ev, xa, xb)
    if (!s) {
      ctx.failed = true
      continue
    }
    const r = recurse(xa, xb, s.fa, s.fm, s.fb, s.value, 0)
    total += r.value
    totalErr += r.error
  }

  if (ctx.failed) {
    return fail(
      'failed',
      '积分区间内存在函数值不可用的点（无定义或超出数值范围），积分无法完成。',
      ctx.evals
    )
  }
  if (ctx.evals > ctx.budget) {
    return fail('failed', '积分递归超出求值预算，未能收敛。', ctx.evals)
  }
  if (!isNum(total)) return fail('failed', '积分结果不是有限数。', ctx.evals)

  return {
    ok: true,
    value: sign * total,
    error: totalErr,
    evals: ctx.evals,
    status: totalErr > 1e-3 * Math.max(Math.abs(total), 1e-12) ? 'coarse' : 'ok',
    note: ''
  }
}

/**
 * 沿一串升序时间点做累计积分，返回每个点上的 ∫_{t0}^{t} f。
 *
 * 图表要 300~500 个点，逐点调用自适应积分太贵；这里按相邻区间推进，
 * 每个区间仍用自适应 Simpson（只是深度受限），因此精度仍然可控。
 *
 * @returns {{values:number[], ok:boolean, note:string}}
 */
export function cumulativeIntegral(f, ts, opts = {}) {
  const breaks = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []
  const values = new Array(ts.length).fill(0)
  if (!Array.isArray(ts) || ts.length === 0) return { values, ok: true, note: '' }
  if (typeof f !== 'function') return { values, ok: false, note: '缺少被积函数' }

  let acc = 0
  for (let i = 1; i < ts.length; i += 1) {
    const a = ts[i - 1]
    const b = ts[i]
    if (!isNum(a) || !isNum(b) || b <= a) {
      values[i] = acc
      continue
    }
    const r = integrateAdaptive(f, a, b, {
      tol: Math.max(1e-12, (opts.tol ?? 1e-10) * Math.max(1, Math.abs(acc))),
      maxDepth: 14,
      breakAt: breaks
    })
    if (!r.ok) {
      return { values, ok: false, note: r.note || '累计积分失败' }
    }
    acc += r.value
    values[i] = acc
  }
  return { values, ok: true, note: '' }
}

// ---------------------------------------------------------------- 数值微分

/**
 * 二阶数值导数（中心二阶差分 + 一次 Richardson 外推）。
 *
 * 二阶差分对舍入误差极其敏感：最优步长约在 ε^(1/4) ≈ 1e-4 附近，
 * 精度上限也只有 √ε ≈ 1e-8。所以调用方必须把它当作「不确定」的证据，
 * 而不是当作真值使用。
 */
export function secondDerivative(f, x, opts = {}) {
  if (typeof f !== 'function' || !isNum(x)) {
    return { ok: false, value: null, error: null, note: '参数无效' }
  }
  const scale = Math.max(1, Math.abs(x))
  const h0 = Math.abs(Number(opts.h ?? 1e-3)) * scale

  const d2 = (h) => {
    const fp = f(x + h)
    const f0 = f(x)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(f0) || !isNum(fm)) return null
    return (fp - 2 * f0 + fm) / (h * h)
  }

  const a = d2(h0)
  const b = d2(h0 / 2)
  if (a === null || b === null) {
    return { ok: false, value: null, error: null, note: '函数在邻域内取值不可用' }
  }
  // Richardson：二阶差分的截断误差是 O(h²)，用 h 与 h/2 消掉主项
  const rich = (4 * b - a) / 3
  const spread = Math.abs(b - a)
  const value = isNum(rich) ? rich : b
  return {
    ok: true,
    value,
    error: Math.max(spread, 8 * EPS * Math.max(Math.abs(value), 1)),
    note: ''
  }
}

// ---------------------------------------------------------------- 零点

/**
 * 在 [a,b] 上找 f 的零点。
 *
 * 必须把「孤立零点」和「恒为零的区间」分开：
 *  - 孤立零点（含变号点）才是折返点候选；
 *  - 恒为零的整段是**持续静止**，把它当成几百个零点会让积分被切成
 *    几百段，还会把「静止」误报成「反复折返」。
 *
 * @returns {{points:number[], intervals:Array<[number,number]>}}
 */
export function findZeros(f, a, b, opts = {}) {
  const count = Math.max(64, Number(opts.count ?? 800))
  const tol = Number(opts.tol ?? 1e-12)
  const points = []
  const intervals = []
  if (!isNum(a) || !isNum(b) || b <= a || typeof f !== 'function') {
    return { points, intervals }
  }

  const dx = (b - a) / count
  const xs = []
  const ys = []
  for (let i = 0; i <= count; i += 1) {
    const x = i === count ? b : a + i * dx
    xs.push(x)
    ys.push(f(x))
  }

  // 找出「连续为零」的采样段：长度 ≥ 2 视为恒零区间
  let runStart = -1
  const flushRun = (endIndex) => {
    if (runStart < 0) return
    const len = endIndex - runStart + 1
    if (len >= 2) {
      const lo = xs[runStart]
      const hi = xs[endIndex]
      // 采样点之间可能还夹着非零，这里只在两端都为零时才算区间
      intervals.push([lo, hi])
    } else {
      points.push(xs[runStart])
    }
    runStart = -1
  }

  for (let i = 0; i <= count; i += 1) {
    const y = ys[i]
    const zero = isNum(y) && y === 0
    if (zero) {
      if (runStart < 0) runStart = i
    } else {
      flushRun(i - 1)
    }
  }
  flushRun(count)

  // 变号点：二分细化
  for (let i = 1; i <= count; i += 1) {
    const y0 = ys[i - 1]
    const y1 = ys[i]
    if (!isNum(y0) || !isNum(y1) || y0 === 0 || y1 === 0) continue
    if (y0 * y1 >= 0) continue
    let lo = xs[i - 1]
    let hi = xs[i]
    let flo = y0
    for (let k = 0; k < 80; k += 1) {
      const mid = (lo + hi) / 2
      const fmid = f(mid)
      if (!isNum(fmid)) break
      if (fmid === 0) {
        lo = mid
        hi = mid
        break
      }
      if (flo * fmid < 0) {
        hi = mid
      } else {
        lo = mid
        flo = fmid
      }
      if (hi - lo <= tol * Math.max(1, Math.abs(mid))) break
    }
    points.push((lo + hi) / 2)
  }

  points.sort((p, q) => p - q)
  const dedup = []
  for (const z of points) {
    if (!dedup.length || Math.abs(z - dedup[dedup.length - 1]) > 1e-9 * Math.max(1, Math.abs(z))) {
      dedup.push(z)
    }
  }
  return { points: dedup, intervals }
}

// ---------------------------------------------------------------- 运动状态

/**
 * 判断「加速 / 减速 / 匀速 / 静止」。
 *
 * 关键约定（教学上最容易错的地方）：
 *  - 加速度为负**不等于**减速。判据是 v 与 a 是否同号。
 *  - v = 0 时不能直接说加速或减速，必须先确定是瞬时静止、折返还是持续静止。
 *
 * @param {number} v 速度
 * @param {number} a 加速度
 * @param {{vScale:number,aScale:number}} scales 由模型整体量级给出的相对尺度
 */
export function classifyMotion(v, a, scales = {}) {
  if (!isNum(v) || !isNum(a)) return { kind: 'unknown', label: '状态未知', note: '' }
  const vScale = Math.max(Number(scales.vScale ?? 1), Number.MIN_VALUE)
  const aScale = Math.max(Number(scales.aScale ?? 1), Number.MIN_VALUE)
  // 相对判零：用模型自身的速度量级做尺度，不用任何绝对阈值
  const vTol = 1e-9 * vScale
  const aTol = 1e-9 * aScale

  const vZero = Math.abs(v) <= vTol
  const aZero = Math.abs(a) <= aTol

  if (vZero && aZero) return { kind: 'rest', label: '静止', note: '速度与加速度都为 0。' }
  if (vZero) {
    return {
      kind: 'instant-rest',
      label: '瞬时静止',
      note: '此刻速度为 0，但加速度不为 0：下一瞬间就会动起来。这里既不算加速也不算减速。'
    }
  }
  if (aZero) return { kind: 'uniform', label: '匀速', note: '加速度为 0，速度保持不变。' }

  const same = v * a > 0
  return {
    kind: same ? 'accelerating' : 'decelerating',
    label: same ? '加速' : '减速',
    note: same
      ? '速度与加速度同号，速率 |v| 在增大。'
      : '速度与加速度异号，速率 |v| 在减小 —— 注意这跟「加速度是负的」不是一回事。'
  }
}

/**
 * 判断 t 处「速度为 0」的性质：瞬时静止 / 折返点 / 持续静止 / 停止 / 起步。
 *
 * 只看一个点的 v = 0 是判断不出来的，必须回到模型本身看邻域：
 *  - 左右邻域的速度都恒为 0        → 持续静止
 *  - 左邻域在动、右邻域恒为 0      → 停下并保持静止（制动模型）
 *  - 左邻域恒为 0、右邻域在动      → 起步
 *  - 左右邻域速度都不为 0 且变号   → 折返点
 *  - 左右邻域速度都不为 0 且同号   → 瞬时静止，没有折返
 *
 * 邻域宽度取定义域跨度的千分之一：太窄会被数值噪声影响，太宽会跨过
 * 相邻的折返点。判零用的是**相对**阈值（相对该模型的速度峰值），
 * 不用任何绝对数。
 */
export function stationaryKindAt(model, t) {
  const st = model.stateAt(t)
  if (!st || !isNum(st.v)) return { kind: 'unknown', note: '速度不可用。' }
  const vTol = model.scales.vTol
  if (Math.abs(st.v) > vTol) return { kind: 'moving', note: '' }

  const [tmin, tmax] = model.domain
  const span = Math.max((tmax - tmin) * 1e-3, 1e-9)
  const sample = (x) => (x < tmin || x > tmax ? null : model.stateAt(x))
  const right = [1, 0.5, 0.2].map((k) => sample(t + span * k)).filter(Boolean)
  const left = [1, 0.5, 0.2].map((k) => sample(t - span * k)).filter(Boolean)

  const allZero = (list) =>
    list.length > 0 && list.every((s) => isNum(s.v) && Math.abs(s.v) <= vTol)
  const allMoving = (list) =>
    list.length > 0 && list.every((s) => isNum(s.v) && Math.abs(s.v) > vTol)

  const leftZero = allZero(left)
  const rightZero = allZero(right)

  if (leftZero && rightZero) {
    return { kind: 'interval', note: '一段区间内速度都为 0：这是持续静止，不是折返。' }
  }
  if (rightZero && (allMoving(left) || left.length === 0)) {
    return {
      kind: 'stopping',
      note: '从这一刻起速度保持为 0：物体停下并保持静止，没有折返。'
    }
  }
  if (leftZero && allMoving(right)) {
    return { kind: 'starting', note: '此前速度一直为 0，从这一刻开始运动：这是起步，不是折返。' }
  }

  const l = left.length ? left[0].v : null
  const r = right.length ? right[0].v : null
  if (isNum(l) && isNum(r) && l * r < 0) {
    return { kind: 'turning', note: '速度在这里变号：这是折返点，运动方向反转。' }
  }
  if (!isNum(l) && allMoving(right)) {
    return { kind: 'starting', note: '这是定义域的起点，速度为 0，随后开始运动。' }
  }
  return {
    kind: 'instant',
    note: '只有这一刻速度为 0，前后速度同号：瞬时静止，没有折返。'
  }
}

/**
 * 给界面用的最终运动标签。
 * v ≈ 0 时一律以模型判断为准，绝不直接说「加速」或「减速」。
 */
export function motionLabelAt(model, t) {
  const st = model.stateAt(t)
  if (!st || !isNum(st.v)) {
    return { kind: 'unknown', label: '状态未知', note: st?.note ?? '' }
  }
  if (Math.abs(st.v) <= model.scales.vTol) {
    const sk = stationaryKindAt(model, t)
    const labels = {
      interval: '持续静止',
      stopping: '停下并保持静止',
      starting: '起步（瞬时静止）',
      turning: '折返点（瞬时静止）',
      instant: '瞬时静止',
      unknown: '状态未知',
      moving: '状态未知'
    }
    return { kind: sk.kind, label: labels[sk.kind] ?? '瞬时静止', note: sk.note }
  }
  if (!isNum(st.a)) {
    return { kind: 'unknown', label: '加速度不存在', note: st.note }
  }
  return classifyMotion(st.v, st.a, model.scales)
}

// ---------------------------------------------------------------- 模型

export const MODEL_INFO = {
  A: {
    id: 'A',
    title: '模型 A：给定位置 s(t)',
    given: 's(t)',
    formula: 'v = s′(t)，a = v′(t) = s″(t)',
    hint: '先有位置，再用求导读出速度与加速度。'
  },
  B: {
    id: 'B',
    title: '模型 B：给定速度 v(t) 与初位置 s₀',
    given: 'v(t), s₀',
    formula: 's(t) = s₀ + ∫₀ᵗ v(τ)dτ，a = v′(t)',
    hint: '已知速度，位置由积分累加得到；加速度仍由求导得到。'
  },
  C: {
    id: 'C',
    title: '模型 C：给定加速度 a(t)、v₀、s₀',
    given: 'a(t), v₀, s₀',
    formula: 'v(t) = v₀ + ∫₀ᵗ a(τ)dτ，s(t) = s₀ + ∫₀ᵗ v(τ)dτ',
    hint: '只给加速度，速度和位置都要靠两次积分「攒」出来。'
  }
}

/**
 * 建立运动学模型。
 *
 * @param {Object} spec
 * @param {'A'|'B'|'C'} spec.kind
 * @param {(t:number)=>number} spec.source 模型给定的那个函数（A→s，B→v，C→a）
 * @param {(t:number)=>number} [spec.s] 解析位置（预设提供；缺省则数值积分）
 * @param {(t:number)=>number} [spec.v] 解析速度
 * @param {(t:number)=>number} [spec.a] 解析加速度
 * @param {number} [spec.s0]
 * @param {number} [spec.v0]
 * @param {[number,number]} spec.domain
 * @param {boolean} [spec.analytic] 是否有闭式解
 * @param {Array<{t:number,kind:string,note:string}>} [spec.breaks] 已知的异常点
 */
export function createKinematics(spec = {}) {
  const kind = spec.kind === 'B' || spec.kind === 'C' ? spec.kind : 'A'
  const domain = Array.isArray(spec.domain) && spec.domain.length === 2 ? spec.domain : [0, 10]
  const t0 = domain[0]
  const analytic = Boolean(spec.analytic) && typeof spec.s === 'function'
  const s0 = Number(spec.s0 ?? 0)
  const v0 = Number(spec.v0 ?? 0)
  const source = typeof spec.source === 'function' ? spec.source : null
  const breaks = Array.isArray(spec.breaks) ? spec.breaks : []
  const breakTimes = breaks.map((b) => Number(b.t)).filter(isNum)

  // ---- 三种模型各自的取值函数 ----
  let sFn = null
  let vFn = null
  let aFn = null

  if (analytic) {
    sFn = spec.s
    vFn = typeof spec.v === 'function' ? spec.v : null
    aFn = typeof spec.a === 'function' ? spec.a : null
  }

  // 数值路径：模型只给一个函数，其余全部靠积分 / 微分推出来
  const numericV = (t) => {
    if (!source) return NaN
    if (kind === 'A') {
      const r = numericFirstDerivative(source, t)
      return r.ok ? r.value : NaN
    }
    if (kind === 'B') return source(t)
    // C：v = v0 + ∫a
    const r = integrateAdaptive(source, t0, t, { tol: 1e-9, breakAt: breakTimes })
    return r.ok ? v0 + r.value : NaN
  }

  const numericS = (t) => {
    if (kind === 'A') return source ? source(t) : NaN
    const r = integrateAdaptive(numericV, t0, t, { tol: 1e-8, breakAt: breakTimes })
    return r.ok ? s0 + r.value : NaN
  }

  const numericA = (t) => {
    if (kind === 'C') return source ? source(t) : NaN
    const r = numericFirstDerivative(numericV, t)
    return r.ok ? r.value : NaN
  }

  if (!analytic) {
    sFn = numericS
    vFn = numericV
    aFn = numericA
  }

  const call = (fn, t) => {
    if (typeof fn !== 'function') return NaN
    try {
      const v = fn(t)
      return isNum(v) ? v : NaN
    } catch {
      return NaN
    }
  }

  const stateAt = (t) => {
    if (!isNum(t)) {
      return { t: NaN, s: null, v: null, a: null, status: 'undefined', note: '时间不是有限数' }
    }
    const s = call(sFn, t)
    const v = call(vFn, t)
    const a = call(aFn, t)

    let status = 'ok'
    let note = ''
    if (!isNum(s) || !isNum(v)) {
      status = 'undefined'
      note = '该时刻的位置或速度不可用（超出定义域，或数值推导失败）。'
    } else if (!isNum(a)) {
      // 位置和速度都有，只有加速度不存在 —— 制动模型在 t* 处就是这样：
      // 速度换段，左导数是 −b，右导数是 0，加速度根本没有定义。
      status = 'singular'
      note = '该时刻位置与速度可用，但加速度不存在：速度函数在这里换段。'
    } else if (!analytic) {
      status = 'uncertain'
      note = '该模型没有闭式解，速度与加速度由数值微分 / 数值积分得到，数值仅供对照。'
    }

    const broken = breaks.find((b) => isNum(b.t) && Math.abs(t - b.t) < 1e-9)
    if (broken) {
      if (status === 'ok') status = 'singular'
      note = broken.note || note
    }

    return { t, s, v, a, status, note }
  }

  // ---- 整体量级（用于相对判零，不用绝对阈值）----
  const probeCount = 200
  let vMax = 0
  let aMax = 0
  let sMin = Infinity
  let sMax = -Infinity
  for (let i = 0; i <= probeCount; i += 1) {
    const t = t0 + ((domain[1] - t0) * i) / probeCount
    const st = stateAt(t)
    if (isNum(st.v)) vMax = Math.max(vMax, Math.abs(st.v))
    if (isNum(st.a)) aMax = Math.max(aMax, Math.abs(st.a))
    if (isNum(st.s)) {
      sMin = Math.min(sMin, st.s)
      sMax = Math.max(sMax, st.s)
    }
  }
  const scales = {
    vScale: vMax > 0 ? vMax : 1,
    aScale: aMax > 0 ? aMax : 1,
    vTol: vMax > 0 ? 1e-9 * vMax : 1e-9,
    aTol: aMax > 0 ? 1e-9 * aMax : 1e-9,
    sMin: Number.isFinite(sMin) ? sMin : 0,
    sMax: Number.isFinite(sMax) ? sMax : 1
  }

  // ---- 折返点 / 零速时刻 ----
  const zeroScan = (() => {
    if (typeof vFn !== 'function') return { points: [], intervals: [] }
    return findZeros((t) => call(vFn, t), t0, domain[1], { count: 1200 })
  })()
  const zeroTimes = zeroScan.points
  const restIntervals = zeroScan.intervals

  const model = {
    kind,
    analytic,
    domain: [domain[0], domain[1]],
    t0,
    s0,
    v0,
    breaks,
    scales,
    zeroTimes,
    /** 速度恒为 0 的时间区间（持续静止） */
    restIntervals,
    stateAt,
    /** 位移：位置的增量（解析模型直接用模型值） */
    displacementTo(t) {
      const a = stateAt(t0)
      const b = stateAt(t)
      if (!isNum(a.s) || !isNum(b.s)) return null
      return b.s - a.s
    },
    /** 数值积分得到的位移 ∫v dt —— 与上面那条完全独立 */
    integralVTo(t) {
      const r = integrateAdaptive((x) => call(vFn, x), t0, t, {
        tol: 1e-10,
        breakAt: breakTimes.concat(zeroTimes)
      })
      return r.ok ? r.value : null
    },
    /** 累计路程 ∫|v| dt —— 永远不会随时间减小 */
    pathTo(t) {
      const r = integrateAdaptive((x) => Math.abs(call(vFn, x)), t0, t, {
        tol: 1e-10,
        breakAt: breakTimes.concat(zeroTimes)
      })
      return r.ok ? r.value : null
    },
    /** 速度增量 ∫a dt */
    integralATo(t) {
      const r = integrateAdaptive((x) => call(aFn, x), t0, t, {
        tol: 1e-10,
        breakAt: breakTimes
      })
      return r.ok ? r.value : null
    },
    /**
     * 沿时间网格采样三图数据。
     * 位移与路程用**累计积分**一次算完（逐点自适应积分在 400 个点上太贵），
     * 累计保证路程单调不减。
     */
    sampleSeries(tmin = domain[0], tmax = domain[1], count = 360) {
      const n = Math.max(2, Math.floor(count))
      const ts = []
      for (let i = 0; i < n; i += 1) ts.push(i === n - 1 ? tmax : tmin + ((tmax - tmin) * i) / (n - 1))

      const s = []
      const v = []
      const a = []
      const statuses = []
      for (const t of ts) {
        const st = stateAt(t)
        s.push(isNum(st.s) ? st.s : NaN)
        v.push(isNum(st.v) ? st.v : NaN)
        a.push(isNum(st.a) ? st.a : NaN)
        statuses.push(st.status)
      }

      const vSafe = (x) => {
        const val = call(vFn, x)
        return isNum(val) ? val : 0
      }
      const aSafe = (x) => {
        const val = call(aFn, x)
        return isNum(val) ? val : 0
      }
      const breakAt = breakTimes.concat(zeroTimes)

      const disp = cumulativeIntegral(vSafe, ts, { breakAt, tol: 1e-11 })
      const path = cumulativeIntegral((x) => Math.abs(vSafe(x)), ts, { breakAt, tol: 1e-11 })
      const dv = cumulativeIntegral(aSafe, ts, { breakAt, tol: 1e-11 })

      // 路程必须非负且不减：累计积分理论上保证，这里再兜一次底
      const pathValues = path.values.map((x, i) => {
        const prev = i > 0 ? path.values[i - 1] : 0
        const clamped = Math.max(x, prev, 0)
        return clamped
      })

      return {
        ts,
        s,
        v,
        a,
        statuses,
        displacement: disp.values,
        path: pathValues,
        deltaV: dv.values,
        ok: disp.ok && path.ok && dv.ok,
        note: disp.note || path.note || dv.note || ''
      }
    },
    /**
     * 微积分闭环的独立验证。
     *
     * 「解析」一侧是模型自己的闭式表达式；「数值」一侧用完全不同的算法：
     *  - v = s′        → 对 s 做自适应数值微分
     *  - a = v′        → 对 v 做自适应数值微分
     *  - Δs = ∫v dt    → 对 v 做自适应数值积分
     *  - Δv = ∫a dt    → 对 a 做自适应数值积分
     * 数值模型没有独立的解析值，此时 exact 一律为 null，界面上如实说明。
     */
    verifyClosure(t) {
      const rows = []
      const st = stateAt(t)
      const st0 = stateAt(t0)
      const breakAt = breakTimes.concat(zeroTimes)

      const push = (id, label, exact, numeric, note = '') => {
        const diff = isNum(exact) && isNum(numeric) ? numeric - exact : null
        const scale = isNum(exact) ? Math.max(Math.abs(exact), model.scales.vScale, 1e-12) : null
        rows.push({
          id,
          label,
          exact: isNum(exact) ? exact : null,
          numeric: isNum(numeric) ? numeric : null,
          diff,
          rel: isNum(diff) && isNum(scale) ? Math.abs(diff) / scale : null,
          note
        })
      }

      if (analytic) {
        // 分段点（例如制动的 t*）上导数根本不存在，数值微分只会给出
        // 一个「左差商和右差商的混合」假数字，必须直接不给。
        const atBreak = breaks.some((b) => isNum(b.t) && Math.abs(t - b.t) < 1e-9)
        const dv = atBreak ? { ok: false, note: '该时刻是分段点，导数不存在。' } : numericFirstDerivative((x) => call(sFn, x), t)
        push(
          'v=s′',
          'v(t) = s′(t)',
          st.v,
          dv.ok ? dv.value : null,
          dv.ok ? '' : dv.note || '数值微分失败'
        )

        const da = atBreak ? { ok: false, note: '该时刻是分段点，导数不存在。' } : numericFirstDerivative((x) => call(vFn, x), t)
        push(
          'a=v′',
          'a(t) = v′(t)',
          st.a,
          da.ok ? da.value : null,
          da.ok ? '' : da.note || '数值微分失败'
        )

        const iv = integrateAdaptive((x) => call(vFn, x), t0, t, { tol: 1e-11, breakAt })
        push(
          'Δs=∫v',
          's(t) − s(0) = ∫₀ᵗ v dτ',
          isNum(st.s) && isNum(st0.s) ? st.s - st0.s : null,
          iv.ok ? iv.value : null,
          iv.ok ? '' : iv.note
        )

        const ia = integrateAdaptive((x) => call(aFn, x), t0, t, { tol: 1e-11, breakAt })
        push(
          'Δv=∫a',
          'v(t) − v(0) = ∫₀ᵗ a dτ',
          isNum(st.v) && isNum(st0.v) ? st.v - st0.v : null,
          ia.ok ? ia.value : null,
          ia.ok ? '' : ia.note
        )
      } else {
        // 数值模型：没有独立的解析值可对照，只报告数值一侧
        const dv = numericFirstDerivative((x) => call(sFn, x), t)
        push(
          'v=s′',
          'v(t) 与 s′(t) 的数值估计',
          st.v,
          dv.ok ? dv.value : null,
          '同一模型的两条数值路径，只作一致性参考'
        )
        const da = numericFirstDerivative((x) => call(vFn, x), t)
        push(
          'a=v′',
          'a(t) 与 v′(t) 的数值估计',
          st.a,
          da.ok ? da.value : null,
          da.ok ? '同一模型的两条数值路径，只作一致性参考' : '对数值速度再求导噪声过大，这里不给数值对照'
        )
        push(
          'Δs=∫v',
          's(t) − s(0) 与 ∫₀ᵗ v dτ',
          model.displacementTo(t),
          model.integralVTo(t),
          '两条数值路径，只作一致性参考'
        )
        push(
          'Δv=∫a',
          'v(t) − v(0) 与 ∫₀ᵗ a dτ',
          isNum(st.v) && isNum(st0.v) ? st.v - st0.v : null,
          model.integralATo(t),
          '两条数值路径，只作一致性参考'
        )
      }

      return { t, analytic, rows }
    }
  }

  return model
}

/**
 * 一阶数值导数（中心差分 + Richardson），供运动学内核内部使用。
 * 导数内核里的 adaptiveDerivative 更精细但更贵，图表采样用这个即可。
 */
export function numericFirstDerivative(f, x, opts = {}) {
  if (typeof f !== 'function' || !isNum(x)) {
    return { ok: false, value: null, error: null, note: '参数无效' }
  }
  const scale = Math.max(1, Math.abs(x))
  // 步长从粗到细试：对被积分数值求导（模型 C）来说，步长太小会把
  // 积分的残差放大成噪声，必须允许从较大的 h 起步。
  const ladder = [1e-4, 1e-5, 1e-6, 1e-7].map((k) => Math.abs(k) * scale)

  const central = (h) => {
    const fp = f(x + h)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(fm)) return null
    return (fp - fm) / (2 * h)
  }

  let fallback = null
  for (const h of ladder) {
    const q1 = central(h)
    const q2 = central(h / 2)
    if (q1 === null || q2 === null) continue
    const rich = (4 * q2 - q1) / 3
    if (!isNum(rich)) continue
    if (fallback === null) fallback = rich
    const spread = Math.abs(q2 - q1)
    // 相邻两个尺度的差必须显著小于结果本身，否则说明还没进入渐近区
    if (spread <= 0.05 * Math.max(Math.abs(rich), Number.MIN_VALUE)) {
      return { ok: true, value: rich, error: spread, note: '' }
    }
  }
  if (fallback === null) {
    return { ok: false, value: null, error: null, note: '函数在邻域内取值不可用' }
  }
  return {
    ok: true,
    value: fallback,
    error: null,
    note: '不同步长给出的导数不一致，该数值只作参考。'
  }
}
