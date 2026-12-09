/**
 * 函数极限内核：左右极限、无穷极限、振荡，以及 ε-δ 定义的两侧。
 *
 * ## 状态语义（这是本模块最重要的设计）
 *
 * 极限的结论**不是**一个数或 null，而是一个带类型的对象：
 *
 * | status | 含义 | 是否有有限极限值 |
 * | --- | --- | --- |
 * | `finite` | 有限极限，且有解析依据或充分的数值依据 | 有 |
 * | `infinite` | 趋于 ±∞（左右分别给出） | 无（`value` 是 `±Infinity` 语义的符号） |
 * | `oscillate` | 在有限范围内振荡，无极限 | 无 |
 * | `undefined` | 该点不可取（无定义 / 单侧无定义） | 无 |
 * | `unknown` | 数值上无法判断 | 无 |
 *
 * **绝不把「函数值很大」判成无穷极限**，也绝不把振荡外推成有限极限。
 * 判据分别是：值是否单调地、无界地增大（配合解析预设）/ 是否在不同的吸引值之间来回。
 *
 * ## 解析 vs 数值
 *
 * 预设可以在 `analytic` 里给出严格结论（由不等式或定理得到）；
 * 数值一侧只调用 `f` 在采样点上的值，**不读解析结论**。
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/* ================================================================== */
/* 一、单侧数值极限估计                                              */
/* ================================================================== */

/**
 * 从右侧（或左侧）逼近 x₀，返回一串 (h, f(x₀+h)) 采样。
 *
 * @param {Function} f
 * @param {number} x0
 * @param {'left'|'right'} side
 * @param {object} opts  { hStart, levels, factor }
 */
export function approachSamples(f, x0, side, opts = {}) {
  const hStart = Math.max(Number(opts.hStart ?? 1), 1e-9)
  const levels = Math.max(3, Math.floor(Number(opts.levels ?? 10)))
  const factor = Math.max(2, Number(opts.factor ?? 2))
  const sign = side === 'left' ? -1 : 1
  const out = []
  let h = hStart
  for (let i = 0; i < levels; i += 1) {
    const x = x0 + sign * h
    const v = f(x)
    out.push({ h, x, v: isNum(v) ? v : null })
    h /= factor
    if (x === x0) break
  }
  return out
}

/**
 * 由一串单侧采样估计极限。
 *
 * 判据（全部是**数值观察**，不是证明）：
 *  - 无定义点占多数 ⇒ `undefined`；
 *  - |值| 单调增大且远超起点 ⇒ `infinite`（符号看最后几个）；
 *  - 最后几个值彼此靠得很近（相对差 < tol）⇒ `finite`；
 *  - 否则在有限范围内跳来跳去 ⇒ `oscillate`；
 *  - 兜底 ⇒ `unknown`。
 */
export function estimateOneSided(samples, opts = {}) {
  const relTol = Math.max(Number(opts.relTol ?? 1e-3), 1e-12)
  const vals = samples.map((s) => s.v)
  const defined = vals.filter(isNum)
  if (defined.length === 0) {
    return { status: 'undefined', value: null, note: '逼近过程中的取值都不可用（函数在该侧没有定义）。' }
  }
  if (defined.length < Math.max(2, Math.floor(vals.length * 0.6))) {
    return { status: 'undefined', value: null, note: '这一侧大部分逼近点的函数值不可用（定义域在这里断开）。' }
  }

  const tail = defined.slice(-4)

  // 无穷：|值| 单调增大，且最后一个比第一个大两个数量级以上
  const absAll = defined.map((v) => Math.abs(v))
  let growing = true
  for (let i = 1; i < absAll.length; i += 1) if (absAll[i] < absAll[i - 1] * 0.98) growing = false
  const ratio = absAll[0] > 0 ? absAll[absAll.length - 1] / absAll[0] : Infinity
  if (growing && (ratio > 100 || absAll[absAll.length - 1] > 1e12)) {
    const sgn = Math.sign(defined[defined.length - 1]) || 1
    return {
      status: 'infinite',
      value: sgn > 0 ? Infinity : -Infinity,
      note: `沿这一侧 |f(x)| 单调增大且无界（最后约 ${absAll[absAll.length - 1].toExponential(2)}），判定为趋于 ${sgn > 0 ? '+∞' : '−∞'}。`
    }
  }

  // ---- 有限：对「相邻差」做幂律拟合 ----
  //
  // 连续函数在 x₀ 附近满足 f(x₀+h) − L ≈ C·h^p（p > 0），
  // 于是相邻两点的差 |f(x_{i+1}) − f(x_i)| 也按 (1 − 1/factor^p) 的比例等比收缩。
  // 判据就是：**这些差在对数坐标上是否落在一条下降的直线上**。
  //
  // 这样做的好处：
  //  - x²（p = 1）、√x（p = 1/2）、sin x/x（p = 2）都能通过，不必为每种收敛速度调参；
  //  - sign(x)（差恒为 2，斜率 0）、sin(1/x)（差在 0 和 2 之间乱跳）都通不过。
  const diffs = []
  for (let i = 1; i < defined.length; i += 1) diffs.push(Math.abs(defined[i] - defined[i - 1]))
  const spread = Math.max(...tail) - Math.min(...tail)
  const tmax = Math.max(...tail.map((v) => Math.abs(v)), Number.MIN_VALUE)

  const nD = diffs.length
  let logSlope = null
  let r2 = 0
  if (nD >= 3) {
    const pts = diffs.map((d, i) => ({ x: i, y: Math.log(Math.max(d, 1e-300)) }))
    const mx = pts.reduce((a, q) => a + q.x, 0) / nD
    const my = pts.reduce((a, q) => a + q.y, 0) / nD
    let sxy = 0
    let sxx = 0
    for (const q of pts) {
      sxy += (q.x - mx) * (q.y - my)
      sxx += (q.x - mx) * (q.x - mx)
    }
    logSlope = sxx > 0 ? sxy / sxx : 0
    // 拟合优度 R²
    const ssTot = pts.reduce((a, q) => a + (q.y - my) ** 2, 0)
    const ssRes = pts.reduce((a, q) => a + (q.y - (my + logSlope * (q.x - mx))) ** 2, 0)
    r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1
  }

  // 差必须「明显在减小」（对数斜率足够负）且「拟合得好」（不是乱跳）
  const lastDiff = diffs[diffs.length - 1] ?? Infinity
  const firstDiff = diffs[0] ?? 0
  const contracting = logSlope !== null && logSlope < -0.15 && r2 > 0.9 && firstDiff > 0
  if (contracting || (nD >= 2 && lastDiff === 0)) {
    // 用最后两点线性外推（对 p 的精确值不敏感，只求比最后一点更准）
    const a1 = defined[defined.length - 2]
    const a2 = defined[defined.length - 1]
    // Richardson 外推：误差 ≈ C·h^p，取最后三档步长（h, h/f, h/f²）的两两差
    // d1 = a_{n−2} − a_{n−1}，d2 = a_{n−1} − a_n，
    // 则 d2/d1 ≈ f^(−p)，外推值 = a_n + d2 · d2/(d1 − d2)
    // （对 p = 1、2 都成立，对 p = 1/2 也只是略差）
    let extrap = a2
    if (defined.length >= 3) {
      const a0 = defined[defined.length - 3]
      const d1 = a2 - a1
      const d0 = a1 - a0
      const denom = d0 - d1
      if (Math.abs(denom) > 1e-300 && Number.isFinite(denom)) {
        const cand = a2 + (d1 * d1) / denom
        if (Number.isFinite(cand)) extrap = cand
      }
    }
    return {
      status: 'finite',
      value: Number.isFinite(extrap) ? extrap : a2,
      spread,
      lastDiff,
      slope: logSlope,
      r2,
      note: '相邻逼近点之差按幂律稳定收缩（对数拟合 R² ≈ ' + r2.toFixed(3) + '），判定收敛（数值观察，附线性外推）。'
    }
  }
  if (lastDiff === 0) {
    return { status: 'finite', value: defined[defined.length - 1], spread, lastDiff, note: '最后几个逼近点的函数值完全相同（数值观察）。' }
  }

  // 振荡：尾部在有限范围内来回跳，且幅度不随 h 缩小而收敛
  if (Number.isFinite(tmax) && tmax < 1e12) {
    return {
      status: 'oscillate',
      value: null,
      spread,
      note: '越来越靠近时，函数值仍在有限范围内来回跳动，没有收敛迹象。'
    }
  }

  return { status: 'unknown', value: null, note: '数值上无法判断。' }
}

/* ================================================================== */
/* 二、双侧：综合左右两侧结果                                        */
/* ================================================================== */

/**
 * 比较左右两侧的数值估计，给出双侧结论。
 */
export function combineSides(left, right) {
  // 两侧都无定义 ⇒ 整个去心邻域可能没有定义
  if (left.status === 'undefined' && right.status === 'undefined') {
    return { status: 'undefined', value: null, note: '两侧都没有可用的函数值：函数在 x₀ 附近（除 x₀ 外）没有定义。' }
  }
  if (left.status === 'infinite' || right.status === 'infinite') {
    const sameSign =
      left.status === 'infinite' && right.status === 'infinite' && Math.sign(left.value) === Math.sign(right.value)
    return {
      status: 'infinite',
      value: sameSign ? left.value : null,
      bothSides: sameSign,
      note: sameSign
        ? `两侧都趋于 ${left.value > 0 ? '+∞' : '−∞'}：这是因为「对任意大的 M 都能超过」，不是「函数值很大」。`
        : '两侧的无穷方向不同（一侧 +∞、另一侧 −∞），所以不存在双侧极限（也不存在有限的双侧极限）。'
    }
  }
  if (left.status === 'oscillate' || right.status === 'oscillate') {
    return { status: 'oscillate', value: null, note: '至少有一侧在振荡：不存在极限。' }
  }
  // 一侧无定义（定义域端点）：只有另一侧有极限，这就是**单侧极限**
  if (left.status === 'undefined' && right.status !== 'undefined') {
    return {
      status: 'one-sided',
      value: right.status === 'finite' ? right.value : null,
      side: 'right',
      inner: right,
      note: '只有右侧有定义：这是**右极限**，左极限不存在（定义域在 x₀ 左侧为空）。'
    }
  }
  if (right.status === 'undefined' && left.status !== 'undefined') {
    return {
      status: 'one-sided',
      value: left.status === 'finite' ? left.value : null,
      side: 'left',
      inner: left,
      note: '只有左侧有定义：这是**左极限**，右极限不存在（定义域在 x₀ 右侧为空）。'
    }
  }
  if (left.status === 'finite' && right.status === 'finite') {
    const tol = 1e-3 * Math.max(1, Math.abs(left.value), Math.abs(right.value))
    if (Math.abs(left.value - right.value) <= tol) {
      return {
        status: 'finite',
        value: (left.value + right.value) / 2,
        bothSides: true,
        note: '左右两侧收敛到同一个值。'
      }
    }
    return {
      status: 'finite',
      value: null,
      bothSides: false,
      leftValue: left.value,
      rightValue: right.value,
      note: `左右两侧收敛到不同值（${left.value.toPrecision(6)} vs ${right.value.toPrecision(6)}）：双侧极限不存在。`
    }
  }
  return { status: 'unknown', value: null, note: '有一侧无法判断，因此双侧结论也不确定。' }
}

/* ================================================================== */
/* 三、数值采样的一侧：找反例                                        */
/* ================================================================== */

/**
 * 在去心邻域 0 < |x − x₀| < δ 内采样，找出落在 |f − L| ≥ ε 之外的反例。
 *
 * **发现反例 ⇒ 该 δ 不满足；没发现反例 ⇒ 不构成证明。**
 */
export function findCounterexamples(f, x0, delta, eps, L, opts = {}) {
  const n = Math.max(16, Math.floor(Number(opts.samples ?? 400)))
  const out = []
  let checked = 0
  let undefinedCount = 0
  for (let i = 0; i < n; i += 1) {
    // 用 (-1,1) 上的非均匀分布，靠近 x₀ 更密（那里才是关键）
    const u = (2 * i) / (n - 1) - 1
    const offset = delta * u * u * u
    // 严格去心：offset 恰好为 0 时跳过（它在 x = x₀ 上，不在去心邻域里）
    if (offset === 0) continue
    const x = x0 + offset
    const v = f(x)
    checked += 1
    if (!isNum(v)) {
      // 不在定义域内的点**不是**反例：ε-δ 定义本来就只对「有定义的点」提要求。
      // v0.5.0 修正：原来把它记成反例，导致 √x 在负半轴的点被误报成反例。
      undefinedCount += 1
      continue
    }
    if (!(Math.abs(v - L) < eps)) {
      out.push({ x, value: v, reason: '|f(x) − L| ≥ ε' })
      if (out.length >= 6) break
    }
  }
  return {
    checked,
    counterexamples: out,
    clean: out.length === 0,
    undefinedPoints: undefinedCount,
    note:
      undefinedCount > 0
        ? `另有 ${undefinedCount} 个采样点不在定义域内（这些点不参与 ε-δ 判据）。`
        : ''
  }
}

/* ================================================================== */
/* 四、预设                                                          */
/* ================================================================== */

/**
 * 创建一条函数极限预设。
 *
 * @param {object} spec
 * @param {string} spec.id
 * @param {(x:number)=>number} spec.f
 * @param {number} spec.x0
 * @param {'finite'|'infinite'|'oscillate'|'undefined'} spec.status
 * @param {number|null} spec.value       双侧极限值（finite 时）
 * @param {number|null} spec.left       左极限（infinite 时为 ±Infinity）
 * @param {number|null} spec.right
 * @param {number|null} spec.at          f(x₀) 的值（可能无定义）
 * @param {(eps:number)=>number|null} spec.deltaFor  给定 ε 的严格 δ
 * @param {boolean} spec.deltaProofed  δ 是否有严格依据
 */
export function createFunctionLimit(spec) {
  const { f, x0, status, value = null, left = null, right = null, at = null } = spec
  // 原始公式函数单独留一份：下面要用它包装成「带状态」的 deltaFor。
  // 若直接 `...spec` 之后再定义 deltaFor，会被同名属性覆盖，
  // 结果就是 deltaFor 返回了未加工的原始值（v0.5.0 踩过这个坑：
  // redefined 的 δ 本该是 0.99ε，却原样返回 ε，于是边界上的点被当成反例）。
  const rawDeltaFor = typeof spec.deltaFor === 'function' ? spec.deltaFor : null
  const out = {
    ...spec,
    f,
    x0,
    status,
    value,
    left,
    right,
    at,
    /** f(x₀) 是否有定义 */
    definedAtX0: isNum(at),
    /** 原始的 δ 公式（可能是 null） */
    rawDeltaFor,
    /**
     * 解析 δ（只在能严格验证时给出）。
     * 返回值里 `proof` 标明这个 δ 是「由不等式推出」还是「数值候选」。
     */
    deltaFor(eps) {
      if (!isNum(eps) || eps <= 0) return { ok: false, delta: null, note: 'ε 必须是正有限数。' }
      if (rawDeltaFor) {
        const d = rawDeltaFor(eps)
        if (isNum(d) && d > 0) {
          return {
            ok: true,
            delta: d,
            proof: Boolean(spec.deltaProofed),
            method: spec.deltaProofed ? '由不等式解析推出' : '数值搜索得到的候选 δ'
          }
        }
      }
      return { ok: false, delta: null, note: '这条预设没有给出 δ 的解析式（或该 ε 下不存在合适的 δ）。' }
    }
  }
  return out
}

/* ------------------------------------------------------------------ */
/* 预设用到的辅助                                                    */
/* ------------------------------------------------------------------ */

/** sign(0) 按「右极限看 +1、左极限看 −1」处理：数值计算里以 0 为界 */
const signAt = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)

export const functionLimitPresets = [
  createFunctionLimit({
    id: 'x2',
    name: 'f(x) = x²，x₀ = 1',
    f: (x) => x * x,
    x0: 1,
    status: 'finite',
    value: 1,
    left: 1,
    right: 1,
    at: 1,
    continuous: true,
    // 注意：δ = √(1+ε) − 1 是**恰好**卡在边界上的那一档（右端点处 |x²−1| 正好等于 ε）。
    // 由于定义要求严格小于，边界值本身不满足；这里取 0.999 倍留出余量，
    // 这样给出的 δ 是可以写进证明的（严格成立），也便于数值检索验证。
    deltaFor: (eps) => 0.99 * (Math.sqrt(1 + eps) - 1),
    deltaProofed: true,
    deltaTex: String.raw`|x^{2}-1|=|x-1||x+1|<\delta(2+\delta)<\varepsilon \iff \delta<\sqrt{1+\varepsilon}-1`,
    goal: '最标准的情形：连续、可直接代入。δ 略小于 √(1+ε) − 1（约 ε/2），留出严格不等号的余量。'
  }),
  createFunctionLimit({
    id: 'linear',
    name: 'f(x) = 2x + 1，x₀ = 2',
    f: (x) => 2 * x + 1,
    x0: 2,
    status: 'finite',
    value: 5,
    left: 5,
    right: 5,
    at: 5,
    continuous: true,
    deltaFor: (eps) => 0.99 * (eps / 2),
    deltaProofed: true,
    deltaTex: String.raw`|(2x+1)-5|=2|x-2|<2\delta<\varepsilon \iff \delta<\frac{\varepsilon}{2}`,
    goal: '线性函数的 δ 与 ε 成正比：δ = ε/2。最容易看清 ε-δ 的「联动」。'
  }),
  createFunctionLimit({
    id: 'sinc',
    name: 'f(x) = sin x / x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(x) / x),
    x0: 0,
    status: 'finite',
    value: 1,
    left: 1,
    right: 1,
    at: NaN,
    continuous: false,
    holeAt: 0,
    deltaFor: (eps) => Math.min(Math.PI / 2, Math.sqrt(2 * eps)),
    deltaProofed: true,
    deltaTex: String.raw`|\sin x/x-1|\le \frac{x^{2}}{6}<\varepsilon \iff |x|<\sqrt{6\varepsilon}`,
    goal: 'f(0) 没有定义，但极限存在且等于 1 —— 「没有定义」不等于「极限不存在」。'
  }),
  createFunctionLimit({
    id: 'hole',
    name: 'f(x) = (x²−1)/(x−1)，x₀ = 1',
    f: (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1)),
    x0: 1,
    status: 'finite',
    value: 2,
    left: 2,
    right: 2,
    at: NaN,
    continuous: false,
    holeAt: 1,
    deltaFor: (eps) => 0.99 * eps,
    deltaProofed: true,
    deltaTex: String.raw`\frac{x^{2}-1}{x-1}=x+1\ (x\ne 1),\quad |x+1-2|=|x-1|<\delta<\varepsilon`,
    goal: '可去间断点：约分后就是 x + 1。极限是 2，而 f(1) 不存在。'
  }),
  createFunctionLimit({
    id: 'redefined',
    name: '补定义：f(1) = 5 但极限是 2',
    f: (x) => (x === 1 ? 5 : (x * x - 1) / (x - 1)),
    x0: 1,
    status: 'finite',
    value: 2,
    left: 2,
    right: 2,
    at: 5,
    continuous: false,
    holeAt: 1,
    solidAt: 1,
    deltaFor: (eps) => 0.99 * eps,
    deltaProofed: true,
    deltaTex: String.raw`\lim_{x\to 1}f(x)=2\ne f(1)=5`,
    goal: '极限只看去心邻域，与 f(x₀) 的值无关。这里 f(1) = 5，极限仍是 2。'
  }),
  createFunctionLimit({
    id: 'sign',
    name: 'f(x) = sign(x)，x₀ = 0',
    f: (x) => signAt(x),
    x0: 0,
    status: 'finite',
    value: null,
    left: -1,
    right: 1,
    at: 0,
    continuous: false,
    jumpAt: 0,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0^{-}}\operatorname{sign}x=-1,\quad \lim_{x\to0^{+}}\operatorname{sign}x=+1`,
    goal: '跳跃间断：左右极限都存在但不等，所以双侧极限不存在。'
  }),
  createFunctionLimit({
    id: 'recip',
    name: 'f(x) = 1/x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / x),
    x0: 0,
    status: 'infinite',
    value: null,
    left: -Infinity,
    right: Infinity,
    at: NaN,
    continuous: false,
    asymptoteAt: 0,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0^{-}}\frac{1}{x}=-\infty,\quad \lim_{x\to0^{+}}\frac{1}{x}=+\infty`,
    goal: '两侧分别趋于 −∞ 与 +∞。垂直渐近线；没有双侧极限（连无穷的双侧极限都没有）。'
  }),
  createFunctionLimit({
    id: 'recip2',
    name: 'f(x) = 1/x²，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / (x * x)),
    x0: 0,
    status: 'infinite',
    value: Infinity,
    left: Infinity,
    right: Infinity,
    at: NaN,
    continuous: false,
    asymptoteAt: 0,
    deltaFor: (eps) => null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0}\frac{1}{x^{2}}=+\infty`,
    goal: '两侧都趋于 +∞，所以可以写双侧的无穷极限。注意这与 1/x 的区别。'
  }),
  createFunctionLimit({
    id: 'sin1x',
    name: 'f(x) = sin(1/x)，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(1 / x)),
    x0: 0,
    status: 'oscillate',
    value: null,
    left: null,
    right: null,
    at: NaN,
    continuous: false,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`x\to0 \text{ 时 } \sin\frac{1}{x} \text{ 在 }[-1,1] \text{ 内振荡}`,
    goal: '振荡得越来越快：任何 δ 内都同时取到 ±1 附近的値，所以没有极限。'
  }),
  createFunctionLimit({
    id: 'sqrt',
    name: 'f(x) = √x，x₀ = 0（右极限）',
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    x0: 0,
    status: 'finite',
    value: 0,
    left: null,
    right: 0,
    at: 0,
    continuous: true,
    endpoint: true,
    domainSide: 'right',
    deltaFor: (eps) => 0.98 * eps * eps,
    deltaProofed: true,
    deltaTex: String.raw`\sqrt{x}<\varepsilon \iff 0\le x<\varepsilon^{2} \iff \delta<\varepsilon^{2}`,
    goal: '定义域端点：只有右极限。左极限不存在（不是因为趋于无穷，而是那里没有定义）。'
  })
]

export const functionLimitById = (id) => functionLimitPresets.find((p) => p.id === id) ?? null

/* ================================================================== */
/* 五、绘图几何                                                      */
/* ================================================================== */

/**
 * 函数图像 + ε-δ 矩形区域的几何（纯函数）。
 */
export function buildLimitGeometry({
  f,
  x0,
  view,
  eps,
  delta,
  L,
  box,
  padLeft = 56,
  padRight = 18,
  padTop = 20,
  padBottom = 28,
  samples = 900
}) {
  const width = Math.max(120, Number(box?.width ?? 620))
  const height = Math.max(90, Number(box?.height ?? 320))
  const plotW = Math.max(20, width - padLeft - padRight)
  const plotH = Math.max(20, height - padTop - padBottom)

  const [xlo, xhi] = view
  // 先在窗口内采样，确定 y 范围（用分位数裁掉极端值，避免 1/x 把整张图压扁）
  const xs = []
  const ys = []
  for (let i = 0; i <= samples; i += 1) {
    const x = xlo + ((xhi - xlo) * i) / samples
    // 跳过 x₀ 这一点（可能有洞）
    if (Math.abs(x - x0) < (xhi - xlo) * 1e-9) {
      xs.push(x)
      ys.push(NaN)
      continue
    }
    const v = f(x)
    xs.push(x)
    ys.push(isNum(v) ? v : NaN)
  }

  const finite = ys.filter(isNum).slice().sort((a, b) => a - b)
  let ylo
  let yhi
  if (finite.length >= 8) {
    // 取 2%–98% 分位数，再向外扩到数据本身（只裁掉真正离谱的离群点）
    const q = (p) => finite[Math.min(finite.length - 1, Math.max(0, Math.floor(p * (finite.length - 1))))]
    ylo = q(0.02)
    yhi = q(0.98)
    const span = yhi - ylo
    if (!(span > 1e-12)) {
      ylo -= 1
      yhi += 1
    } else {
      ylo -= span * 0.15
      yhi += span * 0.15
    }
  } else {
    ylo = -1
    yhi = 1
  }
  // 保证 ε 带与 L 在视野内
  if (isNum(L) && isNum(eps)) {
    ylo = Math.min(ylo, L - eps * 1.6)
    yhi = Math.max(yhi, L + eps * 1.6)
  }

  const sx = {
    to: (x) => padLeft + ((x - xlo) / (xhi - xlo)) * plotW,
    from: (px) => xlo + ((px - padLeft) / plotW) * (xhi - xlo)
  }
  const sy = {
    to: (y) => padTop + plotH - ((y - ylo) / (yhi - ylo)) * plotH,
    from: (py) => ylo + ((padTop + plotH - py) / plotH) * (yhi - ylo)
  }

  // 断点：相邻两个有限值之间的跳变过大时断开（垂直渐近线处不该连一条竖直实线）
  const jumpLimit = (yhi - ylo) * 0.45
  const polylines = []
  let current = []
  for (let i = 0; i < xs.length; i += 1) {
    const y = ys[i]
    if (!isNum(y)) {
      if (current.length > 1) polylines.push(current)
      current = []
      continue
    }
    const py = sy.to(y)
    if (py < padTop - plotH || py > padTop + 2 * plotH) {
      if (current.length > 1) polylines.push(current)
      current = []
      continue
    }
    if (current.length) {
      const prev = current[current.length - 1]
      if (Math.abs(prev.y - y) > jumpLimit) {
        if (current.length > 1) polylines.push(current)
        current = []
      }
    }
    current.push({ x: xs[i], y, px: sx.to(xs[i]), py })
  }
  if (current.length > 1) polylines.push(current)

  const deltaValid = isNum(delta) && delta > 0
  const epsValid = isNum(eps) && eps > 0 && isNum(L)

  return {
    width,
    height,
    plotW,
    plotH,
    padLeft,
    padRight,
    padTop,
    padBottom,
    sx,
    sy,
    xRange: [xlo, xhi],
    yRange: [ylo, yhi],
    polylines: polylines.map((pts) => ({
      d: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.px.toFixed(2)},${p.py.toFixed(2)}`).join(' '),
      points: pts
    })),
    /** ε 带：横向贯穿，y ∈ [L−ε, L+ε] */
    epsBand: epsValid ? { L, eps, pyHi: sy.to(L + eps), pyLo: sy.to(L - eps), visible: true } : null,
    /** δ 带：纵向贯穿，x ∈ (x₀−δ, x₀+δ)，注意是**去心**的 */
    deltaBand: deltaValid
      ? {
          x0,
          delta,
          pxLo: sx.to(x0 - delta),
          pxHi: sx.to(x0 + delta),
          px0: sx.to(x0)
        }
      : null,
    holeAt: { px: sx.to(x0), py: isNum(L) ? sy.to(L) : null },
    x0px: sx.to(x0)
  }
}

/* ================================================================== */
/* 六、逼近点几何                                                    */
/* ================================================================== */

/**
 * 左右逼近序列的几何：每一侧给出若干个越来越靠近 x₀ 的点。
 */
export function buildApproachGeometry({ f, x0, leftH, rightH, geo, count = 9 }) {
  if (!geo) return { left: [], right: [] }
  const build = (side, hMax) => {
    const out = []
    if (!(hMax > 0)) return out
    for (let i = 0; i < count; i += 1) {
      const h = hMax * Math.pow(0.5, i)
      const x = x0 + (side === 'left' ? -h : h)
      const v = f(x)
      out.push({
        h,
        x,
        v: isNum(v) ? v : null,
        px: geo.sx.to(x),
        py: isNum(v) ? geo.sy.to(v) : null
      })
    }
    return out
  }
  return { left: build('left', leftH), right: build('right', rightH) }
}
