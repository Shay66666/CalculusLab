/**
 * ============================================================
 * 数值分析层：采样 / 间断点识别 / 极限估计 / 零点 / 极值
 * ------------------------------------------------------------
 * v0.1.1 重构要点：
 *
 *  1. **原始值与裁剪值严格分离**。每个采样点保存两份数据：
 *     `raw` 是函数真实值（可能极大、极小、NaN），只用于数学判断；
 *     `ys`  是被压进视窗附近的绘图值，只用于画线。
 *     用裁剪值判断零点/极值/峰值会造出一整片假平台，是 v0.1.0 的
 *     主要缺陷来源。
 *
 *  2. **所有"是/否"结论都要过残差校验**。二分法只能保证区间变号，
 *     不保证变号来自零点（跨过极点也会变号）。因此每个候选零点都要
 *     检查 |f(x*)| 是否足够小、区间内是否夹着间断点。
 *
 *  3. **宁可不报，不可错报**。无法可靠判断时返回 confidence: 'low'
 *     或 type: 'unknown'，不强行归类。
 *
 *  4. **间断点要真正切开折线**，不能只用来推导定义域。
 *
 * 本层不依赖 Vue / JSXGraph，可用 node --test 直接测试。
 * ============================================================
 */

/** 默认采样密度：与画布像素宽度大致匹配即可 */
export const DEFAULT_SAMPLE_COUNT = 1201

/** 最少采样点数：太少会导致 dx 过大、判断失真 */
const MIN_SAMPLE_COUNT = 65

/** 纵向裁剪余量：把超出视窗的值压到视窗外的 1.5 倍高度处 */
const CLAMP_PAD = 1.5

/** 屏幕斜率阈值：超过它才可能被判为竖直渐近线 */
const SCREEN_SLOPE_LIMIT = 80

/** 零点残差容限（相对函数尺度） */
const ROOT_RESIDUAL_REL = 1e-9

/** 候选点上限，防止振荡函数把数组撑爆 */
const MAX_CANDIDATES = 16

/** 零点 / 极值报告上限 */
const MAX_ROOTS = 80
const MAX_EXTREMA = 60

/** 判定"高频振荡、结果不可靠"的阈值 */
const UNSTABLE_SIGN_CHANGES = 60

// ---------------------------------------------------------------- 小工具

const clampValue = (v, lo, hi) => (v > hi ? hi : v < lo ? lo : v)

/** 合并彼此过于接近的候选点（同一处优先保留有精确根的候选） */
const midOf = (c) => (Number.isFinite(c.x0) ? c.x0 : (c.xa + c.xb) / 2)

function dedupeCandidates(list, dx) {
  if (!list.length) return []
  const sorted = [...list].sort((p, q) => midOf(p) - midOf(q))
  const out = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1]
    if (Math.abs(midOf(sorted[i]) - midOf(prev)) <= 2.5 * dx) {
      if (Number.isFinite(sorted[i].x0) && !Number.isFinite(prev.x0)) {
        out[out.length - 1] = sorted[i]
      }
      continue
    }
    out.push(sorted[i])
  }
  return out.slice(0, MAX_CANDIDATES)
}

/**
 * 二分法求根（要求区间两端变号）。
 * 注意：只保证找到"变号点"，不保证那是零点 —— 跨过极点同样会变号，
 * 调用方必须自己再做残差校验。
 */
function bisect(evaluate, a, b, span) {
  let lo = a
  let hi = b
  let flo = evaluate(lo)
  if (!Number.isFinite(flo)) return NaN
  const tol = Math.max(1e-14, span * 1e-13)

  for (let i = 0; i < 90 && hi - lo > tol; i++) {
    const mid = (lo + hi) / 2
    const fm = evaluate(mid)
    if (!Number.isFinite(fm)) return NaN
    if (fm === 0) return mid
    if (flo * fm <= 0) {
      hi = mid
    } else {
      lo = mid
      flo = fm
    }
  }
  return (lo + hi) / 2
}

/**
 * 黄金分割最小化 |f|：用于捕捉偶重根（函数不变号，但 |f| 触零）。
 * 区间内不保证单峰，但作为"局部精修"足够。
 */
function minimizeAbs(evaluate, a, b, iterations = 90) {
  const phi = (Math.sqrt(5) - 1) / 2
  let lo = a
  let hi = b
  let c = hi - phi * (hi - lo)
  let d = lo + phi * (hi - lo)
  let fc = Math.abs(evaluate(c))
  let fd = Math.abs(evaluate(d))
  if (!Number.isFinite(fc) || !Number.isFinite(fd)) {
    const x = (a + b) / 2
    return { x, y: evaluate(x) }
  }

  const stop = 1e-14 * Math.max(1, Math.abs(a), Math.abs(b))
  for (let i = 0; i < iterations && hi - lo > stop; i++) {
    if (fc < fd) {
      hi = d
      d = c
      fd = fc
      c = hi - phi * (hi - lo)
      fc = Math.abs(evaluate(c))
    } else {
      lo = c
      c = d
      fc = fd
      d = lo + phi * (hi - lo)
      fd = Math.abs(evaluate(d))
    }
    if (!Number.isFinite(fc) || !Number.isFinite(fd)) break
  }

  const x = (lo + hi) / 2
  return { x, y: evaluate(x) }
}

/** 黄金分割求极值（带符号，用于求极大 / 极小） */
function goldenExtremum(evaluate, a, b, maximize, iterations = 90) {
  const phi = (Math.sqrt(5) - 1) / 2
  let lo = a
  let hi = b
  let c = hi - phi * (hi - lo)
  let d = lo + phi * (hi - lo)
  let fc = evaluate(c)
  let fd = evaluate(d)
  if (!Number.isFinite(fc) || !Number.isFinite(fd)) {
    const x = (a + b) / 2
    return { x, y: evaluate(x) }
  }

  const stop = 1e-14 * Math.max(1, Math.abs(a), Math.abs(b))
  for (let i = 0; i < iterations && hi - lo > stop; i++) {
    const better = maximize ? fc > fd : fc < fd
    if (better) {
      hi = d
      d = c
      fd = fc
      c = hi - phi * (hi - lo)
      fc = evaluate(c)
    } else {
      lo = c
      c = d
      fc = fd
      d = lo + phi * (hi - lo)
      fd = evaluate(d)
    }
    if (!Number.isFinite(fc) || !Number.isFinite(fd)) break
  }

  const x = (lo + hi) / 2
  return { x, y: evaluate(x) }
}

/**
 * 黄金分割最大化 |f|：用于把"疑似奇点的一簇候选"精确定位到真正的极点。
 */
function maximizeAbs(evaluate, a, b, iterations = 80) {
  const phi = (Math.sqrt(5) - 1) / 2
  let lo = a
  let hi = b
  let c = hi - phi * (hi - lo)
  let d = lo + phi * (hi - lo)
  let fc = Math.abs(evaluate(c))
  let fd = Math.abs(evaluate(d))
  if (!Number.isFinite(fc) || !Number.isFinite(fd)) {
    return { x: (a + b) / 2, y: NaN }
  }

  const stop = 1e-15 * Math.max(1, Math.abs(a), Math.abs(b))
  for (let i = 0; i < iterations && hi - lo > stop; i++) {
    if (fc > fd) {
      hi = d
      d = c
      fd = fc
      c = hi - phi * (hi - lo)
      fc = Math.abs(evaluate(c))
    } else {
      lo = c
      c = d
      fc = fd
      d = lo + phi * (hi - lo)
      fd = Math.abs(evaluate(d))
    }
    if (!Number.isFinite(fc) || !Number.isFinite(fd)) break
  }

  const x = (lo + hi) / 2
  return { x, y: Math.abs(evaluate(x)) }
}

/**
 * 判断两个候选是否属于**同一个**奇点。
 *
 * 极点附近 |f| 会连续爆掉，采样、斜率、峰值三种判据都会各自报警，
 * 造成同一个 1/(x-a)² 被上报七八次。判据：两端都很大，且中间没有
 * 明显"回落"（有回落说明中间夹着一段正常区域，是两个不同奇点）。
 */
function sameBlowup(a, b, evaluate, height) {
  const xa = midOf(a)
  const xb = midOf(b)
  if (!(xb > xa)) return true

  const fa = Math.abs(evaluate(xa))
  const fb = Math.abs(evaluate(xb))
  if (!(fa > 2 * height) || !(fb > 2 * height)) return false

  let minMid = Infinity
  const steps = 9
  for (let i = 1; i < steps; i++) {
    const v = Math.abs(evaluate(xa + ((xb - xa) * i) / steps))
    if (!Number.isFinite(v)) return true // 中间直接爆掉，属于同一处
    minMid = Math.min(minMid, v)
  }
  return minMid > 0.5 * Math.min(fa, fb)
}

/**
 * 把同一奇点的一簇候选合并成一个，并把中心精确定位到极点。
 */
function mergeBlowups(list, evaluate, height, dx) {
  if (list.length < 2) return list
  const sorted = [...list].sort((p, q) => midOf(p) - midOf(q))
  const out = []

  for (const c of sorted) {
    const prev = out[out.length - 1]
    if (prev && sameBlowup(prev, c, evaluate, height)) {
      prev.xa = Math.min(prev.xa, c.xa)
      prev.xb = Math.max(prev.xb, c.xb)
      prev.x0 = undefined
      prev.reason = 'blowup'
      continue
    }
    out.push({ ...c })
  }

  const half = dx * 0.5
  for (const c of out) {
    if (c.reason === 'blowup') {
      const found = maximizeAbs(evaluate, c.xa, c.xb)
      if (Number.isFinite(found.x)) {
        c.x0 = found.x
        c.xa = found.x - half
        c.xb = found.x + half
      }
    }
  }

  return out
}

/**
 * 判断从 x0 沿 dir 方向逼近时，|f| 是否**发散**。
 * 用于区分定义域端点的开闭：sqrt(x) 在 0 处极限为 0（闭），
 * log(x) 在 0 处极限为 -∞（开）。两者在数值上"都算得出有限值"，
 * 只能靠逼近过程中的增长趋势区分。
 */
function divergesAt(evaluate, x0, dir, dx) {
  const hs = [1e-2, 1e-4, 1e-6, 1e-8].map((k) => Math.max(dx * k, 1e-300))
  const mags = hs.map((h) => {
    const v = evaluate(x0 + dir * h)
    return Number.isFinite(v) ? Math.abs(v) : Infinity
  })
  if (mags.some((m) => !Number.isFinite(m))) return true
  // 越靠近边界 |f| 越大 ⇒ 发散（log、1/x、1/√x 都属此类）
  return mags[mags.length - 1] > 2 * Math.max(mags[0], 1)
}

// ---------------------------------------------------------------- 采样

/**
 * 对函数进行等距采样，并按"是否连续"切分成若干折线段。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{xmin:number,xmax:number,yMin:number,yMax:number,count?:number}} opts
 * @returns {{
 *   segments: Array<{xs:number[], ys:number[], raw:number[]}>,
 *   candidates: Array<{xa:number, xb:number, reason:string}>,
 *   dx: number,
 *   undefinedRatio: number,
 *   clamp: {lo:number, hi:number}
 * }}
 */
export function sampleCurve(evaluate, opts) {
  const { xmin, xmax, yMin, yMax } = opts
  const count = Math.max(MIN_SAMPLE_COUNT, opts.count ?? DEFAULT_SAMPLE_COUNT)
  const height = Math.max(1e-9, yMax - yMin)
  const width = Math.max(1e-9, xmax - xmin)
  const dx = width / (count - 1)

  const clampLo = yMin - CLAMP_PAD * height
  const clampHi = yMax + CLAMP_PAD * height

  const segments = []
  const candidates = []
  /**
   * 函数"取不到值"的区间。
   * 单独记下来是因为：折线在陡峭处也会断开，但那是绘制需要，
   * 不代表定义域真的断了。判断定义域必须用这份数据，不能用分段端点。
   */
  const undefinedSpans = []
  let current = null
  let undefinedCount = 0

  let prevX = NaN
  let prevRaw = NaN
  let prevDy = NaN
  let invalidRunStart = -1
  // 全局滚动窗口：峰值检测必须跨分段进行，
  // 否则每切开一段，新段头三个点就会被误判成"峰"。
  const win = []

  for (let i = 0; i < count; i++) {
    const x = i === count - 1 ? xmax : xmin + i * dx
    const raw = evaluate(x)
    const finite = Number.isFinite(raw)

    if (!finite) {
      undefinedCount++
      if (invalidRunStart < 0) invalidRunStart = i
      current = null
      prevX = NaN
      prevRaw = NaN
      prevDy = NaN
      win.length = 0
      continue
    }

    // 一段无效区间刚刚结束 → 若它位于两侧都有有效样本的位置，就是一个可疑间断点
    if (invalidRunStart >= 0) {
      const xa = xmin + Math.max(0, invalidRunStart - 1) * dx
      undefinedSpans.push({ xa, xb: x })
      if (invalidRunStart > 0 && i < count) {
        candidates.push({ xa, xb: x, reason: 'gap' })
      }
      invalidRunStart = -1
    }

    // 断开判据一律使用**原始值**：裁剪后的值会在视窗边缘形成平台，
    // 让陡峭但连续的函数看起来"没有跳变"，也会让真正的极点被抹平。
    let dyRaw = NaN
    if (Number.isFinite(prevRaw)) {
      dyRaw = raw - prevRaw
      const screenSlope = (Math.abs(dyRaw) / height) / (dx / width)
      // 竖直渐近线：必须同时满足"变号 + 单步跳变很大 + 屏幕斜率极陡"。
      // 只看跳变幅度是不行的：纵轴范围很小时，一个远在视窗外的平滑函数
      // 每两步之间都会"跳"很大一截，会被误判成处处间断。
      const asymptote =
        prevRaw * raw < 0 &&
        Math.abs(dyRaw) > 0.9 * height &&
        screenSlope > SCREEN_SLOPE_LIMIT

      // 阶跃判据：单步跳变远大于相邻步长，说明这里是一条"台阶"
      // （sign / floor / 分段函数），而不是连续但陡峭的曲线。
      //
      // 阈值故意定得保守：像 exp(-1e8(x-a)²) 这种窄峰，采样看起来也是
      // "突然跳上去再跳下来"，与台阶在单步数据上无法区分。宁可漏掉
      // floor(x) 那种幅度较小的台阶，也不能把连续函数的尖峰切断。
      const isolatedStep =
        Number.isFinite(prevDy) &&
        Math.abs(dyRaw) > 0.15 * height &&
        Math.abs(dyRaw) > 8 * Math.abs(prevDy) + 1e-15

      if (asymptote) {
        candidates.push({ xa: prevX, xb: x, reason: 'jump' })
        current = null
      } else if (isolatedStep) {
        candidates.push({ xa: prevX, xb: x, reason: 'step' })
        current = null
      }
    }

    const y = clampValue(raw, clampLo, clampHi)

    if (!current) {
      current = { xs: [x], ys: [y], raw: [raw] }
      segments.push(current)
    } else {
      current.xs.push(x)
      current.ys.push(y)
      current.raw.push(raw)
    }

    // 局部 |raw| 极大值（捕获 1/x² 这类两侧同号的无穷间断点）。
    // 用严格不等号 + 全局窗口，避免把平坦区域或分段边界判成峰。
    win.push({ x, raw })
    if (win.length > 3) win.shift()
    if (win.length === 3) {
      const [p, q, r] = win
      const ab = Math.abs(q.raw)
      if (ab > Math.abs(p.raw) && ab > Math.abs(r.raw) && ab > 20 * height) {
        candidates.push({ xa: p.x, xb: r.x, reason: 'peak' })
      }
    }

    if (Number.isFinite(dyRaw)) prevDy = dyRaw
    prevX = x
    prevRaw = raw
  }

  // 整段跑到视窗右端仍然无定义
  if (invalidRunStart >= 0) {
    undefinedSpans.push({ xa: xmin + Math.max(0, invalidRunStart - 1) * dx, xb: xmax })
  }

  return {
    segments: segments.filter((s) => s.xs.length >= 2),
    candidates: dedupeCandidates(candidates, dx),
    undefinedSpans,
    dx,
    undefinedRatio: undefinedCount / count,
    clamp: { lo: clampLo, hi: clampHi }
  }
}

/**
 * 在 [xa, xb] 内定位"最像奇点"的位置：使 |f| 最大。
 */
export function refineSingularity(evaluate, xa, xb) {
  if (!(xb > xa)) return (xa + xb) / 2
  let bestX = (xa + xb) / 2
  let bestVal = -Infinity
  const steps = 24
  for (let i = 0; i <= steps; i++) {
    const x = xa + ((xb - xa) * i) / steps
    const v = Math.abs(evaluate(x))
    const score = Number.isFinite(v) ? v : Number.MAX_VALUE
    if (score > bestVal) {
      bestVal = score
      bestX = x
    }
  }
  return bestX
}

// ---------------------------------------------------------------- 极限

/**
 * 单侧极限估计（从 x0 出发，沿 dir 方向逼近）。
 */
export function estimateLimit(evaluate, x0, dir, h0) {
  const seq = []
  let h = Math.max(Math.abs(h0), 1e-12)
  const guard = Math.abs(x0) * 1e-15 + Number.EPSILON

  for (let k = 0; k < 20; k++) {
    const x = x0 + dir * h
    if (x === x0 || Math.abs(x - x0) <= guard) break
    seq.push(evaluate(x))
    h /= 2
  }

  const finite = seq.filter((v) => Number.isFinite(v))
  if (finite.length === 0) {
    return { kind: 'undefined', value: NaN, sign: 0 }
  }

  const tail = finite.slice(-3)
  const last = tail[tail.length - 1]
  const mean = tail.reduce((a, b) => a + b, 0) / tail.length
  const spread = Math.max(...tail) - Math.min(...tail)
  const scale = Math.max(1, Math.abs(mean))

  if (Math.abs(last) > 1e5 && Math.abs(last) >= Math.abs(tail[0])) {
    return { kind: 'infinite', value: last, sign: Math.sign(last) || 1 }
  }

  if (spread <= 1e-3 * scale) {
    if (Math.abs(mean) > 1e5) {
      return { kind: 'infinite', value: mean, sign: Math.sign(mean) || 1 }
    }
    return { kind: 'finite', value: mean, sign: Math.sign(mean) }
  }

  if (Math.abs(last) > 1e3 && Math.abs(last) > Math.abs(tail[0]) * 4) {
    return { kind: 'infinite', value: last, sign: Math.sign(last) || 1 }
  }

  return { kind: 'oscillate', value: NaN, sign: 0 }
}

/**
 * 三点拉格朗日外推：用 x0/x1/x2 处的函数值估计 target 处的值。
 */
function lagrangeExtrapolate(xs, vs, target) {
  let sum = 0
  for (let i = 0; i < xs.length; i++) {
    let term = vs[i]
    for (let j = 0; j < xs.length; j++) {
      if (i === j) continue
      const den = xs[i] - xs[j]
      if (Math.abs(den) < 1e-14) return vs[0]
      term *= (target - xs[j]) / den
    }
    sum += term
  }
  return sum
}

/**
 * 从"已知有效的一侧样本"向奇点外侧取样，判断该侧是否发散。
 *
 * 之所以不直接逼近奇点：采样得到的奇点位置有 ~dx 的误差，
 * 直接逼近会收敛到 f(x0) 而误判为有限极限。
 */
function probeSide(evaluate, edge, dir, h, target, height) {
  const xs = [edge, edge + dir * h, edge + dir * 2 * h]
  const vs = xs.map((x) => evaluate(x))
  const finite = vs.every((v) => Number.isFinite(v))
  const v0 = vs[0]

  if (!Number.isFinite(v0)) {
    return { kind: 'undefined', value: NaN, sign: 0, ratio: 1 }
  }

  const ratio = finite && Math.abs(vs[2]) > 1e-12 ? Math.abs(v0) / Math.abs(vs[2]) : 1
  const diverging =
    Math.abs(v0) > 2 * height && (ratio > 2.2 || Math.abs(v0) > 40 * height)

  if (diverging) {
    return { kind: 'infinite', value: v0, sign: Math.sign(v0) || 1, ratio }
  }

  if (!finite) {
    return { kind: 'finite', value: v0, sign: Math.sign(v0) || 0, ratio }
  }

  // 三个样本自己就来回大幅摆动 ⇒ 这一侧没有稳定趋势，外推没有意义。
  // 典型例子 sin(1/x)：三点拉格朗日会外推出 2.63 这种根本取不到的值，
  // 直接显示出去会让学生以为单侧极限真的等于 2.63。
  const lo = Math.min(vs[0], vs[1], vs[2])
  const hi = Math.max(vs[0], vs[1], vs[2])
  if (hi - lo > 0.25 * Math.max(1, Math.abs(lo), Math.abs(hi))) {
    return { kind: 'oscillate', value: NaN, sign: 0, ratio }
  }

  const limit = lagrangeExtrapolate(xs, vs, target)
  if (!Number.isFinite(limit)) {
    return { kind: 'finite', value: v0, sign: Math.sign(v0) || 0, ratio }
  }
  return { kind: 'finite', value: limit, sign: Math.sign(limit) || 0, ratio }
}

/**
 * 高频振荡检测：向奇点逼近时若函数值持续在有限范围内来回变号，
 * 就不存在极限，也不能归为可去/跳跃。典型例子 sin(1/x) 在 0 处。
 */
function probeOscillation(evaluate, x0, dir, h0) {
  const vs = []
  let h = Math.max(h0, 1e-13)
  for (let k = 0; k < 10; k++) {
    const v = evaluate(x0 + dir * h)
    if (!Number.isFinite(v)) return false
    vs.push(v)
    h /= 2
  }

  let signChanges = 0
  for (let i = 1; i < vs.length; i++) {
    if (vs[i - 1] * vs[i] < 0) signChanges += 1
  }

  const lo = Math.min(...vs)
  const hi = Math.max(...vs)
  const amplitude = hi - lo
  const scale = Math.max(1, Math.abs(lo), Math.abs(hi))

  // 持续变号且振幅没有随步长减小而衰减 ⇒ 振荡
  return signChanges >= 3 && amplitude > 0.02 * scale
}

// ---------------------------------------------------------------- 间断点

/**
 * 已知精确奇点 x0 时，判断该侧是否发散。
 *
 * 比 probeSide 可靠得多：probeSide 靠"数值有没有超过视窗高度"来判断，
 * 纵轴范围一变（例如 y ∈ [-1e6, 1e6]）就失效；这里改看**增长趋势** ——
 * 每把距离缩小 10 倍，|f| 是否显著放大。
 */
function divergesNear(evaluate, x0, dir, h0) {
  const mags = []
  for (let k = 0; k < 6; k++) {
    const v = evaluate(x0 + dir * h0 * Math.pow(10, -k))
    mags.push(Number.isFinite(v) ? Math.abs(v) : Infinity)
  }
  if (mags.some((m) => !Number.isFinite(m))) return true

  let grows = 0
  for (let i = 1; i < mags.length; i++) {
    if (mags[i] > 3 * mags[i - 1]) grows += 1
  }
  return grows >= 3
}

/**
 * 判断两个单侧极限之间的"跳变"是不是一条干净的台阶。
 *
 * 采样稀疏时，高频振荡（sin(1/x)）看起来也像跳变。区别在于：
 * 真正的跳跃只取两个值，中间不会出现"既不像左边也不像右边"的值。
 */
function looksLikeJump(evaluate, a, b, leftValue, rightValue) {
  if (!(b > a)) return false
  const scale = Math.max(1, Math.abs(leftValue), Math.abs(rightValue))
  const steps = 24
  let outsiders = 0

  for (let i = 0; i <= steps; i++) {
    const v = evaluate(a + ((b - a) * i) / steps)
    if (!Number.isFinite(v)) continue
    const dl = Math.abs(v - leftValue)
    const dr = Math.abs(v - rightValue)
    if (Math.min(dl, dr) > 0.15 * scale) outsiders += 1
  }
  return outsiders === 0
}

/**
 * 判定间断点类型。
 *
 * 返回 type ∈ {
 *   'continuous'  其实连续（候选是误报，调用方应丢弃）
 *   'removable'   可去间断点
 *   'jump'        跳跃间断点
 *   'infinite'    无穷间断点
 *   'oscillatory' 振荡间断点
 *   'boundary'    定义域边界（一侧完全没有定义）
 *   'unknown'     数值上无法可靠判断
 * }
 */
export function classifyDiscontinuity(evaluate, cand, height, dx) {
  const { xa, xb } = cand
  // 分母求根 / 极点合并得到的是精确奇点，优先使用；采样候选只能用区间中点近似
  const precise = Number.isFinite(cand.x0)
  const x0 = precise ? cand.x0 : (xa + xb) / 2
  const h = Math.max(xb - xa, dx * 0.5, Math.abs(x0) * 1e-9 + 1e-9)

  const left = probeSide(evaluate, xa, -1, h, x0, height)
  const right = probeSide(evaluate, xb, 1, h, x0, height)

  // 分母零点处函数必然无定义（除以 0），即使数值上算出了 ±1e-12 附近的有限值，
  // 也不能据此认为该点连续。
  const byDenominator = cand.reason === 'denominator'
  const atPoint = byDenominator ? NaN : evaluate(x0)
  const defined = !byDenominator && Number.isFinite(atPoint)

  // 精确奇点用"增长趋势"判断发散，不受纵轴范围影响；
  // 采样候选只能退回 probeSide 的视窗高度判据。
  const leftInfinite = precise ? divergesNear(evaluate, x0, -1, h) : left.kind === 'infinite'
  const rightInfinite = precise ? divergesNear(evaluate, x0, 1, h) : right.kind === 'infinite'

  const base = {
    x: x0,
    left,
    right,
    defined,
    value: defined ? atPoint : NaN,
    confidence: 'high',
    source: cand.reason ?? 'sample',
    soft: false
  }

  // ---- 定义域边界：一侧完全取不到值
  if (left.kind === 'undefined' || right.kind === 'undefined') {
    if (left.kind === 'undefined' && right.kind === 'undefined') {
      // 两侧都没有有限值：可能是振荡，也可能是整段无定义
      return {
        ...base,
        type: 'unknown',
        label: '性质不明的间断点',
        confidence: 'low',
        soft: true
      }
    }
    return { ...base, type: 'boundary', label: '定义域边界', confidence: 'high' }
  }

  // ---- 振荡：逼近时持续变号且振幅不衰减
  const oscillates =
    probeOscillation(evaluate, x0, -1, h) || probeOscillation(evaluate, x0, 1, h)
  if (oscillates) {
    return {
      ...base,
      type: 'oscillatory',
      label: '疑似振荡间断点',
      confidence: 'low',
      // 函数在该点有定义 ⇒ 多半是采样把高频振荡看成了断点，不该切开曲线
      soft: defined
    }
  }

  // ---- 无穷间断点
  if (leftInfinite || rightInfinite) {
    // 两侧 |f| 都发散 ⇒ 函数在该点不可能取到有限值。
    // 采样点常常落在真实奇点旁边（tan 的 π/2 会被算成有限值），
    // 不能因为"这个邻近点算得出数"就认为奇点本身有定义。
    return {
      ...base,
      type: 'infinite',
      label: '无穷间断点',
      confidence: 'high',
      defined: false,
      value: NaN
    }
  }

  // ---- 单侧极限不确定
  if (left.kind !== 'finite' || right.kind !== 'finite') {
    return {
      ...base,
      type: 'unknown',
      label: '性质不明的间断点',
      confidence: 'low',
      soft: true
    }
  }

  const diff = Math.abs(left.value - right.value)
  const tol = 1e-3 * Math.max(1, Math.abs(left.value), Math.abs(right.value))

  if (diff <= tol) {
    // 两侧极限相等 ⇒ 连续或可去间断点
    if (defined) {
      const ref = (left.value + right.value) / 2
      const gap = Math.abs(atPoint - ref)
      const sameTol = 1e-3 * Math.max(1, Math.abs(ref))
      if (gap <= sameTol) {
        // 函数值等于极限 ⇒ 确实连续
        return { ...base, type: 'continuous', label: '连续', confidence: 'high' }
      }
      return {
        ...base,
        type: 'removable',
        label: '可去间断点（函数值被重新定义）',
        confidence: 'high'
      }
    }
    return { ...base, type: 'removable', label: '可去间断点', confidence: 'high' }
  }

  // 两侧极限不相等 ⇒ 可能是跳跃。但要和"采样把高频振荡看成跳变"区分开：
  // 差值必须明显大于两侧自身的数值不确定度，且中间确实只有两级取值。
  const noise = 1e-3 * Math.max(1, Math.abs(left.value), Math.abs(right.value))
  if (diff > 10 * noise) {
    if (!looksLikeJump(evaluate, xa, xb, left.value, right.value)) {
      return {
        ...base,
        type: 'unknown',
        label: '性质不明（疑似高频振荡）',
        confidence: 'low',
        soft: true
      }
    }

    // 采样只能把断点定位到一个 dx 内，再用"更接近哪一侧极限"二分精修
    const jx = refineJump(evaluate, xa, xb, left.value, right.value)
    const atJump = evaluate(jx)
    const jumpDefined = Number.isFinite(atJump)
    return {
      ...base,
      x: jx,
      type: 'jump',
      label: '跳跃间断点',
      confidence: 'high',
      defined: jumpDefined,
      value: jumpDefined ? atJump : NaN
    }
  }

  return {
    ...base,
    type: 'unknown',
    label: '性质不明的间断点',
    confidence: 'low',
    soft: true
  }
}

/**
 * 在 [xa, xb] 内定位跳跃断点的真实位置：
 * 二分判断每个中点更接近左极限还是右极限。
 */
function refineJump(evaluate, xa, xb, leftValue, rightValue) {
  let lo = xa
  let hi = xb
  if (!(hi > lo)) return (xa + xb) / 2

  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2
    if (mid === lo || mid === hi) break
    const v = evaluate(mid)
    if (!Number.isFinite(v)) break
    if (Math.abs(v - leftValue) <= Math.abs(v - rightValue)) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * 由分母的零点给出候选间断点。
 *
 * 采样很难恰好落在单点奇点上（例如 sin(x)/x 的 x=0），
 * 但「分母为零」是解析上的硬条件，可以独立求根补上。
 *
 * v0.1.1：除变号检测外，还检测 |分母| 的局部极小值并用黄金分割精修，
 * 这样 (x-a)² 这类**偶重根**（不变号）也能被找到。
 */
export function denominatorCandidates(denominators, opts) {
  const out = []
  if (!denominators || !denominators.length) return out

  const { xmin, xmax } = opts
  const count = Math.max(200, Math.min(1200, Math.round(opts.count ?? 600)))
  const dx = (xmax - xmin) / (count - 1)
  const span = xmax - xmin
  const half = dx * 0.5

  for (const den of denominators) {
    const vals = new Array(count)
    let scale = 0
    for (let i = 0; i < count; i++) {
      const x = i === count - 1 ? xmax : xmin + i * dx
      const v = den(x)
      vals[i] = v
      if (Number.isFinite(v)) scale = Math.max(scale, Math.abs(v))
    }

    // "算作零"的容限：与分母自身量级挂钩，避免绝对阈值失效
    const zeroTol = Math.max(1e-12, scale * 1e-9)
    let refinements = 0

    for (let i = 0; i < count; i++) {
      const v = vals[i]
      if (!Number.isFinite(v)) continue
      const x = i === count - 1 ? xmax : xmin + i * dx

      // (a) 恰好命中零点
      if (v === 0) {
        out.push({ xa: x - half, xb: x + half, x0: x, reason: 'denominator' })
        continue
      }

      // (b) 变号 ⇒ 奇数重根
      if (i > 0 && Number.isFinite(vals[i - 1]) && vals[i - 1] * v < 0) {
        const r = bisect(den, xmin + (i - 1) * dx, x, span)
        if (Number.isFinite(r)) {
          out.push({ xa: r - half, xb: r + half, x0: r, reason: 'denominator' })
          continue
        }
      }

      // (c) |分母| 局部极小 ⇒ 可能是偶重根（不变号）
      if (
        refinements < 80 &&
        i > 0 &&
        i < count - 1 &&
        Number.isFinite(vals[i - 1]) &&
        Number.isFinite(vals[i + 1])
      ) {
        const a = Math.abs(vals[i - 1])
        const b = Math.abs(v)
        const c = Math.abs(vals[i + 1])
        if (b <= a && b <= c) {
          refinements += 1
          const found = minimizeAbs(den, xmin + (i - 1) * dx, xmin + (i + 1) * dx, 60)
          if (Number.isFinite(found.y) && Math.abs(found.y) <= zeroTol) {
            out.push({
              xa: found.x - half,
              xb: found.x + half,
              x0: found.x,
              reason: 'denominator'
            })
          }
        }
      }
    }
  }

  return dedupeCandidates(out, dx)
}

// ---------------------------------------------------------------- 构建

/**
 * 把间断点真正落到折线上。
 *
 * 三种情形都要处理：
 *  1. 断点在某一折线内部  → 就地切成两段；
 *  2. 断点正好落在两段之间的空隙里（采样早已把它断开）→ 把左右两段
 *     各自向断点延伸到一个单侧极限点，否则图形会在离极点还有半个
 *     视窗的地方莫名停住；
 *  3. 断点在视窗边缘 → 只延伸存在的那一侧。
 */
function applyDiscontinuities(segments, discontinuities, clamp) {
  if (!discontinuities.length) return segments
  const out = segments.map((s) => ({ xs: [...s.xs], ys: [...s.ys], raw: [...s.raw] }))

  const limitValue = (side) => {
    if (!side) return NaN
    if (side.kind === 'finite') return side.value
    if (side.kind === 'infinite') return side.sign * 1e6
    return NaN
  }

  const attach = (seg, x, side, atEnd) => {
    const v = limitValue(side)
    if (!Number.isFinite(v) || !seg) return
    const y = clampValue(v, clamp.lo, clamp.hi)
    if (atEnd) {
      seg.xs.push(x)
      seg.ys.push(y)
      // 补出来的点只用于画线，不参与数学判断（否则 1e6 的哨兵值
      // 会污染 yRange、零点与极值检测）
      seg.raw.push(NaN)
    } else {
      seg.xs.unshift(x)
      seg.ys.unshift(y)
      seg.raw.unshift(NaN)
    }
  }

  for (const d of discontinuities) {
    const x = d.x

    // ---- 情形 1：断点落在某段内部
    let host = -1
    for (let i = 0; i < out.length; i++) {
      const s = out[i]
      if (x > s.xs[0] && x < s.xs[s.xs.length - 1]) {
        host = i
        break
      }
    }

    if (host >= 0) {
      const s = out[host]
      let idx = -1
      for (let i = 1; i < s.xs.length; i++) {
        if (x > s.xs[i - 1] && x <= s.xs[i]) {
          idx = i
          break
        }
      }
      if (idx <= 0) continue
      const left = { xs: s.xs.slice(0, idx), ys: s.ys.slice(0, idx), raw: s.raw.slice(0, idx) }
      const right = { xs: s.xs.slice(idx), ys: s.ys.slice(idx), raw: s.raw.slice(idx) }
      attach(left, x, d.left, true)
      attach(right, x, d.right, false)
      out.splice(host, 1, left, right)
      continue
    }

    // ---- 情形 2/3：断点落在空隙里
    let leftIdx = -1
    for (let i = 0; i < out.length; i++) {
      if (out[i].xs[out[i].xs.length - 1] < x) leftIdx = i
    }
    const rightIdx =
      leftIdx + 1 < out.length && out[leftIdx + 1].xs[0] > x ? leftIdx + 1 : -1

    if (leftIdx >= 0) attach(out[leftIdx], x, d.left, true)
    if (rightIdx >= 0) attach(out[rightIdx], x, d.right, false)
  }

  return out.filter((s) => s.xs.length >= 2)
}

/**
 * 构建曲线：采样 + 切分 + 间断点识别 + 定义域推导。
 * 这是每次参数变化都要跑的主流程，尽量保持轻量。
 */
export function buildCurve(evaluate, opts) {
  const sample = sampleCurve(evaluate, opts)
  const height = Math.max(1e-9, opts.yMax - opts.yMin)
  const dx = sample.dx

  const raw = [...sample.candidates]
  if (opts.denominators?.length) {
    raw.push(...denominatorCandidates(opts.denominators, opts))
  }

  // 同一个极点会被采样 / 斜率 / 峰值三种判据各自报警，
  // 先合并成"一处"，再精确定位。
  const merged = mergeBlowups(dedupeCandidates(raw, dx), evaluate, height, dx)

  const discontinuities = []
  const boundaries = []

  for (const cand of merged) {
    const info = classifyDiscontinuity(evaluate, cand, height, dx)
    if (info.type === 'continuous') continue
    if (info.type === 'boundary') {
      boundaries.push(info)
      continue
    }
    discontinuities.push(info)
  }

  const clean = dedupeDiscontinuities(discontinuities, dx)
  demoteShakyJumps(clean, dx)
  // soft 候选（无法可靠分类 / 疑似采样伪影）只作提示，不参与断线与定义域切分
  const hard = clean.filter((d) => !d.soft)
  const segments = applyDiscontinuities(sample.segments, hard, sample.clamp)
  const domain = buildDomain(segments, hard, dx, evaluate, {
    ...opts,
    undefinedSpans: sample.undefinedSpans
  })

  const uncertain = clean.filter((d) => d.confidence === 'low')

  return {
    segments,
    discontinuities: clean,
    boundaries,
    domain,
    dx,
    undefinedRatio: sample.undefinedRatio,
    /** 是否存在无法可靠分类的间断点 */
    uncertain: uncertain.length > 0,
    uncertainCount: uncertain.length
  }
}

/**
 * 跳跃断点的降级保护。
 *
 * 如果窗口内已经出现"性质无法判定 / 疑似振荡"的候选，说明函数在这个尺度上
 * 已经超出采样的分辨能力。此时附近的 jump 判定极可能是把振荡读成了台阶，
 * 必须降级为 soft —— 宁可不报，也不能把一个假的跳跃画成两个空心圆。
 *
 * 只降级 jump：infinite 有"逼近时 |f| 持续增长"这条独立证据，
 * removable 有"两侧极限相等"这条独立证据，不受此影响。
 */
function demoteShakyJumps(list, dx) {
  const shaky = list.filter((d) => d.type === 'oscillatory' || d.type === 'unknown')
  if (!shaky.length) return
  const reach = 40 * dx
  for (const d of list) {
    if (d.type !== 'jump' || d.soft) continue
    if (shaky.some((s) => Math.abs(s.x - d.x) <= reach)) {
      d.soft = true
      d.confidence = 'low'
    }
  }
}

function dedupeDiscontinuities(list, dx) {
  if (!list.length) return []
  const sorted = [...list].sort((a, b) => a.x - b.x)
  const out = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1]
    if (Math.abs(sorted[i].x - prev.x) > 3 * dx) {
      out.push(sorted[i])
      continue
    }
    // 同一位置：优先保留"证据更硬"的那个。
    // 分母解析求根 > 高置信分类 > 纯采样推测：
    // sin(1/x) 在 x=0 处既会被采样报成"疑似振荡"（低置信），
    // 也会被分母求根精确命中；必须留下后者，否则定义域的缺口会丢。
    if (rankCandidate(sorted[i]) > rankCandidate(prev)) {
      out[out.length - 1] = sorted[i]
    }
  }
  return out
}

function rankCandidate(d) {
  const precise = d.source === 'denominator' ? 2 : 0
  return precise + (d.confidence === 'high' ? 1 : 0)
}

/**
 * 由折线段推出定义域区间，并把端点吸附到间断点上。
 *
 * v0.1.1：每个端点额外给出开闭（closedA / closedB）。
 * 判据是「函数在该端点是否取到有限值，且从内侧逼近时极限有限」：
 *   sqrt(x) 在 0 处 f(0)=0 且极限为 0 ⇒ 闭端点
 *   log(x)  在 0 处无定义、极限为 -∞   ⇒ 开端点
 */
export function buildDomain(segments, discontinuities, dx, evaluate, opts = {}) {
  const spans = opts.undefinedSpans ?? []

  const raw = segments
    .filter((s) => s.xs.length > 1)
    .map((s) => [s.xs[0], s.xs[s.xs.length - 1]])
    .sort((a, b) => a[0] - b[0])

  /**
   * 两个折线区间之间能不能"接上"。
   *
   * 折线会在陡峭处断开（为了避免画出并不存在的竖线），
   * 但函数在那里其实是有定义的。所以只有同时满足
   * 「中间没有无定义区段」+「中间没有确认的间断点」才不允许接上。
   */
  const bridgeable = (a, b) => {
    if (!(b > a)) return true
    for (const s of spans) {
      if (s.xb > a && s.xa < b) return false
    }
    for (const d of discontinuities) {
      if (d.x > a && d.x < b) return false
    }
    return true
  }

  const merged = []
  for (const seg of raw) {
    const last = merged[merged.length - 1]
    if (last && (seg[0] <= last[1] + dx * 1e-3 || bridgeable(last[1], seg[0]))) {
      last[1] = Math.max(last[1], seg[1])
    } else {
      merged.push([seg[0], seg[1]])
    }
  }

  // 吸附端点
  const snap = dx * 2
  for (const d of discontinuities) {
    for (const seg of merged) {
      if (Math.abs(seg[1] - d.x) <= snap) seg[1] = d.x
      if (Math.abs(seg[0] - d.x) <= snap) seg[0] = d.x
    }
  }

  // 落在区间内部的间断点要把区间切开（采样可能刚好跳过这个点）
  const eps = dx * 1e-6
  for (const d of discontinuities) {
    for (let i = 0; i < merged.length; i++) {
      const [a, b] = merged[i]
      if (d.x > a + eps && d.x < b - eps) {
        merged.splice(i, 1, [a, d.x], [d.x, b])
        i += 1
      }
    }
  }

  const xmin = Number.isFinite(opts.xmin) ? opts.xmin : undefined
  const xmax = Number.isFinite(opts.xmax) ? opts.xmax : undefined

  /**
   * 端点处是否有一个已确认的间断点。
   *
   * 二分求出的断点位置只精确到浮点分辨率（sin(1/x) 会落在 6e-14 这种地方），
   * 直接 evaluate 这个"几乎为 0"的数会得到一个有限值，
   * 从而把本该开掉的端点误判成闭。所以端点落在断点上时，
   * 一律沿用该断点自己的 defined 判定。
   */
  const discAt = (x) => {
    for (const d of discontinuities) {
      if (Math.abs(d.x - x) <= snap) return d
    }
    return null
  }

  return merged
    .filter((s) => s[1] > s[0])
    .map(([a0, b0]) => {
      // 折线端点往往只是"第一个/最后一个能算出值的采样点"，
      // 与真正的定义域边界还差最多一个 dx，先把它逼到边界上。
      const a = refineEdge(evaluate, a0, -1, dx, xmin)
      const b = refineEdge(evaluate, b0, +1, dx, xmax)
      const dA = discAt(a)
      const dB = discAt(b)
      return {
        a,
        b,
        closedA: dA ? !!dA.defined : isEndpointClosed(evaluate, a, +1, dx, xmin),
        closedB: dB ? !!dB.defined : isEndpointClosed(evaluate, b, -1, dx, xmax)
      }
    })
}

/**
 * 把折线端点向外逼近到"函数刚好开始无定义"的位置。
 * 若外侧其实仍有定义（说明折线是因为别的判据断开的），原样返回。
 */
function refineEdge(evaluate, edge, dir, dx, viewEdge) {
  if (Number.isFinite(viewEdge) && Math.abs(edge - viewEdge) <= dx * 1e-6) return edge
  if (!Number.isFinite(evaluate(edge))) return edge

  // 浮点误差可能让 edge + dir*dx 仍然落在定义域内（例如 log 在 0 附近），
  // 因此要连续向外试探若干步，直到真的越界。
  let outside = NaN
  for (let k = 1; k <= 12; k++) {
    const p = edge + dir * dx * k
    if (!Number.isFinite(evaluate(p))) {
      outside = p
      break
    }
  }
  if (!Number.isFinite(outside)) return edge

  let inside = edge
  for (let i = 0; i < 120; i++) {
    const mid = (inside + outside) / 2
    if (mid === inside || mid === outside) break
    if (Number.isFinite(evaluate(mid))) inside = mid
    else outside = mid
  }
  return inside
}

/** 端点是否属于定义域（即区间是否该写成闭的） */
function isEndpointClosed(evaluate, x, dir, dx, viewEdge) {
  if (!Number.isFinite(evaluate(x))) return false
  // 落在视窗边界上：定义域在视窗外延续，端点本身有定义 ⇒ 闭
  if (Number.isFinite(viewEdge) && Math.abs(x - viewEdge) <= dx * 1e-6) return true
  // 内部端点：逼近时 |f| 发散 ⇒ 该点不可取，端点应为开
  return !divergesAt(evaluate, x, dir, dx)
}

// ---------------------------------------------------------------- 零点与极值

/**
 * 零点与极值（较重，建议防抖后调用）。
 *
 * @param {(x:number)=>number} evaluate
 * @param {Array<{xs:number[], ys:number[], raw:number[]}>} segments
 * @param {{xmin?:number,xmax?:number,dx?:number,discontinuities?:Array}} opts
 */
export function analyzeCurve(evaluate, segments, opts = {}) {
  const first = segments[0]
  const lastSeg = segments[segments.length - 1]
  const xmin = Number.isFinite(opts.xmin) ? opts.xmin : first?.xs[0] ?? -1
  const xmax = Number.isFinite(opts.xmax) ? opts.xmax : lastSeg?.xs[lastSeg.xs.length - 1] ?? 1
  const span = Math.max(1e-12, xmax - xmin)
  const dx =
    Number.isFinite(opts.dx) && opts.dx > 0
      ? opts.dx
      : span / Math.max(1, (first?.xs.length ?? 2) - 1)

  const breaks = (opts.discontinuities ?? [])
    .filter((d) => d.type !== 'boundary' && !d.soft)
    .map((d) => d.x)
    .sort((a, b) => a - b)

  // 断点保护半径：太靠近间断点的"零点/极值"一律不报
  const guard = Math.max(dx * 1.5, span * 1e-9)
  const nearBreak = (x) => breaks.some((b) => Math.abs(b - x) <= guard)
  const crossesBreak = (a, b) => breaks.some((x) => x > a && x < b)

  const roots = []
  const extrema = []
  let yMin = Infinity
  let yMax = -Infinity
  let signChanges = 0

  const pushRoot = (x, y) => {
    if (!Number.isFinite(x)) return
    if (roots.length >= MAX_ROOTS) return
    for (const r of roots) {
      if (Math.abs(r.x - x) <= Math.max(1e-7, span * 1e-9)) return
    }
    roots.push({ x, y: Number.isFinite(y) ? y : 0 })
  }

  for (const seg of segments) {
    const xs = seg.xs
    // 一律使用原始值做数学判断；raw 缺失时退回 ys（兼容旧数据）
    const raw = seg.raw ?? seg.ys
    const n = xs.length

    for (let i = 0; i < n; i++) {
      const v = raw[i]
      if (!Number.isFinite(v)) continue
      if (v < yMin) yMin = v
      if (v > yMax) yMax = v
    }

    // 局部尺度：用来把绝对容限换算成相对容限
    const localScale = (i) => {
      let s = 1
      for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) {
        const v = Math.abs(raw[k])
        if (Number.isFinite(v)) s = Math.max(s, v)
      }
      return s
    }

    // ---- 零点 A：变号（奇重根）
    for (let i = 1; i < n; i++) {
      const y0 = raw[i - 1]
      const y1 = raw[i]
      if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue
      if (y0 * y1 > 0) continue

      let a = xs[i - 1]
      let b = xs[i]

      if (y0 === 0 || y1 === 0) {
        // 恰好命中 0：必须两侧异号才算"穿过"零点。
        // 否则会把 exp 下溢形成的 0 平台边缘当成根。
        const k = y0 === 0 ? i - 1 : i
        const before = raw[k - 1]
        const after = raw[k + 1]
        if (!Number.isFinite(before) || !Number.isFinite(after)) continue
        if (!(before * after < 0)) continue
        a = xs[k - 1]
        b = xs[k + 1]
      }

      signChanges += 1
      if (crossesBreak(a, b)) continue // 变号来自极点，不是零点

      const xr = bisect(evaluate, a, b, span)
      if (!Number.isFinite(xr)) continue
      const fr = evaluate(xr)
      if (!Number.isFinite(fr)) continue

      // 残差校验：真正的零点必须让函数值确实接近 0
      const tol = Math.max(1e-12, ROOT_RESIDUAL_REL * localScale(i))
      if (Math.abs(fr) > tol) continue
      if (nearBreak(xr)) continue

      pushRoot(xr, fr)
    }

    // ---- 零点 B：|y| 触零（偶重根，不变号）
    // 谷底不一定正好落在采样点上（例如 abs(x) 在偶数采样时零点夹在两点之间），
    // 因此用"|y| 先降后升"来判断，而不是要求某个采样点严格是局部极小。
    for (let i = 1; i < n - 2; i++) {
      const am = Math.abs(raw[i - 1])
      const a0 = Math.abs(raw[i])
      const ap = Math.abs(raw[i + 1])
      const an = Math.abs(raw[i + 2])
      if (![am, a0, ap, an].every((v) => Number.isFinite(v))) continue

      // 下降进入 [i, i+1]，再上升离开 ⇒ 中间存在谷底
      if (!(a0 < am && an > ap)) continue

      const a = xs[i - 1]
      const c = xs[i + 2]
      if (crossesBreak(a, c)) continue

      const scale = localScale(i)
      const tol = Math.max(1e-12, ROOT_RESIDUAL_REL * scale)

      // 两侧本身就是噪声级别（例如 exp 下溢成 0 的平台边缘），
      // 这种"凹陷"不是零点，是浮点噪声。
      if (Math.min(am, an) < 100 * tol) continue

      const found = minimizeAbs(evaluate, a, c)
      if (!Number.isFinite(found.y)) continue
      if (Math.abs(found.y) > tol) continue
      if (nearBreak(found.x)) continue

      // V 形校验：离开零点时 |f| 必须明显抬起来，
      // 否则说明整片区域都贴着 0，那不是孤立零点。
      const edgeMag = Math.min(Math.abs(evaluate(a)), Math.abs(evaluate(c)))
      if (!Number.isFinite(edgeMag) || edgeMag < 1e-6 * scale) continue

      pushRoot(found.x, found.y)
    }

    // ---- 零点 C：视窗端点
    // 端点若是间断点（例如 sign(x-a) 在 a 处 sign(0)=0），不能当零点报，
    // 否则"跳跃间断点"会被同时标成零点。
    if (n >= 2 && !nearBreak(xs[0])) {
      const edgeTol = Math.max(1e-12, ROOT_RESIDUAL_REL * localScale(0))
      const v0 = evaluate(xs[0])
      const v1 = raw[1]
      if (
        Number.isFinite(v0) &&
        Math.abs(v0) <= edgeTol &&
        Number.isFinite(v1) &&
        Math.abs(v1) > edgeTol
      ) {
        pushRoot(xs[0], v0)
      }
    }

    if (n >= 2 && !nearBreak(xs[n - 1])) {
      const lastTol = Math.max(1e-12, ROOT_RESIDUAL_REL * localScale(n - 1))
      const vn = evaluate(xs[n - 1])
      const vn1 = raw[n - 2]
      if (
        Number.isFinite(vn) &&
        Math.abs(vn) <= lastTol &&
        Number.isFinite(vn1) &&
        Math.abs(vn1) > lastTol
      ) {
        pushRoot(xs[n - 1], vn)
      }
    }

    // ---- 极值：中心差分判断导数变号
    if (n >= 5) {
      let prevSign = 0
      for (let i = 1; i < n - 1; i++) {
        const y0 = raw[i - 1]
        const y1 = raw[i]
        const y2 = raw[i + 1]
        if (!Number.isFinite(y0) || !Number.isFinite(y1) || !Number.isFinite(y2)) {
          prevSign = 0
          continue
        }

        const d = (y2 - y0) / (xs[i + 1] - xs[i - 1])
        const sign = d > 0 ? 1 : d < 0 ? -1 : 0

        if (sign !== 0 && prevSign !== 0 && sign !== prevSign) {
          const maximize = prevSign > 0
          const a = xs[i - 1]
          const b = xs[i + 1]
          if (!crossesBreak(a, b)) {
            const found = goldenExtremum(evaluate, a, b, maximize)
            const scale = Math.max(1, Math.abs(found.y))
            if (
              Number.isFinite(found.y) &&
              !nearBreak(found.x) &&
              // 排除"极限值"被当成极值：函数在 x* 处必须真的有定义
              Number.isFinite(evaluate(found.x)) &&
              Math.abs(found.y) <= 1e9 * scale
            ) {
              extrema.push({
                x: found.x,
                y: found.y,
                kind: maximize ? 'max' : 'min'
              })
            }
          }
        }

        if (sign !== 0) prevSign = sign
      }
    }
  }

  // 去重（相邻极值点可能被重复捕获）
  const uniqExtrema = []
  for (const e of extrema.sort((a, b) => a.x - b.x)) {
    const prev = uniqExtrema[uniqExtrema.length - 1]
    if (!prev || Math.abs(e.x - prev.x) > Math.max(1e-9, span * 1e-6)) uniqExtrema.push(e)
  }

  const sortedRoots = roots.sort((a, b) => a.x - b.x).slice(0, MAX_ROOTS)

  // 相邻零点间距小于 2dx ⇒ 采样已经分辨不出它们，结果不可靠
  let minRootGap = Infinity
  for (let i = 1; i < sortedRoots.length; i++) {
    minRootGap = Math.min(minRootGap, sortedRoots[i].x - sortedRoots[i - 1].x)
  }

  const unstable =
    (sortedRoots.length > 2 && minRootGap < 2 * dx) || signChanges >= UNSTABLE_SIGN_CHANGES

  return {
    roots: sortedRoots,
    extrema: uniqExtrema.slice(0, MAX_EXTREMA),
    yRange: Number.isFinite(yMin) ? [yMin, yMax] : [NaN, NaN],
    signChanges,
    minRootGap,
    /** 高频振荡等导致数值结果不可靠 */
    unstable
  }
}
