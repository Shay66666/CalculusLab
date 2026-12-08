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

function dedupeSorted(values, tol) {
  const out = []
  for (const v of values.slice().sort((p, q) => p - q)) {
    if (!out.length || Math.abs(v - out[out.length - 1]) > tol) out.push(v)
  }
  return out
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
  const budget = opts.budget ?? DEFAULT_BUDGET
  const maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH
  const relTol = opts.relTol ?? 1e-11
  const absTol = opts.absTol ?? 1e-12

  const state = { evals: 0, exhausted: false, invalidAt: null, depthLimited: false }

  function f(x) {
    if (state.evals >= budget) {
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
    return { ok: false, status: 'invalid', value: null, error: null, evals: state.evals, exhausted: false, invalidAt: state.invalidAt }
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

/**
 * 沿一个方向逼近 x0，判断 |f| 是否无界，并估计发散阶 k。
 * |f(x0+dir·h)| ≈ C·h^(−k)，k ≥ 1 时该侧积分发散（对数发散对应 k≈0，仍收敛）。
 */
function probeSide(evaluate, x0, dir, width) {
  const mags = []
  const hs = []
  for (const base of PROBE_H) {
    const h = base * Math.max(1, Math.min(width, 1e6))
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

  // 用最小的几个样本做 log|f| ~ −k·log h 的最小二乘
  const pts = []
  for (let i = 0; i < hs.length; i++) {
    if (isNum(mags[i]) && mags[i] > 0) pts.push([Math.log(hs[i]), Math.log(mags[i])])
  }
  const tail = pts.slice(-4)
  let k = 0
  if (tail.length >= 2) {
    const n = tail.length
    const sx = tail.reduce((s, p) => s + p[0], 0)
    const sy = tail.reduce((s, p) => s + p[1], 0)
    const sxx = tail.reduce((s, p) => s + p[0] * p[0], 0)
    const sxy = tail.reduce((s, p) => s + p[0] * p[1], 0)
    const den = n * sxx - sx * sx
    if (Math.abs(den) > 1e-18) k = -(n * sxy - sx * sy) / den
  }
  if (last === Infinity && k <= 0) k = 2 // 直接溢出但拟合不出阶，按强极点保守处理
  k = Math.max(0, Math.min(6, k))

  return { unbounded: true, k, side: dir, mags, hs }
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
  if (!(width > 0)) return { singularities: [], uncertain: false, evals: 0, scanned: 0 }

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

  const seeds = []
  if (vs[0] === null) seeds.push({ x: xs[0], endpoint: 'left', mag: Infinity })
  if (vs[scan] === null) seeds.push({ x: xs[scan], endpoint: 'right', mag: Infinity })
  for (let i = 1; i < scan; i++) {
    if (vs[i] === null) {
      seeds.push({ x: xs[i], endpoint: null, mag: Infinity })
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
    const atEndpoint = s.endpoint !== null || Math.abs(x0 - lo) < 1e-12 || Math.abs(x0 - hi) < 1e-12

    if (!atEndpoint) {
      const loc = locateBlowup(evaluate, x0, step * 2)
      evals += 120
      x0 = loc.x
      blowMag = loc.maxMag
      // 局部最大并不大 → 只是正常的大值，不是奇点
      if (!(blowMag === Infinity || blowMag > 1e4 * Math.max(1, scale))) continue
    }

    const left = Math.abs(x0 - lo) < 1e-12 ? { unbounded: false, k: 0 } : probeSide(evaluate, x0, -1, width)
    const right = Math.abs(x0 - hi) < 1e-12 ? { unbounded: false, k: 0 } : probeSide(evaluate, x0, +1, width)
    evals += PROBE_H.length * 2

    // 函数在某侧整段无定义：交给积分阶段报「无法求值」，不冒充发散奇点
    if (left.allUndefined || right.allUndefined) continue

    const unbounded = left.unbounded || right.unbounded
    if (!unbounded) continue

    const kLeft = left.unbounded ? left.k : 0
    const kRight = right.unbounded ? right.k : 0
    const kMax = Math.max(kLeft, kRight)
    // k < 1 → 该侧 ∫ h^(−k) 收敛；k ≥ 1 → 发散
    const integrable = (left.unbounded ? kLeft : 0) < 0.95 && (right.unbounded ? kRight : 0) < 0.95

    let kind = 'pole'
    if (kMax < 0.2) kind = 'log'
    else if (kMax < 1) kind = 'root'

    found.push({
      x: x0,
      unbounded,
      kLeft,
      kRight,
      integrable,
      kind,
      atEndpoint: atEndpoint || Math.abs(x0 - lo) < 1e-9 || Math.abs(x0 - hi) < 1e-9,
      leftUnbounded: left.unbounded,
      rightUnbounded: right.unbounded
    })
  }

  const merged = []
  for (const s of found) {
    const prev = merged.find((m) => Math.abs(m.x - s.x) < 1e-6 * Math.max(1, width))
    if (!prev) merged.push(s)
    else if (s.integrable === false) prev.integrable = false
  }

  return {
    singularities: merged.sort((p, q) => p.x - q.x),
    // 采样是有限的：种子被截断、或某个候选的判定模棱两可时，都不能声称「一定没有奇点」
    uncertain: picked.length >= MAX_SING_SEEDS,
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
  return (x) => (repairs.has(x) ? repairs.get(x) : evaluate(x))
}

function richardsonImproper(evaluate, p, q, leftK, rightK, leftSing, rightSing, opts) {
  const width = q - p
  const d0 = Math.max(Math.min(width * 1e-4, 1e-4), width * 1e-12)
  const ds = [d0, d0 / 4, d0 / 16]
  const vals = []
  let evals = 0
  for (const d of ds) {
    const a = p + (leftSing ? d : 0)
    const b = q - (rightSing ? d : 0)
    if (!(b > a)) return { value: null, error: null, evals }
    const r = adaptiveSimpson(evaluate, a, b, { ...opts, relTol: 1e-10 })
    evals += r.evals
    if (r.value === null) return { value: null, error: null, evals }
    vals.push(r.value)
  }
  const k = Math.max(leftSing ? leftK : 0, rightSing ? rightK : 0)
  const power = 1 - k
  if (power < 0.1) {
    // 发散阶接近 1，外推会放大噪声，直接取最细一档并放大误差
    return { value: vals[2], error: Math.abs(vals[2] - vals[1]) * 8 + 1e-8, evals }
  }
  const ratio = Math.pow(4, power)
  const ext = (ratio * vals[2] - vals[1]) / (ratio - 1)
  return { value: ext, error: Math.abs(ext - vals[2]) + 1e-9, evals }
}

/* ------------------------------------------------------------------ */
/* 六、主入口：完整积分分析                                            */
/* ------------------------------------------------------------------ */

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
 * 完整分析 ∫_a^b f(x)dx。
 *
 * @param {(x:number)=>number} evaluate 已编译的一元函数
 * @param {number} a 下限
 * @param {number} b 上限
 * @param {{budget?:number, scanCount?:number, zeroScan?:number, relTol?:number}} [opts]
 *
 * @returns {{
 *   ok:boolean, status:'ok'|'equal'|'improper'|'improper-divergent'|'uncertain'|'invalid',
 *   a:number, b:number, lo:number, hi:number, swapped:boolean, equal:boolean,
 *   value:number|null, absValue:number|null,
 *   positive:number|null,   // 正区域几何面积（≥ 0）
 *   negative:number|null,   // 负区域几何面积（≥ 0，取绝对值）
 *   totalArea:number|null,  // 几何总面积 = positive + negative，与积分方向无关
 *   error:number|null, evals:number,
 *   pieces:Array, zeros:number[], singularities:Array,
 *   notes:Array<{level:string,text:string}>, message:string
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
    notes,
    message: ''
  }

  if (!isNum(A) || !isNum(B)) {
    return { ...skeleton, message: '积分上下限不是有效数字' }
  }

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

  /* ---- 1. 奇点 ---- */
  const sing = detectSingularities(evaluate, lo, hi, opts)
  let evals = sing.evals
  const singularities = sing.singularities
  const hard = singularities.filter((s) => !s.integrable)
  const soft = singularities.filter((s) => s.integrable)

  if (sing.truncated) {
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
    const isPV = hard.length === 1 && hard[0].leftUnbounded && hard[0].rightUnbounded && hard[0].x > lo && hard[0].x < hi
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
      message: `被积函数在 ${where} 处无界且反常积分发散，定积分不存在`
    }
  }

  /* ---- 2. 可去间断点补值 ---- */
  // 像 sin(x)/x 在 x=0、x·ln x 在 x=0 这类点，函数本身没定义但极限存在。
  // 补上极限值后积分才有意义；补不上（发散 / 振荡）就留给后面的不确定性判定。
  const repairs = new Map()
  for (const x of [lo, hi]) {
    if (safeEval(evaluate, x) !== null) continue
    if (singularities.some((s) => Math.abs(s.x - x) < 1e-9 * Math.max(1, hi - lo))) continue
    const lim = estimateFiniteLimit(evaluate, x, lo, hi)
    if (lim !== null) {
      repairs.set(x, lim)
      notes.push({
        level: 'info',
        text: `f 在 x = ${fmtPoint(x, hi - lo)} 处没有定义，但单侧极限存在（≈ ${fmtPoint(lim, hi - lo)}），已按可去间断点补值计算。`
      })
    }
  }
  const fe = patchEvaluator(evaluate, repairs)

  /* ---- 3. 正负分区 ---- */
  const zres = findSignZeros(fe, lo, hi, opts)
  evals += zres.evals
  const zeros = zres.zeros
  if (zres.saturated) {
    notes.push({
      level: 'warn',
      text: '区间内变号零点非常多（> 128 个），正负面积分解可能不完整。'
    })
  }

  const cutSet = [lo, hi, ...zeros, ...soft.map((s) => s.x)]
    .filter((x) => x >= lo && x <= hi)
    .sort((p, q) => p - q)
  const cuts = dedupeSorted(cutSet, Math.max(1e-12, (hi - lo) * 1e-10))

  const singAt = (x) => soft.find((s) => Math.abs(s.x - x) < 1e-9 * Math.max(1, hi - lo)) ?? null

  /* ---- 4. 逐片积分 ---- */
  const pieces = []
  let totalEvals = evals
  let anyInvalid = false
  let anyExhausted = false
  let improperUsed = false

  for (let i = 0; i < cuts.length - 1; i++) {
    const p = cuts[i]
    const q = cuts[i + 1]
    if (!(q > p)) continue
    const sL = singAt(p)
    const sR = singAt(q)
    const sign = pieceSign(fe, p, q)

    let value = null
    let err = null

    if (sL || sR) {
      improperUsed = true
      const r = richardsonImproper(
        fe,
        p,
        q,
        sL ? Math.max(sL.kLeft, sL.kRight) : 0,
        sR ? Math.max(sR.kLeft, sR.kRight) : 0,
        !!sL,
        !!sR,
        opts
      )
      totalEvals += r.evals
      value = r.value
      err = r.error
      if (value === null) anyInvalid = true
    } else {
      const r = adaptiveSimpson(fe, p, q, opts)
      totalEvals += r.evals
      value = r.value
      err = r.error
      if (!r.ok) {
        if (r.status === 'exhausted') anyExhausted = true
        else anyInvalid = true
      }
    }

    pieces.push({ a: p, b: q, sign, value, error: err })
  }

  // 正区域面积 / 负区域面积一律按「几何面积」记为正数：
  //   有向定积分 = 积分方向 × (正面积 − 负面积)
  //   几何总面积 = 正面积 + 负面积（与积分方向无关）
  // 这样交换上下限时只有 value 变号，totalArea 保持不变。
  const dir = swapped ? -1 : 1
  const goodPieces = pieces.filter((pc) => isNum(pc.value))
  const positive = goodPieces.filter((pc) => pc.sign > 0).reduce((s, pc) => s + Math.abs(pc.value), 0)
  const negative = goodPieces.filter((pc) => pc.sign < 0).reduce((s, pc) => s + Math.abs(pc.value), 0)
  const value = dir * (positive - negative)
  const errSum = goodPieces.reduce((s, pc) => s + (isNum(pc.error) ? pc.error : 0), 0)
  const totalArea = positive + negative

  /* ---- 4. 状态判定 ---- */
  if (anyInvalid && !goodPieces.length) {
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
      message: '被积函数在区间内存在无法求值的点，无法给出可靠数值'
    }
  }

  if (anyExhausted) {
    notes.push({
      level: 'warn',
      text: '自适应细分达到预算上限仍未收敛（常见于高频振荡），下面的数值只是粗略估计，不能当作准确结果。'
    })
    return {
      ...base,
      ok: false,
      status: 'uncertain',
      value,
      absValue: Math.abs(value),
      positive,
      negative,
      totalArea,
      error: Math.max(errSum, Math.abs(value) * 1e-2),
      singularities,
      zeros,
      evals: totalEvals,
      pieces,
      message: '数值积分未收敛，结果仅供参考'
    }
  }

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
      message: `被积函数在 ${where} 处无界：属于反常积分（收敛），不是黎曼意义下的定积分`
    }
  }

  notes.push({
    level: 'info',
    text: '数值参考值由自适应 Simpson 法算出，误差估计见「误差分析」；只有预设中标注解析解的才称为精确值。'
  })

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
    message: ''
  }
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
