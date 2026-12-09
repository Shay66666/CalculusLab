/**
 * ============================================================
 * 最优化内核（一维：可行域、临界点、极值分类、候选最优解）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / DOM / JSXGraph，可被 node --test 直接加载。
 *
 * 五条铁律：
 *  1. **驻点不一定是极值。** f′(x₀) = 0 只说明切线水平（x³ 在 0）。
 *  2. **f″(x₀) = 0 不能判定「没有极值」。** 二阶导数判别法只给了
 *     「f″ > 0 ⇒ 极小」「f″ < 0 ⇒ 极大」两个充分条件，其余情形必须回退到
 *     一阶导数的符号变化（x⁴ 与 −x⁴ 在 0 处 f″ 都是 0，一个是极小一个是极大）。
 *  3. **局部最值不一定是全局最值。** 候选点里既有内点也要有端点与不可导点。
 *  4. **数值采样不是严格数学证明。** 所有临界点都只是「数值候选点」，
 *     发现不了全部临界点时必须如实说明，不能宣称找到了所有极值。
 *  5. **解析预设计算 ≠ 数值优化。** 预设给的解析最优点（如盒子 x*≈3.92375）
 *     是手推结果；独立数值优化必须用完全不同的算法（黄金分割 / 三分法 /
 *     密集采样）重新求一遍，两者互相对照，绝不把解析值抄进数值一栏。
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/* ================================================================== */
/* 一、可行域                                                          */
/* ================================================================== */

/**
 * 构造一个可行域。
 *
 * 可行域不是「一个区间」那么简单，它可能由多段组成（例如分子必须为正、
 * 或约束把区间切成两段）。这里统一用 `segments: [[lo,hi], …]` 表示，
 * 端点是否可取由 `closed` 说明。
 *
 * @param {Object} spec
 * @param {[[number,number]]} spec.segments 各段闭区间（数值上是闭的，开区间用端点排除表示）
 * @param {Array<{x:number,side:'left'|'right',note:string}>} [spec.excluded] 被排除的端点
 * @returns {Object}
 */
export function createFeasible(spec = {}) {
  const raw = Array.isArray(spec.segments) ? spec.segments : []
  const segments = raw
    .map((s) => [Number(s[0]), Number(s[1])])
    .filter(([a, b]) => isNum(a) && isNum(b) && b > a)
    .sort((p, q) => p[0] - q[0])

  const excluded = Array.isArray(spec.excluded) ? spec.excluded : []

  // 数学容差与绘图容差必须分开（v0.4.2 修正）。
  //
  // 原来的实现只有一个 1e-12 的相对容差，被同时用于「判断是否包含」和「判断是否排除」，
  // 于是开区间端点附近 1e-13 处的合法取值会被 `contains` 判成「不在可行域内」，
  // 而它明明还在可行域的开端里面。
  //
  // 现在：
  //  - `contains(x)` 用**严格的数学判据**：段内闭区间 + 端点排除（排除判定带一点
  //    浮点余量，因为「恰好等于端点」在浮点下本来就无法可靠判断）；
  //  - `tolerance` 只用于界面吸附 / 绘图取整，**不参与**任何数学判断。
  const EPS_MATH = 4 * Number.EPSILON // 约 8.9e-16，只吸收浮点表示误差
  const isExcluded = (x) =>
    excluded.some((e) => {
      if (!isNum(e.x)) return false
      const scaleX = Math.max(1, Math.abs(e.x))
      return Math.abs(x - e.x) <= EPS_MATH * scaleX
    })

  return {
    segments,
    excluded,
    empty: segments.length === 0,
    /** 总长度（用于判断退化） */
    get measure() {
      return segments.reduce((acc, [a, b]) => acc + (b - a), 0)
    },
    /** 数学意义上的可行域判定：段内闭区间减去被排除的端点 */
    contains(x) {
      if (!isNum(x)) return false
      const inSeg = segments.some(([a, b]) => {
        const lax = EPS_MATH * Math.max(1, Math.abs(a), Math.abs(b))
        return x >= a - lax && x <= b + lax
      })
      return inSeg && !isExcluded(x)
    },
    /**
     * 是否**严格在**可行域内部（离端点有肉眼可见的距离）。
     * 只用于界面（是否显示「当前点不在可行域内」这类提示），不用于数学判定。
     */
    isInterior(x, margin = 1e-9) {
      if (!isNum(x)) return false
      return segments.some(([a, b]) => x > a + margin && x < b - margin)
    },
    /**
     * 与端点 / 边界的距离（正数表示距离最近边界多远）。
     * 供绘图层判断「要不要把这点贴到边界上画」，同样不参与数学判定。
     */
    distanceToBoundary(x) {
      if (!isNum(x)) return Infinity
      let best = Infinity
      for (const [a, b] of segments) {
        if (x >= a && x <= b) best = Math.min(best, x - a, b - x)
        else best = Math.min(best, Math.abs(x - a), Math.abs(x - b))
      }
      return best
    },
    /** 全部端点（含段首段尾），作为「边界候选点」 */
    endpoints() {
      const out = []
      for (const [a, b] of segments) {
        if (!isExcluded(a)) out.push({ x: a, kind: 'endpoint', segmentStart: true })
        if (!isExcluded(b)) out.push({ x: b, kind: 'endpoint', segmentStart: false })
      }
      return out
    },
    clamp(x) {
      if (!segments.length) return null
      let best = null
      let bestD = Infinity
      for (const [a, b] of segments) {
        const c = Math.min(b, Math.max(a, Number(x)))
        const d = Math.abs(c - Number(x))
        if (d < bestD) {
          bestD = d
          best = c
        }
      }
      return best
    },
    /** 返回 x 所在的那一段 [lo,hi]（数学容差） */
    segmentAt(x) {
      for (const seg of segments) {
        const lax = EPS_MATH * Math.max(1, Math.abs(seg[0]), Math.abs(seg[1]))
        if (x >= seg[0] - lax && x <= seg[1] + lax) return seg
      }
      return null
    }
  }
}

/* ================================================================== */
/* 二、导数（数值）                                                    */
/* ================================================================== */

/**
 * 一阶数值导数（中心差分 + Richardson，带跨尺度一致性校验）。
 *
 * 与 kinematics 里的实现刻意保持独立（最优化只关心一维实函数），
 * 但遵循同一套规则：步长非法 → 返回无效；不同尺度对不上 → 如实标注。
 */
export function numericDerivative(f, x, opts = {}) {
  const invalid = (note) => ({ ok: false, value: null, h: null, note })
  if (typeof f !== 'function' || !isNum(x)) return invalid('参数无效')

  const scale = Math.max(1, Math.abs(x))
  const usable = (h) => isNum(h) && h !== 0 && x + h !== x && x - h !== x

  if (opts.h !== undefined && opts.h !== null) {
    const h = Math.abs(Number(opts.h))
    if (!Number.isFinite(h) || h === 0) return invalid('步长必须是非零有限数')
    if (!usable(h)) return invalid('步长小于该点的浮点分辨率')
    const fp = f(x + h)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(fm)) return invalid('函数在邻域内取值不可用')
    const q = (fp - fm) / (2 * h)
    // 两个有限数相减再除以极小的 h 可以溢出成 ±Infinity。
    // 这种时候「算出来一个数」是假象：必须报无效，绝不能 ok:true。
    if (!isNum(q)) {
      return invalid('差商结果不是有限数（分子相减后除以过小的步长溢出），该点没有可用的数值导数')
    }
    return { ok: true, value: q, h, note: '', method: '固定步长中心差分' }
  }

  const ladder = [1e-4, 1e-5, 1e-6, 1e-7].map((k) => k * scale).filter(usable)
  if (!ladder.length) return invalid('该点附近找不到可用的差分步长')

  const central = (h) => {
    const fp = f(x + h)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(fm)) return null
    const q = (fp - fm) / (2 * h)
    return isNum(q) ? q : null
  }

  let fallback = null
  let fbH = null
  for (const h of ladder) {
    const q1 = central(h)
    const q2 = central(h / 2)
    if (q1 === null || q2 === null) continue
    const rich = (4 * q2 - q1) / 3
    if (!isNum(rich)) continue
    if (fallback === null) {
      fallback = rich
      fbH = h
    }
    const spread = Math.abs(q2 - q1)
    if (spread <= 0.05 * Math.max(Math.abs(rich), Number.MIN_VALUE)) {
      return { ok: true, value: rich, h, note: '', method: '中心差分 + Richardson' }
    }
  }
  if (fallback === null) return invalid('函数在邻域内取值不可用')
  return {
    ok: true,
    value: fallback,
    h: fbH,
    note: '不同步长给出的导数不一致，只作参考。',
    method: '中心差分 + Richardson（未收敛）'
  }
}

/** 二阶数值导数（中心二阶差分），用于极值分类的辅助证据 */
export function numericSecondDerivative(f, x, opts = {}) {
  const invalid = (note) => ({ ok: false, value: null, h: null, note })
  if (typeof f !== 'function' || !isNum(x)) return invalid('参数无效')
  const scale = Math.max(1, Math.abs(x))
  const hIn = opts.h !== undefined && opts.h !== null ? Math.abs(Number(opts.h)) : null

  const d2 = (h) => {
    if (!Number.isFinite(h) || h === 0 || x + h === x || x - h === x) return null
    const fp = f(x + h)
    const f0 = f(x)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(f0) || !isNum(fm)) return null
    const v = (fp - 2 * f0 + fm) / (h * h)
    return isNum(v) ? v : null
  }

  if (hIn !== null) {
    const v = d2(hIn * scale)
    if (v === null) return invalid('步长无效（为零、非有限、被浮点分辨率吃掉，或邻域取值不可用）')
    return { ok: true, value: v, h: hIn * scale, note: '二阶差分的数值估计，只作分类参考' }
  }

  // 自动选步长：取几档、用**对数尺度上的中位数**压低噪声。
  //
  // x⁴ 在 0 处真值为 0，但单档二阶差分给出的可能是 2e-6 量级的纯噪声。
  // 噪声的正负是随机的，所以「取绝对值的中位数再还原符号」比「直接取中位数」
  // 稳定得多：真值为 0 时各档都接近 0（绝对值很小），真值非 0 时各档同号。
  const raw = [1e-2, 3e-3, 1e-3, 3e-4].map((k) => k * scale).map(d2).filter((v) => v !== null)
  if (!raw.length) return invalid('函数在邻域内取值不可用')
  const abs = raw.map((v) => Math.abs(v)).sort((a, b) => a - b)
  const medAbs = abs[Math.floor(abs.length / 2)]
  const positives = raw.filter((v) => v > 0).length
  const negatives = raw.filter((v) => v < 0).length
  // Richardson 外推消掉主截断项：二阶中心差分的误差是 C·h² + O(h⁴)。
  // 用 h 与 h/2 两组差分做 (4·b − a)/3，就把 O(h²) 那一项消掉了。
  // 不做这一步的话，像 x⁴ 在 0 处（真值 f″ = 0）会稳定读出 2h² 的假值，
  // 而且这个假值随 h 变化 —— 看上去「可复现」，实际是截断误差。
  const h1 = 1e-2 * scale
  const a1 = d2(h1)
  const a2 = d2(h1 / 2)
  const ext = a1 !== null && a2 !== null ? (4 * a2 - a1) / 3 : null
  const sign = positives > negatives ? 1 : negatives > positives ? -1 : 0
  // 外推值可用就用它；否则退回「中位数 + 符号投票」，并如实标注精度受限
  const value = ext !== null ? ext : sign * medAbs
  return {
    ok: true,
    value,
    h: h1,
    note:
      ext !== null
        ? '二阶中心差分 + Richardson 外推（已消去 O(h²) 主截断项），仍只作分类参考。'
        : '多档步长取中位数的二阶差分，含 O(h²) 截断误差，只作分类参考。'
  }
}

/* ================================================================== */
/* 三、临界点搜索                                                      */
/* ================================================================== */

/** 在 [a,b] 上细分采样，找出 f′ 的变号区间 */
function scanDerivativeZeros(f, a, b, n) {
  const out = []
  const dx = (b - a) / n
  let prevX = a
  let prevD = numericDerivative(f, a)
  let prevV = prevD.ok ? prevD.value : null
  const raw = [{ x: a, d: prevV, fv: f(a) }]

  for (let i = 1; i <= n; i += 1) {
    const x = i === n ? b : a + i * dx
    const d = numericDerivative(f, x)
    const dv = d.ok ? d.value : null
    const fv = f(x)
    raw.push({ x, d: dv, fv: isNum(fv) ? fv : null })
    // 用显式符号判断，而不是 prevV * dv < 0：
    // 采样点恰好落在零点上时乘积是 −0，会漏掉这个变号（x² 在 0 处就是如此）。
    if (isNum(prevV) && isNum(dv)) {
      const sl = Math.sign(prevV)
      const sr = Math.sign(dv)
      if (sl !== 0 && sr !== 0 && sl !== sr) out.push({ lo: prevX, hi: x })
      else if (sl === 0) out.push({ exact: prevX })
      else if (sr === 0) out.push({ exact: x })
    }
    prevX = x
    prevV = dv
  }
  return { roots: out, samples: raw }
}

/**
 * 在 [a,b] 上找 f 的临界点（f′ = 0 或 f′ 不存在）。
 *
 * 返回的每个点都带 `kind`：
 *  - `stationary`   f′ 存在且为 0（驻点）；
 *  - `singular`     f 在该点不可导（|f′| 在两侧爆炸或函数值不连续），
 *                   典型例子是 |x| 在 0、∛x 在 0。
 *
 * **所有点都只是数值候选点**：有限采样可能漏掉极窄的振荡或相切型零点
 * （f′ 触碰 0 但不变号）。返回结果带 `reliable` 与 `note` 说明这一点。
 *
 * @param {(x:number)=>number} f
 * @param {number} a
 * @param {number} b
 * @param {Object} [opts]
 * @param {number} [opts.count] 采样点数
 * @param {number} [opts.scale] 函数量级（用于相对判零）
 */
export function findCriticalPoints(f, a, b, opts = {}) {
  const n = Math.max(64, Number(opts.count ?? 600))
  const empty = { points: [], reliable: false, note: '', sampled: 0 }
  if (typeof f !== 'function' || !isNum(a) || !isNum(b) || b <= a) {
    return { ...empty, note: '区间无效。' }
  }

  const span = b - a
  const hSmooth = span * 1e-3 // 用于尖角判定的基准步长

  /**
   * 尖角判定：把探测步长放大 4 倍，看「左右单侧差商之差」是否跟着放大。
   *  - 光滑：差 ∝ h，放大 4 倍；
   *  - 尖角：差是固定跳跃，几乎不变。
   * 步长取区间长度的 1e-3 量级：更小会被舍入噪声主导，更大则会跨过弯曲尺度。
   */
  const isCorner = (x) => {
    const gaps = []
    for (const k of [1, 2, 4]) {
      const h = hSmooth * k
      if (x + h === x || x - h === x) return { corner: false, samples: [] }
      const f0 = f(x)
      const fl = f(x - h)
      const fr = f(x + h)
      if (!isNum(f0) || !isNum(fl) || !isNum(fr)) return { corner: false, samples: [] }
      const lq = (f0 - fl) / h
      const rq = (fr - f0) / h
      if (!isNum(lq) || !isNum(rq)) return { corner: false, samples: [] }
      gaps.push({ h, lq, rq, gap: Math.abs(lq - rq) })
    }
    if (!(gaps[0].gap > 0)) return { corner: false, samples: gaps }
    const growth = gaps[2].gap / gaps[0].gap
    return { corner: growth < 1.8, growth, samples: gaps }
  }

  // ---- 第一步：粗扫描，拿到导数量级与所有变号区间 ----
  const { roots, samples } = scanDerivativeZeros(f, a, b, n)
  // 导数的量级尺度：取**中位数**而不是最大值。
  // 像 S(r) = 2πr² + 2V/r 这种在端点附近导数发散的函数，最大值可达 1e8 量级，
  // 用它当尺度会让 dTol 大到把正常的驻点判据全部冲掉。
  const mags = samples.map((s) => (isNum(s.d) ? Math.abs(s.d) : null)).filter((v) => v !== null)
  mags.sort((p, q) => p - q)
  const dMax = mags.length ? mags[mags.length - 1] : 0
  const dMedian = mags.length ? mags[Math.floor(mags.length / 2)] : 0
  const dTol = dMedian > 0 ? 1e-7 * dMedian : dMax > 0 ? 1e-7 * dMax : 1e-12

  const points = []
  const push = (x, kind, extra = {}) => {
    if (!isNum(x)) return
    const dup = points.find((p) => Math.abs(p.x - x) <= span * 1e-6)
    const fv = f(x)
    const d = numericDerivative(f, x)
    const item = {
      x,
      y: isNum(fv) ? fv : null,
      derivative: d.ok ? d.value : null,
      kind,
      ...extra
    }
    if (dup) {
      // 「不可导」是更强的结论，可以覆盖基于中心差商的「驻点」判断
      if (kind === 'singular' && dup.kind !== 'singular') Object.assign(dup, item)
      return
    }
    points.push(item)
  }

  // ---- 第二步：细化每个变号区间，并判定是驻点还是尖角 ----
  for (const root of roots) {
    if (isNum(root.exact)) {
      // 采样点恰好落在零点上：直接判定
      push(root.exact, isCorner(root.exact).corner ? 'singular' : 'stationary')
      continue
    }
    let lo = root.lo
    let hi = root.hi
    // 直接重新求值，不靠浮点相等去找采样点（s.x === lo0 会因为构造方式不同而失败）
    const dLo = numericDerivative(f, lo)
    if (!dLo.ok) continue
    let flo = dLo.value
    for (let k = 0; k < 80; k += 1) {
      const mid = (lo + hi) / 2
      const d = numericDerivative(f, mid)
      if (!d.ok) break
      const fm = d.value
      if (fm === 0) {
        lo = mid
        hi = mid
        break
      }
      if (flo * fm < 0) {
        hi = mid
      } else {
        lo = mid
        flo = fm
      }
      if (hi - lo <= 1e-14 * Math.max(1, Math.abs(mid))) break
    }
    const xr = (lo + hi) / 2
    // |x| 这类偶函数在尖角处中心差商恒为 0 且左右变号，会被当成驻点，
    // 所以这里必须做一次尖角检查。
    push(xr, isCorner(xr).corner ? 'singular' : 'stationary')
  }

  // ---- 第三步：相切型驻点（f′ 触到 0 但不变号） ----
  // 只在「该点导数已接近 0」且「左右两侧也都是小量」时才算 ——
  // 否则那只是采样网格在真实零点附近的抖动，第 ② 步已经精确找到了它。
  for (let i = 1; i < samples.length - 1; i += 1) {
    const c = samples[i]
    if (!isNum(c.d)) continue
    const l = samples[i - 1].d
    const r = samples[i + 1].d
    if (!isNum(l) || !isNum(r)) continue
    const ac = Math.abs(c.d)
    if (ac > dTol) continue
    if (!(ac <= Math.abs(l) && ac <= Math.abs(r))) continue
    if (Math.max(Math.abs(l), Math.abs(r)) > 50 * dTol) continue
    push(c.x, isCorner(c.x).corner ? 'singular' : 'stationary', { tangent: true })
  }

  // ---- 第四步：导数取不到的相邻区间（明显的不可导迹象） ----
  for (let i = 1; i < samples.length; i += 1) {
    if (samples[i - 1].d === null || samples[i].d === null) {
      push((samples[i - 1].x + samples[i].x) / 2, 'singular')
    }
  }

  // ---- 第五步：预设显式给出的不可导点（比数值猜可靠得多） ----
  for (const kv of Array.isArray(opts.known) ? opts.known : []) {
    const kvx = typeof kv === 'number' ? kv : kv?.x
    if (isNum(kvx) && kvx >= a - 1e-12 && kvx <= b + 1e-12) push(kvx, 'singular')
  }

  points.sort((p, q) => p.x - q.x)

  // 去重：上面四步可能重复报同一处，容差取区间长度的 1e-6
  const dedup = []
  for (const pt of points) {
    const hit = dedup.find((d) => Math.abs(d.x - pt.x) <= span * 1e-6)
    if (!hit) {
      dedup.push(pt)
      continue
    }
    if (pt.kind === 'singular' && hit.kind !== 'singular') Object.assign(hit, pt)
  }

  // 可靠性：采样步长必须显著小于「相邻临界点的最小间距」，
  // 否则两临界点可能整个落在同一个采样格子里，谁也没被发现。
  // 这里用「实际找到的最小间距」与「采样步长」直接比较；密度不够就如实说可能漏。
  const denseStep = span / n
  let minSpacing = Infinity
  for (let i = 1; i < dedup.length; i += 1) {
    minSpacing = Math.min(minSpacing, dedup[i].x - dedup[i - 1].x)
  }
  // 另外看导数在采样点上的符号变化次数：变化越频繁，说明采样越接近「每格一次」的极限
  let signChanges = 0
  for (let i = 1; i < samples.length; i += 1) {
    const a1 = samples[i - 1].d
    const b1 = samples[i].d
    if (isNum(a1) && isNum(b1) && Math.sign(a1) !== 0 && Math.sign(b1) !== 0 && Math.sign(a1) !== Math.sign(b1)) {
      signChanges += 1
    }
  }
  const densityRatio = signChanges / n
  const reliable =
    dedup.length <= 1 ? densityRatio < 0.02 : minSpacing > 4 * denseStep && densityRatio < 0.02
  const note = reliable
    ? `在 ${n} 个采样点上扫描，未发现覆盖不足的迹象。但这些仍是**数值候选点**，不构成严格证明。`
    : '采样点之间的间隔较大，可能漏掉极窄的临界点。下面的点只是数值候选，不能宣称「已经找到全部极值」；' +
      '无论可靠与否，数值采样都不构成严格证明。'

  return {
    points: dedup,
    reliable,
    note,
    sampled: samples.length,
    derivativeScale: dMax,
    derivativeMedian: dMedian,
    tolerance: dTol,
    denseStep
  }
}


/* ================================================================== */
/* 四、极值分类                                                        */
/* ================================================================== */

/**
 * 判断 f 在 x 处是否可导。
 *
 * 判据是「同一点上的左右单侧差商是否一致」，并且要看这个差值**随步长如何变化**：
 *  - 光滑：差值 ∝ h，步长缩小则差值跟着缩小；
 *  - 尖角：差值是一个固定的跳跃（`|x|` 在 0 处左 −1、右 +1，差恒为 2）。
 *
 * 单独用「差值大小」判断会误伤：光滑函数在驻点附近左右差商本来就差 O(h·f″)，
 * 差值绝对量可以很大，但缩小步长就会跟着变小。
 *
 * @returns {boolean} true 表示可导
 */
export function isDifferentiableAt(f, x, hBase, dl, dr) {
  if (!isNum(x)) return false
  const f0 = f(x)
  if (!isNum(f0)) return false

  const base = hBase > 0 ? hBase : Math.max(1, Math.abs(x)) * 1e-5
  const gaps = []
  const quots = []
  for (const k of [1, 2, 4]) {
    const h = base * k
    if (!isNum(h) || x + h === x || x - h === x) return false
    const fl = f(x - h)
    const fr = f(x + h)
    if (!isNum(fl) || !isNum(fr)) return false
    const lq = (f0 - fl) / h
    const rq = (fr - f0) / h
    if (!isNum(lq) || !isNum(rq)) return false
    gaps.push({ h, gap: Math.abs(lq - rq) })
    quots.push(Math.max(Math.abs(lq), Math.abs(rq)))
  }
  // ---- 判据 0（最先看）：差商本身是否**随步长缩小而无界增长** ----
  //
  // 垂直切线（∛x 在 0、√x 在 0）就是这种情形：差商 ∝ h^(-2/3) 或 h^(-1/2)，
  // 步长越细差商越大。而 ∛x 是奇函数，左右差商**恒等**，gap 一直是 0 ——
  // 如果先看 gap 就会误判成「最光滑」。所以这条必须先判。
  //
  // h 缩小 4 倍（k 从 4 到 1）：可导时差商趋于有限值，比值 → 1；
  // 垂直切线时差商按 h^(-p) 增长，比值 = 4^p > 1。
  const quotientGrowth = quots[2] > 0 ? quots[0] / quots[2] : Infinity
  if (quotientGrowth > 1.6) return false

  if (!(gaps[0].gap > 0)) {
    // 左右差商完全相等，且差商不随步长增长 —— 这是最光滑的情形
    return true
  }
  const growth = gaps[2].gap / gaps[0].gap

  // 判据 1：光滑时 gap ∝ h，h 放大 4 倍则 gap 也放大约 4 倍；尖角比值 ≈ 1。
  // 用 1.8 作为分界（与 findCriticalPoints 里的尖角判定保持一致）。
  if (growth >= 1.8) return true

  // 另一条独立证据：可导时左右差商各自都应收敛到同一个值。
  // 若 midpoint 处的中心差商与左右差商都对不上，更可能是不可导。
  if (isNum(dl) && isNum(dr)) {
    const spread = Math.abs(dl - dr)
    const mag = Math.max(Math.abs(dl), Math.abs(dr), Number.MIN_VALUE)
    // 差值没有随步长缩小 ⇒ 是跳跃，不是曲率
    if (spread > 0.05 * mag && gaps[2].gap / Math.max(gaps[0].gap, Number.MIN_VALUE) < 1.8) {
      return false
    }
  }
  return false
}

/**
 * 判断临界点 x₀ 的类型。
 *
 * **必须同时用两个判据，且第二个判据不能省：**
 *  1. 一阶判据（主判据）：f′ 在 x₀ 左右是否变号。
 *     − → + 为极小，+ → − 为极大，不变号为「不是极值」。
 *  2. 二阶判据（辅助）：f″(x₀) 的符号。f″ > 0 极小、f″ < 0 极大；
 *     **f″ = 0 时二阶判据失效**，必须说「无法据此判定」，而不是「没有极值」。
 *
 * 不可导点（如 |x| 在 0）用左右函数值的单调性判断：两侧都在升高 ⇒ 极小。
 *
 * @returns {{kind:string, label:string, firstOrder:string, secondOrder:string, note:string}}
 *   kind ∈ min | max | neither | undecided | unknown
 */
export function classifyCriticalPoint(f, x, opts = {}) {
  const scale = Math.max(1, Math.abs(x))
  const h = Math.max(Number(opts.h ?? 1e-5) * scale, (opts.span ?? 1) * 1e-7)

  const dAt = (p) => numericDerivative(f, p)
  const vAt = (p) => {
    const v = f(p)
    return isNum(v) ? v : null
  }

  // ---- 前置检查 1：该点本身必须在定义域内 ----
  //
  // 这是最容易漏的一步。x² 在 x = 0 处若没有定义（例如 f = x², x ≠ 0），
  // 它的左右邻域函数值都大于「0」这个虚无值，一阶导数也看起来由负变正，
  // 于是会被顺理成章地判成「极小值」—— 但函数在那里根本没有值。
  const here = vAt(x)
  if (here === null) {
    return {
      kind: 'undefined',
      label: '不在定义域内',
      firstOrder: 'not-in-domain',
      secondOrder: 'not-applicable',
      secondDerivative: null,
      derivative: null,
      leftDerivative: null,
      rightDerivative: null,
      differentiable: false,
      note: `函数在 ${x} 处没有定义，谈不上极值 —— 极值点的定义要求该点本身取得到函数值。`
    }
  }

  // ---- 前置检查 2：该点是否可导 ----
  //
  // 不可导点上「导数是多少」这个问题本身没有答案。中心差商在尖角处可能给出
  // 0（|x| 在 0）、在垂直切线处可能给出一个巨大的数，这些都是**伪值**。
  // 一旦判定不可导，就一律不展示任何导数值，也完全不用二阶判据。
  const left1 = dAt(x - h)
  const right1 = dAt(x + h)
  const mid = dAt(x)

  const dl = left1.ok ? left1.value : null
  const dr = right1.ok ? right1.value : null
  const dm = mid.ok ? mid.value : null

  const differentiable = isDifferentiableAt(f, x, h, dl, dr)

  // 二阶导数（只作辅助证据，绝不作唯一依据；不可导时直接不计算）
  const sd = differentiable ? numericSecondDerivative(f, x) : null
  const d2 = sd && sd.ok ? sd.value : null

  // ---- 一阶判据 ----
  let firstOrder = 'none'
  let kind = 'unknown'
  if (!differentiable) {
    // 不可导点上「一阶导数变号」这个判据不成立（导数不存在，谈什么变号）。
    // 直接跳到下面的「函数值直接比较」分支。
    firstOrder = 'nondifferentiable'
  } else if (isNum(dl) && isNum(dr)) {
    const dScale = Math.max(Math.abs(dl), Math.abs(dr), Number.MIN_VALUE)
    const leftNeg = dl < -1e-6 * dScale
    const leftPos = dl > 1e-6 * dScale
    const rightNeg = dr < -1e-6 * dScale
    const rightPos = dr > 1e-6 * dScale
    if (leftNeg && rightPos) {
      firstOrder = 'decreasing-then-increasing'
      kind = 'min'
    } else if (leftPos && rightNeg) {
      firstOrder = 'increasing-then-decreasing'
      kind = 'max'
    } else if ((leftNeg && rightNeg) || (leftPos && rightPos)) {
      firstOrder = 'same-sign'
      kind = 'neither'
    } else {
      firstOrder = 'flat'
      kind = 'undecided'
    }
  }

  // 一阶判据看不出（导数都接近 0）或该点不可导时，回退到函数值的直接比较。
  // 这是「极值的定义」本身：邻域内函数值最大 / 最小，与可不可导无关。
  if (kind === 'undecided' || kind === 'unknown' || !differentiable) {
    const l1 = vAt(x - h)
    const l2 = vAt(x - 2 * h)
    const r1 = vAt(x + h)
    const r2 = vAt(x + 2 * h)
    if (isNum(l1) && isNum(l2) && isNum(r1) && isNum(r2)) {
      const y0 = vAt(x)
      if (isNum(y0) && l1 > y0 && l2 > l1 && r1 > y0 && r2 > r1) {
        kind = 'min'
        firstOrder = 'value-lower-than-both-sides'
      } else if (isNum(y0) && l1 < y0 && l2 < l1 && r1 < y0 && r2 < r1) {
        kind = 'max'
        firstOrder = 'value-higher-than-both-sides'
      }
    }
  }

  // 不可导点：用**函数值在邻域内是否都比该点大 / 小**来判断。
  // 判据是极值的定义本身，不看导数 —— 因为那里根本没有导数。
  if (kind === 'unknown' && !differentiable) {
    const y0 = vAt(x)
    const probes = [1, 2, 4].map((k) => ({
      l: vAt(x - h * k),
      r: vAt(x + h * k)
    }))
    const usable = probes.every((p) => isNum(p.l) && isNum(p.r))
    if (isNum(y0) && usable) {
      const allAbove = probes.every((p) => p.l > y0 && p.r > y0)
      const allBelow = probes.every((p) => p.l < y0 && p.r < y0)
      if (allAbove) {
        kind = 'min'
        firstOrder = 'nondifferentiable-value-min'
      } else if (allBelow) {
        kind = 'max'
        firstOrder = 'nondifferentiable-value-max'
      } else {
        kind = 'neither'
        firstOrder = 'nondifferentiable-no-extremum'
      }
    }
  }

  // ---- 二阶判据（辅助，绝不作唯一依据）----
  let secondOrder = 'unknown'
  let secondNote = ''
  if (!differentiable) {
    // 不可导 ⇒ 二阶导数根本不存在，二阶判据无从谈起。
    // 这里绝不能用一个「数值上算出来的数」假装做了判断。
    secondOrder = 'not-applicable'
  } else if (isNum(d2)) {
    // 「f″ 是不是 0」不能用绝对阈值，也不能只跟 f′ 的量级比。
    // 正确的参照是**这台机器在这种量级下能分辨多大的 f″**：
    //   二阶差分的噪声底 ≈ ε·|f(x)|/h²（分子是三个几乎相等的数相减）。
    // |f″| 没超过这个噪声底时，读到的数不能说明任何问题，只能如实报「不可分辨」。
    const fHere = f(x)
    const fScale = isNum(fHere) ? Math.abs(fHere) : 1
    // 舍入噪声底：二阶差分是三个几乎相等的数相减，量级约 ε·|f|/h²
    const noiseFloor = (16 * Number.EPSILON * Math.max(fScale, 1e-300)) / (h * h)
    // 参照曲率：一阶导数在邻域内的量级 / 邻域宽度
    const curvatureScale = Math.max(Math.abs(dl ?? 0), Math.abs(dr ?? 0), 1e-12) / h
    // 「算是 0」的判据：比噪声底还小，或比典型曲率小三个数量级以上（真正的平点）
    const tol = Math.max(10 * noiseFloor, 1e-4 * curvatureScale)
    if (Math.abs(d2) <= tol) {
      secondOrder = 'zero'
      secondNote =
        'f″ 的数值估计在这个点落到了差分噪声底下（或本身很接近 0），' +
        '无论它读到的是 0 还是一个极小的数，都不能用来判定极值类型。'
    } else {
      secondOrder = d2 > 0 ? 'positive' : 'negative'
    }
  } else {
    secondOrder = 'unavailable'
  }

  const labels = {
    min: '极小值',
    max: '极大值',
    neither: '不是极值',
    undecided: '无法判定',
    unknown: '无法判定',
    undefined: '不在定义域内'
  }
  const notes = []
  if (kind === 'neither') {
    if (differentiable) {
      notes.push('一阶导数在该点两侧同号：函数在这里单调，切线虽然水平，但没有取得极值。')
    } else {
      notes.push('函数在该点两侧的函数值一高一低，既不都比它大也不都比它小：不是极值。')
    }
  } else if (kind === 'undecided') {
    notes.push('一阶导数在该点两侧都接近 0，靠有限采样无法判断变号情况。')
  }
  if (!differentiable) {
    notes.push(
      '函数在该点不可导（左右差商之差是固定跳跃，不随步长缩小而缩小）。' +
        '这里**没有导数**：既不展示一阶导数，也不做二阶判据 —— 极值的判定只看邻域内的函数值。'
    )
  }
  if (secondOrder === 'zero') {
    notes.push(
      'f″(x₀) 为 0（或小到无法与差分噪声区分）：二阶导数判别法在这里失效。' +
        '它只提供「f″ > 0 极小、f″ < 0 极大」两个充分条件，' +
        'f″ = 0 时既不能判极小也不能判极大，更不能判「没有极值」—— 必须回到一阶导数的变号情况。'
    )
    if (secondNote) notes.push(secondNote)
  }
  if (secondOrder === 'unavailable') notes.push('二阶导数在该点不可用（不可导或取值失败），只能靠一阶判据。')

  // 不可导点上 dl / dr / dm / d2 都是「数值上算出来的数」，不是导数。
  // 一律不往外报，避免调用方（尤其是界面）把它们当成真的导数显示出来。
  const expose = differentiable
  return {
    kind,
    label: labels[kind] ?? '无法判定',
    firstOrder,
    secondOrder,
    secondDerivative: expose ? d2 : null,
    derivative: expose ? dm : null,
    leftDerivative: expose ? dl : null,
    rightDerivative: expose ? dr : null,
    differentiable,
    note: notes.join(' ')
  }
}

/* ================================================================== */
/* 五、候选最优解比较                                                  */
/* ================================================================== */

/**
 * 把所有候选点（内点临界点 + 可行域端点）放在一起比较，找出全局最优。
 *
 * **内点临界点 + 端点 = 闭区间上连续函数的全部候选**（极值定理）。
 * 缺了端点这一组，就会漏掉「单调函数的最大值在端点」这种情形。
 *
 * @param {(x:number)=>number} f
 * @param {Object} feasible createFeasible 的结果
 * @param {Array<{x:number}>} critical findCriticalPoints 的结果
 * @param {'min'|'max'} sense
 */
export function compareCandidates(f, feasible, critical, sense = 'max') {
  if (!feasible || feasible.empty) {
    return { candidates: [], best: null, rejected: [], note: '可行域为空，没有候选点。' }
  }

  const cands = []
  const rejected = []
  const seen = new Set()
  const add = (x, source, extra = {}) => {
    if (!isNum(x)) return
    // v0.4.2：候选点必须真的在可行域内。
    // 数值搜索偶尔会在边界外一点点找到「驻点」（尤其是开区间的端点附近），
    // 若不过滤，会把一个数学上不允许的取值当成最优解报出去。
    if (!feasible.contains(x)) {
      rejected.push({ x, source, reason: '不在可行域内' })
      return
    }
    const key = x.toPrecision(12)
    if (seen.has(key)) return
    seen.add(key)
    const y = f(x)
    cands.push({ x, y: isNum(y) ? y : null, source, ...extra })
  }

  for (const p of critical) add(p.x, p.kind === 'singular' ? 'critical-singular' : 'critical', { kind: p.kind })
  for (const e of feasible.endpoints()) add(e.x, 'endpoint')

  const usable = cands.filter((c) => isNum(c.y))
  if (!usable.length) {
    return { candidates: cands, best: null, note: '没有任何候选点能取到有效函数值。' }
  }

  const sign = sense === 'min' ? -1 : 1
  let best = usable[0]
  for (const c of usable) {
    if (sign * c.y > sign * best.y) best = c
  }

  // 并列最优（数值意义上相等）
  const tol = 1e-10 * Math.max(1, Math.abs(best.y))
  const ties = usable.filter((c) => Math.abs(c.y - best.y) <= tol)

  const notes = []
  if (best.source === 'endpoint') {
    notes.push('最优解出现在可行域的边界上 —— 这不是「求导=0」能找到的点，必须单独检查端点。')
  }
  if (best.source === 'critical-singular') {
    notes.push('最优解出现在不可导点 —— 这里的导数不存在，但函数值依然可以取到最大 / 最小。')
  }
  if (ties.length > 1) {
    notes.push(`有 ${ties.length} 个候选点取得相同的最优值，最优解不唯一。`)
  }

  if (rejected.length) {
    notes.push(`有 ${rejected.length} 个候选点落在可行域外，已排除（数值搜索在边界附近会产生这种点）。`)
  }

  return {
    candidates: cands.sort((p, q) => p.x - q.x),
    best: { ...best, sense },
    ties,
    rejected,
    note: notes.join(' ')
  }
}

/* ================================================================== */
/* 六、独立数值优化（与解析解完全无关）                                */
/* ================================================================== */

/**
 * 黄金分割搜索（在单峰假设下求极小）。
 *
 * **它假设区间内单峰**。这个假设必须由调用方保证（或只作为局部优化用），
 * 因此在多峰问题上不能直接拿它当全局最优解。
 */
export function goldenSection(f, a, b, opts = {}) {
  const tol = Math.max(Number(opts.tol ?? 1e-12), EPS)
  const maxIter = Math.max(20, Number(opts.maxIter ?? 200))
  if (typeof f !== 'function' || !isNum(a) || !isNum(b) || b <= a) {
    return { ok: false, x: null, y: null, iterations: 0, note: '区间无效' }
  }
  const gr = (Math.sqrt(5) - 1) / 2
  let lo = a
  let hi = b
  let c = hi - gr * (hi - lo)
  let d = lo + gr * (hi - lo)
  let fc = f(c)
  let fd = f(d)
  if (!isNum(fc) || !isNum(fd)) {
    return { ok: false, x: null, y: null, iterations: 0, note: '端点附近函数值不可用' }
  }
  let it = 0
  while (hi - lo > tol * Math.max(1, Math.abs(lo) + Math.abs(hi)) && it < maxIter) {
    it += 1
    if (fc < fd) {
      hi = d
      d = c
      fd = fc
      c = hi - gr * (hi - lo)
      fc = f(c)
    } else {
      lo = c
      c = d
      fc = fd
      d = lo + gr * (hi - lo)
      fd = f(d)
    }
    if (!isNum(fc) || !isNum(fd)) {
      return { ok: false, x: null, y: null, iterations: it, note: '迭代中函数值不可用' }
    }
  }
  const x = (lo + hi) / 2
  const y = f(x)
  return {
    ok: isNum(y),
    x: isNum(y) ? x : null,
    y: isNum(y) ? y : null,
    iterations: it,
    note: '黄金分割法，前提是给定区间内单峰。'
  }
}

/**
 * 三分搜索（单峰函数求极大 / 极小），与黄金分割互为独立验证。
 */
export function ternarySearch(f, a, b, opts = {}) {
  const sense = opts.sense === 'min' ? -1 : 1
  const tol = Math.max(Number(opts.tol ?? 1e-12), EPS)
  const maxIter = Math.max(20, Number(opts.maxIter ?? 200))
  if (typeof f !== 'function' || !isNum(a) || !isNum(b) || b <= a) {
    return { ok: false, x: null, y: null, iterations: 0, note: '区间无效' }
  }
  const g = (x) => {
    const v = f(x)
    return isNum(v) ? sense * v : NaN
  }
  let lo = a
  let hi = b
  let it = 0
  while (hi - lo > tol * Math.max(1, Math.abs(lo) + Math.abs(hi)) && it < maxIter) {
    it += 1
    const m1 = lo + (hi - lo) / 3
    const m2 = hi - (hi - lo) / 3
    const g1 = g(m1)
    const g2 = g(m2)
    if (!isNum(g1) || !isNum(g2)) {
      return { ok: false, x: null, y: null, iterations: it, note: '迭代中函数值不可用' }
    }
    if (g1 < g2) lo = m1
    else hi = m2
  }
  const x = (lo + hi) / 2
  const y = f(x)
  return {
    ok: isNum(y),
    x: isNum(y) ? x : null,
    y: isNum(y) ? y : null,
    iterations: it,
    note: '三分搜索法，前提是给定区间内单峰。'
  }
}

/**
 * 密集采样 + 逐段局部优化，用于**不带单峰假设**的全局搜索。
 *
 * 做法：在区间上等距采样，找出所有「局部高点 / 低点」作为候选，
 * 再在每段上用三分搜索细化。这样即使区间内多峰，也能找出较好的全局最优，
 * 但它依然是**数值方法**，不能保证找到全部峰（窄峰会被采样漏掉）。
 */
export function globalSearch(f, feasible, opts = {}) {
  const sense = opts.sense === 'min' ? 'min' : 'max'
  const n = Math.max(32, Number(opts.count ?? 400))
  const empty = { ok: false, best: null, local: [], note: '' }
  if (!feasible || feasible.empty) return { ...empty, note: '可行域为空。' }

  const sign = sense === 'min' ? -1 : 1
  const segs = []
  let total = 0
  for (const [a, b] of feasible.segments) total += b - a
  const local = []

  const rejected = []
  for (const [a, b] of feasible.segments) {
    const m = Math.max(8, Math.round((n * (b - a)) / Math.max(total, 1e-12)))
    const xs = []
    const ys = []
    for (let i = 0; i <= m; i += 1) {
      const x = i === m ? b : a + ((b - a) * i) / m
      // v0.4.2：采样点也必须在可行域内。
      // 开区间端点（被 excluded 的那个）在段端仍然会被采到，必须显式排除。
      if (!feasible.contains(x)) {
        xs.push(x)
        ys.push(NaN)
        continue
      }
      const y = f(x)
      xs.push(x)
      ys.push(isNum(y) ? y : NaN)
    }
    // 找局部极值点（比左右邻居都优）
    for (let i = 0; i < xs.length; i += 1) {
      const y = ys[i]
      if (!Number.isFinite(y)) continue
      const left = i > 0 ? ys[i - 1] : -Infinity * sign
      const right = i < xs.length - 1 ? ys[i + 1] : -Infinity * sign
      const leftOk = Number.isFinite(left) ? sign * y >= sign * left : true
      const rightOk = Number.isFinite(right) ? sign * y >= sign * right : true
      if (leftOk && rightOk) {
        const lo = i > 0 ? xs[i - 1] : xs[i]
        const hi = i < xs.length - 1 ? xs[i + 1] : xs[i]
        let xr = xs[i]
        let yr = y
        if (hi > lo) {
          const r = ternarySearch(f, lo, hi, { sense, tol: 1e-13 })
          if (r.ok && sign * r.y >= sign * y) {
            xr = r.x
            yr = r.y
          }
        }
        // 精化后的点也可能落到可行域外（三分搜索不认约束），必须再校验一次
        if (!feasible.contains(xr)) {
          rejected.push({ x: xr, reason: '精化后落在可行域外' })
          xr = xs[i]
          yr = y
          if (!feasible.contains(xr)) continue
        }
        local.push({ x: xr, y: yr })
      }
    }
  }

  if (!local.length) return { ...empty, note: '采样中没有找到任何局部极值候选。' }
  let best = local[0]
  for (const c of local) if (sign * c.y > sign * best.y) best = c

  // 合并距离极近的重复候选
  const merged = []
  for (const c of local.sort((p, q) => sign * q.y - sign * p.y)) {
    if (merged.every((m2) => Math.abs(m2.x - c.x) > 1e-6 * Math.max(1, Math.abs(c.x)))) merged.push(c)
  }

  return {
    ok: true,
    best,
    local: merged,
    sense,
    rejected,
    note: `在 ${n} 个采样点上做密集采样 + 逐段三分搜索，得到 ${merged.length} 个局部候选。` +
      '这是数值方法，窄峰可能被漏掉。'
  }
}

/* ================================================================== */
/* 七、最优性验证                                                      */
/* ================================================================== */

/**
 * 把「解析解」与「独立数值优化」对照。
 *
 * **绝不把解析值抄进数值一栏。** 数值一侧由调用方传入一个完全不同的计算结果
 * （黄金分割 / 三分 / 密集采样的产出），这里只负责比较。
 *
 * @param {{x:number,y:number}|null} analytic
 * @param {{x:number,y:number}|null} numeric
 * @param {Object} [opts]
 * @param {(x:number)=>number} opts.f
 */
export function verifyOptimum(analytic, numeric, opts = {}) {
  if (!analytic || !isNum(analytic.x)) {
    return { ok: false, comparable: false, note: '没有可用的解析最优解。' }
  }
  if (!numeric || !isNum(numeric.x)) {
    return { ok: false, comparable: false, note: '独立数值优化没有给出结果。' }
  }
  const scale = Math.max(1, Math.abs(analytic.x))
  const dx = Math.abs(numeric.x - analytic.x)
  const xOk = dx <= 1e-6 * scale
  const f = typeof opts.f === 'function' ? opts.f : null
  let dy = null
  let yOk = null
  if (f && isNum(analytic.y) && isNum(numeric.y)) {
    dy = Math.abs(numeric.y - analytic.y)
    yOk = dy <= 1e-8 * Math.max(1, Math.abs(analytic.y))
  }
  return {
    ok: xOk && (yOk === null || yOk),
    comparable: true,
    dx,
    dy,
    dxRel: dx / scale,
    note:
      xOk
        ? '解析最优解与独立数值优化一致（两条路径不共享任何一步计算）。'
        : '解析解与数值优化给出的位置不一致 —— 要么可行域/单峰假设不成立，要么其中一侧算错了。'
  }
}

/* ================================================================== */
/* 八、一元二次 / 三次目标函数的最小二乘式最优解工具                     */
/* ================================================================== */

/**
 * 求解使 a·x² + b·x + c 取极值的 x（a ≠ 0）。
 * 只用于「目标函数恰好是二次」的那些建模案例，作为解析一侧。
 */
export function quadraticExtremum(a, b) {
  if (!isNum(a) || a === 0) return null
  return { x: -b / (2 * a), kind: a > 0 ? 'min' : 'max' }
}

/**
 * 单峰函数上做「先粗后细」的极值精化，用于检查某个区间里是否还有更优的点。
 * 与 globalSearch 互补：它不假设峰的数量，只回答「这个区间里比 y0 更好的点存在吗」。
 */
export function improvementExists(f, a, b, y0, sense = 'max', opts = {}) {
  const n = Math.max(32, Number(opts.count ?? 200))
  const sign = sense === 'min' ? -1 : 1
  let better = null
  for (let i = 0; i <= n; i += 1) {
    const x = a + ((b - a) * i) / n
    const y = f(x)
    if (!isNum(y)) continue
    if (sign * y > sign * y0 + 1e-12 * Math.max(1, Math.abs(y0))) {
      if (!better || sign * y > sign * better.y) better = { x, y }
    }
  }
  return better
}
