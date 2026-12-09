/**
 * 数列极限内核：ε-N 定义的严格一侧与数值一侧。
 *
 * ## 这个模块守的三条线
 *
 * 1. **解析结论与数值观察绝不互相冒充。**
 *    已知解析极限的预设走 `strictN(ε)`（由闭式公式给出，可数学验证）；
 *    自定义数列只能走 `scanN`（有限范围内扫描），结果一律标注「数值候选」。
 *
 * 2. **有限检查不能证明收敛。**
 *    `verifyN` 只在「给定 N 之后」检查一批后续项，它能**发现反例**，
 *    但即使全部通过也不构成证明 —— 返回值里 `proof: false` 永远是 false。
 *
 * 3. **「最小 N」必须真的是最小。**
 *    只有能严格证明的情形才敢报 minimal：单调递减的正项数列（1/n、1/√n 等）
 *    满足 |a_n − L| 单调递减，这时「所有 n > N 成立」等价于「第 N+1 项成立」，
 *    二分就能给出最小的 N。其他情形一律返回数值候选并标注可能不是最小。
 *
 * ## 约定
 *
 * 下标 n 一律取 **n ≥ 1 的正整数**。界面上不提供 N = 0，
 * 所有比较都用严格不等号 `n > N`（等价于 `n ≥ N + 1`）。
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/**
 * 把「阈值 θ」转成满足条件的**最小整数 N**。
 *
 * 语义链条：n > N ⇔ n ≥ N+1；条件形如 n > θ。
 * 因此最小的 N 是「使 N+1 > θ 的最小非负整数」，即 N = ⌈θ⌉ − 1（且 N ≥ 1）。
 *
 * 例：0.8ⁿ < ε 要求 n > ln ε / ln 0.8 = 30.956…，
 *     那么最小的 N 是 ⌈30.956⌉ − 1 = 31 − 1 = **30**（n = 31 时第一次成立）。
 * 例：1/n < ε 要求 n > 1/ε。ε = 0.1 ⇒ θ = 10（整数），
 *     最小的 N 是 ⌈10⌉ − 1 = 9？—— 不对：n > 10 ⇒ n ≥ 11 才严格成立，
 *     且 n = 11 时 1/11 < 0.1 成立；但 n = 10 时 1/10 = 0.1 不 < 0.1。
 *     所以阈值取 θ = 10 属于「恰好取等」的边界，必须当成 θ = 10（不是 9.999…），
 *     N = ⌈10⌉ − 1 = 9，而 N = 9 时 n ≥ 10，1/10 = 0.1 并不小于 ε —— 矛盾。
 *
 * 结论：**阈值「恰好在整数上」时，必须再减一位**，因为条件是严格不等号。
 * 这里用 `floor(θ)` 处理：N = θ 若为整数则 θ，否则 floor(θ)。
 * 统一写成 N = ceil(θ) - (θ 是整数 ? 1 : 0) …… 仍然绕。
 *
 * 最稳的写法：直接从「整数边界」出发 —— N 是最小的整数使 (N+1) > θ 严格成立，
 * 也就是 N + 1 > θ ⇔ N > θ − 1 ⇔ N = floor(θ − 1) + 1 = floor(θ)（θ 非整数时）
 * 或 θ（θ 为整数时取 θ，因为 N = θ − 1 时 N+1 = θ 不满足严格大于）。
 * 统一为 **N = floor(θ)**，但要求严格不等式时对整数 θ 需要 +0？见下方实现。
 */
const nFromThreshold = (theta) => {
  if (!Number.isFinite(theta)) return null
  // 目标：最小的正整数 N，使得「所有 n > N」都满足 n > θ（严格大于）。
  //
  // 等价变形：n > N 且 N ≥ 1 ⇒ 最小的候选 n 是 N + 1，要求 N + 1 > θ，即 N > θ − 1。
  // 所以 N = floor(θ − 1) + 1 = floor(θ)，**当 θ 不是整数**时成立；
  // 当 θ 恰好是整数时，N = θ 会让 n = θ + 1 > θ，仍然正确 —— 但 N = θ − 1 就错了
  // （n = θ 时 n > θ 为假）。所以统一取 floor(θ)，整数情形自然正确。
  //
  // 唯一的麻烦是浮点：θ = 10 可能算成 9.999999999999998，此时 floor 得 9，
  // 而正确答案是 10。反过来 θ 本来略小于 10 时，加容差会把它抬到 10，给出偏大的 N
  // （保守，不安全地「偏小」才是危险方向）。
  //
  // 因此：**向上取整到最近的整数**（并吸收容差），再减去「θ 是整数时多算的那一位」。
  // 具体做法：t = θ − 1 + tol，N = ceil(t) + 1 会在 t 为整数时多加 1，所以改用
  // N = floor(θ − 1 + tol) + 1，tol 只用于把 9.999999999999998 抬到 10。
  const tol = 1e-9 * Math.max(1, Math.abs(theta))
  const t = theta - 1 + tol
  const N = Math.floor(t) + 1
  return Math.max(1, N)
}

/* ================================================================== */
/* 一、基础：取值与误差                                               */
/* ================================================================== */

/**
 * 检查下标是否合法。
 * @returns {{ok:boolean, n:number|null, note:string}}
 */
export function checkIndex(n) {
  if (!isNum(n)) return { ok: false, n: null, note: '下标 n 必须是有限数。' }
  if (n < 1) return { ok: false, n: null, note: '下标 n 必须 ≥ 1（本模块采用自然数从 1 开始的约定）。' }
  if (!Number.isInteger(n)) return { ok: false, n: null, note: '下标 n 必须是整数。' }
  return { ok: true, n, note: '' }
}

/**
 * 误差 |a_n − L|。若 a_n 本身无定义，返回 null（而不是 NaN）。
 */
export function errorAt(seq, n, L) {
  const v = seq(n)
  if (!isNum(v)) return null
  if (!isNum(L)) return null
  return Math.abs(v - L)
}

/**
 * 「误差是否严格小于 ε」的判定，带浮点余量。
 *
 * ## 为什么必须有这个余量
 *
 * 在实数里 1/(n+1) 当 n = 9 时正好等于 0.1，不满足 `|aₙ − L| < ε`（严格小于）。
 * 但浮点算出来是 `|9/10 − 1| = 0.09999999999999998`，比 0.1 小 ——
 * 如果直接用 `<`，会给出一条**数学上错误**的结论：n = 9 就已经满足 ε = 0.1。
 *
 * 这里的处理：只要误差落在 [ε·(1 − tol), ε] 这个「相切带」里，就当成**等于 ε**
 * （即不满足严格不等式）。tol 取 1e-12，远大于浮点噪声、远小于任何有意义的差异。
 *
 * 这是本模块的**约定**，写在界面说明里：判据是「严格小于 ε，且相切不算」。
 */
export const EPS_TIE_TOL = 1e-12

export function errorLessThan(err, eps) {
  if (!isNum(err) || !isNum(eps)) return false
  // 相切带：误差「等于」ε（含浮点误差）时不满足严格小于
  return err < eps * (1 - EPS_TIE_TOL)
}

/* ================================================================== */
/* 二、严格 N：只在能证明时才给                                      */
/* ================================================================== */

/**
 * 由单调性保证的严格最小 N。
 *
 * 前提（由调用方在预设里显式声明 `monotoneError: true`）：
 * 对 n ≥ N0 之后的每一项，|a_n − L| 随 n 单调不增。
 *
 * 在这个前提下：
 *   所有 n > N 成立  ⇔  第 N+1 项成立
 * 所以只要找到「第一个满足误差 < ε 的下标 n₀」，最小的 N 就是 n₀ − 1。
 *
 * 这**不是**「扫一遍看看」，而是由单调性给出的等价变形 —— 前提成立时它是严格的。
 */
function strictNMonotone(seq, L, eps, n0 = 1, nMax = 1e12) {
  const ok = (n) => errorLessThan(errorAt(seq, n, L), eps)
  if (ok(n0)) return n0 - 1 < 1 ? 1 : n0 - 1
  // 二分找第一个满足的下标
  let lo = n0
  let hi = n0
  // 指数扩张
  while (hi <= nMax) {
    if (ok(hi)) break
    lo = hi
    hi *= 2
    if (hi > nMax) hi = nMax
    if (lo === hi) return null
  }
  if (!ok(hi)) return null
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (ok(mid)) hi = mid
    else lo = mid
  }
  return hi - 1 < 1 ? 1 : hi - 1
}

/**
 * 数值扫描：在 [1, nMax] 内找第一个使误差 < ε 的下标。
 *
 * 这是**数值候选**，不是证明。返回值里 `proof: false`。
 */
export function scanN(seq, L, eps, nMax = 200000) {
  const ok = (n) => errorLessThan(errorAt(seq, n, L), eps)
  // 先用大步长「跳着」找，再做**倍增区间**的二分定位第一个满足的下标。
  //
  // v0.5.0 修正：原来的「回退一个 stride 逐项扫」在 nMax 很大时会有两个问题：
  //  1. stride = √nMax 可能比真正的 n₀ 还大，回退范围根本不含 n₀
  //     （实测：0.8ⁿ < 0.001 的 n₀ = 31，但 stride = 447，粗采样第一次命中在 448，
  //      回退扫 2…448 却因为「从 2 开始」也不该漏 —— 真正的 bug 是把 n₀ 当成 N 又减了 1）。
  //  2. 语义混淆：n₀ 是「第一个满足的下标」，而 N = n₀ − 1。
  //
  // 现在：粗采样命中在 [prev+1, n] 这个**完整**区间里二分，绝不缩窄；
  // 返回的 N 明确等于 n₀ − 1（且不小于 1）。
  const stride = Math.max(1, Math.floor(Math.sqrt(nMax)))
  let prevHit = 0
  let hit = null
  for (let n = 1; n <= nMax; n += stride) {
    if (ok(n)) {
      hit = n
      break
    }
    prevHit = n
  }
  if (hit === null) return null

  // 在 [prevHit + 1, hit] 里找**第一个**满足的。
  //
  // 这里不能用二分：`ok(n)` 不保证单调（例如 |(−1)ⁿ/n| 虽然单调，
  // 但一般数列的误差可以来回），二分只是「碰运气」。
  // 区间长度上界是 stride = √nMax，逐项扫完全可接受（nMax = 2e5 时最多 447 项）。
  for (let n = prevHit + 1; n <= hit; n += 1) {
    if (ok(n)) return Math.max(1, n - 1)
  }
  return Math.max(1, hit - 1)
}

/**
 * 对一个给定的 N 做**有限检查**：看 n = N+1 … N+m 里有没有反例。
 *
 * 重要：这能发现反例，但「没发现反例」**不是**证明。
 * `proof` 恒为 false，`sufficient` 只表示「这批采样里没找到反例」。
 *
 * @returns {{checked:number, violations:Array, sufficient:boolean, proof:false, note:string}}
 */
export function verifyN(seq, L, eps, N, opts = {}) {
  const count = Math.max(1, Math.floor(Number(opts.count ?? 200)))
  const start = N + 1
  const violations = []
  let checked = 0
  for (let i = 0; i < count; i += 1) {
    const n = start + i
    const e = errorAt(seq, n, L)
    checked += 1
    if (e === null) {
      violations.push({ n, error: null, reason: '该项无定义' })
      if (violations.length >= 8) break
      continue
    }
    if (!errorLessThan(e, eps)) {
      violations.push({ n, error: e, reason: '误差不小于 ε（相切也不算满足）' })
      if (violations.length >= 8) break
    }
  }
  return {
    checked,
    range: [start, start + count - 1],
    violations,
    sufficient: violations.length === 0,
    proof: false,
    note:
      violations.length > 0
        ? `在 n = ${start} … ${start + count - 1} 中找到了 ${violations.length} 个反例：这个 N 不满足要求。`
        : `在 n = ${start} … ${start + count - 1} 共 ${count} 项里没有发现反例。` +
          '但这只是有限次检查，**不能证明**对之后所有 n 都成立。'
  }
}

/* ================================================================== */
/* 三、预设：解析极限与闭式 N                                        */
/* ================================================================== */

/**
 * 创建一条数列预设。
 *
 * @param {object} spec
 * @param {string} spec.id
 * @param {string} spec.name
 * @param {(n:number)=>number} spec.seq   a_n
 * @param {number|null} spec.limit        解析极限；发散时为 null
 * @param {'finite'|'infinite'|'oscillate'} spec.kind
 * @param {boolean} spec.monotoneError    |a_n − L| 是否单调不增（决定能否给严格最小 N）
 * @param {(eps:number)=>number|null} spec.strictN  解析的严格 N 公式（可选）
 * @param {string} spec.rateTex         收敛速度的说明式
 */
export function createSequence(spec) {
  const { id, name, seq, limit, kind = 'finite', monotoneError = false, strictN: strictNExpr } = spec
  const hasLimit = kind === 'finite' && isNum(limit)

  /** 严格 N（仅在可证明时返回；否则 null） */
  function strictN(eps) {
    if (!isNum(eps) || eps <= 0) return { ok: false, N: null, note: 'ε 必须是正有限数。' }
    if (!hasLimit) {
      return {
        ok: false,
        N: null,
        note: kind === 'infinite' ? '数列趋于无穷，不存在满足 |aₙ − L| < ε 的有限 L 与 N。' : '数列不收敛，不存在这样的 N。'
      }
    }
    if (typeof strictNExpr === 'function') {
      const v = strictNExpr(eps)
      const N = nFromThreshold(v)
      if (isNum(N)) return { ok: true, N, threshold: v, proof: true, method: '闭式公式（阈值 θ → 最小 N）' }
    }
    if (monotoneError) {
      const v = strictNMonotone(seq, limit, eps)
      if (isNum(v)) return { ok: true, N: v, proof: true, method: '单调性 + 二分（严格）' }
      return { ok: false, N: null, note: '在合理的下标范围内找不到满足条件的 N。' }
    }
    return { ok: false, N: null, note: '这条数列的误差不单调，无法由单调性给出严格最小 N。' }
  }

  return {
    id,
    name,
    seq,
    limit,
    kind,
    hasLimit,
    monotoneError,
    rateTex: spec.rateTex ?? '',
    goal: spec.goal ?? '',
    ...spec,
    strictN,
    /** 极小的数值候选（有限范围内扫描） */
    candidateN(eps, nMax = 200000) {
      if (!hasLimit || !isNum(eps) || eps <= 0) return null
      return scanN(seq, limit, eps, nMax)
    }
  }
}

/**
 * 无解析极限的数列（发散或振荡），用于教学反例。
 */
export function createDivergent({ id, name, seq, kind = 'oscillate', goal = '', rateTex = '' }) {
  return {
    id,
    name,
    seq,
    limit: null,
    kind,
    hasLimit: false,
    monotoneError: false,
    goal,
    rateTex,
    strictN: (eps) => {
      if (!isNum(eps) || eps <= 0) return { ok: false, N: null, note: 'ε 必须是正有限数。' }
      return {
        ok: false,
        N: null,
        note:
          kind === 'infinite'
            ? '数列趋于正无穷：不存在有限的 L，因此谈不上 |aₙ − L| < ε。'
            : '数列在若干值之间振荡，不存在极限（见下方的界与两个子列）。'
      }
    },
    candidateN: () => null
  }
}

/* ================================================================== */
/* 四、收敛速度比较                                                  */
/* ================================================================== */

/**
 * 在同一个 ε 下比较若干数列需要的 N。
 *
 * @returns {Array<{id, name, N, method, proof, note}>}
 */
export function compareRates(sequences, eps) {
  return sequences.map((s) => {
    const r = s.strictN(eps)
    const cand = r.ok ? null : s.candidateN?.(eps)
    return {
      id: s.id,
      name: s.name,
      N: r.ok ? r.N : cand,
      method: r.ok ? r.method : '数值候选（有限扫描）',
      proof: Boolean(r.ok && r.proof),
      note: r.ok ? '' : r.note ?? ''
    }
  })
}

/* ================================================================== */
/* 五、绘图几何                                                      */
/* ================================================================== */

/**
 * 生成绘图用的点列。
 *
 * 数列**必须画成离散点**，不连成曲线 —— 这条在渲染层强制。
 *
 * 大 N 的处理：不逐个生成百万个点，而是
 *  - n 较小（≤ denseUpTo）时逐项取；
 *  - 之后按对数 / 等距抽样，并如实返回「当前可见范围」。
 */
export function sampleSequence(seq, nMax, opts = {}) {
  const N = Math.max(1, Math.floor(Number(nMax ?? 60)))
  const denseUpTo = Math.min(N, Math.max(10, Math.floor(Number(opts.denseUpTo ?? 60))))
  const sparseCount = Math.max(0, Math.floor(Number(opts.sparseCount ?? 120)))

  const ns = []
  const as = []
  const push = (n) => {
    const v = seq(n)
    ns.push(n)
    as.push(isNum(v) ? v : NaN)
  }

  for (let n = 1; n <= denseUpTo; n += 1) push(n)
  const rest = N - denseUpTo
  if (rest > 0 && sparseCount > 0) {
    // 剩余区间按**对数**抽样：尾部项很密，但对数刻度上才看得清趋势
    const lo = denseUpTo + 1
    const hi = N
    const l0 = Math.log(lo)
    const l1 = Math.log(hi + 1)
    const seen = new Set(ns)
    for (let i = 0; i < sparseCount; i += 1) {
      const n = Math.min(hi, Math.max(lo, Math.round(Math.exp(l0 + ((l1 - l0) * i) / (sparseCount - 1)) - 1)))
      if (!seen.has(n)) {
        seen.add(n)
        push(n)
      }
    }
  }

  // 去重并按 n 排序
  const pairs = ns.map((n, i) => [n, as[i]]).sort((p, q) => p[0] - q[0])
  return {
    ns: pairs.map((p) => p[0]),
    as: pairs.map((p) => p[1]),
    visible: [1, N],
    denseUpTo,
    sampled: pairs.length,
    truncated: pairs.length < N
  }
}

/**
 * ε-N 图的几何：把 (n, a_n) 映射到像素。
 *
 * 只做纯计算，不碰 DOM。
 */
export function buildENGeometry({ ns, as, nMax, eps, L, box, padLeft = 56, padRight = 16, padTop = 20, padBottom = 24 }) {
  const width = Math.max(80, Number(box?.width ?? 600))
  const height = Math.max(60, Number(box?.height ?? 260))
  const plotW = Math.max(10, width - padLeft - padRight)
  const plotH = Math.max(10, height - padTop - padBottom)

  const finiteAs = as.filter((v) => isNum(v))
  const hasLimit = isNum(L)
  const bandLo = hasLimit && isNum(eps) ? L - eps : null
  const bandHi = hasLimit && isNum(eps) ? L + eps : null

  // y 范围：数据 + 误差带，留 8% 余量
  let lo = Infinity
  let hi = -Infinity
  for (const v of finiteAs) {
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  if (bandLo !== null) {
    lo = Math.min(lo, bandLo)
    hi = Math.max(hi, bandHi)
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = -1
    hi = 1
  }
  if (hi - lo < 1e-12) {
    const c = (hi + lo) / 2
    lo = c - 1
    hi = c + 1
  }
  const margin = (hi - lo) * 0.08
  lo -= margin
  hi += margin

  // n 轴：至少从 1 开始，保证「下标从 1 开始」这件事在图上可见
  const nx0 = 1
  const nx1 = Math.max(2, Number(nMax ?? 60))
  const sx = {
    to: (n) => padLeft + ((n - nx0) / (nx1 - nx0)) * plotW,
    from: (px) => nx0 + ((px - padLeft) / plotW) * (nx1 - nx0)
  }
  const sy = {
    to: (v) => padTop + plotH - ((v - lo) / (hi - lo)) * plotH,
    from: (py) => lo + ((padTop + plotH - py) / plotH) * (hi - lo)
  }

  const points = ns.map((n, i) => ({
    n,
    a: as[i],
    px: sx.to(n),
    py: isNum(as[i]) ? sy.to(as[i]) : null,
    inBand: bandLo !== null && isNum(as[i]) ? Math.abs(as[i] - L) < eps : null
  }))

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
    yRange: [lo, hi],
    nRange: [nx0, nx1],
    points,
    band: bandLo !== null ? { lo: bandLo, hi: bandHi, pyLo: sy.to(bandLo), pyHi: sy.to(bandHi) } : null,
    limitY: hasLimit ? sy.to(L) : null
  }
}

/* ================================================================== */
/* 六、预设库                                                        */
/* ================================================================== */

/**
 * 闭式阈值：1/n^k < ε ⇔ n > ε^(−1/k)。
 * 返回的是**阈值 θ**，由 nFromThreshold 转成最小 N。
 */
const powerN = (k) => (eps) => Math.pow(eps, -1 / k)

/** 几何数列：qⁿ < ε ⇔ n > ln ε / ln q */
const geometricN = (q) => (eps) => Math.log(eps) / Math.log(q)

export const sequencePresets = [
  createSequence({
    id: 'inv-n',
    name: 'aₙ = 1/n',
    seq: (n) => 1 / n,
    limit: 0,
    kind: 'finite',
    monotoneError: true,
    strictN: powerN(1),
    rateTex: String.raw`|a_n|=\frac{1}{n}<\varepsilon \iff n>\frac{1}{\varepsilon}`,
    goal: '最基本的收敛数列。N = ⌈1/ε⌉，收敛很慢：ε = 0.001 就要 1000 项。'
  }),
  createSequence({
    id: 'inv-sqrt',
    name: 'aₙ = 1/√n',
    seq: (n) => 1 / Math.sqrt(n),
    limit: 0,
    kind: 'finite',
    monotoneError: true,
    strictN: powerN(0.5),
    rateTex: String.raw`\frac{1}{\sqrt{n}}<\varepsilon \iff n>\frac{1}{\varepsilon^{2}}`,
    goal: '比 1/n 慢得多：ε = 0.001 需要 10⁶ 项。用来体会「都收敛但快慢悬殊」。'
  }),
  createSequence({
    id: 'n-over-n1',
    name: 'aₙ = n/(n+1)',
    seq: (n) => n / (n + 1),
    limit: 1,
    kind: 'finite',
    monotoneError: true,
    strictN: (eps) => 1 / eps - 1,
    rateTex: String.raw`\left|\frac{n}{n+1}-1\right|=\frac{1}{n+1}<\varepsilon \iff n>\frac{1}{\varepsilon}-1`,
    goal: '极限不是 0。注意 |aₙ − 1| = 1/(n+1)，比 1/n 还小一点。'
  }),
  createSequence({
    id: 'alt-inv',
    name: 'aₙ = (−1)ⁿ/n',
    seq: (n) => (n % 2 === 0 ? 1 : -1) / n,
    limit: 0,
    kind: 'finite',
    // 数列本身不单调，但**绝对误差** |aₙ − 0| = 1/n 单调递减。
    // 严格 N 需要的前提是「误差单调」，不是「数列单调」—— 所以这里可以给严格 N。
    monotoneError: true,
    rateTex: String.raw`|a_n|=\frac{1}{n}<\varepsilon \iff n>\frac{1}{\varepsilon}`,
    goal: '交错收敛：误差 |aₙ| 是 1/n，但 aₙ 本身左右跳。注意这里的 N 仍与 1/n 相同。'
  }),
  createSequence({
    id: 'geom',
    name: 'aₙ = qⁿ（0 < q < 1）',
    seq: (n) => Math.pow(0.8, n),
    limit: 0,
    kind: 'finite',
    monotoneError: true,
    strictN: geometricN(0.8),
    rateTex: String.raw`q^{n}<\varepsilon \iff n>\frac{\ln\varepsilon}{\ln q}`,
    goal: '几何收敛比多项式快得多：q = 0.8 时 ε = 0.001 只需要 32 项。'
  }),
  createSequence({
    id: 'alt-geom',
    name: 'aₙ = (−q)ⁿ（0 < q < 1）',
    seq: (n) => Math.pow(-0.8, n),
    limit: 0,
    kind: 'finite',
    // 同理：|(−q)ⁿ| = qⁿ 单调递减，绝对误差单调 ⇒ 可以严格给 N。
    monotoneError: true,
    rateTex: String.raw`|(-q)^{n}|=q^{n}<\varepsilon`,
    goal: '交错几何：|aₙ| = 0.8ⁿ 单调递减，所以 N 与不交错时完全一样。'
  }),
  createDivergent({
    id: 'alt-one',
    name: 'aₙ = (−1)ⁿ',
    seq: (n) => (n % 2 === 0 ? 1 : -1),
    kind: 'oscillate',
    goal: '有界但不收敛。取 ε = 0.5 就能看出：任何 N 之后都同时有 +1 与 −1。'
  }),
  createDivergent({
    id: 'n',
    name: 'aₙ = n',
    seq: (n) => n,
    kind: 'infinite',
    goal: '趋于正无穷：它没有有限极限，所以不存在满足 |aₙ − L| < ε 的 L。'
  }),
  createSequence({
    id: 'constant',
    name: 'aₙ = 3（常数）',
    seq: () => 3,
    limit: 3,
    kind: 'finite',
    monotoneError: true,
    strictN: () => 0,
    rateTex: String.raw`|a_n-3|=0<\varepsilon\ \text{对所有 }n`,
    goal: '常数数列：误差恒为 0，N 取任何正整数都行。'
  }),
  createSequence({
    id: 'inv-sq',
    name: 'aₙ = 1/n²',
    seq: (n) => 1 / (n * n),
    limit: 0,
    kind: 'finite',
    monotoneError: true,
    strictN: powerN(2),
    rateTex: String.raw`\frac{1}{n^{2}}<\varepsilon \iff n>\frac{1}{\sqrt{\varepsilon}}`,
    goal: '收敛比 1/n 快得多，常用来和 1/√n 做对比。'
  })
]

export const sequenceById = (id) => sequencePresets.find((s) => s.id === id) ?? null

/** 收敛速度对比用的固定成员 */
export const rateComparisonIds = ['inv-n', 'inv-sqrt', 'geom', 'inv-sq']
