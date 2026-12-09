/**
 * ============================================================
 * 累积量与总量内核（定积分的物理应用）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / DOM / JSXGraph，可被 node --test 直接加载。
 *
 * 统一模型：
 *   A(u) = A₀ + ∫_{u₀}^{u} q(s) ds
 *
 * 四个量必须分开算、分开叫：
 *   net       净变化量   = ∫ q ds                （可正可负、可回零）
 *   positive  正向累积量 = ∫ max(q, 0) ds
 *   negative  反向累积量 = ∫ min(q, 0) ds  （≤ 0）
 *   negativeAbs 反向累积量的绝对值 = −negative
 *   gross     累计总量   = positive + negativeAbs = ∫ |q| ds   （单调不减）
 *
 * 恒等式：net = positive − negativeAbs。
 *
 * 六条铁律：
 *  1. **累计量以物理初始点（u₀）为基准**，不随画板缩放重新归零。
 *  2. **累计总量单调不减**：它是 ∫|q|ds，不可能随时间倒退。
 *  3. **正向与反向分别积分**，绝不从净积分反推（正负抵消后信息就丢了）。
 *  4. **名字和单位跟着物理情景走**：水箱是「进水量 / 排水量」，电流是「电荷」，
 *     功率是「电能」，力是「功」。不能一律叫「路程」或「体积」。
 *  5. **数值一侧独立**：只调用变化率函数 q(s)，不知道任何解析原函数。
 *  6. **算不出来就说不确定**：积分失败、段内不可用、预算耗尽都要如实传播。
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/* ================================================================== */
/* 一、一维求积（独立于 integration.js 的自适应 Simpson）               */
/* ================================================================== */

/**
 * 复合 Simpson（两个子区间），任一端不可用返回 null。
 */
function simpson(f, a, b) {
  const m = (a + b) / 2
  const fa = f(a)
  const fm = f(m)
  const fb = f(b)
  if (!isNum(fa) || !isNum(fm) || !isNum(fb)) return null
  return { v: ((b - a) / 6) * (fa + 4 * fm + fb), fa, fm, fb }
}

/**
 * 自适应 Simpson 求积（本模块内部使用）。
 *
 * 与 integration.js 的 adaptiveSimpson 保持独立实现，理由与 kinematics 相同：
 * 「数值对照」这一侧必须真的走另一条路，否则验证没有意义。
 *
 * @param {(x:number)=>number} f
 * @param {number} a
 * @param {number} b
 * @param {Object} [opts]
 * @returns {{ok:boolean, value:number|null, status:string, error:number|null, evals:number, note:string}}
 */
/**
 * 探测被积函数在该区间内是否存在「窄结构」（窄峰、尖点、跳变）。
 *
 * 做法：取一组**非等距**的样点（无理数比例，避开 2 的幂次网格），
 * 比较最大值与中位数的量级。若最大值比中位数大出几个量级，
 * 说明函数在某个小区间上有显著起伏 —— 等距采样很可能漏掉它。
 *
 * 这是**启发式判据**，不是证明。它只用来在两种数值方法打架时决定「信谁」。
 *
 * @returns {boolean} true 表示发现了窄结构
 */
function probeLocalStructure(ev, lo, hi) {
  const span = hi - lo
  if (!(span > 0) || !Number.isFinite(span)) return false
  const ratios = [0.1137, 0.2743, 0.3821, 0.4917, 0.5231, 0.6397, 0.7418, 0.8691, 0.9413]
  const vals = []
  for (const r of ratios) {
    const v = ev(lo + span * r)
    if (isNum(v)) vals.push(Math.abs(v))
  }
  // 关键在于**密集**扫描：窄峰的宽度可能只有区间长度的百分之几，
  // 稀疏的点一定漏。这里用 129 个等距点（步长 span/128）整体扫一遍，
  // 只要是宽度 ≥ span/128 的结构就能被看到。
  // 扫描必须**避开端点**：端点上可能恰好是跳跃的另一侧（分段函数），
  // 那不是「区间内的窄结构」，只是边界取值不同。
  // 留出 1% 的边缘余量，只扫内部。
  const scan = 128
  const margin = span * 0.01
  for (let i = 0; i <= scan; i += 1) {
    const v = ev(lo + margin + ((span - 2 * margin) * i) / scan)
    if (isNum(v)) vals.push(Math.abs(v))
  }
  if (vals.length < 5) return false
  const sorted = vals.slice().sort((p, q2) => p - q2)
  const median = sorted[Math.floor(sorted.length / 2)]
  const max = sorted[sorted.length - 1]
  // 最大值比中位数大 8 倍以上 ⇒ 存在显著的局部起伏
  if (median === 0) return max > 1e-12
  return max > 8 * median
}

export function integrate1D(f, a, b, opts = {}) {
  const tol = Math.max(Number(opts.tol ?? 1e-12), 0)
  const maxDepth = Math.max(4, Number(opts.maxDepth ?? 22))
  const budget = Math.max(2000, Number(opts.budget ?? 60000))
  const fail = (status, note, evals = 0) => ({
    ok: false,
    value: null,
    status,
    error: null,
    evals,
    note
  })

  if (typeof f !== 'function') return fail('invalid', '缺少被积函数')
  if (!isNum(a) || !isNum(b)) return fail('invalid', '积分上下限必须是有限数')

  let sign = 1
  let lo = a
  let hi = b
  if (b < a) {
    sign = -1
    lo = b
    hi = a
  }
  if (lo === hi) return { ok: true, value: 0, status: 'ok', error: 0, evals: 0, note: '' }

  const ctx = { evals: 0, invalid: false, exhausted: false }
  const ev = (x) => {
    ctx.evals += 1
    if (ctx.evals > budget) {
      ctx.exhausted = true
      return NaN
    }
    const v = f(x)
    return isNum(v) ? v : NaN
  }

  const rec = (xa, xb, fa, fm, fb, whole, depth) => {
    const m = (xa + xb) / 2
    const lm = (xa + m) / 2
    const rm = (m + xb) / 2
    const flm = ev(lm)
    const frm = ev(rm)
    if (!isNum(flm) || !isNum(frm)) {
      ctx.invalid = true
      return { value: whole, error: Infinity, saturated: false }
    }
    const left = ((m - xa) / 6) * (fa + 4 * flm + fm)
    const right = ((xb - m) / 6) * (fm + 4 * frm + fb)
    const sum = left + right
    const delta = sum - whole
    if (depth >= maxDepth || Math.abs(delta) <= 15 * tol) {
      const saturated = depth >= maxDepth && Math.abs(delta) > 15 * tol
      return { value: sum + delta / 15, error: Math.abs(delta) / 15, saturated }
    }
    const L = rec(xa, m, fa, flm, fm, left, depth + 1)
    const R = rec(m, xb, fm, frm, fb, right, depth + 1)
    return {
      value: L.value + R.value,
      error: L.error + R.error,
      saturated: L.saturated || R.saturated
    }
  }

  const s = simpson((x) => ev(x), lo, hi)
  if (!s) return fail('invalid', '积分区间内存在函数值不可用的点', ctx.evals)

  // ---- 混叠防护（v0.4.4 新增）----
  //
  // 自适应 Simpson 只看「细分前后差多少」，遇到「端点与中点恰好同相位」的高频函数
  // 会被骗过去：1 + cos(3200πx) 在 [0,1] 上端点与中点都取 2，于是 delta = 0，
  // 一步「收敛」到 2（真值 1），而且只求值 5 次、误差估计还写 0。
  //
  // 修法：用**另一套密度**的等距复合 Simpson 再算一遍。
  // 两套密度的节点集合不同，混叠不可能同时骗过它们。
  const compositeSimpson = (m) => {
    // 用 2m 个子区间的复合 Simpson（节点与主算法不同）
    const n2 = 2 * m
    const h = (hi - lo) / n2
    let sum = 0
    let ok = true
    for (let i = 0; i < n2; i += 1) {
      const xa = lo + i * h
      const xb = xa + h
      const fa = ev(xa)
      const fb = ev(xb)
      const fm = ev((xa + xb) / 2)
      if (!isNum(fa) || !isNum(fm) || !isNum(fb)) {
        ok = false
        break
      }
      sum += (h / 6) * (fa + 4 * fm + fb)
    }
    return ok ? sum : null
  }

  const r = rec(lo, hi, s.fa, s.fm, s.fb, s.v, 0)
  if (ctx.invalid) return fail('invalid', '积分区间内存在函数值不可用的点（无定义或超出数值范围）', ctx.evals)
  if (ctx.exhausted) return fail('exhausted', '积分求值超出预算，未能收敛', ctx.evals)
  if (!isNum(r.value)) return fail('invalid', '积分结果不是有限数', ctx.evals)

  // ---- 双密度交叉验证 ----
  let value = r.value
  let status = r.saturated ? 'coarse' : 'ok'
  let note = r.saturated ? '细分到最大深度仍未达到目标精度，结果只是近似。' : ''

  // ---- 常数快路径（v0.5.0 收窄）----
  //
  // v0.4.4 的做法是「探几个点，值都一样就当成常数，直接 c·(hi−lo) 并标 error: 0」。
  // 这是错的：有限个采样点相等**不能证明**函数恒定。
  // 反例（独立测试给出的）：q(x) = max(0, 1 − 100|x − 0.4|) 在 [0,1] 上，
  // 支撑区间只有 [0.39, 0.41]，7 个探针全落在支撑之外 ⇒ 读出 0，
  // 程序返回 value: 0、note: 「精确值」，而真值是 0.01。
  //
  // 现在只认**显式声明**的常数：
  //  - opts.constValue 给了有限数 ⇒ 调用方已声明「这是常数」；
  //  - 或被积函数带有 `isConstant = true` 标记（预设层显式标注）。
  // 一般函数一律走完整求积，绝不拿采样结果冒充「已证明恒定」。
  {
    const declared =
      opts.constValue !== undefined && opts.constValue !== null && isNum(Number(opts.constValue))
        ? Number(opts.constValue)
        : f.isConstant === true && isNum(f.constValue)
          ? Number(f.constValue)
          : null
    if (declared !== null) {
      return {
        ok: true,
        value: sign * declared * (hi - lo),
        status: 'ok',
        error: 0,
        evals: ctx.evals,
        note: '调用方声明该函数在区间内为常数，按 c·(b−a) 直接给出。（不是由采样推断出来的）'
      }
    }
  }

  // ---- 等距对照（只用来**否决**自适应结果，不用来取代它）----
  //
  // 这一层的目标是挡住「端点与中点同相位」的混叠：1 + cos(3200πx) 在 [0,1] 上，
  // 自适应 Simpson 的 delta 恰为 0，一步「收敛」到 2（真值 1）。
  //
  // 但等距采样**漏掉窄峰**同样危险：q = max(0, 1−100|x−0.4|) 的支撑只有宽 0.02，
  // 64 段等距根本采不到峰顶，两套等距都给出 0 且彼此「一致」。
  // v0.4.4 的判据（两套等距一致但与自适应差很多 ⇒ 采信等距）会把正确的 0.01
  // 换成错误的 0。
  //
  // 所以判据改成**有方向**的：
  //  - 只有在「自适应结果与等距严重不符」**且**「自适应连一个离群采样都没碰到」时
  //    才怀疑混叠 —— 混叠的特征是自适应全程只看到几乎相同的值；
  //  - 窄峰的特征相反：自适应**确实**细分到了一个与周围不同量级的局部值。
  //    这种情况下保留自适应结果。
  //
  // 这个判据不完美（更彻底的方案见 FINAL-ACCEPTANCE A-22），但两个方向都不会错得太离谱。
  const mCoarse = Math.max(8, Math.round((hi - lo) * 64))
  const altA = compositeSimpson(mCoarse)
  const altB = compositeSimpson(mCoarse * 3)
  if (isNum(altA) && isNum(altB)) {
    const spread = Math.abs(altB - altA)
    const scale = Math.max(Math.abs(altB), Math.abs(value), 1e-12)
    const contradictory = spread > 0.01 * scale
    const relDiff = Math.abs(altB - value) / scale

    // 探测是否存在窄结构（窄峰 / 尖点）。
    // 有窄结构时，**等距采样的结论一律不可信**：它可能漏掉峰（得到 0），
    // 也可能恰好扫到峰（得到接近真值），两套密度给出不同答案只是因为扫没扫到。
    const sawLocalStructure = probeLocalStructure(ev, lo, hi)

    if (contradictory && !sawLocalStructure) {
      // 两套等距互相矛盾，且函数本身没有窄结构 ⇒ 可能真的是奇点或剧烈振荡
      return {
        ok: false,
        value: null,
        status: 'uncertain',
        error: spread,
        evals: ctx.evals,
        note: '两套不同密度的求积结果相差超过 1%，无法给出可靠值（可能是奇点或剧烈振荡）。'
      }
    }
    if (relDiff > 5e-3 && !sawLocalStructure) {
      // 自适应与等距严重不符，而且自适应全程没看到任何局部结构 ⇒ 疑似混叠
      value = altB
      status = 'coarse'
      note =
        '自适应细分的每一步都只看到几乎相同的值，疑似与高频振荡同相位（混叠）；' +
        '已改用等距细采样的结果，但两套方法都给不出严格误差界。'
    } else if (sawLocalStructure && (contradictory || relDiff > 5e-3)) {
      // 函数有窄结构，而两种方法的答案互相打架 —— 这说明**至少有一方漏掉了峰**，
      // 但无法判断是哪一个。这时不能挑一个数报出去。
      //
      // 具体例子：q = max(0, 1−100|x−0.4|) 在 [0,1] 上，
      // 自适应 Simpson 首层三点 q(0)=q(0.5)=q(1)=0，直接「收敛」到 0；
      // 这恰好是真的漏了峰。若这里采信自适应结果，就会报 0（真值 0.01）——
      // 与 v0.4.4 的错误一模一样，只是换了个位置。
      //
      // 更彻底的方案是「全局密集预扫描 + 分层自适应」（见 FINAL-ACCEPTANCE A-22），
      // 那属于最终验收阶段的通用积分算法工作，本版本只做诚实的不确定标记。
      const densest = compositeSimpson(Math.max(8, Math.round((hi - lo) * 768)))
      const candidates = [value, altB, isNum(densest) ? densest : null].filter((v) => isNum(v))
      const spreadAll = candidates.length ? Math.max(...candidates) - Math.min(...candidates) : 0
      if (candidates.length && spreadAll <= 1e-6 * Math.max(1, Math.abs(value))) {
        // 三种方法恰好一致 ⇒ 可以说「近似值」，但绝非严格精确
        status = 'coarse'
        note =
          '函数在本区间有窄结构（窄峰 / 尖点），三种方法给出的值一致；' +
          '区间内可能还有更窄的结构未被采到，因此这只是一个数值近似，不是严格值。'
      } else {
        return {
          ok: false,
          value: null,
          status: 'uncertain',
          error: spreadAll,
          evals: ctx.evals,
          note:
            '函数在本区间有明显的窄结构（窄峰 / 尖点），自适应与等距采样给出互相矛盾的答案：' +
            `自适应 ${isNum(value) ? value.toPrecision(6) : '—'}、等距 ${isNum(altB) ? altB.toPrecision(6) : '—'}、` +
            `更密的等距 ${isNum(densest) ? densest.toPrecision(6) : '—'}。` +
            '至少有一方漏掉了峰，无法判定真值，因此不给数。'
        }
      }
    }
  }

  return {
    ok: true,
    value: sign * value,
    status,
    error: r.error,
    evals: ctx.evals,
    note
  }
}

/* ================================================================== */
/* 二、分段、正负与零点                                                */
/* ================================================================== */

/**
 * 找出变化率在 [u0, u1] 上的符号变化点（零点）。
 *
 * 用途有两个：
 *  1. 正负区域分别积分时，把区间切成「同号」的小段；
 *  2. 绘图时在零点处切开填色区域，避免出现缺口。
 *
 * @returns {{zeros:number[], reliable:boolean, note:string}}
 */
export function findRateZeros(q, u0, u1, opts = {}) {
  const scan = Math.max(64, Number(opts.scan ?? 1201))
  const zeros = []
  if (typeof q !== 'function' || !isNum(u0) || !isNum(u1) || u1 <= u0) {
    return { zeros, reliable: false, note: '区间无效。' }
  }
  let prevU = u0
  let prevV = q(u0)
  let nonFinite = false
  for (let i = 1; i <= scan; i += 1) {
    const u = i === scan ? u1 : u0 + ((u1 - u0) * i) / scan
    const v = q(u)
    if (!isNum(prevV) || !isNum(v)) nonFinite = true
    if (isNum(prevV) && isNum(v)) {
      if (prevV === 0) zeros.push(prevU)
      else if (v === 0) zeros.push(u)
      else if (Math.sign(prevV) !== Math.sign(v)) {
        // 二分细化
        let a = prevU
        let b = u
        let fa = prevV
        for (let k = 0; k < 80; k += 1) {
          const m = (a + b) / 2
          const fm = q(m)
          if (!isNum(fm)) break
          if (fm === 0) {
            a = m
            b = m
            break
          }
          if (Math.sign(fa) !== Math.sign(fm)) {
            b = m
          } else {
            a = m
            fa = fm
          }
          if (b - a <= 1e-14 * Math.max(1, Math.abs(m))) break
        }
        zeros.push((a + b) / 2)
      }
    }
    prevU = u
    prevV = v
  }
  zeros.sort((a, b) => a - b)
  // 去重
  const dedup = []
  for (const z of zeros) {
    if (z <= u0 + 1e-12 || z >= u1 - 1e-12) continue
    if (!dedup.length || z - dedup[dedup.length - 1] > 1e-9 * Math.max(1, Math.abs(z))) dedup.push(z)
  }
  return {
    zeros: dedup,
    reliable: !nonFinite,
    note: nonFinite ? '扫描中遇到不可用的函数值，零点列表可能不完整。' : ''
  }
}

/**
 * 把 [u0, u1] 切成若干同号区间，返回 [{lo, hi, sign}]。
 */
export function partitionBySign(q, u0, u1, opts = {}) {
  const { zeros } = findRateZeros(q, u0, u1, opts)
  const cuts = [u0, ...zeros, u1].sort((a, b) => a - b)
  const out = []
  for (let i = 1; i < cuts.length; i += 1) {
    const lo = cuts[i - 1]
    const hi = cuts[i]
    if (!(hi > lo)) continue
    // 用段中点判断符号（端点可能正好是零点）
    const mid = (lo + hi) / 2
    const v = q(mid)
    out.push({ lo, hi, sign: isNum(v) ? Math.sign(v) : 0 })
  }
  return out
}

/* ================================================================== */
/* 三、四个累积量的统一计算                                            */
/* ================================================================== */

/**
 * 计算一次累积量的快照。
 *
 * **正向与反向分别积分**（不是从净积分反推）：这样即使 q 在两个方向上反复摆动，
 * 累计总量也不会因为抵消而丢失信息。
 *
 * @param {Object} opts
 * @param {(u:number)=>number} opts.q 变化率函数
 * @param {number} opts.u0 物理初始点
 * @param {number} opts.u1 当前点
 * @param {number} [opts.A0] 初始量
 * @param {number[]} [opts.breakAt] 已知的分段点（会在这些点强制断开）
 * @param {Object} [opts.integrateOpts] 传给 integrate1D
 * @returns {Object}
 */
export function accumulate({ q, u0, u1, A0 = 0, breakAt = [], integrateOpts = {} }) {
  const base = {
    u0,
    u1,
    A0,
    net: null,
    positive: null,
    negative: null,
    negativeAbs: null,
    gross: null,
    current: null,
    status: 'ok',
    note: '',
    segments: []
  }

  if (typeof q !== 'function') return { ...base, status: 'invalid', note: '缺少变化率函数。' }
  if (!isNum(u0) || !isNum(u1)) return { ...base, status: 'invalid', note: '区间端点必须是有限数。' }
  if (!isNum(A0)) return { ...base, status: 'invalid', note: '初始量必须是有限数。' }

  const lo = Math.min(u0, u1)
  const hi = Math.max(u0, u1)
  if (lo === hi) {
    return {
      ...base,
      net: 0,
      positive: 0,
      negative: 0,
      negativeAbs: 0,
      gross: 0,
      current: A0,
      segments: []
    }
  }

  const known = Array.isArray(breakAt) ? breakAt.filter(isNum) : []
  const { zeros } = findRateZeros(q, lo, hi)
  // 零点 + 已知分段点一起作为切割点
  const cuts = [lo, ...new Set([...known, ...zeros].filter((x) => x > lo && x < hi))].sort((a, b) => a - b)
  cuts.push(hi)

  let net = 0
  let positive = 0
  let negative = 0
  const segments = []
  let status = 'ok'
  let notes = []

  for (let i = 1; i < cuts.length; i += 1) {
    const a = cuts[i - 1]
    const b = cuts[i]
    if (!(b > a)) continue
    const mid = (a + b) / 2
    const vm = q(mid)
    const sg = isNum(vm) ? Math.sign(vm) : 0

    // ---- 段内取值用「左极限」----
    //
    // 分段函数在**段右端点**上通常返回下一段的值：例如
    //   q(t) = t < 4 ? 3 : (t < 8 ? 0 : −2)
    // 在区间 [4,8] 上，内点全是 0，但 q(8) = −2（下一段的起点）。
    // 直接把这个 q 喂给 Simpson，端点值 −2 会把整段积分污染成负数：
    // 实测两套等距分别给 −0.0104 与 −0.0035，彼此矛盾，最后判成 uncertain。
    //
    // 这是「分段函数的端点归属」问题，不是求积算法的问题：
    // 在 (a, b] 上积分与在 (a, b) 上积分对连续函数完全一样，
    // 对分段函数则必须理解为**左连续取值**。这里显式做这个替换，
    // 只在**已知分段点**处生效（没有 breakAt 的函数行为不变）。
    const atCut = new Set(cuts)
    const qLeft = (x) => {
      // 若 x 恰好是某个切割点且不是整个区间的左端，用它左边一点的值
      if (x === a) return q(x)
      if (atCut.has(x)) {
        const back = x - (b - a) * 1e-10
        const v = q(back)
        if (isNum(v)) return v
      }
      return q(x)
    }
    // 只有一个切割点（即没有分段信息）时不必替换
    const useLeft = known.length > 0
    const qSeg = useLeft ? qLeft : q

    // 净积分：整段直接算
    const rNet = integrate1D(qSeg, a, b, integrateOpts)
    if (!rNet.ok) {
      status = rNet.status === 'exhausted' ? 'exhausted' : 'invalid'
      notes.push(rNet.note)
      break
    }
    // 正 / 负部分：同一段上分别积 max(q,0) 与 min(q,0)
    const rPos = integrate1D((x) => Math.max(qSeg(x), 0), a, b, integrateOpts)
    const rNeg = integrate1D((x) => Math.min(qSeg(x), 0), a, b, integrateOpts)
    if (!rPos.ok || !rNeg.ok) {
      status = 'invalid'
      notes.push('正负分解积分失败。')
      break
    }
    net += rNet.value
    positive += rPos.value
    negative += rNeg.value
    if (rNet.status === 'coarse') {
      status = status === 'ok' ? 'coarse' : status
    }
    segments.push({
      lo: a,
      hi: b,
      sign: sg,
      net: rNet.value,
      positive: rPos.value,
      negative: rNeg.value
    })
  }

  if (status !== 'ok' && status !== 'coarse') {
    return { ...base, status, note: notes.filter(Boolean).join('；') || '积分失败。', segments }
  }

  // ---- 方向归一化（v0.4.4 修正）----
  //
  // 上面的积分是在 [lo, hi] 上**从左到右**做的，得到的是「沿 u 增大方向」的量：
  //   posUp = ∫ max(q,0) du ≥ 0，negUp = ∫ min(q,0) du ≤ 0
  //
  // 物理上的「正向累积 / 反向累积」必须按**路径方向**定义，而不是按 u 轴方向：
  //  - 正向 = 沿前进方向 q > 0 的部分；
  //  - 反向 = 沿前进方向 q < 0 的部分（取绝对值显示）。
  //
  // 所以：
  //  - u1 ≥ u0（正向推进）：正向 = posUp，反向 = −negUp；
  //  - u1 < u0（反向推进）：沿路径前进时 u 在减小，q > 0 在 u 轴上表现为「往回」，
  //    所以正向 = −negUp，反向 = posUp。
  //
  // 累计总量 ∫|q|du 与方向无关，恒非负。
  //
  // v0.4.3 的错误：反向时把 negative 与 negativeAbs 写反（negative 给了 −posUp），
  // 且 positive/negativeAbs 交换后连恒等式都不成立。
  const forward = u1 >= u0
  const posUp = positive // ∫max(q,0)du ≥ 0
  const negUpAbs = -negative // |∫min(q,0)du| ≥ 0
  const gross = posUp + negUpAbs

  const positiveAlong = forward ? posUp : negUpAbs
  const negativeAbsAlong = forward ? negUpAbs : posUp
  const netAlong = forward ? net : -net

  return {
    u0,
    u1,
    A0,
    net: netAlong,
    positive: positiveAlong,
    negative: -negativeAbsAlong,
    negativeAbs: negativeAbsAlong,
    gross,
    current: A0 + netAlong,
    direction: forward ? 'forward' : 'backward',
    status,
    note: notes.filter(Boolean).join('；'),
    // 分段明细也按路径方向重排
    segments: forward ? segments : segments.slice().reverse(),
    /** 恒等式自检：net = positive − negativeAbs */
    identityHolds:
      Math.abs(netAlong - (positiveAlong - negativeAbsAlong)) <= 1e-9 * Math.max(1, Math.abs(gross))
  }
}

/* ================================================================== */
/* 四、通用模型封装                                                    */
/* ================================================================== */

/**
 * 建立一个「变化率 → 累积量」模型。
 *
 * @param {Object} spec
 * @param {(u:number)=>number} spec.q 变化率函数
 * @param {number} spec.u0 物理初始点
 * @param {number} [spec.A0] 初始量
 * @param {string} [spec.symbol] 变量符号（t 或 x）
 * @param {string} [spec.rateSymbol] 变化率符号（q / I / P / F / v / a）
 * @param {string} [spec.name] 累积量的名字（体积 / 电荷 / 电能 / 功 / 位移）
 * @param {Object} [spec.units] { rate, amount, axis }
 * @param {number[]} [spec.breakAt] 已知分段点
 * @param {(u:number)=>number} [spec.analyticAmount] 解析累积量（可选）
 * @param {(u:number)=>number} [spec.analyticRate] 解析变化率（可选，独立于 q 的另一条路径）
 * @param {{lo:number, hi:number}} [spec.domain] 允许的区间
 * @param {(u:number)=>Object|null} [spec.boundaryAt] 边界事件（注满 / 抽空）
 */
export function createAccumulationModel(spec = {}) {
  const {
    q,
    u0,
    A0 = 0,
    symbol = 'u',
    rateSymbol = 'q',
    name = '累积量',
    units = {},
    breakAt = [],
    analyticAmount = null,
    analyticRate = null,
    domain = null
  } = spec

  const accumulateAt = (u1, opts = {}) =>
    accumulate({ q, u0, u1, A0, breakAt, integrateOpts: opts })

  return {
    kind: spec.kind ?? 'generic',
    q,
    u0,
    A0,
    symbol,
    rateSymbol,
    name,
    units,
    breakAt,
    domain,
    /** 变化率在 u 处的值（解析） */
    rateAt(u) {
      if (!isNum(u)) return { ok: false, value: null, status: 'invalid' }
      if (analyticRate) {
        const v = analyticRate(u)
        return isNum(v) ? { ok: true, value: v, status: 'ok' } : { ok: false, value: null, status: 'invalid' }
      }
      const v = q(u)
      return isNum(v) ? { ok: true, value: v, status: 'ok' } : { ok: false, value: null, status: 'invalid' }
    },
    /** 累积量快照（四个量一起给） */
    at(u) {
      if (domain && isNum(u) && (u < domain.lo - 1e-12 || u > domain.hi + 1e-12)) {
        return {
          u0,
          u1: u,
          A0,
          net: null,
          positive: null,
          negative: null,
          negativeAbs: null,
          gross: null,
          current: null,
          status: 'out-of-range',
          note: `u = ${u} 超出模型的适用范围 [${domain.lo}, ${domain.hi}]。`,
          segments: []
        }
      }
      return accumulateAt(u)
    },
    /** 解析累积量（若提供） */
    analyticAt(u) {
      if (!analyticAmount) return null
      const v = analyticAmount(u)
      return isNum(v) ? v : null
    },
    /** 独立数值：对变化率函数做积分，结果与解析原函数无任何共享 */
    numericAt(u) {
      const r = integrate1D(q, u0, u, { tol: 1e-13 })
      if (!r.ok) return { ok: false, value: null, status: r.status, note: r.note }
      return { ok: true, value: A0 + r.value, status: r.status, note: r.note }
    },
    /**
     * 采样一条累积量曲线（用于绘图）。
     *
     * 三条规矩（v0.4.4 修正）：
     *  1. **以物理初始点 u₀ 为唯一锚点**。曲线的每一点都是「从 u₀ 到该点」的累计，
     *     不是「从上一个采样点接着加」。这样：
     *     - 缩放视窗不会改变任何一点的累计量；
     *     - 反向区间（u < u₀）也能正确给出负的净变化量和**非负**的累计总量。
     *  2. **失败之后一律不可用**。某一段积分失败后，后续所有点都标 null，
     *     绝不「沿用旧值继续加」—— 那会把缺失区间算成 0，凭空补出一个假结果。
     *  3. **不重复重试**。失败一次就锁定，避免每个点都再跑一遍注定失败的积分。
     */
    sample(ulo, uhi, count = 240) {
      const n = Math.max(2, Math.floor(count))
      const us = []
      const rates = []
      const nets = []
      const netDeltas = []
      const grosses = []

      const a = Math.min(ulo, uhi)
      const b = Math.max(ulo, uhi)

      // 采样网格：等距（ulo → uhi）+ 物理初始点 + 已知分段点
      const grid = []
      for (let i = 0; i < n; i += 1) {
        grid.push(i === n - 1 ? uhi : ulo + ((uhi - ulo) * i) / (n - 1))
      }
      for (const c of [u0, ...breakAt]) {
        if (isNum(c) && c >= a && c <= b) grid.push(c)
      }
      // 沿视窗方向（ulo → uhi）排序：反向视窗时就是从大到小，与 ulo、uhi 一致
      const dir = Math.sign(uhi - ulo) || 1
      grid.sort((p2, q2) => dir * (p2 - q2))

      // 去重
      const seq = []
      for (const u of grid) {
        if (!seq.length || Math.abs(u - seq[seq.length - 1]) > 1e-12 * Math.max(1, Math.abs(u))) seq.push(u)
      }

      /**
       * 从 u₀ 到 u 的累计（一次独立的全量积分）。
       * 这是「唯一锚点」的实现：每个点都单独算一遍，而不是接上一段。
       * 为了性能，用「以前一个点为前缀、再补一段」的方式加速，
       * 但**失败时立刻退回不可用**，不做任何拼接。
       */
      const cumulateTo = (u) => {
        const r = accumulate({ q, u0, u1: u, A0, breakAt })
        if (r.status !== 'ok' && r.status !== 'coarse') return null
        // gross 在 accumulate 里已经保证非负；这里再取一次绝对值是双保险
        return { net: r.net, gross: Math.abs(r.gross), current: r.current }
      }

      // 快速路径：视窗与 u₀ 同侧时，用前缀 + 增量（每段仍然独立求积）
      let failed = false
      let prev = null
      let prevCum = null

      for (const u of seq) {
        us.push(u)
        const rv = q(u)
        rates.push(isNum(rv) ? rv : NaN)

        if (failed) {
          // 已失败：后续点一律不可用，不再尝试
          nets.push(null)
          netDeltas.push(null)
          grosses.push(null)
          continue
        }

        if (prev !== null && prevCum !== null) {
          // 从前一个点补一段
          const step = accumulate({ q, u0: prev, u1: u, A0: 0, breakAt })
          if (step.status === 'ok' || step.status === 'coarse') {
            const net = prevCum.net + step.net
            const gross = prevCum.gross + step.gross
            const cur = cumulateTo(u)
            if (cur === null) {
              failed = true
              nets.push(null)
              netDeltas.push(null)
              grosses.push(null)
              continue
            }
            prevCum = cur
            prev = u
            nets.push(cur.current)
            netDeltas.push(cur.net)
            grosses.push(Math.abs(cur.gross))
            continue
          }
        }

        // 首个点，或补段失败 ⇒ 退回全量积分
        const cur = cumulateTo(u)
        if (cur === null) {
          failed = true
          nets.push(null)
          netDeltas.push(null)
          grosses.push(null)
          continue
        }
        prev = u
        prevCum = cur
        nets.push(cur.current)
        netDeltas.push(cur.net)
        grosses.push(Math.abs(cur.gross))
      }

      return { us, rates, nets, netDeltas, grosses, failed }
    }
  }
}
