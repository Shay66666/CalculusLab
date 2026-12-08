/**
 * ============================================================
 * 数值分析层：采样 / 间断点识别 / 极限估计 / 零点 / 极值
 * ------------------------------------------------------------
 * 这一层完全不依赖绘图库和 UI，纯函数 + 纯数值，
 * 因此可以脱离浏览器直接单元测试。
 * ============================================================
 */

/** 默认采样密度：与画布像素宽度大致匹配即可 */
export const DEFAULT_SAMPLE_COUNT = 1201

/** 纵向裁剪余量：把超出视窗的值压到视窗外的 1.5 倍高度处 */
const CLAMP_PAD = 1.5

/** 屏幕斜率阈值：超过它才可能被判为竖直渐近线 */
const SCREEN_SLOPE_LIMIT = 80

/**
 * 对函数进行等距采样，并按“是否连续”切分成若干折线段。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{xmin:number,xmax:number,yMin:number,yMax:number,count?:number}} opts
 * @returns {{
 *   segments: Array<{xs:number[], ys:number[]}>,
 *   candidates: Array<{xa:number, xb:number, reason:string}>,
 *   dx: number,
 *   undefinedRatio: number
 * }}
 */
export function sampleCurve(evaluate, opts) {
  const { xmin, xmax, yMin, yMax } = opts
  const count = Math.max(65, opts.count ?? DEFAULT_SAMPLE_COUNT)
  const height = Math.max(1e-9, yMax - yMin)
  const width = Math.max(1e-9, xmax - xmin)
  const dx = width / (count - 1)

  const clampLo = yMin - CLAMP_PAD * height
  const clampHi = yMax + CLAMP_PAD * height

  const segments = []
  const candidates = []
  let current = null
  let undefinedCount = 0

  // 记录上一个有效样本，用于判断“是否该断开”
  let prevX = NaN
  let prevY = NaN
  let prevRaw = NaN
  let prevIndex = -1
  // 连续无效样本的起点
  let invalidRunStart = -1

  for (let i = 0; i < count; i++) {
    const x = i === count - 1 ? xmax : xmin + i * dx
    const raw = evaluate(x)
    const finite = Number.isFinite(raw)

    if (!finite) {
      undefinedCount++
      if (invalidRunStart < 0) invalidRunStart = i
      current = null
      prevX = NaN
      prevY = NaN
      prevRaw = NaN
      prevIndex = i
      continue
    }

    // 一段无效区间刚刚结束 → 若它位于两侧都有有效样本的位置，就是一个可疑间断点
    if (invalidRunStart >= 0) {
      const leftOk = invalidRunStart > 0
      const rightOk = i < count
      if (leftOk && rightOk) {
        candidates.push({
          xa: xmin + (invalidRunStart - 1) * dx,
          xb: x,
          reason: 'gap'
        })
      }
      invalidRunStart = -1
    }

    const y = raw > clampHi ? clampHi : raw < clampLo ? clampLo : raw

    if (current && Number.isFinite(prevY)) {
      const dy = y - prevY
      const screenSlope = (Math.abs(dy) / height) / (dx / width)
      const jump = Math.abs(dy) > 0.9 * height

      if (jump && screenSlope > SCREEN_SLOPE_LIMIT) {
        // 相邻两点之间出现“悬崖”，在此断开并记为候选间断点
        candidates.push({ xa: prevX, xb: x, reason: 'jump' })
        current = null
      }
    }

    if (!current) {
      current = { xs: [x], ys: [y] }
      segments.push(current)
    } else {
      current.xs.push(x)
      current.ys.push(y)
    }

    // 局部 |y| 极大值（用于捕获 1/x² 这类两侧同号的无穷间断点）
    if (current.xs.length >= 3) {
      const n = current.xs.length
      const a = current.ys[n - 3]
      const b = current.ys[n - 2]
      const c = current.ys[n - 1]
      if (Math.abs(b) >= Math.abs(a) && Math.abs(b) >= Math.abs(c) && Math.abs(b) > 20 * height) {
        candidates.push({
          xa: current.xs[n - 3],
          xb: current.xs[n - 1],
          reason: 'peak'
        })
      }
    }

    prevX = x
    prevY = y
    prevRaw = raw
    prevIndex = i
  }

  return {
    segments: segments.filter((s) => s.xs.length >= 2),
    candidates: dedupeCandidates(candidates, dx),
    dx,
    undefinedRatio: undefinedCount / count
  }
}

const midOf = (c) => (Number.isFinite(c.x0) ? c.x0 : (c.xa + c.xb) / 2)

/** 合并彼此过于接近的候选点（同一处优先保留有精确根的候选） */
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
  return out.slice(0, 12)
}

/**
 * 在 [xa, xb] 内定位“最像奇点”的位置：使 |f| 最大。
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

/**
 * 单侧极限估计（从 x0 出发，沿 dir 方向逼近）。
 *
 * 注意：当 x0 只是“近似”奇点时，直接逼近会收敛到 f(x0) 而不是真正的极限，
 * 因此实际判定间断点类型时使用的是下面的 probeSide（从有效样本向外取样）。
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
 * 对多项式与解析函数精度足够，用于“极限”的数值近似。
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
 * 从“已知有效的一侧样本”向奇点外侧取样，判断该侧是否发散。
 *
 * 之所以不直接逼近奇点：采样得到的奇点位置有 ~dx 的误差，
 * 直接逼近会收敛到 f(x0) 而误判为有限极限。
 *
 * @param {(x:number)=>number} evaluate
 * @param {number} edge 该侧最靠近奇点的有效样本位置
 * @param {1|-1} dir 远离奇点的方向
 * @param {number} h 步长
 * @param {number} target 奇点位置（用于外推）
 * @param {number} height 视窗高度（用于判断“数值是否已经爆掉”）
 */
function probeSide(evaluate, edge, dir, h, target, height) {
  const xs = [edge, edge + dir * h, edge + dir * 2 * h]
  const vs = xs.map((x) => evaluate(x))
  const finite = vs.every((v) => Number.isFinite(v))
  const v0 = vs[0]

  if (!Number.isFinite(v0)) {
    return { kind: 'undefined', value: NaN, sign: 0, ratio: 1 }
  }

  // 越靠近奇点数值越大 ⇒ 发散
  const ratio = finite && Math.abs(vs[2]) > 1e-12 ? Math.abs(v0) / Math.abs(vs[2]) : 1
  const diverging =
    Math.abs(v0) > 2 * height && (ratio > 2.2 || Math.abs(v0) > 40 * height)

  if (diverging) {
    return { kind: 'infinite', value: v0, sign: Math.sign(v0) || 1, ratio }
  }

  if (!finite) {
    return { kind: 'finite', value: v0, sign: Math.sign(v0) || 0, ratio }
  }

  const limit = lagrangeExtrapolate(xs, vs, target)
  if (!Number.isFinite(limit)) {
    return { kind: 'finite', value: v0, sign: Math.sign(v0) || 0, ratio }
  }
  return { kind: 'finite', value: limit, sign: Math.sign(limit) || 0, ratio }
}

/**
 * 判定间断点类型。
 *
 * @param {(x:number)=>number} evaluate
 * @param {{xa:number, xb:number}} cand 候选区间：左右两侧最靠近奇点的有效样本
 * @param {number} height 视窗高度
 * @param {number} dx 采样步长
 */
export function classifyDiscontinuity(evaluate, cand, height, dx) {
  const { xa, xb } = cand
  // 分母求根得到的是精确奇点，优先使用；采样候选只能用区间中点近似
  const x0 = Number.isFinite(cand.x0) ? cand.x0 : (xa + xb) / 2
  const h = Math.max(xb - xa, dx * 0.5, Math.abs(x0) * 1e-9 + 1e-9)

  const left = probeSide(evaluate, xa, -1, h, x0, height)
  const right = probeSide(evaluate, xb, 1, h, x0, height)
  // 分母零点处函数必然无定义（除以 0），即使数值上算出了 ±1e-12 附近的有限值，
  // 也不能据此认为该点连续。
  const byDenominator = cand.reason === 'denominator'
  const atPoint = byDenominator ? NaN : evaluate(x0)
  const defined = !byDenominator && Number.isFinite(atPoint)

  let type = 'other'
  let label = '间断点'

  if (left.kind === 'infinite' || right.kind === 'infinite') {
    type = 'infinite'
    label = '无穷间断点'
  } else if (left.kind === 'undefined' && right.kind === 'undefined') {
    type = 'oscillatory'
    label = '振荡间断点'
  } else if (left.kind === 'finite' && right.kind === 'finite') {
    const diff = Math.abs(left.value - right.value)
    const tol = 1e-3 * Math.max(1, Math.abs(left.value), Math.abs(right.value))
    if (diff <= tol) {
      type = 'removable'
      label = defined ? '可去间断点（函数值已补上）' : '可去间断点'
    } else {
      type = 'jump'
      label = '跳跃间断点'
    }
  } else {
    type = 'oscillatory'
    label = '振荡间断点'
  }

  return {
    x: x0,
    type,
    label,
    left,
    right,
    defined,
    value: defined ? atPoint : NaN
  }
}

/**
 * 由分母的零点给出候选间断点。
 *
 * 采样很难恰好落在单点奇点上（例如 sin(x)/x 的 x=0），
 * 但「分母为零」是解析上的硬条件，可以独立求根补上。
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
    let prevX = xmin
    let prevY = den(xmin)

    for (let i = 1; i < count; i++) {
      const x = xmin + i * dx
      const y = den(x)

      if (Number.isFinite(prevY) && Number.isFinite(y)) {
        if (prevY === 0) {
          out.push({ xa: prevX - half, xb: prevX + half, x0: prevX, reason: 'denominator' })
        } else if (prevY * y < 0) {
          const r = bisect(den, prevX, x, span)
          if (Number.isFinite(r)) {
            out.push({ xa: r - half, xb: r + half, x0: r, reason: 'denominator' })
          }
        }
      }

      prevX = x
      prevY = y
    }
  }

  return out
}

/**
 * 构建曲线：采样 + 切分 + 间断点识别。
 * 这是每次参数变化都要跑的主流程，尽量保持轻量。
 */
export function buildCurve(evaluate, opts) {
  const sample = sampleCurve(evaluate, opts)
  const height = Math.max(1e-9, opts.yMax - opts.yMin)
  const dx = sample.dx

  const candidates = [...sample.candidates]
  if (opts.denominators?.length) {
    candidates.push(...denominatorCandidates(opts.denominators, opts))
  }

  const discontinuities = []
  for (const cand of dedupeCandidates(candidates, dx)) {
    const info = classifyDiscontinuity(evaluate, cand, height, dx)

    // 一侧完全取不到值 ⇒ 这里是定义域的边界，不是间断点
    if (info.left.kind === 'undefined' || info.right.kind === 'undefined') continue

    // 两侧极限都存在且相等，且函数在该点有定义 ⇒ 其实连续，丢弃这个候选
    const continuous =
      info.left.kind === 'finite' &&
      info.right.kind === 'finite' &&
      Math.abs(info.left.value - info.right.value) <=
        1e-3 * Math.max(1, Math.abs(info.left.value), Math.abs(info.right.value))

    if (continuous && info.defined) {
      const ref = (info.left.value + info.right.value) / 2
      const tol = 1e-3 * Math.max(1, Math.abs(ref))
      // 函数值恰好等于极限 ⇒ 确实连续；否则是「被改值」的可去间断点
      if (Math.abs(info.value - ref) <= tol) continue
    }

    discontinuities.push(info)
  }

  return {
    segments: sample.segments,
    discontinuities: dedupeDiscontinuities(discontinuities, dx),
    domain: buildDomain(sample.segments, discontinuities, dx),
    dx,
    undefinedRatio: sample.undefinedRatio
  }
}

function dedupeDiscontinuities(list, dx) {
  if (!list.length) return []
  const sorted = [...list].sort((a, b) => a.x - b.x)
  const out = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i].x - out[out.length - 1].x) > 3 * dx) out.push(sorted[i])
  }
  return out
}

/**
 * 由折线段推出定义域区间，并把端点吸附到间断点上，
 * 这样 1/x 会显示成 (-∞,0)∪(0,+∞) 而不是两段毛边。
 */
export function buildDomain(segments, discontinuities, dx) {
  const raw = segments
    .filter((s) => s.xs.length > 1)
    .map((s) => [s.xs[0], s.xs[s.xs.length - 1]])
    .sort((a, b) => a[0] - b[0])

  const merged = []
  for (const seg of raw) {
    const last = merged[merged.length - 1]
    // 只有真正首尾相接的区间才合并。
    // 注意不能把「相邻两个采样点之间的断点」也合并掉，否则 1/x 会被误并成一整段。
    if (last && seg[0] <= last[1] + dx * 1e-3) {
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

  return merged.filter((s) => s[1] > s[0])
}

/**
 * 二分法求根（在已知变号的区间内）
 */
function bisect(evaluate, a, b, span) {
  let lo = a
  let hi = b
  let flo = evaluate(lo)
  if (!Number.isFinite(flo)) return NaN
  const tol = Math.max(1e-13, span * 1e-12)

  for (let i = 0; i < 80 && hi - lo > tol; i++) {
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
 * 黄金分割求极值点
 */
function goldenExtremum(evaluate, a, b, maximize) {
  const phi = (Math.sqrt(5) - 1) / 2
  let lo = a
  let hi = b
  let c = hi - phi * (hi - lo)
  let d = lo + phi * (hi - lo)
  let fc = evaluate(c)
  let fd = evaluate(d)

  for (let i = 0; i < 60 && hi - lo > 1e-13; i++) {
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
 * 零点与极值（较重，建议防抖后调用）
 */
export function analyzeCurve(evaluate, segments, opts = {}) {
  const span = (opts.xmax ?? 1) - (opts.xmin ?? -1)
  const roots = []
  const extrema = []
  let yMin = Infinity
  let yMax = -Infinity

  for (const seg of segments) {
    const { xs, ys } = seg

    for (let i = 0; i < ys.length; i++) {
      if (ys[i] < yMin) yMin = ys[i]
      if (ys[i] > yMax) yMax = ys[i]
    }

    // 零点
    for (let i = 1; i < xs.length; i++) {
      const y0 = ys[i - 1]
      const y1 = ys[i]
      if (y0 === 0) {
        pushRoot(roots, xs[i - 1], 0)
      } else if (y0 * y1 < 0) {
        const xr = bisect(evaluate, xs[i - 1], xs[i], span)
        if (Number.isFinite(xr)) pushRoot(roots, xr, evaluate(xr))
      }
    }

    // 极值：用中心差分判断导数变号
    if (xs.length >= 5) {
      let prevSign = 0
      for (let i = 1; i < xs.length - 1; i++) {
        const d = (ys[i + 1] - ys[i - 1]) / (xs[i + 1] - xs[i - 1])
        const sign = d > 0 ? 1 : d < 0 ? -1 : 0
        if (sign !== 0 && prevSign !== 0 && sign !== prevSign) {
          const maximize = prevSign > 0
          const found = goldenExtremum(evaluate, xs[i - 1], xs[i + 1], maximize)
          if (Number.isFinite(found.y)) {
            extrema.push({ x: found.x, y: found.y, kind: maximize ? 'max' : 'min' })
          }
        }
        if (sign !== 0) prevSign = sign
      }
    }
  }

  // 去重（相邻极值点可能被重复捕获）
  const uniqExtrema = []
  for (const e of extrema.sort((a, b) => a.x - b.x)) {
    const last = uniqExtrema[uniqExtrema.length - 1]
    if (!last || Math.abs(e.x - last.x) > span * 1e-6) uniqExtrema.push(e)
  }

  return {
    roots: roots.sort((a, b) => a.x - b.x),
    extrema: uniqExtrema,
    yRange: Number.isFinite(yMin) ? [yMin, yMax] : [NaN, NaN]
  }
}

function pushRoot(list, x, y) {
  if (!Number.isFinite(x)) return
  for (const r of list) {
    if (Math.abs(r.x - x) < 1e-7) return
  }
  list.push({ x, y: Number.isFinite(y) ? y : 0 })
}
