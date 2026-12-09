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

  const r = rec(lo, hi, s.fa, s.fm, s.fb, s.v, 0)
  if (ctx.invalid) return fail('invalid', '积分区间内存在函数值不可用的点（无定义或超出数值范围）', ctx.evals)
  if (ctx.exhausted) return fail('exhausted', '积分求值超出预算，未能收敛', ctx.evals)
  if (!isNum(r.value)) return fail('invalid', '积分结果不是有限数', ctx.evals)

  return {
    ok: true,
    value: sign * r.value,
    status: r.saturated ? 'coarse' : 'ok',
    error: r.error,
    evals: ctx.evals,
    note: r.saturated ? '细分到最大深度仍未达到目标精度，结果只是近似。' : ''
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

    // 净积分：整段直接算
    const rNet = integrate1D(q, a, b, integrateOpts)
    if (!rNet.ok) {
      status = rNet.status === 'exhausted' ? 'exhausted' : 'invalid'
      notes.push(rNet.note)
      break
    }
    // 正 / 负部分：同一段上分别积 max(q,0) 与 min(q,0)
    const rPos = integrate1D((x) => Math.max(q(x), 0), a, b, integrateOpts)
    const rNeg = integrate1D((x) => Math.min(q(x), 0), a, b, integrateOpts)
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

  // 从 u0 到 u1 的方向：u1 < u0 时所有量取反（净变化量反号，累计总量仍为正）
  const forward = u1 >= u0
  const negativeAbs = -negative
  const gross = positive + negativeAbs
  return {
    u0,
    u1,
    A0,
    net: forward ? net : -net,
    positive: forward ? positive : negativeAbs,
    negative: forward ? negative : -negativeAbs,
    negativeAbs: forward ? negativeAbs : positive,
    gross,
    current: A0 + (forward ? net : -net),
    status,
    note: notes.filter(Boolean).join('；'),
    segments: forward ? segments : segments.slice().reverse(),
    /** 恒等式自检：net = positive − negativeAbs */
    identityHolds: Math.abs((forward ? net : -net) - ((forward ? positive : negativeAbs) - (forward ? negativeAbs : positive))) < 1e-9 * Math.max(1, gross)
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
    /** 采样一条累积量曲线（用于绘图） */
    sample(ulo, uhi, count = 240) {
      const n = Math.max(2, Math.floor(count))
      const us = []
      const rates = []
      const nets = []
      const grosses = []
      const checkpoints = [u0, ...breakAt].filter((x) => isNum(x))
      const grid = []
      for (let i = 0; i < n; i += 1) {
        const u = i === n - 1 ? uhi : ulo + ((uhi - ulo) * i) / (n - 1)
        grid.push(u)
      }
      for (const c of checkpoints) if (c >= ulo && c <= uhi) grid.push(c)
      grid.sort((a, b) => a - b)

      // 逐点累计（用相邻区间推进，避免 n 次全量积分）
      let accNet = 0
      let accGross = 0
      let cursor = u0
      // nets 是「当前量」（A₀ + 净变化量），netDeltas 是纯粹的净变化量。
      // 界面画图用 nets（曲线从 A₀ 出发），做对照用 netDeltas。
      const netDeltas = []
      const pushPoint = (u, netVal, grossVal) => {
        us.push(u)
        const rv = q(u)
        rates.push(isNum(rv) ? rv : NaN)
        nets.push(A0 + netVal)
        netDeltas.push(netVal)
        grosses.push(grossVal)
      }

      // 如果 u0 落在视窗内，从这里开始累计
      let started = false
      for (const u of grid) {
        if (!started && u < Math.min(ulo, uhi)) continue
        if (!started) {
          if (Math.abs(u - u0) < 1e-12) {
            accNet = 0
            accGross = 0
            cursor = u0
            pushPoint(u, accNet, accGross)
            started = true
            continue
          }
          // 视窗右端起点在 u0 之前：从 u0 往前积一小段（用于显示初始量）
          const r = integrate1D(q, u0, u)
          const g = integrate1D((x) => Math.abs(q(x)), u0, u)
          if (!r.ok || !g.ok) continue
          accNet = r.value
          accGross = g.value
          cursor = u
          pushPoint(u, accNet, accGross)
          started = true
          continue
        }
        if (!(u > cursor)) continue
        const r = integrate1D(q, cursor, u)
        const g = integrate1D((x) => Math.abs(q(x)), cursor, u)
        if (!r.ok || !g.ok) {
          pushPoint(u, NaN, NaN)
          cursor = u
          continue
        }
        accNet += r.value
        accGross += g.value
        pushPoint(u, accNet, accGross)
        cursor = u
      }
      return { us, rates, nets, netDeltas, grosses }
    }
  }
}
