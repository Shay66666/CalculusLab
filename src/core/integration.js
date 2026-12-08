/**
 * ============================================================
 * 积分内核：黎曼和 / 数值积分参考值 / 正负面积分解 / 奇点判定
 * ------------------------------------------------------------
 * 纯数学层：不依赖 Vue、JSXGraph 或浏览器 DOM，可在 node 下直接单测。
 *
 * 三条硬规则：
 *  1. 绝不使用绘图裁剪后的数据（clipped y）做数学计算，只用原始函数值。
 *  2. 数值积分结果一律标注为「数值参考值」，只有预设中已知解析解的才叫「精确值」。
 *  3. 有限次采样无法保证发现任意奇点，发现不了就明确标记不确定性，不假装确定。
 * ============================================================
 */

export const MIN_PARTITIONS = 1
export const MAX_PARTITIONS = 500

/** 四种黎曼和 / 梯形法的元信息（UI 与公式渲染共用） */
export const METHODS = [
  {
    id: 'left',
    label: '左端点',
    short: '左',
    sampleTex: '\\xi_i = x_{i-1}',
    formulaTex: '\\sum_{i=1}^{n} f(x_{i-1})\\,\\Delta x',
    desc: '每段取左端点的函数值作为矩形高'
  },
  {
    id: 'right',
    label: '右端点',
    short: '右',
    sampleTex: '\\xi_i = x_i',
    formulaTex: '\\sum_{i=1}^{n} f(x_{i})\\,\\Delta x',
    desc: '每段取右端点的函数值作为矩形高'
  },
  {
    id: 'midpoint',
    label: '中点',
    short: '中',
    sampleTex: '\\xi_i = \\dfrac{x_{i-1}+x_i}{2}',
    formulaTex: '\\sum_{i=1}^{n} f\\!\\left(\\tfrac{x_{i-1}+x_i}{2}\\right)\\Delta x',
    desc: '每段取中点的函数值作为矩形高'
  },
  {
    id: 'trapezoid',
    label: '梯形',
    short: '梯',
    sampleTex: '\\xi_i \\in [x_{i-1}, x_i]',
    formulaTex: '\\sum_{i=1}^{n} \\dfrac{f(x_{i-1})+f(x_i)}{2}\\,\\Delta x',
    desc: '用梯形代替矩形（复合梯形公式）'
  }
]

export const METHOD_IDS = METHODS.map((m) => m.id)

export function methodInfo(id) {
  return METHODS.find((m) => m.id === id) ?? METHODS[0]
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/** 安全求值：任何异常 / 非有限值都折成 null */
function safeEval(evaluate, x) {
  try {
    const v = evaluate(x)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return lo
  return Math.min(hi, Math.max(lo, n))
}

function median(arr) {
  if (!arr.length) return 0
  const s = arr.slice().sort((p, q) => p - q)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * 去重排序。
 *
 * tol 必须只与「区间宽度」相关，不能带绝对下限 —— 否则 [0, 1e-13] 这种
 * 极窄区间会被整体判成重复点，积分区间直接消失（v0.2.0 的 P0 缺陷）。
 */
function dedupeSorted(values, tol) {
  const out = []
  for (const v of values.slice().sort((p, q) => p - q)) {
    if (!out.length || Math.abs(v - out[out.length - 1]) > tol) out.push(v)
  }
  return out
}

/* ------------------------------------------------------------------ */
/* 求值预算：全局共享，而不是每个子区间各自记账                          */
/* ------------------------------------------------------------------ */

const DEFAULT_TOTAL_BUDGET = 120000

/**
 * 创建一个可共享的求值预算。
 * 允许调用方传数字（兼容旧 API）或已有的预算对象（全局共享）。
 */
export function makeBudget(limit) {
  return { limit: isNum(limit) ? limit : DEFAULT_TOTAL_BUDGET, used: 0, exhausted: false }
}

function resolveBudget(source) {
  if (source && typeof source === 'object' && isNum(source.limit)) return source
  return makeBudget(isNum(source) ? source : DEFAULT_BUDGET)
}

/** 从预算里扣一次求值；已耗尽则返回 false */
function spend(budget) {
  if (budget.used >= budget.limit) {
    budget.exhausted = true
    return false
  }
  budget.used++
  return true
}

/** 把奇点位置格式化成可读文本：1e-16 这种浮点噪声一律显示成 0 */
function fmtPoint(x, width) {
  const tol = Math.max(1e-12, Math.abs(width || 1) * 1e-9)
  if (Math.abs(x) <= tol) return '0'
  const a = Math.abs(x)
  if (a < 1e-4 || a >= 1e6) return x.toExponential(3)
  return Number(x.toPrecision(6))
}

/* ------------------------------------------------------------------ */
/* 一、黎曼和 / 复合梯形                                               */
/* ------------------------------------------------------------------ */

/**
 * 计算 n 等分下的黎曼和或复合梯形值。
 *
 * 约定：当 a > b 时按 ∫_a^b = −∫_b^a 处理，和式整体变号，
 *       但返回的 parts 始终按 x 升序排列，便于绘图。
 *
 * @param {(x:number)=>number} evaluate
 * @param {number} a 下限
 * @param {number} b 上限
 * @param {number} n 分割数（1–500）
 * @param {'left'|'right'|'midpoint'|'trapezoid'} method
 * @param {{budget?:number}} [opts]
 */
export function riemannSum(evaluate, a, b, n, method = 'left', opts = {}) {
  const A = Number(a)
  const B = Number(b)
  const total = clampInt(n, MIN_PARTITIONS, MAX_PARTITIONS)
  const mid = METHOD_IDS.includes(method) ? method : 'left'

  const empty = {
    ok: false,
    status: 'invalid',
    method: mid,
    n: total,
    h: 0,
    dir: 1,
    value: null,
    geoArea: null,
    parts: [],
    evals: 0,
    invalidCount: 0,
    message: ''
  }

  if (!isNum(A) || !isNum(B)) {
    return { ...empty, message: '积分上下限不是有效数字' }
  }

  const dir = A <= B ? 1 : -1
  const lo = Math.min(A, B)
  const hi = Math.max(A, B)
  const width = hi - lo
  const h = width / total

  const parts = []
  let sum = 0
  let geo = 0
  let invalidCount = 0
  let evals = 0

  // 梯形法可以复用上一段的右端点，避免重复求值
  let carryY = null
  if (mid === 'trapezoid') {
    carryY = safeEval(evaluate, lo)
    evals++
  }

  for (let i = 0; i < total; i++) {
    const x0 = i === 0 ? lo : lo + i * h
    const x1 = i === total - 1 ? hi : lo + (i + 1) * h
    const w = x1 - x0

    if (mid === 'trapezoid') {
      const y0 = carryY
      const y1 = safeEval(evaluate, x1)
      evals++
      carryY = y1
      if (y0 === null || y1 === null) {
        invalidCount++
        parts.push({ kind: 'trapezoid', x0, x1, y0: null, y1: null, valid: false })
        continue
      }
      const seg = ((y0 + y1) / 2) * w
      sum += seg
      geo += ((Math.abs(y0) + Math.abs(y1)) / 2) * w
      parts.push({ kind: 'trapezoid', x0, x1, y0, y1, valid: true })
      continue
    }

    const sx = mid === 'left' ? x0 : mid === 'right' ? x1 : (x0 + x1) / 2
    const y = safeEval(evaluate, sx)
    evals++
    if (y === null) {
      invalidCount++
      parts.push({ kind: 'rect', x0, x1, sampleX: sx, height: null, valid: false })
      continue
    }
    sum += y * w
    geo += Math.abs(y) * w
    parts.push({ kind: 'rect', x0, x1, sampleX: sx, height: y, valid: true })
  }

  return {
    ok: invalidCount === 0,
    status: invalidCount === 0 ? 'ok' : 'partial',
    method: mid,
    n: total,
    h,
    dir,
    value: dir * sum,
    geoArea: geo,
    parts,
    evals,
    invalidCount,
    message:
      invalidCount === 0
        ? ''
        : `有 ${invalidCount} 个子区间的函数值无法计算（无定义或数值溢出），和式只统计了其余部分`
  }
}

/* ------------------------------------------------------------------ */
/* 二、自适应 Simpson 参考积分                                          */
/* ------------------------------------------------------------------ */

const DEFAULT_BUDGET = 24000
const DEFAULT_MAX_DEPTH = 26

/**
 * 自适应 Simpson 积分（带误差估计）。
 * 用显式预算与深度上限兜底，绝不无限递归。
 *
 * @returns {{ok:boolean,status:'ok'|'exhausted'|'invalid'|'depth',
 *            value:number|null, error:number|null, evals:number,
 *            exhausted:boolean, invalidAt:number|null}}
 */
export function adaptiveSimpson(evaluate, a, b, opts = {}) {
  // budget 可以是数字（本次调用的独立预算），也可以是共享的预算对象（全局预算）
  const budget = resolveBudget(opts.budget)
  const maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH
  const relTol = opts.relTol ?? 1e-11
  const absTol = opts.absTol ?? 1e-12

  const state = { evals: 0, exhausted: false, invalidAt: null, depthLimited: false }

  function f(x) {
    if (!spend(budget)) {
      state.exhausted = true
      return null
    }
    state.evals++
    const v = safeEval(evaluate, x)
    if (v === null) {
      state.invalidAt = x
      return null
    }
    return v
  }

  const A = Number(a)
  const B = Number(b)
  if (!isNum(A) || !isNum(B) || A === B) {
    return { ok: A === B, status: 'ok', value: A === B ? 0 : null, error: 0, evals: 0, exhausted: false, invalidAt: null }
  }

  const fa = f(A)
  const fb = f(B)
  const fm = f((A + B) / 2)
  if (fa === null || fb === null || fm === null) {
    // 预算耗尽 ≠ 函数无定义：两者必须区分，否则界面会把「算不完」报成「算不了」
    const st = state.exhausted ? 'exhausted' : 'invalid'
    return {
      ok: false,
      status: st,
      value: null,
      error: null,
      evals: state.evals,
      exhausted: state.exhausted,
      invalidAt: state.invalidAt
    }
  }

  const whole = ((B - A) / 6) * (fa + 4 * fm + fb)
  const scale = Math.max(Math.abs(whole), 1e-8)
  const tol0 = Math.max(absTol, relTol * scale)

  function recurse(lo, hi, flo, fmid, fhi, est, depth, tol) {
    if (state.exhausted || state.invalidAt !== null) {
      return { value: est, err: Math.abs(est), ok: false }
    }
    const m = (lo + hi) / 2
    const lm = (lo + m) / 2
    const rm = (m + hi) / 2
    const flm = f(lm)
    const frm = f(rm)
    if (flm === null || frm === null) {
      return { value: est, err: Math.abs(est), ok: false }
    }
    const left = ((m - lo) / 6) * (flo + 4 * flm + fmid)
    const right = ((hi - m) / 6) * (fmid + 4 * frm + fhi)
    const delta = left + right - est

    if (depth <= 0 || Math.abs(delta) <= 15 * tol) {
      if (depth <= 0 && Math.abs(delta) > 15 * tol) state.depthLimited = true
      return { value: left + right + delta / 15, err: Math.abs(delta) / 15, ok: true }
    }

    const L = recurse(lo, m, flo, flm, fmid, left, depth - 1, tol / 2)
    const R = recurse(m, hi, fmid, frm, fhi, right, depth - 1, tol / 2)
    return { value: L.value + R.value, err: L.err + R.err, ok: L.ok && R.ok }
  }

  const res = recurse(A, B, fa, fm, fb, whole, maxDepth, tol0)

  // 深度用尽但误差仍然很小（常见于端点有跳跃间断、或导数无界）不算失败；
  // 只有误差明显偏大时才认为没有收敛。
  const relErr = res.err / Math.max(1, Math.abs(res.value))
  const unreliable = state.exhausted || (state.depthLimited && relErr > 1e-6)

  let status = 'ok'
  if (state.invalidAt !== null) status = 'invalid'
  else if (unreliable) status = 'exhausted'

  return {
    ok: status === 'ok',
    status,
    value: isNum(res.value) ? res.value : null,
    error: isNum(res.err) ? res.err : null,
    evals: state.evals,
    exhausted: state.exhausted,
    depthLimited: state.depthLimited,
    invalidAt: state.invalidAt
  }
}

/* ------------------------------------------------------------------ */
/* 三、奇点检测与分类                                                  */
/* ------------------------------------------------------------------ */

const SING_SCAN = 401
const MAX_SING_SEEDS = 24
const PROBE_H = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-9, 1e-12]

/** 最小二乘直线拟合，返回斜率与斜率的标准误 */
function linearFit(pts) {
  const n = pts.length
  if (n < 2) return { slope: 0, sigma: Infinity, n }
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const [x, y] of pts) {
    sx += x
    sy += y
    sxx += x * x
    sxy += x * y
    syy += y * y
  }
  const den = n * sxx - sx * sx
  if (Math.abs(den) < 1e-18) return { slope: 0, sigma: Infinity, n }
  const slope = (n * sxy - sx * sy) / den
  const intercept = (sy - slope * sx) / n
  let ssr = 0
  for (const [x, y] of pts) {
    const e = y - (intercept + slope * x)
    ssr += e * e
  }
  const dof = n - 2
  // 斜率标准误：σ_resid / sqrt(Sxx)，Sxx = (n·sxx − sx²)/n
  const sxxCentered = den / n
  const sigma =
    dof > 0 && sxxCentered > 0 ? Math.sqrt(Math.max(0, ssr / dof) / sxxCentered) : Infinity
  return { slope, intercept, sigma, ssr, n }
}

/**
 * 由「发散阶估计」判定该侧反常积分是否收敛。
 *
 * 数学判据是 k < 1 收敛、k ≥ 1 发散，但 k 的数值估计本身有误差，
 * 因此必须用拟合的标准误做区间判断，而不是拿一个固定阈值硬切：
 *   - k + 2σ < 1        → 收敛（可以放心外推）
 *   - k − 2σ ≥ 1        → 发散
 *   - 其余（含曲率过大）  → 无法判定，交给调用方返回 uncertain
 *
 * 曲率（两端窗口斜率之差）用来排除「对数型奇点」：它虽然可积，
 * 但 log|f| 对 log h 不是直线，幂律外推会给出系统性偏差。
 */
function classifyExponent(k, sigma, curvature) {
  if (!isNum(k) || !isNum(sigma)) return 'unknown'
  if (curvature > 0.05) return 'unknown'
  if (k + 2 * sigma < 1) return 'convergent'
  if (k - 2 * sigma >= 1 - 1e-9) return 'divergent'
  return 'unknown'
}

/**
 * 沿一个方向逼近 x0，判断 |f| 是否无界，并估计发散阶 k。
 * |f(x0+dir·h)| ≈ C·h^(−k)；k < 1 时该侧积分收敛，k ≥ 1 时发散。
 *
 * 返回的 `coef` 是幂律系数 C 的估计（供奇异项扣除使用），
 * `sigma` 是 k 的标准误，`curvature` 是两端拟合斜率之差。
 */
function probeSide(evaluate, x0, dir, width) {
  const mags = []
  const hs = []
  for (const base of PROBE_H) {
    // h 必须相对区间宽度，否则 [0,1e-13] 这种窄区间的探测点会全部落到区间外
    const h = base * width
    if (!(h > 0) || h > width * 0.5) continue
    const x = x0 + dir * h
    if (x === x0) continue // 浮点分辨率不够，跳过
    const v = safeEval(evaluate, x)
    hs.push(h)
    mags.push(v === null ? Infinity : Math.abs(v))
  }
  if (!hs.length) return { unbounded: false, k: 0, side: dir, mags, hs, allUndefined: true }

  // 整侧都取不到值 ⇒ 那不是「发散」，而是函数在该侧根本没有定义
  if (mags.every((m) => m === Infinity)) {
    return { unbounded: false, k: 0, side: dir, mags, hs, allUndefined: true }
  }

  // 只看「尾部」的增长：真正发散时，h 越小 |f| 越大；
  // 而有限大值（例如落在极值平台上的采样）在尾部是平的，不会被误判。
  const last = mags[mags.length - 1]
  const refIdx = Math.min(4, mags.length - 2)
  const refMag = refIdx >= 0 ? mags[refIdx] : mags[0]
  const tailGrow = last === Infinity ? Infinity : last / Math.max(refMag, 1e-12)
  const grew = last === Infinity || (tailGrow >= 1.4 && last > 5)

  if (!grew) return { unbounded: false, k: 0, side: dir, mags, hs }

  // log|f| 对 log h 做最小二乘，斜率取负即 k
  const pts = []
  for (let i = 0; i < hs.length; i++) {
    if (isNum(mags[i]) && mags[i] > 0) pts.push([Math.log(hs[i]), Math.log(mags[i])])
  }
  if (pts.length < 3) {
    return { unbounded: true, k: last === Infinity ? 2 : 0, sigma: Infinity, curvature: Infinity, coef: 0, side: dir, mags, hs }
  }

  const recent = linearFit(pts.slice(-3))
  const coarse = linearFit(pts.slice(0, 3))
  const all = linearFit(pts)
  let k = -recent.slope
  let sigma = recent.sigma
  const curvature = Math.abs(recent.slope - coarse.slope)

  if (last === Infinity && !(k > 0)) {
    // 直接溢出但拟合不出阶：按强极点保守处理
    k = 2
    sigma = 0
  }
  if (!isNum(k)) k = 1
  k = Math.max(0, Math.min(6, k))

  // 幂律系数：用最细的一个样本反推 C = |f|·h^k
  const hLast = hs[hs.length - 1]
  const coef = isNum(mags[mags.length - 1]) && mags[mags.length - 1] > 0
    ? mags[mags.length - 1] * Math.pow(hLast, k)
    : 0

  return {
    unbounded: true,
    k,
    sigma: isNum(sigma) ? sigma : Infinity,
    curvature,
    kAll: -all.slope,
    coef,
    side: dir,
    mags,
    hs
  }
}

/** 在 [x−half, x+half] 内二分逼近 |f| 的局部最大点 */
function locateBlowup(evaluate, x, half) {
  let p = x - half
  let q = x + half
  let maxMag = Math.abs(safeEval(evaluate, x) ?? 0)
  for (let it = 0; it < 60; it++) {
    const m1 = p + (q - p) / 4
    const m2 = q - (q - p) / 4
    const v1raw = safeEval(evaluate, m1)
    const v2raw = safeEval(evaluate, m2)
    const v1 = v1raw === null ? Infinity : Math.abs(v1raw)
    const v2 = v2raw === null ? Infinity : Math.abs(v2raw)
    if (v1 > maxMag) maxMag = v1
    if (v2 > maxMag) maxMag = v2
    const m = (p + q) / 2
    if (v1 >= v2) q = m
    else p = m
    if (q - p < 1e-15 * Math.max(1, Math.abs(x))) break
  }
  return { x: (p + q) / 2, maxMag }
}

/**
 * 扫描 [lo,hi]，返回所有检测到的奇点。
 *
 * 检测手段（三条互补）：
 *  1. 采样点本身非有限（NaN / ±∞）→ 直接作为种子；
 *  2. |f| 相对全局尺度异常大 → 作为种子，再局部逼近其爆点；
 *  3. 逼近后确认 |f| 确实无界，才认定为奇点（否则只是正常的大值）。
 *
 * 局限：有限次采样无法保证发现任意奇点（尤其两侧都无界的极窄尖峰、
 *       或仅在不可采样点处发散的函数），因此结果带 `uncertain` 标记。
 */
export function detectSingularities(evaluate, lo, hi, opts = {}) {
  const scan = opts.scanCount ?? SING_SCAN
  const width = hi - lo
  if (!(width > 0)) return { singularities: [], holes: [], uncertain: false, evals: 0, scanned: 0 }

  const xs = []
  const vs = []
  let evals = 0
  for (let i = 0; i <= scan; i++) {
    const x = lo + (width * i) / scan
    xs.push(x)
    vs.push(safeEval(evaluate, x))
    evals++
  }

  const finiteMags = vs.filter(isNum).map(Math.abs)
  const scale = Math.max(median(finiteMags), 1e-9)
  // 阈值刻意压低：宁可多试几个候选（后面还要用「是否真的无界」复核），
  // 也不要漏掉 1/√x 这种在采样点附近还只有 20 来大的弱奇点。
  const big = Math.max(20, 8 * scale)
  const step = width / scan
  // 端点判据必须相对区间宽度 —— 固定 1e-12 会把 [0,1e-13] 的整个区间都当成端点
  const edgeTol = Math.max(width * 1e-9, Number.MIN_VALUE)

  const seeds = []
  const holeCandidates = []
  if (vs[0] === null) seeds.push({ x: xs[0], endpoint: 'left', mag: Infinity })
  if (vs[scan] === null) seeds.push({ x: xs[scan], endpoint: 'right', mag: Infinity })
  for (let i = 1; i < scan; i++) {
    if (vs[i] === null) {
      seeds.push({ x: xs[i], endpoint: null, mag: Infinity })
      holeCandidates.push(xs[i])
      continue
    }
    if (Math.abs(vs[i]) > big) seeds.push({ x: xs[i], endpoint: null, mag: Math.abs(vs[i]) })
  }

  // 聚类：相邻种子往往只是同一个爆点的不同采样（例如 |x| 很小时整片都很大），
  // 合成一组后只取 |f| 最大者作为代表，避免同一个奇点被重复登记。
  seeds.sort((p, q) => p.x - q.x)
  const clusters = []
  for (const s of seeds) {
    const lastC = clusters[clusters.length - 1]
    if (lastC && s.x - lastC.maxX <= step * 3) {
      lastC.items.push(s)
      lastC.maxX = s.x
    } else {
      clusters.push({ items: [s], maxX: s.x })
    }
  }

  const picked = []
  for (const c of clusters) {
    if (picked.length >= MAX_SING_SEEDS) break
    let best = c.items[0]
    for (const s of c.items) if (s.mag > best.mag) best = s
    picked.push(best)
  }

  const found = []
  for (const s of picked) {
    let x0 = s.x
    let blowMag = s.mag
    const atLo = Math.abs(x0 - lo) <= edgeTol
    const atHi = Math.abs(x0 - hi) <= edgeTol
    const atEndpoint = s.endpoint !== null || atLo || atHi

    if (!atEndpoint) {
      const loc = locateBlowup(evaluate, x0, step * 2)
      evals += 120
      x0 = loc.x
      blowMag = loc.maxMag
      // 局部最大并不大 → 只是正常的大值，不是奇点
      if (!(blowMag === Infinity || blowMag > 1e4 * Math.max(1, scale))) continue
    }

    const left = Math.abs(x0 - lo) <= edgeTol ? { unbounded: false, k: 0 } : probeSide(evaluate, x0, -1, width)
    const right = Math.abs(x0 - hi) <= edgeTol ? { unbounded: false, k: 0 } : probeSide(evaluate, x0, +1, width)
    evals += PROBE_H.length * 2

    // 函数在某侧整段无定义：交给积分阶段报「无法求值」，不冒充发散奇点
    if (left.allUndefined || right.allUndefined) continue

    const unbounded = left.unbounded || right.unbounded
    if (!unbounded) continue

    const kLeft = left.unbounded ? left.k : 0
    const kRight = right.unbounded ? right.k : 0
    const kMax = Math.max(kLeft, kRight)

    const vLeft = left.unbounded ? classifyExponent(left.k, left.sigma, left.curvature) : null
    const vRight = right.unbounded ? classifyExponent(right.k, right.sigma, right.curvature) : null
    const sides = [vLeft, vRight].filter(Boolean)

    // 任一侧发散 ⇒ 整个奇点发散；任一侧无法判定 ⇒ 整体无法判定
    let verdict = 'convergent'
    if (sides.includes('divergent')) verdict = 'divergent'
    else if (sides.includes('unknown')) verdict = 'unknown'

    // integrable 三态：true / false / null（无法判定）
    const integrable = verdict === 'divergent' ? false : verdict === 'unknown' ? null : true

    let kind = 'pole'
    if (kMax < 0.2) kind = 'log'
    else if (kMax < 1) kind = 'root'

    found.push({
      x: x0,
      unbounded,
      kLeft,
      kRight,
      integrable,
      verdict,
      kind,
      atEndpoint: atEndpoint || Math.abs(x0 - lo) < edgeTol || Math.abs(x0 - hi) < edgeTol,
      leftUnbounded: left.unbounded,
      rightUnbounded: right.unbounded,
      // 幂律系数与发散阶，供奇异项扣除 / 对数代换使用
      coefLeft: left.unbounded ? left.coef : 0,
      coefRight: right.unbounded ? right.coef : 0,
      // 曲率大 ⇒ log|f|–log h 不是直线，幂律模型不可信（对数型奇点）
      curvLeft: left.unbounded ? left.curvature : 0,
      curvRight: right.unbounded ? right.curvature : 0
    })
  }

  const merged = []
  for (const s of found) {
    const prev = merged.find((m) => Math.abs(m.x - s.x) < 1e-6 * Math.max(1, width))
    if (!prev) merged.push(s)
    else if (s.integrable === false) {
      prev.integrable = false
      prev.verdict = 'divergent'
    } else if (s.integrable === null && prev.integrable !== false) {
      prev.integrable = null
      prev.verdict = 'unknown'
    }
  }

  const holes = holeCandidates.filter(
    (h) => !merged.some((m) => Math.abs(m.x - h) < step * 3)
  )

  return {
    singularities: merged.sort((p, q) => p.x - q.x),
    // 采样点本身取不到值、但局部 |f| 并不大的位置：可能是可去间断点
    holes,
    // 采样是有限的：种子被截断、或某个候选的判定模棱两可时，都不能声称「一定没有奇点」
    uncertain: picked.length >= MAX_SING_SEEDS || merged.some((m) => m.integrable === null),
    truncated: picked.length >= MAX_SING_SEEDS,
    evals,
    scanned: scan + 1,
    seeds: seeds.length
  }
}

/* ------------------------------------------------------------------ */
/* 四、零点（正负分区）                                                */
/* ------------------------------------------------------------------ */

function bisectZero(evaluate, xa, xb, fa) {
  let lo = xa
  let hi = xb
  let flo = fa
  for (let i = 0; i < 90; i++) {
    const m = (lo + hi) / 2
    if (m === lo || m === hi) break
    const fm = safeEval(evaluate, m)
    if (fm === null) return null
    if (fm === 0) return m
    if (flo * fm < 0) {
      hi = m
    } else {
      lo = m
      flo = fm
    }
  }
  return (lo + hi) / 2
}

/**
 * 找区间内部的变号零点（用于把积分区间拆成恒正 / 恒负的片段）。
 * 只找「变号」零点：函数贴着 0 不变号（如 x²）不会拆分，因为不影响面积正负。
 */
export function findSignZeros(evaluate, lo, hi, opts = {}) {
  const scan = opts.zeroScan ?? 1201
  const width = hi - lo
  const zeros = []
  let evals = 0
  let prevX = lo
  let prevV = safeEval(evaluate, lo)
  evals++
  for (let i = 1; i <= scan; i++) {
    const x = lo + (width * i) / scan
    const v = safeEval(evaluate, x)
    evals++
    if (isNum(prevV) && isNum(v) && prevV !== 0 && v !== 0 && prevV * v < 0) {
      const z = bisectZero(evaluate, prevX, x, prevV)
      evals += 90
      if (z !== null && z > lo && z < hi) zeros.push(z)
    }
    prevX = x
    prevV = v
  }
  return {
    zeros: dedupeSorted(zeros, Math.max(1e-12, width * 1e-9)),
    evals,
    saturated: zeros.length > 128
  }
}

/* ------------------------------------------------------------------ */
/* 五、带端点奇点的积分（反常积分参考值）                               */
/* ------------------------------------------------------------------ */

/**
 * 若 f 在 x0 处求不出值（0/0、0·∞ 之类），尝试用单侧极限补上这个点的函数值。
 * 只有「明显收敛」才补；发散或振荡一律返回 null，交给上层标记为不确定。
 */
function estimateFiniteLimit(evaluate, x0, lo, hi) {
  const hs = [1e-3, 1e-4, 1e-5, 1e-6, 1e-7]
  const sides = []
  for (const dir of [-1, 1]) {
    const side = []
    for (const h of hs) {
      const x = x0 + dir * h
      if (x < lo || x > hi) break
      const v = safeEval(evaluate, x)
      if (v === null) break
      side.push(v)
    }
    if (side.length >= 3) sides.push(side)
  }
  for (const side of sides) {
    const [v0, v1, v2] = side.slice(-3)
    const d0 = v1 - v0
    const d1 = v2 - v1
    const mag = Math.max(1e-12, Math.abs(v0), Math.abs(v1), Math.abs(v2))
    // 差分必须明显收缩，才认为是收敛序列（振荡序列的差分会一直很大）
    const shrinking = Math.abs(d1) <= 1e-9 * mag || (Math.abs(d0) > 0 && Math.abs(d1) <= 0.6 * Math.abs(d0))
    if (!shrinking) continue
    const den = d1 - d0
    const limit = Math.abs(den) > 1e-300 ? v2 - (d1 * d1) / den : v2
    if (!isNum(limit)) continue
    // 外推结果不能离样本太远，否则说明差分模式不成立
    if (Math.abs(limit) > 10 * mag) continue
    return limit
  }
  return null
}

function patchEvaluator(evaluate, repairs) {
  if (!repairs || repairs.size === 0) return evaluate
  const keys = [...repairs.keys()]
  return (x) => {
    for (const k of keys) {
      // 用邻近匹配而不是精确相等：自适应细分几乎不会刚好落在空洞点上
      if (Math.abs(x - k) <= Math.max(1e-14, Math.abs(k) * 1e-13)) return repairs.get(k)
    }
    return evaluate(x)
  }
}

/* ------------------------------------------------------------------ */
/* 五之二、端点奇点的积分（反常积分参考值）                             */
/* ------------------------------------------------------------------ */

/**
 * 端点奇点的积分：令 x = p + w·e^{−t}（右端点同理），把 [p, p+w] 映到 t ∈ [0,∞)。
 *
 * 为什么不用「截断 + 幂律外推」：
 *  - 幂律外推要求 f 严格满足 C·(x−p)^{−k}。对数型奇点（如 1/(x·ln²x)）的
 *    log|f|–log h 曲线是弯的，外推会给出系统性偏差（实测偏低约 16%）；
 *  - k→1 时外推比值 4^{1−k}→1，误差被放大。
 * 代换后被积函数按 e^{−(1−k)t} 或 1/t² 衰减，Simpson 直接收敛；
 * 再用 T、4T、16T 三档比较，收敛则采纳，仅按 O(1/T) 慢收敛时做一次 Richardson 外推。
 */
function logSubIntegral(evaluate, p, q, side, k, opts = {}) {
  const width = q - p
  if (!(width > 0)) return { value: null, error: null, evals: 0, converged: false }

  const w = width * 0.5
  const kk = Math.min(0.999, Math.max(0.05, isNum(k) ? k : 0.5))
  // k→1 时衰减极慢，t 区间必须拉长；对数型（k 无意义）用中等区间即可
  const T0 = Math.min(600, Math.max(40, 60 / (1 - kk)))
  // x = w·e^{−t} 在 t 很大时会下溢成 0，f 随之溢出成 Infinity。
  // 把 T 限制在 x 仍可表示的范围；超出部分由调用方的「扣除法」或尾项估计负责。
  const tCap = Math.max(1, Math.log(Math.max(w, 1e-300) / 1e-300) - 1)

  const g = (t) => {
    const e = Math.exp(-t)
    if (!(e > 0)) return 0
    const x = side === 'left' ? p + w * e : q - w * e
    const v = safeEval(evaluate, x)
    return v === null ? null : v * w * e
  }

  const Ts = []
  for (const T of [T0, T0 * 4, T0 * 16]) {
    const capped = Math.min(T, tCap)
    if (!Ts.length || capped > Ts[Ts.length - 1] * 1.0001) Ts.push(capped)
  }
  if (Ts.length < 2) return { value: null, error: null, evals: 0, converged: false }

  const vals = []
  let evals = 0
  for (const T of Ts) {
    const r = adaptiveSimpson(g, 0, T, { ...opts, relTol: 1e-11 })
    evals += r.evals
    // 子积分的状态必须传上来：旧实现只看 value === null，
    // 未收敛 / 中途失败的结果会被当成成功值参与外推。
    if (r.value === null || r.status === 'invalid') {
      return { value: null, error: null, evals, converged: false }
    }
    vals.push(r.value)
  }
  if (vals.length < 2) return { value: vals[0], error: null, evals, converged: false }

  /**
   * 尾部估计：t 很大时 g(t) 往往按 A·t^{−p} 衰减（对数型奇点的典型形态），
   * 于是 ∫_T^∞ g ≈ A·T^{1−p}/(p−1)。用最后三点拟合 (A, p)。
   * 指数衰减的情形会拟合出很大的 p，尾项自动趋于 0，不会造成偏差。
   */
  const tailAt = (T) => {
    const ts = [T * 0.8, T * 0.9, T]
    const gs = ts.map((t) => g(t))
    if (gs.some((v) => v === null || !(v > 0))) return { tail: 0, ok: false }
    const pts = ts.map((t, i) => [Math.log(t), Math.log(gs[i])])
    const fit = linearFit(pts)
    const p = -fit.slope
    if (!(p > 1.05) || !isNum(fit.intercept)) return { tail: 0, ok: p > 3 }
    const A = Math.exp(fit.intercept)
    const tail = (A * Math.pow(T, 1 - p)) / (p - 1)
    return { tail: isNum(tail) && tail > 0 ? tail : 0, ok: true }
  }

  const last = vals.length - 1
  const scale = Math.max(1, Math.abs(vals[last]))

  if (vals.length >= 3) {
    const d1 = Math.abs(vals[last - 1] - vals[last - 2])
    const d2 = Math.abs(vals[last] - vals[last - 1])
    if (d2 <= 1e-10 * scale) {
      return { value: vals[last], error: Math.max(d2, 1e-12 * scale), evals, converged: true }
    }
    // 尾部按 O(1/T) 衰减（1/(x·ln²x) 这类）：比值 4 的 Richardson 外推
    if (d2 < 0.6 * d1) {
      const ext = vals[last] + (vals[last] - vals[last - 1]) / 3
      return {
        value: ext,
        error: Math.max(d2, Math.abs(ext - vals[last])),
        evals,
        converged: true,
        extrapolated: true
      }
    }
  }

  // 收敛判据失效（t 区间已撞上下溢边界）：补上拟合出来的尾部
  const { tail, ok } = tailAt(Ts[Ts.length - 1])
  const total = vals[last] + tail
  return {
    value: total,
    error: Math.max(Math.abs(tail), 1e-10 * scale),
    evals,
    converged: ok,
    extrapolated: tail > 0
  }
}

/**
 * 解析奇点扣除：把 f 拆成「已知可积的幂律项」+「有界残差」。
 *
 *   f(x) ≈ C·(x−p)^{−k}  ⇒  ∫_p^q f = C·δ^{1−k}/(1−k) + ∫_{p+δ}^{q} [f − C(x−p)^{−k}]
 *
 * 对纯幂律（x^{−0.95}、x^{−0.99} 这类）第一项是解析精确值，第二项的被积函数
 * 在端点处相消为 0，自适应 Simpson 可以放心细分。
 * 这解决了 k→1 时「对数代换需要 t→∞」和「幂律外推比值 4^{1−k}→1」两种失效。
 */
function subtractSingular(evaluate, p, q, side, k, coef, opts = {}) {
  const width = q - p
  if (!(width > 0) || !(coef > 0) || !isNum(coef)) {
    return { value: null, error: null, evals: 0, converged: false }
  }
  const kk = Math.min(0.999, Math.max(0.01, k))

  // 只负责靠奇点的那一半，另一半（及中间段）交给调用方，
  // 这样与 logSubIntegral 的覆盖范围一致，不会重复计入。
  const half = width * 0.5
  const a0 = side === 'left' ? p : q - half
  const b0 = side === 'left' ? p + half : q

  // δ 取得让 C·δ^{−k} 不超过 1e6：既能控制相消误差，又不至于让 Simpson 白跑
  let delta = Math.pow(coef / 1e6, 1 / kk)
  if (!isNum(delta) || !(delta > 0)) delta = half * 1e-6
  delta = Math.min(Math.max(delta, half * 1e-12), half * 0.5)

  const a = side === 'left' ? a0 + delta : a0
  const b = side === 'left' ? b0 : b0 - delta
  if (!(b > a)) return { value: null, error: null, evals: 0, converged: false }

  // 这一半区间上的幂律积分（解析值）：
  //   ∫_{a0}^{b0} C(x−p)^{−k} dx = C·half^{1−k}/(1−k)
  // 残差 [f − 幂律项] 只在去掉了 δ 的那一段上数值积分（[p, p+δ] 上残差≈0，忽略）。
  const model = (coef * Math.pow(half, 1 - kk)) / (1 - kk)

  const resid = (x) => {
    const d = side === 'left' ? x - p : q - x
    const v = evaluate(x)
    if (!isNum(v)) return v
    return v - coef * Math.pow(d, -kk)
  }

  const r = adaptiveSimpson(resid, a, b, opts)
  if (r.value === null || r.status === 'invalid') {
    return { value: null, error: null, evals: r.evals, converged: false }
  }

  // 端点残差 × δ 是「被丢掉的那一小段」的量级上界，计入误差
  const edge = Math.abs(safeEval(resid, a) ?? 0) * delta
  return {
    value: model + r.value,
    error: Math.abs(model) * 1e-12 + (r.error ?? 0) + edge,
    evals: r.evals,
    converged: r.ok
  }
}

/**
 * 选一种方式算「某一侧带奇点」的积分。
 *
 * k ≤ 0.85：对数代换，被积函数衰减足够快，不需要任何模型假设；
 * k > 0.85：解析扣除，因为此时 e^{−(1−k)t} 衰减太慢、t 区间会撞上下溢边界。
 */
function sideIntegral(evaluate, p, q, side, s, opts) {
  const atLeft = side === 'left'
  const unbounded = atLeft ? s.rightUnbounded : s.leftUnbounded
  const k = atLeft ? (unbounded ? s.kRight : s.kLeft) : (unbounded ? s.kLeft : s.kRight)
  const coef = atLeft ? (unbounded ? s.coefRight : s.coefLeft) : (unbounded ? s.coefLeft : s.coefRight)
  const curv = atLeft ? (unbounded ? s.curvRight : s.curvLeft) : (unbounded ? s.curvLeft : s.curvRight)
  // 曲率大说明不是幂律（对数型），解析扣除的模型不成立，改用对数代换
  if (k > 0.85 && coef > 0 && !(curv > 0.05)) {
    return subtractSingular(evaluate, p, q, side, k, coef, opts)
  }
  return logSubIntegral(evaluate, p, q, side, k, opts)
}

/**
 * 带端点奇点的子区间积分。
 * 每侧各处理一半，中间剩余部分照常自适应 Simpson。
 *
 * 与旧实现的关键差别：旧版只检查 `r.value === null`，忽略了
 * adaptiveSimpson 返回的 ok / status，未收敛的结果会被当成成功值累加。
 */
function improperPiece(evaluate, p, q, sL, sR, opts = {}) {
  const width = q - p
  let value = 0
  let error = 0
  let evals = 0
  let converged = true
  let mid = p
  let end = q

  if (sL) {
    const r = sideIntegral(evaluate, p, q, 'left', sL, opts)
    evals += r.evals
    if (r.value === null) return { value: null, error: null, evals, converged: false }
    value += r.value
    error += r.error ?? 0
    if (!r.converged) converged = false
    mid = p + width * 0.5
  }

  if (sR) {
    const r = sideIntegral(evaluate, p, q, 'right', sR, opts)
    evals += r.evals
    if (r.value === null) return { value: null, error: null, evals, converged: false }
    value += r.value
    error += r.error ?? 0
    if (!r.converged) converged = false
    end = q - width * 0.5
  }

  if (end > mid) {
    const r = adaptiveSimpson(evaluate, mid, end, opts)
    evals += r.evals
    if (r.value === null) return { value: null, error: null, evals, converged: false }
    value += r.value
    error += r.error ?? 0
    if (!r.ok) converged = false
  }

  return { value, error, evals, converged }
}

/* ------------------------------------------------------------------ */
/* 六、主入口：完整积分分析                                            */
/* ------------------------------------------------------------------ */

/**
 * 片段符号投票：在片段内取 5 个点，看正号多还是负号多。
 *
 * 注意：这只是一个「显示用」的初判。高频函数可能在片段内多次变号，
 * 投票会给出错误结论，因此正负面积最终以「该片段的积分值符号」为准，
 * 并用 `signConflict` 把两者不一致的情况报出来。
 */
function pieceSign(evaluate, p, q) {
  const ts = [0.5, 0.25, 0.75, 0.125, 0.875]
  let pos = 0
  let neg = 0
  for (const t of ts) {
    const v = safeEval(evaluate, p + (q - p) * t)
    if (!isNum(v)) continue
    if (v > 0) pos++
    else if (v < 0) neg++
  }
  return neg > pos ? -1 : 1
}

/**
 * 采样混叠交叉验证。
 *
 * 自适应 Simpson 只在 2 的幂次分点上取样。如果函数周期恰好与这些分点同步
 * （例如 1+cos(3200πx) 在 0、0.5、1 处都等于 2），细分判据会看到 delta=0
 * 而立刻接受一个完全错误的结果。
 *
 * 这里用「无理相位 + 均匀分布」的确定性采样（黄金分割偏移）估计 f 与 |f|
 * 在区间上的平均值，再乘区间长度，得到与 Simpson 完全独立的两个参照量：
 *   - est     ↔ 有向积分
 *   - areaEst ↔ 几何总面积
 * 两者对不上就说明数值结果不可信，应返回 uncertain。
 */
function crossCheck(evaluate, lo, hi, opts = {}) {
  const N = opts.crossSamples ?? 1024
  const width = hi - lo
  if (!(width > 0)) return null
  const phi = 0.6180339887498949

  let sum = 0
  let absSum = 0
  let sum2 = 0
  let n = 0
  for (let i = 0; i < N; i++) {
    const t = (i + phi) / N
    const x = lo + width * t
    const v = safeEval(evaluate, x)
    if (v === null) continue
    sum += v
    absSum += Math.abs(v)
    sum2 += v * v
    n++
  }
  if (n < 16) return null

  const mean = sum / n
  const meanAbs = absSum / n
  const varF = Math.max(0, sum2 / n - mean * mean)
  const varAbs = Math.max(0, sum2 / n - meanAbs * meanAbs)
  return {
    est: mean * width,
    areaEst: meanAbs * width,
    se: Math.sqrt(varF / n) * width,
    seAbs: Math.sqrt(varAbs / n) * width,
    samples: n
  }
}

/**
 * 完整分析 ∫_a^b f(x)dx。
 *
 * @param {(x:number)=>number} evaluate 已编译的一元函数
 * @param {number} a 下限
 * @param {number} b 上限
 * @param {{budget?:number|object, scanCount?:number, zeroScan?:number, relTol?:number}} [opts]
 *
 * @returns {{
 *   ok:boolean,
 *   status:'ok'|'equal'|'improper'|'improper-divergent'|'uncertain'|'partial'|'invalid',
 *   a:number, b:number, lo:number, hi:number, swapped:boolean, equal:boolean,
 *   value:number|null, absValue:number|null,
 *   positive:number|null,   // 正区域几何面积（≥ 0）
 *   negative:number|null,   // 负区域几何面积（≥ 0，取绝对值）
 *   totalArea:number|null,  // 几何总面积 = positive + negative，与积分方向无关
 *   error:number|null, evals:number,
 *   pieces:Array, zeros:number[], singularities:Array,
 *   flags:object, notes:Array<{level:string,text:string}>, message:string
 * }}
 */
export function analyzeIntegral(evaluate, a, b, opts = {}) {
  const notes = []
  const A = Number(a)
  const B = Number(b)

  const skeleton = {
    ok: false,
    status: 'invalid',
    a: A,
    b: B,
    lo: null,
    hi: null,
    swapped: false,
    equal: false,
    value: null,
    absValue: null,
    positive: null,
    negative: null,
    totalArea: null,
    error: null,
    evals: 0,
    pieces: [],
    zeros: [],
    singularities: [],
    flags: {},
    patched: [],
    notes,
    message: ''
  }

  if (!isNum(A) || !isNum(B)) {
    return { ...skeleton, message: '积分上下限不是有效数字' }
  }

  // 全局预算：所有子积分共用一份配额，避免「每个子区间各自 24000 次」被叠加成天文数字
  const budget =
    opts.budget && typeof opts.budget === 'object' && isNum(opts.budget.limit)
      ? opts.budget
      : makeBudget(isNum(opts.budget) ? opts.budget : DEFAULT_TOTAL_BUDGET)
  const subOpts = { ...opts, budget }

  const lo = Math.min(A, B)
  const hi = Math.max(A, B)
  const swapped = A > B
  const equal = A === B
  const base = { ...skeleton, lo, hi, swapped, equal, status: 'ok' }

  if (equal) {
    notes.push({ level: 'info', text: '上下限相等，积分区间退化为一个点，定积分按定义为 0。' })
    return {
      ...base,
      ok: true,
      status: 'equal',
      value: 0,
      absValue: 0,
      positive: 0,
      negative: 0,
      totalArea: 0,
      error: 0,
      message: '上下限相等 ⇒ 定积分为 0'
    }
  }

  const flags = {
    partialFailure: false, // 有子区间积分失败，结果不完整
    nonConverged: false, // 自适应细分未收敛
    aliasing: false, // 采样混叠交叉验证不通过
    signConflict: false, // 片段符号投票与积分值符号不一致
    unknownSingularity: false, // 存在无法判定收敛性的奇点
    truncated: false, // 奇点候选被截断
    zeroSaturated: false // 变号零点过多
  }

  /* ---- 1. 奇点 ---- */
  const sing = detectSingularities(evaluate, lo, hi, opts)
  budget.used += sing.evals
  let evals = sing.evals
  const singularities = sing.singularities
  const hard = singularities.filter((s) => s.integrable === false)
  const soft = singularities.filter((s) => s.integrable === true)
  const dubious = singularities.filter((s) => s.integrable === null)

  if (sing.truncated) {
    flags.truncated = true
    notes.push({
      level: 'warn',
      text: '候选奇点数量超过上限，只分析了其中一部分，区间内可能还有未检出的奇点。'
    })
  }
  notes.push({
    level: 'info',
    text: `奇点检测基于 ${sing.scanned} 点采样 + 局部逼近，无法保证发现任意奇点（例如极窄的尖峰）；结论仍需结合解析判断。`
  })

  if (hard.length) {
    const where = hard.map((s) => `x ≈ ${fmtPoint(s.x, hi - lo)}`).join('、')
    const isPV =
      hard.length === 1 &&
      hard[0].leftUnbounded &&
      hard[0].rightUnbounded &&
      hard[0].x > lo &&
      hard[0].x < hi
    notes.push({
      level: 'error',
      text: `被积函数在 ${where} 处无界（发散阶 k ≥ 1），该侧的反常积分发散。`
    })
    if (isPV) {
      notes.push({
        level: 'warn',
        text: '两侧都发散但符号相反时，柯西主值可能存在；主值不是定积分，不能把结果记成 0。'
      })
    }
    notes.push({
      level: 'info',
      text: '黎曼积分要求被积函数在闭区间上有界，被积函数无界时它根本不在黎曼可积的讨论范围内。'
    })
    return {
      ...base,
      ok: false,
      status: 'improper-divergent',
      singularities,
      zeros: [],
      evals,
      flags,
      message: `被积函数在 ${where} 处无界且反常积分发散，定积分不存在`
    }
  }

  // 发散阶落在临界带（|k−1| 小于拟合误差）或 log|f|–log h 明显不是直线时，
  // 幂律模型不可信。这里用对数代换做一次独立的收敛性判定：
  // 收敛 → 按反常积分处理；仍不稳定 → 明确返回 uncertain，绝不硬给结论。
  let unknownUnresolved = false
  for (const s of dubious) {
    const probe = probeConvergence(evaluate, s, lo, hi, subOpts)
    evals += probe.evals
    if (probe.converged) {
      s.integrable = true
      s.verdict = 'convergent'
      s.kind = 'log'
      soft.push(s)
      const kText = Math.max(s.kLeft ?? 0, s.kRight ?? 0).toFixed(3)
      notes.push({
        level: 'info',
        text: `x ≈ ${fmtPoint(s.x, hi - lo)} 处的发散阶 k ≈ ${kText} 落在临界带（或不是纯幂律），幂律外推不可靠；改用对数代换判定为收敛。`
      })
    } else {
      unknownUnresolved = true
    }
  }
  if (unknownUnresolved) {
    flags.unknownSingularity = true
    const where = dubious
      .filter((s) => s.integrable === null)
      .map((s) => `x ≈ ${fmtPoint(s.x, hi - lo)}`)
      .join('、')
    notes.push({
      level: 'warn',
      text: `被积函数在 ${where} 处无界，但发散阶太接近临界值 1（或不是纯幂律），有限精度下无法判定该反常积分是否收敛。`
    })
  }

  /* ---- 2. 可去间断点补值（端点 + 区间内部） ---- */
  // 像 sin(x)/x 在 x=0、x·ln x 在 x=0 这类点，函数本身没定义但极限存在。
  // 补上极限值后积分才有意义；补不上（发散 / 振荡）就留给后面的不确定性判定。
  // 注意：只修改「内部计算用的延拓函数」，原函数的定义域不受影响。
  const repairs = new Map()
  // 补值点对界面是有意义的信息（「这一点原本没定义」），所以结构化地暴露出去，
  // 而不是让界面去正则匹配 notes 里的中文。
  const syncPatched = () => {
    base.patched = [...repairs].map(([x, limit]) => ({ x, limit }))
  }
  base.patched = []
  const repairTol = Math.max(1e-9 * Math.max(1, hi - lo), Number.MIN_VALUE)
  const repairCandidates = [lo, hi, ...(sing.holes ?? [])]
  for (const x of repairCandidates) {
    if (x < lo || x > hi) continue
    if (safeEval(evaluate, x) !== null) continue
    if (singularities.some((s) => Math.abs(s.x - x) < repairTol)) continue
    const lim = estimateFiniteLimit(evaluate, x, lo, hi)
    if (lim !== null) {
      repairs.set(x, lim)
      notes.push({
        level: 'info',
        text: `f 在 x = ${fmtPoint(x, hi - lo)} 处没有定义，但单侧极限存在（≈ ${fmtPoint(lim, hi - lo)}），已按可去间断点补值计算。`
      })
    }
  }
  syncPatched()
  const fe = patchEvaluator(evaluate, repairs)
  let feLive = fe

  /* ---- 3. 正负分区 ---- */
  const zres = findSignZeros(fe, lo, hi, opts)
  evals += zres.evals
  budget.used += zres.evals
  let zeros = zres.zeros
  if (zres.saturated) {
    // 变号零点多到无法可靠分解：此时按零点切分只会得到上千个碎片，
    // 每个碎片单独积分既昂贵又毫无意义（碎片宽度已接近采样分辨率）。
    // 直接放弃正负分解，标记不确定，只给一个整体数值供参考。
    flags.zeroSaturated = true
    zeros = []
    notes.push({
      level: 'warn',
      text: '区间内变号零点非常多（> 128 个），已放弃正负面积分解；仅给出整体数值，且不保证可靠。'
    })
  }

  // 去重容差只与区间宽度相关：绝对下限会把 [0, 1e-13] 这类窄区间整体抹掉
  const widthAll = hi - lo
  const cutSet = [lo, hi, ...zeros, ...soft.map((s) => s.x)]
    .filter((x) => x >= lo && x <= hi)
    .sort((p, q) => p - q)
  const cuts = dedupeSorted(cutSet, widthAll * 1e-10)

  const singAt = (x) => soft.find((s) => Math.abs(s.x - x) <= widthAll * 1e-9) ?? null

  /* ---- 4. 逐片积分 ---- */
  const pieces = []
  let totalEvals = evals
  let anyInvalid = false
  let anyNonConverged = false
  let improperUsed = false

  /**
   * 自适应细分恰好命中一个「函数没定义但极限存在」的点时（如 sin(x)/x 的 x=0，
   * 401 点扫描并不一定采到它），现场补值并重试一次。
   * 只改内部延拓函数，原函数定义域不受影响。
   */
  const retryWithRepair = (p, q, invalidAt) => {
    if (!isNum(invalidAt)) return null
    if (repairs.has(invalidAt)) return null
    const lim = estimateFiniteLimit(feLive, invalidAt, lo, hi)
    if (lim === null) return null
    repairs.set(invalidAt, lim)
    feLive = patchEvaluator(evaluate, repairs)
    syncPatched()
    notes.push({
      level: 'info',
      text: `f 在 x = ${fmtPoint(invalidAt, widthAll)} 处没有定义，但极限存在（≈ ${fmtPoint(lim, widthAll)}），已按可去间断点补值计算。`
    })
    return adaptiveSimpson(feLive, p, q, subOpts)
  }

  for (let i = 0; i < cuts.length - 1; i++) {
    const p = cuts[i]
    const q = cuts[i + 1]
    if (!(q > p)) continue
    const sL = singAt(p)
    const sR = singAt(q)
    const sign = pieceSign(feLive, p, q)

    let value = null
    let err = null

    if (sL || sR) {
      improperUsed = true
      const r = improperPiece(feLive, p, q, sL, sR, subOpts)
      totalEvals += r.evals
      value = r.value
      err = r.error
      if (value === null) anyInvalid = true
      else if (!r.converged) anyNonConverged = true
    } else {
      let r = adaptiveSimpson(feLive, p, q, subOpts)
      totalEvals += r.evals
      if (!r.ok && r.status === 'invalid') {
        const retry = retryWithRepair(p, q, r.invalidAt)
        if (retry) {
          totalEvals += retry.evals
          r = retry
        }
      }
      value = r.value
      err = r.error
      if (!r.ok) {
        if (r.status === 'exhausted') anyNonConverged = true
        else anyInvalid = true
      }
    }

    pieces.push({ a: p, b: q, sign, value, error: err })
  }

  // 有向积分独立地按「各子区间有符号积分」求和，不依赖可能出错的正负分类
  const dir = swapped ? -1 : 1
  const goodPieces = pieces.filter((pc) => isNum(pc.value))
  const signedSum = goodPieces.reduce((s, pc) => s + pc.value, 0)
  const value = dir * signedSum

  // 正 / 负面积：按「片段积分值的符号」归类，保证 positive − negative ≡ signedSum
  let positive = 0
  let negative = 0
  for (const pc of goodPieces) {
    if (pc.value >= 0) positive += pc.value
    else negative += -pc.value
    // 与投票结果不一致 ⇒ 片段内部还有未检出的变号点，正负分解不可信
    if (Math.abs(pc.value) > 1e-12 && Math.sign(pc.value) !== pc.sign) flags.signConflict = true
  }
  const errSum = goodPieces.reduce((s, pc) => s + (isNum(pc.error) ? pc.error : 0), 0)
  const totalArea = positive + negative

  /* ---- 5. 状态判定 ---- */

  // 5.1 部分子区间积分失败：绝不能把剩下几段的和当成完整积分
  if (anyInvalid) {
    const failed = pieces.filter((pc) => !isNum(pc.value))
    const failedWidth = failed.reduce((s, pc) => s + (pc.b - pc.a), 0)
    const where = failed
      .map((pc) => `[${fmtPoint(pc.a, widthAll)}, ${fmtPoint(pc.b, widthAll)}]`)
      .join('、')

    // 失败区域只占极小比例（例如 sin(1/x) 在 x=0 的孤立不可解析点）：
    // 这是「无法解析」而不是「区间本身不可积」，归为 uncertain 更准确。
    if (goodPieces.length && failedWidth <= widthAll * 0.01) {
      flags.partialFailure = true
      notes.push({
        level: 'warn',
        text: `子区间 ${where}（仅占区间宽度的 ${((failedWidth / widthAll) * 100).toFixed(2)}%）无法解析：该处函数无定义或变化过快，整体数值不可靠。`
      })
      return {
        ...base,
        ok: false,
        status: 'uncertain',
        singularities,
        zeros,
        evals: totalEvals,
        pieces,
        flags,
        message: '区间内存在无法解析的极小段，无法给出可靠数值'
      }
    }

    flags.partialFailure = true
    if (goodPieces.length) {
      notes.push({
        level: 'error',
        text: `子区间 ${where} 无法积分（函数在该段无定义或数值溢出）。其余子区间虽然算出了数，但缺失这一段之后的和不是本区间的定积分。`
      })
      return {
        ...base,
        ok: false,
        status: 'partial',
        singularities,
        zeros,
        evals: totalEvals,
        pieces,
        flags,
        message: `部分子区间（${where}）无法积分，不能给出完整积分值`
      }
    }
    notes.push({
      level: 'warn',
      text: '区间内存在无法求值的点（无定义或数值溢出），未能得到可靠数值。'
    })
    return {
      ...base,
      ok: false,
      status: 'uncertain',
      singularities,
      zeros,
      evals: totalEvals,
      pieces,
      flags,
      message: '被积函数在区间内存在无法求值的点，无法给出可靠数值'
    }
  }

  // 5.2 未收敛
  if (anyNonConverged) {
    flags.nonConverged = true
    notes.push({
      level: 'warn',
      text: '自适应细分达到预算上限或截断误差未收敛（常见于高频振荡、或发散阶接近 1 的奇点），下面的数值只是粗略估计。'
    })
  }

  // 3. 采样混叠交叉验证：只在「准备宣布成功」且函数有界时做。
  //    无界函数（反常积分）的 E[f²] 可能发散，蒙特卡罗型估计没有意义，必须跳过。
  if (!flags.nonConverged && !improperUsed && !soft.length) {
    const cc = crossCheck(fe, lo, hi, opts)
    if (cc) {
      evals += cc.samples
      budget.used += cc.samples
      // crossCheck 按 lo→hi 的方向给值，而 value 已经乘过 dir；比较前必须统一方向。
      const ccSigned = dir * cc.est
      const scale = Math.max(1, Math.abs(value), Math.abs(ccSigned))
      const vTol = Math.max(5 * cc.se, 1e-9 * scale)
      const aTol = Math.max(5 * cc.seAbs, 1e-9 * scale)
      if (Math.abs(value - ccSigned) > vTol || Math.abs(totalArea - cc.areaEst) > aTol) {
        flags.aliasing = true
        notes.push({
          level: 'error',
          text: `采样混叠交叉验证未通过：自适应 Simpson 给出 ${Number(value.toPrecision(6))}，而独立相位采样估计为 ${Number(ccSigned.toPrecision(6))}（几何总面积 ${Number(totalArea.toPrecision(6))} vs ${Number(cc.areaEst.toPrecision(6))}）。函数在区间内变化太快，有限采样无法可靠分辨。`
        })
        notes.push({
          level: 'error',
          text: '因此本区间不给出任何数值结果——两种互相独立的算法都对不上，说明采样已经失真，此时报出的任何一个数都可能是错的。'
        })
      }
    }
  }

  if (flags.nonConverged || flags.aliasing || unknownUnresolved) {
    // 混叠一旦确认，所有基于同一套采样的派生量（有向积分、正负面积、总面积）都不可信。
    // 与其给出一个看起来像结论的错数，不如明确说「算不出来」。
    const reportable = !flags.aliasing
    return {
      ...base,
      ok: false,
      status: 'uncertain',
      value: reportable ? value : null,
      absValue: reportable ? Math.abs(value) : null,
      positive: reportable ? positive : null,
      negative: reportable ? negative : null,
      totalArea: reportable ? totalArea : null,
      error: reportable ? Math.max(errSum, Math.abs(value) * 1e-2) : null,
      singularities,
      zeros,
      evals: totalEvals,
      pieces,
      flags,
      message: flags.aliasing
        ? '函数变化太快，有限采样发生混叠，本区间不给数值结果'
        : '数值积分未收敛或奇点判定不可靠，结果仅供参考'
    }
  }

  // 5.4 收敛的反常积分
  if (improperUsed || soft.length) {
    const where = soft.map((s) => `x ≈ ${fmtPoint(s.x, hi - lo)}`).join('、')
    notes.push({
      level: 'warn',
      text: `被积函数在 ${where} 处无界（发散阶 k < 1），该侧的反常积分收敛。`
    })
    notes.push({
      level: 'info',
      text: '这已经超出黎曼积分的定义（黎曼积分要求被积函数有界），严格说它属于反常积分。下面给出的是反常积分的数值参考值，不是黎曼和的极限。'
    })
    if (flags.signConflict) {
      notes.push({
        level: 'warn',
        text: '部分子区间的符号投票与其积分值符号不一致，说明该段内部还有未检出的变号点；正负面积按积分值符号归类。'
      })
    }
    return {
      ...base,
      ok: true,
      status: 'improper',
      value,
      absValue: Math.abs(value),
      positive,
      negative,
      totalArea,
      error: Math.max(errSum, Math.abs(value) * 1e-6),
      singularities,
      zeros,
      evals: totalEvals,
      pieces,
      flags,
      message: `被积函数在 ${where} 处无界：属于反常积分（收敛），不是黎曼意义下的定积分`
    }
  }

  notes.push({
    level: 'info',
    text: '数值参考值由自适应 Simpson 法算出；误差是算法内部的误差估计，不是严格的误差上界。只有预设中标注解析解的才称为精确值。'
  })
  if (flags.signConflict) {
    notes.push({
      level: 'warn',
      text: '部分子区间的符号投票与其积分值符号不一致，说明该段内部还有未检出的变号点；正负面积按积分值符号归类，几何总面积可能不准确。'
    })
  }

  return {
    ...base,
    ok: true,
    status: 'ok',
    value,
    absValue: Math.abs(value),
    positive,
    negative,
    totalArea,
    error: Math.max(errSum, 1e-12),
    singularities,
    zeros,
    evals: totalEvals,
    pieces,
    flags,
    message: ''
  }
}

/**
 * 对「发散阶无法判定」的奇点做一次独立的收敛性判定。
 * 用对数代换积分该奇点邻域，看 T 与 4T 的结果是否稳定。
 */
function probeConvergence(evaluate, s, lo, hi, opts) {
  const width = hi - lo
  const w = Math.min(width * 0.25, Math.max(width * 1e-6, 1e-12))
  let evals = 0
  let converged = false
  for (const side of ['left', 'right']) {
    const unbounded = side === 'left' ? s.leftUnbounded : s.rightUnbounded
    if (!unbounded) continue
    const p = side === 'left' ? s.x - w : s.x
    const q = side === 'left' ? s.x : s.x + w
    if (!(q > p)) continue
    const k = side === 'left' ? s.kLeft : s.kRight
    const r = logSubIntegral(evaluate, p, q, side, k, opts)
    evals += r.evals
    if (r.converged && r.value !== null) converged = true
    else converged = false
    if (!converged) break
  }
  return { converged, evals }
}

/* ------------------------------------------------------------------ */
/* 七、按符号切分绘图数据                                              */
/* ------------------------------------------------------------------ */

/** 在折线上线性插值取 y（只用于绘图，不参与任何数学判断） */
function interpAt(xs, arr, x) {
  if (!xs.length) return null
  if (x <= xs[0]) return arr[0]
  if (x >= xs[xs.length - 1]) return arr[arr.length - 1]
  let lo = 0
  let hi = xs.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  const x0 = xs[lo]
  const x1 = xs[hi]
  if (!(x1 > x0)) return arr[lo]
  const t = (x - x0) / (x1 - x0)
  return arr[lo] + t * (arr[hi] - arr[lo])
}

/**
 * 把采样段裁剪到 [lo, hi]，两端做线性插值。
 * 只用于「只给积分区间上色」，不参与积分计算。
 *
 * @param {Array<{xs:number[], ys:number[], raw:number[]}>} segments
 * @param {number} lo
 * @param {number} hi
 */
export function clipSegments(segments, lo, hi) {
  if (!(hi > lo)) return []
  const out = []
  for (const seg of segments ?? []) {
    const xs = seg?.xs ?? []
    const ys = seg?.ys ?? []
    const raw = seg?.raw ?? []
    if (xs.length < 2) continue
    const start = xs[0]
    const end = xs[xs.length - 1]
    if (end < lo || start > hi) continue

    const cxs = []
    const cys = []
    const craw = []

    if (start < lo) {
      const r = interpAt(xs, raw, lo)
      if (r === null) continue
      cxs.push(lo)
      craw.push(r)
      cys.push(interpAt(xs, ys, lo) ?? r)
    }

    for (let i = 0; i < xs.length; i++) {
      if (xs[i] < lo || xs[i] > hi) continue
      cxs.push(xs[i])
      cys.push(ys[i])
      craw.push(raw[i])
    }

    if (end > hi) {
      const r = interpAt(xs, raw, hi)
      if (r !== null) {
        cxs.push(hi)
        craw.push(r)
        cys.push(interpAt(xs, ys, hi) ?? r)
      }
    }

    if (cxs.length >= 2) out.push({ xs: cxs, ys: cys, raw: craw })
  }
  return out
}

/**
 * 把采样段按函数值的正负切成若干连续折线，供「正区域绿色 / 负区域红色」填充使用。
 *
 * 说明：判断符号一律用 `raw`（原始值），坐标用 `ys`（绘图用，可能被裁剪），
 *       这样既不会让填充撑爆画布，也不会因裁剪而把负值误判成正。
 *
 * @param {Array<{xs:number[], ys:number[], raw:number[]}>} segments
 * @returns {{positive:Array<Array<{x:number,y:number}>>, negative:Array<Array<{x:number,y:number}>>}}
 */
export function splitBySign(segments) {
  const positive = []
  const negative = []

  const pushPoint = (run, pt) => {
    const last = run.points[run.points.length - 1]
    if (last && last.x === pt.x && last.y === pt.y) return
    run.points.push(pt)
  }

  const zeroCross = (prev, x, v) => {
    if (!prev) return x
    if (prev.v === 0) return prev.x
    const t = prev.v / (prev.v - v)
    return prev.x + (x - prev.x) * t
  }

  for (const seg of segments ?? []) {
    const xs = seg?.xs ?? []
    const ys = seg?.ys ?? []
    const raw = seg?.raw ?? []

    let cur = null
    let prev = null

    const close = () => {
      if (cur && cur.points.length > 1) {
        ;(cur.sign > 0 ? positive : negative).push(cur.points)
      }
      cur = null
    }

    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]
      const y = ys[i]
      const v = raw[i]
      if (!isNum(x) || !isNum(y) || !isNum(v)) {
        close()
        prev = null
        continue
      }
      const s = v > 0 ? 1 : v < 0 ? -1 : 0

      if (s === 0) {
        if (cur) pushPoint(cur, { x, y: 0 })
        prev = { x, y, v }
        continue
      }

      if (cur && s !== cur.sign) {
        pushPoint(cur, { x: zeroCross(prev, x, v), y: 0 })
        close()
      }

      if (!cur) {
        cur = { sign: s, points: [] }
        if (prev) {
          if (prev.v === 0) pushPoint(cur, { x: prev.x, y: 0 })
          else if (Math.sign(prev.v) !== s) pushPoint(cur, { x: zeroCross(prev, x, v), y: 0 })
        }
      }
      pushPoint(cur, { x, y })
      prev = { x, y, v }
    }
    close()
  }

  return { positive, negative }
}
