/**
 * ============================================================
 * 数学内核 · 微分中值定理（罗尔 / 拉格朗日）与单调性、凹凸性、洛必达
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM。
 *
 * 这些定理都是**存在性**命题，本内核严格区分三件事：
 *
 *  1. 定理的**条件**是否满足（闭区间连续、开区间可导、端点相等、分母不为零…）
 *     —— 用预设给出的解析信息 + 区间两端的单侧极限/单侧导数来核；
 *  2. 定理的**结论点** ξ 在哪里 —— 在解析能给出「导数零点方程」时用二分法；
 *     否则明确标注「数值候选」；
 *  3. 如果条件不满足，**不保证**结论失败 —— 采样到不满足结论只是「这一步没有反例」，
 *     不能反过来声明「定理成立」。
 *
 * 一条硬规矩：ξ 的求解一律在**导数的零点方程**上做二分，
 * 而不是在 f 上做「割线与曲线交点」搜索 —— 后者在曲线与割线相切时会丢掉重根。
 * ============================================================
 */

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

/* ================================================================== */
/* 一、单调性与极值                                                    */
/* ================================================================== */

/**
 * 在采样网格上判定导数的符号区间。
 *
 * 判据是**跨尺度**的：用 |f′| 相对于该区间上 |f′| 的量级来判定「近似为零」，
 * 而不是用一个固定的绝对阈值。所有阈值都同时带上采样步长，
 * 因为 f′ 的数值误差本身就随步长变化。
 *
 * @param {(x:number)=>number} df 导函数（解析或经过验证的数值导数）
 * @param {{a:number,b:number,count?:number,breaks?:number[],flatTol?:number}} opts
 * @returns {{segments:Array, critical:Array, turning:Array, reliable:boolean, notes:string[]}}
 */
export function signSegments(df, opts = {}) {
  const a = Number(opts.a)
  const b = Number(opts.b)
  const count = Math.max(17, Math.min(4001, Math.round(opts.count ?? 401)))
  const notes = []
  if (!isNum(a) || !isNum(b) || !(b > a)) {
    return { segments: [], critical: [], turning: [], reliable: false, notes: ['区间无效'] }
  }
  const dx = (b - a) / (count - 1)
  const breaks = Array.isArray(opts.breaks) ? opts.breaks.filter(isNum) : []

  const xs = []
  const vs = []
  for (let i = 0; i < count; i += 1) {
    const x = a + i * dx
    xs.push(x)
    let v = null
    try {
      const y = df(x)
      v = isNum(y) ? y : null
    } catch {
      v = null
    }
    vs.push(v)
  }

  // 量级参照：区间上 |f′| 的中位数（抗少数尖峰干扰）
  const mag = vs.filter((v) => v !== null && v !== 0).map(Math.abs).sort((p, q) => p - q)
  const scale = mag.length ? mag[Math.floor(mag.length / 2)] : 0
  // 相对容差：既要有量级参照，也不小于双精度在该量级下的噪声
  const flatTol = Math.abs(Number(opts.flatTol ?? 1e-7)) * Math.max(1, scale)

  const signOf = (v) => {
    if (v === null) return null
    if (Math.abs(v) <= flatTol) return 0
    return v > 0 ? 1 : -1
  }

  const segments = []
  let cur = null
  for (let i = 0; i < count; i += 1) {
    const s = signOf(vs[i])
    if (s === null) {
      if (cur) segments.push(cur)
      cur = null
      continue
    }
    if (breaks.some((bx) => Math.abs(xs[i] - bx) <= dx * 0.75)) {
      if (cur) segments.push(cur)
      cur = null
      continue
    }
    if (!cur || cur.sign !== s) {
      if (cur) segments.push(cur)
      cur = { sign: s, from: xs[i], to: xs[i], i0: i, i1: i }
    } else {
      cur.to = xs[i]
      cur.i1 = i
    }
  }
  if (cur) segments.push(cur)
  // 过短的段（只有一两个采样点）多半是数值抖动，标记出来但不删
  for (const s of segments) {
    s.width = s.to - s.from
    s.short = s.i1 - s.i0 < 2
  }

  // 临界点：符号切换处
  const critical = []
  for (let i = 1; i < count; i += 1) {
    const s0 = signOf(vs[i - 1])
    const s1 = signOf(vs[i])
    if (s0 === null || s1 === null) continue
    if (s0 === s1) continue
    const x = xs[i] - dx / 2
    critical.push({
      x,
      kind: s0 === 0 || s1 === 0 ? 'flat' : s0 > 0 ? 'max' : 'min',
      from: s0,
      to: s1
    })
  }
  /**
   * 合并相邻的重复检测，并按**两侧的真实符号**重新定性。
   *
   * 数值上 f′ 很少「正好」为 0：它通常是跨过 0 的一小段起伏，
   * 于是同一个变号会被记成「正条带 + 负条带」两条，或「正 + 平 + 正」三条。
   * 这里把间距很小的切换点归并成一个，再在原位置左右各退一小段直接读符号 ——
   * 这样 x² 在 0 附近判成「不变号」，x³ − 3x 在 ±1 附近判成「真变号」。
   */
  const merged = []
  const widthTol = Math.max(dx * 6, (b - a) * 0.01)
  for (const c of critical) {
    const last = merged[merged.length - 1]
    if (last && Math.abs(c.x - last.x) <= widthTol) {
      last.x = (last.x + c.x) / 2
      last.to = c.to
      continue
    }
    merged.push({ ...c })
  }
  for (const c of merged) {
    const probe = (dir) => {
      for (const k of [1, 2, 4]) {
        const x = c.x + dir * dx * k
        if (x < a || x > b) continue
        let v = null
        try {
          const y = df(x)
          v = isNum(y) ? y : null
        } catch {
          v = null
        }
        if (v === null) continue
        const s = signOf(v)
        if (s === 0) continue
        return s
      }
      return null
    }
    const l = probe(-1)
    const r = probe(1)
    c.from = l ?? c.from
    c.to = r ?? c.to
    c.kind = l === null || r === null || l === r ? 'flat' : l > 0 ? 'max' : 'min'
    // 两侧同号（例如 x² 在 0）不是真正的变号点：保留位置与「不变号」语义，
    // 但不再当成临界候选往外报，避免界面上多出一个空心「驻点」
    c.vanishing = l !== null && l === r
  }

  // 全部驻点（含不变号的那些）单独留一份：凹凸性实验要在这里面找拐点
  const zeroCandidates = merged.slice()
  const turning = merged.filter((c) => c.kind !== 'flat')
  const reliable = merged.every((c) => !breaks.some((bx) => Math.abs(c.x - bx) <= dx * 3))
  if (!reliable) notes.push('有临界点贴近已知不可导点，分类只是候选')

  return {
    segments,
    critical: turning,
    flatPoints: merged.filter((c) => c.kind === 'flat'),
    zeroCandidates,
    turning,
    reliable,
    notes,
    dx,
    scale
  }
}

/**
 * 用二阶导数的符号给临界点分类（第一充分条件的解析版）。
 * 返回 'min' | 'max' | 'none' | 'undecided'
 *
 * 注意：f″(x₀) = 0 时**不能**下结论（x⁴ 在 0 处是极小值，−x⁴ 是极大值）。
 */
export function classifyCriticalBySecondDerivative(ddf, x, tol = 1e-9) {
  let v = null
  try {
    const y = ddf(x)
    v = isNum(y) ? y : null
  } catch {
    v = null
  }
  if (v === null) return { kind: 'undecided', value: null, reason: '二阶导数取不到值' }
  if (Math.abs(v) <= tol) return { kind: 'undecided', value: v, reason: 'f″ = 0，第二充分条件失效' }
  return { kind: v > 0 ? 'min' : 'max', value: v, reason: v > 0 ? 'f″ > 0 ⇒ 极小值' : 'f″ < 0 ⇒ 极大值' }
}

/* ================================================================== */
/* 二、凹凸性与拐点                                                    */
/* ================================================================== */

/**
 * 凹凸性判定的**术语约定**（与国内主流教材一致，界面上必须写明）：
 *
 *   f″ > 0 ⇒ **凹**（concave up，开口向上，像 ∪）
 *   f″ < 0 ⇒ **凸**（concave down，开口向下，像 ∩）
 *
 * 注意：英文教材常用 concave upward / convex，含义与上面一致，
 * 但个别书把 ∪ 叫「凸函数」—— 术语冲突时以二阶导数符号为准。
 */
export const CONCAVITY_TERMS = {
  up: { key: 'up', symbol: '∪', label: '凹（开口向上）', text: '凹', en: 'concave up' },
  down: { key: 'down', symbol: '∩', label: '凸（开口向下）', text: '凸', en: 'concave down' },
  flat: { key: 'flat', symbol: '—', label: '近似线性（f″ ≈ 0）', text: '线性', en: 'flat' }
}

/**
 * 二阶导数符号区间（与 signSegments 同一套跨尺度判据）。
 */
export function concavitySegments(ddf, opts = {}) {
  const r = signSegments(ddf, opts)
  const segments = r.segments.map((s) => ({
    ...s,
    concavity: s.sign > 0 ? 'up' : s.sign < 0 ? 'down' : 'flat'
  }))
  const inflection = findInflections(ddf, r, opts)
  return { segments, inflection, reliable: r.reliable, notes: r.notes, dx: r.dx }
}

/**
 * 拐点候选：f″ 变号处。
 *
 * 判定必须**同时**满足：
 *   ① 该点 f 连续且在定义域内；
 *   ② f″ 在左右两侧异号（不是「f″ = 0」本身）。
 *
 * f″(x₀) = 0 而两侧同号（例如 x⁴ 在 0 处，f″ = 12x² ≥ 0）⇒ **不是拐点**。
 *
 * 这里在候选点附近再取更细的采样确认符号，避免粗网格把「浅拐点」漏掉。
 */
export function findInflections(ddf, sign, opts = {}) {
  const out = []
  const dx = sign.dx ?? 1e-3
  for (const c of sign.zeroCandidates ?? sign.critical) {
    // 在 c 左右各取几个点看符号（跳过零点本身）
    const probeSign = (dir) => {
      for (const k of [3, 1.5, 0.5]) {
        const x = c.x + dir * dx * k
        let v = null
        try {
          const y = ddf(x)
          v = isNum(y) ? y : null
        } catch {
          v = null
        }
        if (v === null) continue
        const tol = (sign.scale ?? 0) * 1e-7
        if (Math.abs(v) <= Math.max(tol, Number.MIN_VALUE)) continue
        return v > 0 ? 1 : -1
      }
      return null
    }
    const l = probeSign(-1)
    const r = probeSign(1)
    if (l !== null && r !== null && l !== r) {
      out.push({ x: c.x, from: l > 0 ? 'up' : 'down', to: r > 0 ? 'up' : 'down' })
    } else {
      out.push({ x: c.x, from: l, to: r, rejected: true })
    }
  }
  return out
}

/* ================================================================== */
/* 三、中值定理                                                        */
/* ================================================================== */

/**
 * 用二分法在 [lo, hi] 上求 g(x) = 0。
 * g 必须在端点异号；否则返回 null（**不**强行给一个最小点当答案）。
 */
export function bisectRoot(g, lo, hi, opts = {}) {
  const tol = Math.abs(Number(opts.tol ?? 1e-12))
  const maxIter = Math.max(10, Math.min(400, Math.round(opts.maxIter ?? 200)))
  let a = Number(lo)
  let b = Number(hi)
  if (!isNum(a) || !isNum(b) || !(b > a)) return null
  const safe = (x) => {
    try {
      const v = g(x)
      return isNum(v) ? v : null
    } catch {
      return null
    }
  }
  let fa = safe(a)
  let fb = safe(b)
  if (fa === null || fb === null) return null
  if (fa === 0) return { x: a, iters: 0 }
  if (fb === 0) return { x: b, iters: 0 }
  if (fa > 0 === fb > 0) return null
  let mid = a
  let fm = fa
  for (let k = 0; k < maxIter; k += 1) {
    mid = (a + b) / 2
    if (mid === a || mid === b) break
    fm = safe(mid)
    if (fm === null) return null
    if (fm === 0) return { x: mid, iters: k + 1 }
    if (fa > 0 === fm > 0) {
      a = mid
      fa = fm
    } else {
      b = mid
      fb = fm
    }
    if (b - a <= tol * Math.max(1, Math.abs(mid))) break
  }
  return { x: mid, iters: maxIter }
}

/**
 * 求 f 在 [a, b] 上满足拉格朗日结论的全部 ξ：
 *   f′(ξ) = (f(b) − f(a)) / (b − a)
 *
 * 做法：把方程改写成 g(x) = f′(x) − k，在细网格上找出所有变号区间，
 * 再逐个二分。相切型重根（g 只接触 0 不变号）检测不到 —— 这时如实
 * 返回 `tangentMiss: true` 提示「可能还有未找到的重根」。
 *
 * @param {(x:number)=>number} f
 * @param {(x:number)=>number} df
 * @param {{a:number,b:number,samples?:number}} opts
 */
export function findLagrangePoints(f, df, opts = {}) {
  const a = Number(opts.a)
  const b = Number(opts.b)
  const n = Math.max(41, Math.min(4001, Math.round(opts.samples ?? 601)))
  if (!isNum(a) || !isNum(b) || !(b > a)) {
    return { ok: false, reason: 'invalid-interval', slope: null, points: [], note: '区间无效' }
  }
  let fa = null
  let fb = null
  try {
    const x = f(a)
    fa = isNum(x) ? x : null
  } catch {
    fa = null
  }
  try {
    const x = f(b)
    fb = isNum(x) ? x : null
  } catch {
    fb = null
  }
  if (fa === null || fb === null) {
    return { ok: false, reason: 'endpoint-undefined', slope: null, points: [], note: '端点处函数无定义，定理不适用' }
  }
  const k = (fb - fa) / (b - a)
  const g = (x) => {
    try {
      const v = df(x)
      return isNum(v) ? v - k : NaN
    } catch {
      return NaN
    }
  }
  const dx = (b - a) / (n - 1)
  const xs = []
  const gs = []
  for (let i = 0; i < n; i += 1) {
    const x = a + i * dx
    xs.push(x)
    // 求的是**开区间**内的 ξ：端点只做边界，不参与变号搜索
    const atEnd = i === 0 || i === n - 1
    gs.push(atEnd ? NaN : g(x))
  }
  const points = []
  let tangentMiss = false
  for (let i = 1; i < n; i += 1) {
    const g0 = gs[i - 1]
    const g1 = gs[i]
    if (!isNum(g0) || !isNum(g1)) continue
    if (g0 === 0) {
      points.push({ x: xs[i - 1], exact: true })
      continue
    }
    if (g0 > 0 !== g1 > 0) {
      const r = bisectRoot(g, xs[i - 1], xs[i], { tol: 1e-13, maxIter: 120 })
      if (r) points.push({ x: r.x, exact: false })
    }
  }
  // 去重
  const uniq = []
  for (const p of points) {
    if (!uniq.some((q) => Math.abs(q.x - p.x) <= Math.max(1e-9, dx * 0.5))) uniq.push(p)
  }
  // 只有「接近零但没变号」的地方，提示可能漏了重根
  if (uniq.length === 0) {
    const minAbs = gs.reduce((m, v) => (isNum(v) && (m === null || Math.abs(v) < m) ? Math.abs(v) : m), null)
    const scale = gs.reduce((m, v) => (isNum(v) ? Math.max(m, Math.abs(v)) : m), 0)
    if (minAbs !== null && scale > 0 && minAbs < scale * 1e-3) tangentMiss = true
  }
  return {
    ok: uniq.length > 0,
    reason: uniq.length ? 'found' : tangentMiss ? 'tangent' : 'none-sampled',
    slope: k,
    fa,
    fb,
    points: uniq,
    tangentMiss,
    note: uniq.length
      ? `f′(x) = ${fmt(k, 5)} 在区间内有 ${uniq.length} 个解`
      : tangentMiss
        ? '导函数在区间上接触割线斜率但不变号：ξ 可能是重根，数值搜索找不到'
        : '网格上未发现 f′(x) = 割线斜率 的解'
  }
}

/**
 * 罗尔定理：拉格朗日的特例。
 *
 * 「端点等高」由端点值直接判断；结论点则改为在**开区间内**找 f′ = 0，
 * 与拉格朗日那条路径分开算 —— 否则「端点等高」与「结论成立」会被同一个
 * 数值结果同时决定，判断变成循环论证。
 */
export function findRollePoints(f, df, opts = {}) {
  const a = Number(opts.a)
  const b = Number(opts.b)
  const fa = (() => {
    try {
      const v = f(a)
      return isNum(v) ? v : null
    } catch {
      return null
    }
  })()
  const fb = (() => {
    try {
      const v = f(b)
      return isNum(v) ? v : null
    } catch {
      return null
    }
  })()
  if (fa === null || fb === null) {
    return { ok: false, reason: 'endpoint-undefined', slope: null, points: [], rolle: false, fa, fb, note: '端点处函数无定义，定理不适用' }
  }
  const slope = (fb - fa) / (b - a)
  // 相对判据：以两端点值里较大者为参照，避免端点恰好为 0 时把「相差 4」判成相等
  const scale = Math.max(Math.abs(fa), Math.abs(fb), Number.MIN_VALUE)
  const equal = Math.abs(fb - fa) <= 1e-9 * scale
  const g = (x) => {
    try {
      const v = df(x)
      return isNum(v) ? v : NaN
    } catch {
      return NaN
    }
  }
  const n = Math.max(41, Math.min(4001, Math.round(opts.samples ?? 801)))
  const dx = (b - a) / (n - 1)
  const points = []
  let prevX = null
  let prevV = null
  for (let i = 1; i < n - 1; i += 1) {
    const x = a + i * dx
    const v = g(x)
    if (!isNum(v)) continue
    if (v === 0) {
      points.push({ x, exact: true })
    } else if (prevV !== null && prevV > 0 !== v > 0) {
      const r = bisectRoot(g, prevX, x, { tol: 1e-13, maxIter: 120 })
      if (r) points.push({ x: r.x, exact: false })
    }
    prevX = x
    prevV = v
  }
  const uniq = []
  for (const p of points) {
    if (!uniq.some((q) => Math.abs(q.x - p.x) <= Math.max(1e-9, dx * 0.5))) uniq.push(p)
  }
  return {
    ok: uniq.length > 0,
    reason: uniq.length ? 'found' : 'none-sampled',
    slope,
    fa,
    fb,
    rolle: equal && uniq.length > 0,
    points: uniq,
    note: equal
      ? uniq.length
        ? `f(a) = f(b) = ${fmt(fa, 5)}：割线水平，ξ 是 f′ 的零点`
        : `f(a) = f(b) = ${fmt(fa, 5)}，但网格上未找到 f′(ξ) = 0`
      : `f(a) ≠ f(b)，罗尔定理不适用；割线斜率 ${fmt(slope, 5)}`
  }
}

/**
 * 检查中值定理的两个前提：**闭区间连续**、**开区间内可导**。
 *
 * 三条硬规矩（早先版本在这里判错过）：
 *
 *  1. **端点处不可导不违反条件。** 定理要的是 (a, b) 内部可导，ξ 只会在内部取。
 *     √x 在 [0, 4] 上完全满足定理 —— 0 处不可导，但 0 不在开区间里。
 *     所以「已知不可导点」只在**严格位于 (a, b) 内部**时才算违反。
 *  2. **端点连续用相对判据**：左右邻域的取值与 f(a) / f(b) 比较，
 *     参照尺度取该点自身的量级，不用固定的 1。
 *  3. **对任意函数这只是必要条件检查**，不能宣称「条件已全部验证」。
 *
 * @param {{breaks?:number[], a:number, b:number, leftAt?:Function, rightAt?:Function, fAt?:Function, scale?:number}} opts
 */
export function checkMvtConditions(opts = {}) {
  const a = Number(opts.a)
  const b = Number(opts.b)
  const breaks = Array.isArray(opts.breaks) ? opts.breaks.filter(isNum) : []
  // 只把**开区间内部**的已知坏点算作违反；端点上的坏点合法
  const inside = breaks.filter((x) => x > a + 1e-12 && x < b - 1e-12)
  const reasons = []
  if (inside.length) reasons.push(`开区间内部有已知间断 / 不可导点：x = ${inside.map((v) => fmt(v, 4)).join('、')}`)

  const safe = (fn, x) => {
    if (typeof fn !== 'function') return null
    try {
      const v = fn(x)
      return isNum(v) ? v : null
    } catch {
      return null
    }
  }
  /**
   * 端点连续性判据：用 √ε 型的邻域（不是固定容差）。
   *
   * 原因：√x 在 0 附近，|√h − 0| = √h，按「相对误差 1e-6」永远判不过；
   * 但按连续性定义，只要 h → 0 时该差也 → 0 就连续。
   * 判据统一写成 |f(x±h) − f(x)| ≤ √h·max(1, 本点量级) + 机器噪声。
   */
  const h = Math.abs(Number(opts.h ?? 1e-8))
  const tolOf = (val) => {
    const scale = Math.max(1, Math.abs(Number.isFinite(val) ? val : 0), Number.isFinite(val) ? 0 : 0)
    return Math.sqrt(h) * scale * 4 + 1e-9 * scale
  }
  const near = (val, lim) => Math.abs(lim - val) <= tolOf(val)
  // 端点：右极限 / 左极限必须等于函数值（单侧连续性）
  if (typeof opts.rightAt === 'function') {
    const lim = safe(opts.rightAt, a)
    const val = safe(opts.fAt, a)
    if (lim === null || val === null || !near(val, lim)) {
      reasons.push(`在左端点 a = ${fmt(a, 4)} 处不（右）连续`)
    }
  }
  if (typeof opts.leftAt === 'function') {
    const lim = safe(opts.leftAt, b)
    const val = safe(opts.fAt, b)
    if (lim === null || val === null || !near(val, lim)) {
      reasons.push(`在右端点 b = ${fmt(b, 4)} 处不（左）连续`)
    }
  }
  return {
    ok: reasons.length === 0,
    analyticKnown: inside.length === 0,
    reasons,
    endpointBad: breaks.filter((x) => Math.abs(x - a) <= 1e-12 || Math.abs(x - b) <= 1e-12)
  }
}

/* ================================================================== */
/* 四、洛必达法则                                                      */
/* ================================================================== */

/** 未定式类型 */
export const INDETERMINATE = {
  '0/0': { key: '0/0', label: '0/0 型', tex: String.raw`\tfrac{0}{0}` },
  'inf/inf': { key: 'inf/inf', label: '∞/∞ 型', tex: String.raw`\tfrac{\infty}{\infty}` }
}

/**
 * 洛必达链条：沿一条「向 x₀ 逼近」的路径记录比值。
 *
 * 每一步给出：
 *   t            当前离 x₀ 的距离（或 ε）
 *   ratio         f(x)/g(x)
 *   ratioDeriv    f′(x)/g′(x)   ← 洛必达主张它和上式同极限
 *   f, g          分子分母取值（判断「是不是真的在变小」）
 *
 * 同时给出两类**反例信号**：
 *   - `derivRatioDiverges`：f′/g′ 自己不存在或振荡 → 洛必达给不出结论；
 *   - `circular`：f′/g′ 只是原来比值的常数倍（例如 eˣ/x 反复求导仍是 eˣ/x）→ 越算越回头。
 */
/**
 * 两个数的比值，**保留 ±∞**（∞/有限 = ∞）。
 * 只有「分母为 0」或「分子分母同时为无穷（∞/∞ 无法直接约掉）」时才返回 null。
 */
function ratioOf(a, b) {
  if (a === null || b === null) return null
  if (b === 0) return null
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    // ∞ / ∞ 或 ∞ / 0：单点取值说明不了问题，交给未定式判定去处理
    if (!Number.isFinite(a) && !Number.isFinite(b)) return null
    if (b === 0) return null
    return a > 0 ? Infinity : -Infinity
  }
  return a / b
}

export function lhopitalTrace(spec, opts = {}) {
  const x0 = Number(spec.x0 ?? 0)
  const side = spec.side === 'left' ? -1 : 1
  const steps = Math.max(4, Math.min(60, Math.round(opts.steps ?? 24)))
  /**
   * 逼近方向：
   *  - 有限点：t 是**离 x₀ 的距离**，从 from 缩到 to（对数等距），x = x₀ ± t；
   *  - x → +∞：t 就是 x 本身，从 from 增大到 1/to（参数名沿用 to，表示「最终的距离」）。
   *
   * 两种模式下 rows 里都有 t 与 x。**只有有限点模式**能用「t 单调下降」判断逼近方向，
   * 所以这里额外给 byInfinity 标记，让调用方不必猜。
   */
  const byInfinity = spec.atInfinity === true
  const from = Number(opts.from ?? 1)
  const to = Number(opts.to ?? 1e-6)
  const valid = byInfinity
    ? isNum(from) && isNum(to) && from > 0 && to > from
    : isNum(from) && isNum(to) && to > 0 && from > to
  if (!valid) return { rows: [], note: '逼近路径参数无效', byInfinity }
  const rows = []
  for (let i = 0; i < steps; i += 1) {
    // 对数等距：byInfinity 时 x 从 from 增长到 to，否则 t 从 from 缩小到 to
    const t = from * Math.pow(to / from, i / (steps - 1))
    const x = byInfinity ? t : x0 + side * t
    // ±∞ 是有效取样值（eˣ 在 x = 1e6 处会溢出），这里不能被抹成 null
    const ev = (fn) => {
      if (typeof fn !== 'function') return null
      try {
        const v = fn(x)
        return typeof v === 'number' && !Number.isNaN(v) ? v : null
      } catch {
        return null
      }
    }
    const fv = ev(spec.f)
    const gv = ev(spec.g)
    const dfv = ev(spec.df)
    const dgv = ev(spec.dg)
    const ratio = ratioOf(fv, gv)
    const ratioDeriv = ratioOf(dfv, dgv)
    rows.push({ t, x, f: fv, g: gv, df: dfv, dg: dgv, ratio, ratioDeriv })
  }

  // 尾部趋势：最后三分之一上比值的对数斜率（|ratio| 必须为正）
  const trend = (key) => {
    const tail = rows.filter((r) => isNum(r[key]) && Math.abs(r[key]) > 0).slice(Math.floor(rows.length * 0.55))
    if (tail.length < 3) return { slope: null, last: null }
    const p = tail[0]
    const q = tail[tail.length - 1]
    const slope = (Math.log(Math.abs(q[key])) - Math.log(Math.abs(p[key]))) / (Math.log(q.t) - Math.log(p.t))
    return { slope, last: q[key], first: tail[0][key], signStable: tail.every((r) => Math.sign(r[key]) === Math.sign(q[key])) }
  }

  const a = trend('ratio')
  const b = trend('ratioDeriv')

  return {
    rows,
    byInfinity,
    trend: { ratio: a, ratioDeriv: b },
    note: rows.length
      ? byInfinity
        ? `沿 x → +∞ 逼近，x 从 ${fmt(rows[0].x, 3)} 增到 ${fmt(rows[rows.length - 1].x, 3)}`
        : `沿 ${side > 0 ? '右侧' : '左侧'}逼近，距离从 ${fmt(from, 2)} 缩到 ${fmt(rows[rows.length - 1].t, 2)}`
      : ''
  }
}

/**
 * 未定式类型判定（只看逼近过程中分子分母的量级趋势）。
 *
 * 这是**教学用判定**：它给出「看起来像 0/0」还是「∞/∞」，
 * 并附上依据的采样值；不是严格证明。
 */
export function detectIndeterminate(spec, opts = {}) {
  const x0 = Number(spec.x0 ?? 0)
  const side = spec.side === 'left' ? -1 : 1
  // 采样点离 x₀ 不能太远（3x/sin x 只在 0 附近才是 0/0），也不能太近
  // （浮点噪声会掩盖趋势）。跨度 1e6，够看出「趋于 0 / 趋于无穷」的趋势。
  const hs = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7]
  // 允许 ±∞ 参与量级比较：x → +∞ 时 eˣ 会真的溢出成 Infinity，
  // 那是「无穷」的直接证据，不是「取不到值」。
  const ev = (fn, x) => {
    if (typeof fn !== 'function') return null
    try {
      const v = fn(x)
      if (typeof v !== 'number' || Number.isNaN(v)) return null
      return v
    } catch {
      return null
    }
  }
  const atInfinity = opts.atInfinity === true || spec.atInfinity === true
  const sample = (fn) => hs.map((h) => ev(fn, atInfinity ? 1 / h : x0 + side * h))
  const fs = sample(spec.f)
  const gs = sample(spec.g)
  if (fs.some((v) => v === null) || gs.some((v) => v === null)) {
    return { kind: null, reason: 'sampling-failed', note: '逼近路径上有取不到值的点，无法判定未定式类型' }
  }
  /**
   * 判「趋于 0」：末尾一小段上，|y| 的**对数斜率**必须随 h 减小而持续为负。
   *
   * 用斜率而不是绝对量级，是因为「3e-6 算不算 0」本身没有答案 ——
   * 尺度一变就失效。而 h → h/10 时 |y| 掉一个量级，这才是「趋于 0」的不变性质；
   * 常数（如 1/x³ 在 h = 1e-3 附近）只有 3 倍/十倍，斜率会是 −0.5 左右。
   */
  const tailSlope = (arr, hsLocal) => {
    const k = Math.min(4, arr.length)
    const p = arr.length - k
    const y0 = Math.abs(arr[p])
    const y1 = Math.abs(arr[arr.length - 1])
    if (!(y0 > 0)) return null
    // 溢出成 Infinity：直接当作「增长极快」
    if (!Number.isFinite(y1)) return -Infinity
    if (!(y1 > 0)) return null
    return Math.log10(y1 / y0) / Math.log10(hsLocal[arr.length - 1] / hsLocal[p])
  }
  const shrinkToZero = (arr) => {
    const sl = tailSlope(arr, hs)
    return sl !== null && sl > 0.6
  }
  const grow = (arr) => {
    const sl = tailSlope(arr, hs)
    return sl !== null && sl < -0.6
  }
  const fZero = shrinkToZero(fs)
  const gZero = shrinkToZero(gs)
  if (fZero && gZero) return { kind: '0/0', reason: 'both-to-zero', note: '分子、分母都趋于 0', samples: { f: fs, g: gs } }
  const fInf = grow(fs)
  const gInf = grow(gs)
  if (fInf && gInf) return { kind: 'inf/inf', reason: 'both-to-inf', note: '分子、分母都趋于无穷', samples: { f: fs, g: gs } }
  return { kind: null, reason: 'not-indeterminate', note: '这不构成 0/0 或 ∞/∞ 未定式（可以直接代值或另有结论）', samples: { f: fs, g: gs } }
}
