/**
 * ============================================================
 * 一维运动学内核（位置 — 速度 — 加速度）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / JSXGraph / DOM，可以被 Node 直接测试。
 *
 * 四条铁律：
 *  1. **解析模型与数值验证必须真独立。** 预设的 s / v / a 是手推的闭式
 *     表达式；数值一侧用完全不同的路径得到（对 s 做数值微分、对 v 做
 *     数值积分）。绝不允许用同一个公式算出两份数字再互相「验证」。
 *  2. **不可靠就说不确定。** 数值微分在二阶量上必然放大舍入误差，
 *     数值积分遇到未知间断会失败 —— 这些情况返回 status 并给出原因，
 *     不硬凑一个数字。
 *  3. **不用绘图裁剪值参与物理计算。** 图表为了好看会把超出行程的值裁掉，
 *     真实物理量（位移、路程、速度）一律用未裁剪的函数值计算。
 *  4. **「该点没有定义」与「该点有单侧极限」是两件事。** 分段模型在换段
 *     处加速度不存在，但加速度的积分依然有意义 —— 它等于每段单侧值的积分
 *     之和（可积），而不是「不存在」。
 *
 * 三种建模路径：
 *  A  给定 s(t)                → v = s′，a = v′ = s″
 *  B  给定 v(t) 与初值 s₀       → s = s₀ + ∫₀ᵗ v，a = v′
 *  C  给定 a(t)、v₀、s₀        → v = v₀ + ∫₀ᵗ a，s = s₀ + ∫₀ᵗ v
 *
 * v0.4.1 修复要点（详见 docs/PROGRESS.md）：
 *  - 积分改用「跨尺度交叉验证 + 自适应细分」的实现，高频函数不再被混叠骗成 0；
 *  - 已知分段点用**单侧延拓**处理：值仍取原函数（该点无定义就仍然无定义），
 *    只在积分内部改用单侧极限，绝不改动原函数的数学性质；
 *  - 位置与速度的可导性分开判断（制动模型 t* 处 s 可导、v 不可导）；
 *  - 差分步长可以被调用方指定，步长非法时返回无效状态而不是 NaN；
 *  - 累计积分失败后不再留下 0，未收敛不再报告成功。
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

// ---------------------------------------------------------------- 积分内核

/** 复合 Simpson（固定两个子区间），任一端取值不可用就返回 null */
function simpson13(f, a, b) {
  const m = (a + b) / 2
  const fa = f(a)
  const fm = f(m)
  const fb = f(b)
  if (!isNum(fa) || !isNum(fm) || !isNum(fb)) return null
  return { value: ((b - a) / 6) * (fa + 4 * fm + fb), fa, fm, fb }
}

/**
 * 朴素自适应 Simpson —— 只作为「独立交叉验证」的一侧使用。
 *
 * 它的缺点正是被交叉验证抓住的东西：当区间端点、中点全部落在同一个相位上
 * （`1 + cos(3200πt)` 在 [0,1] 上取两端与中点），三个采样值相等、`delta = 0`，
 * 它会立刻「收敛」并返回一个完全错误的值。所以它绝不能单独使用。
 */
function naiveSimpson(f, a, b, tol, maxDepth) {
  const rec = (xa, xb, fa, fm, fb, whole, depth) => {
    const m = (xa + xb) / 2
    const lm = (xa + m) / 2
    const rm = (m + xb) / 2
    const flm = f(lm)
    const frm = f(rm)
    if (!isNum(flm) || !isNum(frm)) return null
    const left = ((m - xa) / 6) * (fa + 4 * flm + fm)
    const right = ((xb - m) / 6) * (fm + 4 * frm + fb)
    const sum = left + right
    const delta = sum - whole
    if (depth >= maxDepth || Math.abs(delta) <= 15 * tol) {
      return { value: sum + delta / 15, error: Math.abs(delta) / 15, depth }
    }
    const L = rec(xa, m, fa, flm, fm, left, depth + 1)
    const R = rec(m, xb, fm, frm, fb, right, depth + 1)
    if (!L || !R) return null
    return { value: L.value + R.value, error: L.error + R.error, depth: Math.max(L.depth, R.depth) }
  }
  const s = simpson13(f, a, b)
  if (!s) return null
  return rec(a, b, s.fa, s.fm, s.fb, s.value, 0)
}

/**
 * 固定间距复合 Simpson（4 的倍数个子区间）。
 *
 * 这是交叉验证的另一侧：它对**有限个**等距采样求和，因此当采样步长与函数
 * 周期可比时，结果会明显偏离 —— 两个独立实现的差距正好暴露混叠。
 * 子区间数按区间长度与「每 512 段一个」的基准自适应，上限 4096，
 * 这样一次求值就能把分辨率推到 512 段，而不会被误判成误差很大。
 */
function uniformSimpson(f, a, b, maxPanels = 4096) {
  const L = b - a
  if (!isNum(L) || Math.abs(L) < 1e-15) return 0
  let n = 512
  while (n < maxPanels && Math.abs(L) / n > 1e-3) n *= 2
  n = Math.max(4, Math.min(maxPanels, n))
  if (n % 2 === 1) n += 1
  const h = L / n
  let sum = f(a) + f(b)
  if (!isNum(sum)) return null
  for (let i = 1; i < n; i += 1) {
    const v = f(a + i * h)
    if (!isNum(v)) return null
    sum += v * (i % 2 === 0 ? 2 : 4)
  }
  const out = (sum * h) / 3
  return isNum(out) ? out : null
}

/**
 * 自适应 Simpson 积分（带交叉验证）。
 *
 * @param {(t:number)=>number} f
 * @param {number} a 下限
 * @param {number} b 上限（可小于 a，结果取负）
 * @param {Object} [opts]
 * @param {number} [opts.tol] 绝对误差目标
 * @param {number} [opts.maxDepth] 最大递归深度
 * @param {number[]} [opts.breakAt] 已知间断点，强制在此分段
 * @param {(t:number)=>number} [opts.rightFn] 右单侧延拓（t ≥ break 时用）
 * @param {(t:number)=>number} [opts.leftFn] 左单侧延拓（t ≤ break 时用）
 * @returns {{ok:boolean,value:number|null,error:number|null,evals:number,status:string,note:string}}
 *   status ∈ ok | coarse | failed | exhausted | uncertain | invalid
 */
export function integrateAdaptive(f, a, b, opts = {}) {
  const tol = Math.max(Number(opts.tol ?? 1e-10), 0)
  const maxDepth = Math.max(2, Number(opts.maxDepth ?? 18))
  const breaks = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []
  const rightFn = typeof opts.rightFn === 'function' ? opts.rightFn : null
  const leftFn = typeof opts.leftFn === 'function' ? opts.leftFn : null

  const fail = (status, note, extra = {}) => ({
    ok: false,
    value: null,
    error: null,
    evals: 0,
    status,
    note,
    ...extra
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
  if (lo === hi) return { ok: true, value: 0, error: 0, evals: 0, status: 'ok', note: '' }

  // 把 breakAt 里落在区间内部的点插进来，强制在间断处断开
  const cuts = [lo]
  for (const t of breaks) if (t > lo && t < hi) cuts.push(t)
  cuts.push(hi)
  cuts.sort((p, q) => p - q)

  // 端点恰好落在已知分段点上：这时没有「内部断点」，但积分上限 / 下限本身
  // 就是那个无定义的点。端点只贡献零测度，必须用单侧延拓把它算进去，
  // 否则 ∫₀^{t*} a dt 会因为「被积函数在端点处是 NaN」而整段失败。
  const atSegEnd = (x) => breaks.some((b) => Math.abs(x - b) < 1e-12)
  const endpointRight = atSegEnd(lo) ? rightFn : null
  const endpointLeft = atSegEnd(hi) ? leftFn : null

  const budget = Math.max(20000, 6000 * (cuts.length + 1))
  const ctx = { evals: 0, invalid: false, exhausted: false }

  // 分段点处的取值策略：
  //   原函数在该点可能无定义（制动模型 a(t*) 就是 NaN），
  //   但积分需要的是**单侧极限**，不是一个「在这一点上有没有定义」的判断。
  // 这里只影响积分内部，stateAt 读到的仍然是原函数 —— 该点依然「不存在」。
  const inSegment = (x, xa, xb) => {
    if (Math.abs(x - xa) < 1e-12) {
      if (rightFn && (xa !== lo || endpointRight)) return rightFn(x)
    }
    if (Math.abs(x - xb) < 1e-12) {
      if (leftFn && (xb !== hi || endpointLeft)) return leftFn(x)
    }
    return f(x)
  }

  const ev = (x, xa, xb) => {
    ctx.evals += 1
    if (ctx.evals > budget) {
      ctx.exhausted = true
      return NaN
    }
    const v = inSegment(x, xa, xb)
    return isNum(v) ? v : NaN
  }

  const recurse = (xa, xb, fa, fm, fb, whole, depth, segTol = tol) => {
    const m = (xa + xb) / 2
    const lm = (xa + m) / 2
    const rm = (m + xb) / 2
    const flm = ev(lm, xa, xb)
    const frm = ev(rm, xa, xb)
    if (!isNum(flm) || !isNum(frm)) {
      ctx.invalid = true
      return { value: whole, error: Infinity, saturated: false }
    }
    const left = ((m - xa) / 6) * (fa + 4 * flm + fm)
    const right = ((xb - m) / 6) * (fm + 4 * frm + fb)
    const sum = left + right
    const delta = sum - whole
    if (depth >= maxDepth || Math.abs(delta) <= 15 * segTol) {
      // 深度用尽但误差还没达标：这是「细分到极限仍未收敛」，不能算成功
      const saturated = depth >= maxDepth && Math.abs(delta) > 15 * segTol
      return { value: sum + delta / 15, error: Math.abs(delta) / 15, saturated }
    }
    const L = recurse(xa, m, fa, flm, fm, left, depth + 1, segTol)
    const R = recurse(m, xb, fm, frm, fb, right, depth + 1, segTol)
    return {
      value: L.value + R.value,
      error: L.error + R.error,
      saturated: L.saturated || R.saturated
    }
  }

  let total = 0
  let totalErr = 0
  let anySaturated = false
  let anyFailed = false

  for (let i = 1; i < cuts.length; i += 1) {
    const xa = cuts[i - 1]
    const xb = cuts[i]
    if (xa === xb) continue
    const segF = (x) => inSegment(x, xa, xb)
    // 与分段点相邻的子区间：端点处的「跳跃」是分段本身造成的，
    // 不是被积函数在该段上不光滑。段长已经很小，用放宽的容差即可，
    // 否则会一直细分到深度上限，并把一个正确的结果误判成「未收敛」。
    const touchesBreak = (xa !== lo && breaks.some((b) => Math.abs(b - xa) < 1e-12)) ||
      (xb !== hi && breaks.some((b) => Math.abs(b - xb) < 1e-12))
    const segTol = touchesBreak ? Math.max(tol, 1e-13 * Math.max(1, Math.abs(xb - xa)) * 1e6) : tol
    const s = simpson13(segF, xa, xb)
    if (!s) {
      anyFailed = true
      continue
    }
    const r = recurse(xa, xb, s.fa, s.fm, s.fb, s.value, 0, segTol)
    total += r.value
    totalErr += r.error
    if (r.saturated) anySaturated = true
  }

  if (anyFailed) {
    return fail(
      'failed',
      '积分区间内存在函数值不可用的点（无定义或超出数值范围），积分无法完成。',
      { evals: ctx.evals }
    )
  }
  if (ctx.exhausted) {
    return fail('exhausted', '积分求值次数超出预算，未能收敛，结果不可信。', { evals: ctx.evals })
  }
  if (!isNum(total)) return fail('failed', '积分结果不是有限数。', { evals: ctx.evals })

  // ---- 交叉验证：换一套完全不同的采样策略再算一遍 ----
  // 只在「整段光滑、没有内部断点」时有意义：
  //   一旦区间里含分段点，等距采样会跨过断点，而那正是分段本身要回避的；
  //   此时两侧策略的差异来自断点，不是混叠，不能据此判不确定。
  let cross = null
  let crossNote = ''
  const interiorBreaks = cuts.length > 2
  if (!interiorBreaks) {
    const segF = (x) => inSegment(x, lo, hi)
    const u1 = uniformSimpson(segF, lo, hi, 512)
    const u2 = uniformSimpson(segF, lo, hi, 4096)
    const nv = naiveSimpson(segF, lo, hi, tol, maxDepth)
    cross = { uniform: u1, uniformFine: u2, naive: nv ? nv.value : null }
    const selfSpread = isNum(u1) && isNum(u2) ? Math.abs(u1 - u2) : 0
    const spread = Math.max(
      isNum(u1) ? Math.abs(u1 - total) : 0,
      isNum(u2) ? Math.abs(u2 - total) : 0,
      nv && isNum(nv.value) ? Math.abs(nv.value - total) : 0
    )
    const guard = Math.max(200 * Math.max(totalErr, tol), 1e-6 * Math.max(Math.abs(total), 1))

    if (isNum(u1) && isNum(u2) && selfSpread > guard) {
      // 连等距细采样自己都不收敛 ⇒ 这个尺度上根本无法可靠积分，宁可不给数
      return fail(
        'uncertain',
        '被积函数在该区间上振荡得太快：两套独立求积策略、以及等距采样的两种密度给出的结果互不一致，' +
          '无法可靠给出积分值。请缩小积分区间，或改用更光滑的模型。',
        { evals: ctx.evals, cross }
      )
    }
    if (isNum(u2) && spread > guard) {
      crossNote =
        '两套独立的求积策略给出了不同的结果：函数在这个尺度上振荡得太快，' +
        '用稀疏采样求和会被混叠骗到，这里采用「等距细采样」一侧的值。'
      total = u2
      // 误差估计：用两种采样密度之差 + 自适应一侧的估计
      totalErr = Math.max(totalErr, selfSpread, isNum(u1) ? Math.abs(u1 - u2) : 0, tol)
      ctx.aliased = true
    }
  } else {
    cross = { skipped: '区间内含分段点，交叉验证不适用' }
  }

  if (anySaturated) {
    return {
      ok: false,
      value: sign * total,
      error: totalErr,
      evals: ctx.evals,
      status: 'exhausted',
      note:
        '递归细分到最大深度仍未达到目标精度，结果只是近似（常见于极陡、振荡或存在奇点的被积函数）。',
      cross
    }
  }

  const rel = totalErr / Math.max(Math.abs(total), 1e-12)
  return {
    ok: true,
    value: sign * total,
    error: totalErr,
    evals: ctx.evals,
    status: rel > 1e-4 ? 'coarse' : 'ok',
    note: crossNote,
    cross
  }
}

/**
 * 沿一串升序时间点做累计积分，返回每个点上的 ∫_{t0}^{t} f。
 *
 * 失败语义（v0.4.1 修正）：一旦某个区间失败，**后面的点一律为 null**，
 * 而不是保留初始的 0 —— 用 0 填充等于把「不知道」画成「知道」。
 *
 * @returns {{values:Array<number|null>, ok:boolean, failIndex:number, note:string}}
 */
export function cumulativeIntegral(f, ts, opts = {}) {
  const breaks = Array.isArray(opts.breakAt) ? opts.breakAt.filter(isNum) : []
  const n = Array.isArray(ts) ? ts.length : 0
  const values = new Array(n).fill(null)
  if (n === 0) return { values, ok: true, failIndex: -1, note: '' }
  if (typeof f !== 'function') {
    return { values, ok: false, failIndex: 0, note: '缺少被积函数' }
  }
  if (!isNum(ts[0])) return { values, ok: false, failIndex: 0, note: '时间网格起点不可用' }

  let acc = 0
  values[0] = 0
  for (let i = 1; i < n; i += 1) {
    const a = ts[i - 1]
    const b = ts[i]
    if (!isNum(a) || !isNum(b) || b <= a) {
      return { values, ok: false, failIndex: i, note: '时间网格不单调或含非有限值' }
    }
    const r = integrateAdaptive(f, a, b, {
      tol: Math.max(1e-12, (opts.tol ?? 1e-10) * Math.max(1, Math.abs(acc))),
      maxDepth: 14,
      breakAt: breaks,
      rightFn: opts.rightFn,
      leftFn: opts.leftFn
    })
    if (!r.ok) {
      return { values, ok: false, failIndex: i, note: r.note || '累计积分失败' }
    }
    acc += r.value
    values[i] = acc
  }
  return { values, ok: true, failIndex: -1, note: '' }
}

// ---------------------------------------------------------------- 数值微分

/** 判定步长是否在双精度下「有意义」 */
function stepUsable(x, h) {
  return isNum(h) && h !== 0 && Number.isFinite(h) && x + h !== x && x - h !== x
}

/**
 * 二阶数值导数（中心二阶差分 + 一次 Richardson 外推）。
 *
 * 步长可以被调用方指定；不指定时自动挑一档。
 * **不宣称**二阶差分的最优步长一定比一阶小：三阶差分公式的最优步长量级是
 * ε^(1/3)，二阶中心差分是 ε^(1/4)，谁大谁小取决于公式与场合。
 *
 * @param {(t:number)=>number} f
 * @param {number} x
 * @param {Object} [opts]
 * @param {number} [opts.h] 指定步长；给 0 / 非有限 / 被浮点吃掉时返回无效
 * @param {boolean} [opts.fixed] true ⇒ 严格使用给定步长（不做 Richardson，也不上浮）
 */
export function secondDerivative(f, x, opts = {}) {
  const invalid = (note) => ({ ok: false, value: null, error: null, h: null, method: '', note })
  if (typeof f !== 'function' || !isNum(x)) return invalid('参数无效')

  const fixed = Boolean(opts.fixed)
  const hIn = opts.h
  const scale = Math.max(1, Math.abs(x))

  let h = null
  if (hIn !== undefined && hIn !== null) {
    const raw = Math.abs(Number(hIn))
    if (!Number.isFinite(raw) || raw === 0) return invalid('步长必须是非零有限数')
    if (!stepUsable(x, raw)) return invalid('步长小于该点的浮点分辨率（x ± h 在双精度下仍等于 x）')
    h = raw
  } else {
    // 默认步长：ε^(1/4) ≈ 1.2e-4 量级，这是二阶中心差分的典型最优量级
    for (const c of [Math.pow(EPS, 0.25), 1e-4, 1e-3]) {
      if (stepUsable(x, c * scale)) {
        h = c * scale
        break
      }
    }
    if (h === null) return invalid('该点附近找不到可用的差分步长（浮点分辨率不足）')
  }

  const d2 = (hh) => {
    if (!stepUsable(x, hh)) return null
    const fp = f(x + hh)
    const f0 = f(x)
    const fm = f(x - hh)
    if (!isNum(fp) || !isNum(f0) || !isNum(fm)) return null
    return (fp - 2 * f0 + fm) / (hh * hh)
  }

  if (fixed) {
    const v = d2(h)
    if (v === null) return invalid('函数在邻域内取值不可用')
    // 固定步长下「误差」只能给一个由舍入噪声推出的下限，不能报成收敛误差
    const noise = (4 * EPS * 4 * Math.max(Math.abs(f(x) || 0), 1)) / (h * h)
    return {
      ok: true,
      value: v,
      error: noise,
      h,
      method: '固定步长二阶中心差分',
      note: '固定步长结果，误差下限由舍入噪声 4ε|f|/h² 估计，不是收敛误差。'
    }
  }

  const a = d2(h)
  const b = d2(h / 2)
  if (a === null || b === null) return invalid('函数在邻域内取值不可用')
  // Richardson：二阶差分的截断误差是 O(h²)，用 h 与 h/2 消掉主项
  const rich = (4 * b - a) / 3
  const spread = Math.abs(b - a)
  const value = isNum(rich) ? rich : b
  return {
    ok: true,
    value,
    error: Math.max(spread, 8 * EPS * Math.max(Math.abs(value), 1)),
    h,
    method: '中心二阶差分 + Richardson',
    note: ''
  }
}

// ---------------------------------------------------------------- 零点

/**
 * 在 [a,b] 上找 f 的零点。
 *
 * 必须把「孤立零点」和「恒为零的区间」分开：
 *  - 孤立零点（含变号点）才是折返点候选；
 *  - 恒为零的整段是**持续静止**，把它当成几百个零点会让积分被切成
 *    几百段，还会把「静止」误报成「反复折返」。
 *
 * @returns {{points:number[], intervals:Array<[number,number]>}}
 */
export function findZeros(f, a, b, opts = {}) {
  const count = Math.max(64, Number(opts.count ?? 800))
  const tol = Number(opts.tol ?? 1e-12)
  const points = []
  const intervals = []
  if (!isNum(a) || !isNum(b) || b <= a || typeof f !== 'function') {
    return { points, intervals }
  }

  const dx = (b - a) / count
  const xs = []
  const ys = []
  for (let i = 0; i <= count; i += 1) {
    const x = i === count ? b : a + i * dx
    xs.push(x)
    ys.push(f(x))
  }

  // 找出「连续为零」的采样段：长度 ≥ 2 视为恒零区间
  let runStart = -1
  const flushRun = (endIndex) => {
    if (runStart < 0) return
    const len = endIndex - runStart + 1
    if (len >= 2) {
      intervals.push([xs[runStart], xs[endIndex]])
    } else {
      points.push(xs[runStart])
    }
    runStart = -1
  }

  for (let i = 0; i <= count; i += 1) {
    const y = ys[i]
    const zero = isNum(y) && y === 0
    if (zero) {
      if (runStart < 0) runStart = i
    } else {
      flushRun(i - 1)
    }
  }
  flushRun(count)

  // 变号点：二分细化
  for (let i = 1; i <= count; i += 1) {
    const y0 = ys[i - 1]
    const y1 = ys[i]
    if (!isNum(y0) || !isNum(y1) || y0 === 0 || y1 === 0) continue
    if (y0 * y1 >= 0) continue
    let lo = xs[i - 1]
    let hi = xs[i]
    let flo = y0
    for (let k = 0; k < 80; k += 1) {
      const mid = (lo + hi) / 2
      const fmid = f(mid)
      if (!isNum(fmid)) break
      if (fmid === 0) {
        lo = mid
        hi = mid
        break
      }
      if (flo * fmid < 0) {
        hi = mid
      } else {
        lo = mid
        flo = fmid
      }
      if (hi - lo <= tol * Math.max(1, Math.abs(mid))) break
    }
    points.push((lo + hi) / 2)
  }

  points.sort((p, q) => p - q)
  const dedup = []
  for (const z of points) {
    if (!dedup.length || Math.abs(z - dedup[dedup.length - 1]) > 1e-9 * Math.max(1, Math.abs(z))) {
      dedup.push(z)
    }
  }
  return { points: dedup, intervals }
}

// ---------------------------------------------------------------- 运动状态

/**
 * 判断「加速 / 减速 / 匀速 / 静止」。
 *
 * 关键约定（教学上最容易错的地方）：
 *  - 加速度为负**不等于**减速。判据是 v 与 a 是否同号。
 *  - v = 0 时不能直接说加速或减速，必须先确定是瞬时静止、折返还是持续静止。
 *  - **相对判零只用于「这个数是不是小到可以当作 0」，不能反过来证明
 *    物体静止或函数恒为零。** 是否静止由模型（邻域与整段）决定，
 *    这里的返回只是「在该模型尺度下速度可以忽略」。
 *
 * @param {number} v 速度
 * @param {number} a 加速度
 * @param {{vScale:number,aScale:number,vTol:number,aTol:number}} scales
 */
export function classifyMotion(v, a, scales = {}) {
  if (!isNum(v) || !isNum(a)) return { kind: 'unknown', label: '状态未知', note: '' }
  const vTol = Number(scales.vTol ?? 1e-9 * Math.max(Number(scales.vScale ?? 1), Number.MIN_VALUE))
  const aTol = Number(scales.aTol ?? 1e-9 * Math.max(Number(scales.aScale ?? 1), Number.MIN_VALUE))

  const vZero = Math.abs(v) <= vTol
  const aZero = Math.abs(a) <= aTol

  if (vZero && aZero) {
    return {
      kind: 'rest',
      label: '速度与加速度都可忽略',
      note: '在这个模型的量级下速度与加速度都小到可以当作 0。是否为「静止」还要看邻域（见速度为零的性质）。'
    }
  }
  if (vZero) {
    return {
      kind: 'instant-rest',
      label: '瞬时静止',
      note: '此刻速度为 0，但加速度不为 0：下一瞬间就会动起来。这里既不算加速也不算减速。'
    }
  }
  if (aZero) return { kind: 'uniform', label: '匀速', note: '加速度为 0，速度保持不变。' }

  const same = v * a > 0
  return {
    kind: same ? 'accelerating' : 'decelerating',
    label: same ? '加速' : '减速',
    note: same
      ? '速度与加速度同号，速率 |v| 在增大。'
      : '速度与加速度异号，速率 |v| 在减小 —— 注意这跟「加速度是负的」不是一回事。'
  }
}

/**
 * 判断 t 处「速度为 0」的性质：瞬时静止 / 折返点 / 持续静止 / 停止 / 起步。
 *
 * 只看一个点的 v = 0 是判断不出来的，必须回到模型本身看邻域：
 *  - 左右邻域的速度都恒为 0        → 持续静止
 *  - 左邻域在动、右邻域恒为 0      → 停下并保持静止（制动模型）
 *  - 左邻域恒为 0、右邻域在动      → 起步
 *  - 左右邻域速度都不为 0 且变号   → 折返点
 *  - 左右邻域速度都不为 0 且同号   → 瞬时静止，没有折返
 *
 * 定义域端点单独处理：t = tmin 没有左邻域、t = tmax 没有右邻域，
 * 不能因为「看不见另一侧」就默认它不动。
 */
export function stationaryKindAt(model, t) {
  const st = model.stateAt(t)
  if (!st || !isNum(st.v)) return { kind: 'unknown', note: '速度不可用。' }
  const vTol = model.scales.vTol
  if (Math.abs(st.v) > vTol) return { kind: 'moving', note: '' }

  const [tmin, tmax] = model.domain
  const span = Math.max((tmax - tmin) * 1e-3, 1e-9)
  const sample = (x) => (x < tmin - 1e-12 || x > tmax + 1e-12 ? null : model.stateAt(x))
  const right = [1, 0.5, 0.2].map((k) => sample(t + span * k)).filter(Boolean)
  const left = [1, 0.5, 0.2].map((k) => sample(t - span * k)).filter(Boolean)

  const allZero = (list) =>
    list.length > 0 && list.every((s) => isNum(s.v) && Math.abs(s.v) <= vTol)
  const allMoving = (list) =>
    list.length > 0 && list.every((s) => isNum(s.v) && Math.abs(s.v) > vTol)

  const atLeftEdge = Math.abs(t - tmin) <= span * 1e-6
  const atRightEdge = Math.abs(t - tmax) <= span * 1e-6

  const leftZero = left.length ? allZero(left) : null
  const rightZero = right.length ? allZero(right) : null

  // 定义域端点单独处理：t = tmin 没有左邻域、t = tmax 没有右邻域，
  // 不能因为「看不见另一侧」就默认它不动。
  //   - 只有右侧可见：右侧在动 ⇒ 起步；右侧不动 ⇒ 持续静止
  //   - 只有左侧可见：左侧在动 ⇒ 停下；左侧不动 ⇒ 持续静止
  if (atLeftEdge && !left.length) {
    if (right.length && rightZero === false) {
      return {
        kind: 'starting',
        note: '这是定义域的起点（时刻 tmin），速度为 0，随后开始运动：属于起步一类，而不是折返。'
      }
    }
    return { kind: 'interval', note: '定义域起点处速度就是 0，且之后一直为 0：这是持续静止。' }
  }
  if (atRightEdge && !right.length) {
    if (left.length && leftZero === false) {
      return {
        kind: 'stopping',
        note: '这是定义域的终点（时刻 tmax），速度恰好降到 0 并停止：属于停下，而不是折返。'
      }
    }
    return { kind: 'interval', note: '定义域终点处速度为 0，此前也一直为 0：这是持续静止。' }
  }

  if (leftZero && rightZero) {
    return { kind: 'interval', note: '一段区间内速度都为 0：这是持续静止，不是折返。' }
  }
  if (rightZero && (leftZero === false || left.length === 0)) {
    return {
      kind: 'stopping',
      note: '从这一刻起速度保持为 0：物体停下并保持静止，没有折返。'
    }
  }
  if (leftZero && (rightZero === false || right.length === 0)) {
    return { kind: 'starting', note: '此前速度一直为 0，从这一刻开始运动：这是起步，不是折返。' }
  }

  const l = left.length ? left[0].v : null
  const r = right.length ? right[0].v : null
  if (isNum(l) && isNum(r) && l * r < 0) {
    return { kind: 'turning', note: '速度在这里变号：这是折返点，运动方向反转。' }
  }
  if (!isNum(l) && allMoving(right)) {
    return { kind: 'starting', note: '这是定义域的起点，速度为 0，随后开始运动。' }
  }
  if (!isNum(r) && allMoving(left)) {
    return { kind: 'stopping', note: '这是定义域的终点，速度为 0，此前一直在运动。' }
  }
  return {
    kind: 'instant',
    note: '只有这一刻速度为 0，前后速度同号：瞬时静止，没有折返。'
  }
}

/**
 * 给界面用的最终运动标签。
 * v ≈ 0 时一律以模型判断为准，绝不直接说「加速」或「减速」。
 */
export function motionLabelAt(model, t) {
  const st = model.stateAt(t)
  if (!st || !isNum(st.v)) {
    return { kind: 'unknown', label: '状态未知', note: st?.note ?? '' }
  }
  if (Math.abs(st.v) <= model.scales.vTol) {
    const sk = stationaryKindAt(model, t)
    const labels = {
      interval: '持续静止',
      stopping: '停下并保持静止',
      starting: '起步（瞬时静止）',
      turning: '折返点（瞬时静止）',
      instant: '瞬时静止',
      unknown: '状态未知',
      moving: '状态未知'
    }
    return { kind: sk.kind, label: labels[sk.kind] ?? '瞬时静止', note: sk.note }
  }
  if (!isNum(st.a)) {
    return { kind: 'unknown', label: '加速度不存在', note: st.note }
  }
  return classifyMotion(st.v, st.a, model.scales)
}

// ---------------------------------------------------------------- 模型

export const MODEL_INFO = {
  A: {
    id: 'A',
    title: '模型 A：给定位置 s(t)',
    given: 's(t)',
    formula: 'v = s′(t)，a = v′(t) = s″(t)',
    hint: '先有位置，再用求导读出速度与加速度。'
  },
  B: {
    id: 'B',
    title: '模型 B：给定速度 v(t) 与初位置 s₀',
    given: 'v(t), s₀',
    formula: 's(t) = s₀ + ∫₀ᵗ v(τ)dτ，a = v′(t)',
    hint: '已知速度，位置由积分累加得到；加速度仍由求导得到。'
  },
  C: {
    id: 'C',
    title: '模型 C：给定加速度 a(t)、v₀、s₀',
    given: 'a(t), v₀, s₀',
    formula: 'v(t) = v₀ + ∫₀ᵗ a(τ)dτ，s(t) = s₀ + ∫₀ᵗ v(τ)dτ',
    hint: '只给加速度，速度和位置都要靠两次积分「攒」出来。'
  }
}

/**
 * 建立运动学模型。
 *
 * @param {Object} spec
 * @param {'A'|'B'|'C'} spec.kind
 * @param {(t:number)=>number} spec.source 模型给定的那个函数（A→s，B→v，C→a）
 * @param {(t:number)=>number} [spec.s] 解析位置（预设提供；缺省则数值积分）
 * @param {(t:number)=>number} [spec.v] 解析速度
 * @param {(t:number)=>number} [spec.a] 解析加速度
 * @param {(t:number)=>number} [spec.aRight] 加速度的右单侧延拓（t ≥ break 时用）
 * @param {(t:number)=>number} [spec.aLeft] 加速度的左单侧延拓（t ≤ break 时用）
 * @param {number} [spec.s0]
 * @param {number} [spec.v0]
 * @param {[number,number]} spec.domain
 * @param {boolean} [spec.analytic] 是否有闭式解
 * @param {Array<{t:number,kind:string,note:string,positionDifferentiable?:boolean,velocityDifferentiable?:boolean}>} [spec.breaks]
 *        已知的异常点。`positionDifferentiable` / `velocityDifferentiable` 明确
 *        区分「位置可导但速度不可导」这种情形（制动模型的 t*）。
 */
export function createKinematics(spec = {}) {
  const kind = spec.kind === 'B' || spec.kind === 'C' ? spec.kind : 'A'
  const domain = Array.isArray(spec.domain) && spec.domain.length === 2 ? spec.domain : [0, 10]
  const t0 = domain[0]
  const analytic = Boolean(spec.analytic) && typeof spec.s === 'function'
  const s0 = Number(spec.s0 ?? 0)
  const v0 = Number(spec.v0 ?? 0)
  const source = typeof spec.source === 'function' ? spec.source : null
  const breaks = Array.isArray(spec.breaks) ? spec.breaks : []
  const breakTimes = breaks.map((b) => Number(b.t)).filter(isNum)
  const aRight = typeof spec.aRight === 'function' ? spec.aRight : null
  const aLeft = typeof spec.aLeft === 'function' ? spec.aLeft : null

  // ---- 三种模型各自的取值函数 ----
  let sFn = null
  let vFn = null
  let aFn = null

  if (analytic) {
    sFn = spec.s
    vFn = typeof spec.v === 'function' ? spec.v : null
    aFn = typeof spec.a === 'function' ? spec.a : null
  }

  const call = (fn, t) => {
    if (typeof fn !== 'function') return NaN
    try {
      const v = fn(t)
      return isNum(v) ? v : NaN
    } catch {
      return NaN
    }
  }

  // 数值路径：模型只给一个函数，其余全部靠积分 / 微分推出来
  const numericV = (t) => {
    if (!source) return NaN
    if (kind === 'A') {
      const r = numericFirstDerivative(source, t)
      return r.ok ? r.value : NaN
    }
    if (kind === 'B') return source(t)
    const r = integrateAdaptive(source, t0, t, { tol: 1e-9, breakAt: breakTimes })
    return r.ok ? v0 + r.value : NaN
  }

  const numericS = (t) => {
    if (kind === 'A') return source ? source(t) : NaN
    const r = integrateAdaptive(numericV, t0, t, { tol: 1e-8, breakAt: breakTimes })
    return r.ok ? s0 + r.value : NaN
  }

  const numericA = (t) => {
    if (kind === 'C') return source ? source(t) : NaN
    const r = numericFirstDerivative(numericV, t)
    return r.ok ? r.value : NaN
  }

  if (!analytic) {
    sFn = numericS
    vFn = numericV
    aFn = numericA
  }

  /**
   * 该时刻是否是已知分段点，以及那一处的可导性约定。
   * 默认：位置可导（加速度存在但需另行判断时由 spec 明确），速度不可导。
   */
  const breakAtTime = (t) =>
    breaks.find((b) => isNum(b.t) && Math.abs(t - b.t) < 1e-9 * Math.max(1, Math.abs(b.t))) ?? null

  /**
   * 当前时刻的物理状态。
   *
   * 四级 status：
   *  - ok        三个量都可用
   *  - singular  位置与速度可用，只有加速度不存在（速度换段）
   *  - uncertain 没有闭式解，全部由数值推导得到
   *  - undefined 连位置或速度都算不出来（超出定义域 / 定义域外）
   */
  const stateAt = (t) => {
    if (!isNum(t)) {
      return { t: NaN, s: null, v: null, a: null, status: 'undefined', note: '时间不是有限数' }
    }
    if (t < domain[0] - 1e-12 || t > domain[1] + 1e-12) {
      return {
        t,
        s: null,
        v: null,
        a: null,
        status: 'undefined',
        note: `t = ${t} 超出模型定义域 [${domain[0]}, ${domain[1]}]，该时刻没有定义。`
      }
    }
    const s = call(sFn, t)
    const v = call(vFn, t)
    const a = call(aFn, t)

    let status = 'ok'
    let note = ''
    if (!isNum(s) || !isNum(v)) {
      status = 'undefined'
      note = '该时刻的位置或速度不可用（超出定义域，或数值推导失败）。'
    } else if (!isNum(a)) {
      // 位置和速度都有，只有加速度不存在 —— 制动模型在 t* 处就是这样：
      // 速度换段，左导数是 −b，右导数是 0，加速度根本没有定义。
      status = 'singular'
      note = '该时刻位置与速度可用，但加速度不存在：速度函数在这里换段。'
    } else if (!analytic) {
      status = 'uncertain'
      note = '该模型没有闭式解，速度与加速度由数值微分 / 数值积分得到，数值仅供对照。'
    }

    const broken = breakAtTime(t)
    if (broken) {
      // 分段点：速度一定不可导；位置是否可导由预设明确声明
      if (status === 'ok') status = 'singular'
      note = broken.note || note
    }

    return { t, s, v, a, status, note, breakKind: broken?.kind ?? null }
  }

  // ---- 整体量级（用于相对判零，不用绝对阈值）----
  const probeCount = 240
  let vMax = 0
  let aMax = 0
  let sMin = Infinity
  let sMax = -Infinity
  for (let i = 0; i <= probeCount; i += 1) {
    const t = t0 + ((domain[1] - t0) * i) / probeCount
    const st = stateAt(t)
    if (isNum(st.v)) vMax = Math.max(vMax, Math.abs(st.v))
    if (isNum(st.a)) aMax = Math.max(aMax, Math.abs(st.a))
    if (isNum(st.s)) {
      sMin = Math.min(sMin, st.s)
      sMax = Math.max(sMax, st.s)
    }
  }
  const scales = {
    vScale: vMax > 0 ? vMax : 1,
    aScale: aMax > 0 ? aMax : 1,
    vTol: vMax > 0 ? 1e-9 * vMax : 1e-9,
    aTol: aMax > 0 ? 1e-9 * aMax : 1e-9,
    sMin: Number.isFinite(sMin) ? sMin : 0,
    sMax: Number.isFinite(sMax) ? sMax : 1
  }

  // ---- 折返点 / 零速时刻 ----
  const zeroScan = (() => {
    if (typeof vFn !== 'function') return { points: [], intervals: [] }
    return findZeros((t) => call(vFn, t), t0, domain[1], { count: 1200 })
  })()
  const zeroTimes = zeroScan.points
  const restIntervals = zeroScan.intervals

  /**
   * 积分用的加速度函数。
   *
   * **只在积分内部**用单侧延拓：分段点处原函数是 NaN（加速度不存在），
   * 但左单侧的极限是存在的，积分完全可以算。这只影响 `∫a dt`，
   * 不改变 `stateAt(t*)`（那里仍然如实报告「不存在」）。
   */
  const aIntegrand = (x) => {
    const v = call(aFn, x)
    if (isNum(v)) return v
    if (aRight) {
      const r = call(aRight, x)
      if (isNum(r)) return r
    }
    if (aLeft) {
      const l = call(aLeft, x)
      if (isNum(l)) return l
    }
    return NaN
  }

  const allBreaks = () => breakTimes.concat(zeroTimes)

  const model = {
    kind,
    analytic,
    domain: [domain[0], domain[1]],
    t0,
    s0,
    v0,
    breaks,
    breakTimes,
    scales,
    zeroTimes,
    /** 速度恒为 0 的时间区间（持续静止） */
    restIntervals,
    stateAt,
    /** 位移：位置的增量（解析模型直接用模型值） */
    displacementTo(t) {
      const a = stateAt(t0)
      const b = stateAt(t)
      if (!isNum(a.s) || !isNum(b.s)) return null
      return b.s - a.s
    },
    /**
     * 数值积分得到的位移 ∫v dt —— 与上面那条完全独立。
     * 时间越界时返回 null（不给一个「负的位移」）。
     */
    integralVTo(t) {
      if (!isNum(t) || t < domain[0] - 1e-12 || t > domain[1] + 1e-12) return null
      const r = integrateAdaptive((x) => call(vFn, x), t0, t, {
        tol: 1e-10,
        breakAt: allBreaks()
      })
      return r.ok ? r.value : null
    },
    /** 累计路程 ∫|v| dt —— 永远不会随时间减小，且恒非负 */
    pathTo(t) {
      if (!isNum(t) || t < domain[0] - 1e-12 || t > domain[1] + 1e-12) return null
      const r = integrateAdaptive((x) => Math.abs(call(vFn, x)), t0, t, {
        tol: 1e-10,
        breakAt: allBreaks()
      })
      if (!r.ok) return null
      return Math.max(0, r.value)
    },
    /**
     * 速度增量 ∫a dt。
     *
     * 分段点处加速度不存在，但它**是可积的**：∫a dt 等于各段单侧值的积分之和。
     * 因此这里用单侧延拓计算，而不是返回 null（v0.4.0 的错误行为）。
     */
    integralATo(t) {
      if (!isNum(t) || t < domain[0] - 1e-12 || t > domain[1] + 1e-12) return null
      const r = integrateAdaptive(aIntegrand, t0, t, {
        tol: 1e-10,
        breakAt: allBreaks(),
        rightFn: aRight ?? undefined,
        leftFn: aLeft ?? undefined
      })
      return r.ok ? r.value : null
    },
    /**
     * 沿时间网格采样三图数据。
     *
     * 位移、路程、速度增量**一律相对于物理初始时刻 t0**，不随横轴视图缩放
     * 重新归零 —— 视图只决定画哪一段，不改变物理量的零点。
     */
    sampleSeries(tmin = domain[0], tmax = domain[1], count = 360) {
      const n = Math.max(2, Math.floor(count))
      const span = tmax - tmin
      const ts = []
      for (let i = 0; i < n; i += 1) ts.push(i === n - 1 ? tmax : tmin + (span * i) / (n - 1))

      // 已知分段点必须作为采样点出现，且它在加速度列上是 NaN ——
      // 这样三图里加速度曲线会在 t* 处**真的断开**，而不是画一条虚假的连接线。
      for (const bt of breakTimes) {
        if (bt > tmin + 1e-12 && bt < tmax - 1e-12 && !ts.some((x) => Math.abs(x - bt) < 1e-12)) {
          ts.push(bt)
        }
      }
      ts.sort((p, q) => p - q)

      const s = []
      const v = []
      const a = []
      const statuses = []
      for (const t of ts) {
        const st = stateAt(t)
        s.push(isNum(st.s) ? st.s : NaN)
        v.push(isNum(st.v) ? st.v : NaN)
        a.push(isNum(st.a) ? st.a : NaN)
        statuses.push(st.status)
      }

      const breakAt = allBreaks()

      // 累计量从物理起点 t0 一直到 tmax（而不是从视图左端）
      const grid = []
      const pre = []
      const steps = Math.max(2, Math.floor(count))
      if (t0 < tmin - 1e-12) {
        const m = Math.max(2, Math.floor((steps * (tmin - t0)) / Math.max(span, 1e-12)))
        for (let i = 0; i < m; i += 1) pre.push(t0 + ((tmin - t0) * i) / m)
      }
      for (const t of ts) {
        if (!pre.length || t > pre[pre.length - 1] + 1e-15) grid.push(t)
      }
      const full = pre.concat(grid)
      // 分段点插进累计网格：cumulativeIntegral 要求网格严格递增，
      // 而在断点处跨段积分会把两侧混起来，必须在此断开。
      for (const bt of breakTimes) {
        if (bt > t0 + 1e-12 && bt < tmax - 1e-12 && !full.some((x) => Math.abs(x - bt) < 1e-12)) {
          full.push(bt)
        }
      }
      full.sort((p, q) => p - q)
      const uniq = []
      for (const x of full) {
        if (!uniq.length || x > uniq[uniq.length - 1] + 1e-14) uniq.push(x)
      }

      const disp = cumulativeIntegral((x) => call(vFn, x), uniq, { breakAt, tol: 1e-11 })
      const path = cumulativeIntegral((x) => Math.abs(call(vFn, x)), uniq, {
        breakAt,
        tol: 1e-11
      })
      const dv = cumulativeIntegral(aIntegrand, uniq, {
        breakAt,
        tol: 1e-11,
        rightFn: aRight ?? undefined,
        leftFn: aLeft ?? undefined
      })

      // 里程非负且不减：累计积分理论上保证，这里再兜一次底（只压平，不补 0）
      const pathValues = path.values.map((x, i) => {
        if (!isNum(x)) return null
        const prev = i > 0 && isNum(path.values[i - 1]) ? path.values[i - 1] : 0
        return Math.max(x, prev, 0)
      })

      // 把累计量按时刻对齐回 ts（网格里多了前置段与分段点）
      const lookup = (arr) => {
        let j = 0
        return ts.map((t) => {
          while (j + 1 < uniq.length && uniq[j + 1] <= t + 1e-12) j += 1
          return arr[j] ?? null
        })
      }
      return {
        ts,
        s,
        v,
        a,
        statuses,
        t0,
        displacement: lookup(disp.values),
        path: lookup(pathValues),
        deltaV: lookup(dv.values),
        ok: disp.ok && path.ok && dv.ok,
        failIndex: Math.max(disp.failIndex, path.failIndex, dv.failIndex),
        note: disp.note || path.note || dv.note || ''
      }
    },
    /**
     * 微积分闭环的独立验证。
     *
     * 「解析」一侧是模型自己的闭式表达式；「数值」一侧用完全不同的算法：
     *  - v = s′        → 对 s 做自适应数值微分
     *  - a = v′        → 对 v 做自适应数值微分
     *  - Δs = ∫v dt    → 对 v 做自适应数值积分
     *  - Δv = ∫a dt    → 对 a 做自适应数值积分（分段点用单侧延拓）
     *
     * **位置与速度的可导性分开判断。** 制动模型在 t* 处：
     *   s′(t*) = v(t*) = 0（位置可导，左导数与右导数都是 0），
     *   v′(t*) 不存在（左 −b、右 0），
     *   但 ∫a dt 依然可算，等于 −8。
     */
    verifyClosure(t) {
      const rows = []
      const st = stateAt(t)
      const st0 = stateAt(t0)
      const breakAt = allBreaks()
      const broken = breakAtTime(t)

      const push = (id, label, exact, numeric, note = '') => {
        const diff = isNum(exact) && isNum(numeric) ? numeric - exact : null
        const scale = isNum(exact) ? Math.max(Math.abs(exact), model.scales.vScale, 1e-12) : null
        rows.push({
          id,
          label,
          exact: isNum(exact) ? exact : null,
          numeric: isNum(numeric) ? numeric : null,
          diff,
          rel: isNum(diff) && isNum(scale) ? Math.abs(diff) / scale : null,
          note
        })
      }

      const inDomain = isNum(t) && t >= domain[0] - 1e-12 && t <= domain[1] + 1e-12

      if (analytic) {
        // 位置可导性：分段点默认位置可导（左导数 = 右导数 = v(t*)），可被预设覆盖。
        // 但中心差商在分段点会跨到另一侧的公式上，于是报出 O(h) 量级的假偏差
        // （实测 6.7e-5，而真值是 0）。这里改用**不对称差商**：既然已经知道
        // 该点是分段点，就用左/右各自一侧的差商，再把两者平均 —— 这正是
        // 左导数 = 右导数时的正确算法。
        const posDiff = broken ? broken.positionDifferentiable !== false : true
        let dv
        if (!posDiff) {
          dv = { ok: false, note: '该时刻位置函数不可导。' }
        } else if (broken) {
          const h = 1e-6 * Math.max(1, Math.abs(t))
          if (!stepUsable(t, h)) {
            dv = { ok: false, note: '浮点分辨率不足，无法做不对称差商。' }
          } else {
            const sL = (call(sFn, t) - call(sFn, t - h)) / h
            const sR = (call(sFn, t + h) - call(sFn, t)) / h
            if (isNum(sL) && isNum(sR)) {
              dv = { ok: true, value: (sL + sR) / 2, h, oneSided: { left: sL, right: sR } }
            } else {
              dv = { ok: false, note: '分段点两侧的差商不可用。' }
            }
          }
        } else {
          dv = numericFirstDerivative((x) => call(sFn, x), t)
        }
        push('v=s′', 'v(t) = s′(t)', st.v, dv.ok ? dv.value : null,
          dv.ok
            ? broken
              ? `该时刻是分段点，用左右不对称差商：左 ${dv.oneSided.left.toExponential(3)}、右 ${dv.oneSided.right.toExponential(3)}（位置在这里可导）。`
              : ''
            : dv.note || '数值微分失败')

        // 速度可导性：分段点默认不可导（左右导数不同）
        const velDiff = broken ? broken.velocityDifferentiable === true : true
        const da = velDiff
          ? numericFirstDerivative((x) => call(vFn, x), t)
          : { ok: false, note: '该时刻速度函数不可导，加速度不存在（但加速度仍然可积）。' }
        push('a=v′', 'a(t) = v′(t)', st.a, da.ok ? da.value : null, da.ok ? '' : da.note || '数值微分失败')

        const iv = integrateAdaptive((x) => call(vFn, x), t0, t, { tol: 1e-11, breakAt })
        push(
          'Δs=∫v',
          's(t) − s(0) = ∫₀ᵗ v dτ',
          isNum(st.s) && isNum(st0.s) ? st.s - st0.s : null,
          iv.ok ? iv.value : null,
          iv.ok ? '' : iv.note
        )

        const ia = integrateAdaptive(aIntegrand, t0, t, {
          tol: 1e-11,
          breakAt,
          rightFn: aRight ?? undefined,
          leftFn: aLeft ?? undefined
        })
        push(
          'Δv=∫a',
          'v(t) − v(0) = ∫₀ᵗ a dτ',
          isNum(st.v) && isNum(st0.v) ? st.v - st0.v : null,
          ia.ok ? ia.value : null,
          ia.ok
            ? broken && !isNum(st.a)
              ? '加速度在该时刻不存在，但它的积分仍然存在（分段点只贡献零测度）。'
              : ''
            : ia.note
        )
      } else {
        // 数值模型：没有独立的解析值可对照，只报告数值一侧
        const dv = numericFirstDerivative((x) => call(sFn, x), t)
        push('v=s′', 'v(t) 与 s′(t) 的数值估计', st.v, dv.ok ? dv.value : null,
          '同一模型的两条数值路径，只作一致性参考')
        const da = numericFirstDerivative((x) => call(vFn, x), t)
        push('a=v′', 'a(t) 与 v′(t) 的数值估计', st.a, da.ok ? da.value : null,
          da.ok ? '同一模型的两条数值路径，只作一致性参考' : '对数值速度再求导噪声过大，这里不给数值对照')
        push('Δs=∫v', 's(t) − s(0) 与 ∫₀ᵗ v dτ', model.displacementTo(t), model.integralVTo(t),
          '两条数值路径，只作一致性参考')
        push('Δv=∫a', 'v(t) − v(0) 与 ∫₀ᵗ a dτ',
          isNum(st.v) && isNum(st0.v) ? st.v - st0.v : null,
          model.integralATo(t), '两条数值路径，只作一致性参考')
      }

      return {
        t,
        analytic,
        inDomain,
        positionDifferentiable: broken ? broken.positionDifferentiable !== false : true,
        velocityDifferentiable: broken ? broken.velocityDifferentiable === true : true,
        rows
      }
    }
  }

  return model
}

/**
 * 一阶数值导数。
 *
 * 两种模式：
 *  - **固定步长**（`opts.h` 给定）：按调用方要求算一个差商，误差只给
 *    舍入噪声下限，并明确标注「这是实验用的差商，不是导数」；
 *  - **自适应**（不给 h）：步长阶梯 + Richardson + 跨尺度一致性校验。
 *
 * 步长为 0、非有限、或 `x ± h === x` 时返回无效状态，
 * **绝不返回 `ok: true, value: NaN`**。
 */
export function numericFirstDerivative(f, x, opts = {}) {
  const invalid = (note) => ({ ok: false, value: null, error: null, h: null, method: '', note })
  if (typeof f !== 'function' || !isNum(x)) return invalid('参数无效')

  const scale = Math.max(1, Math.abs(x))

  const central = (h) => {
    const fp = f(x + h)
    const fm = f(x - h)
    if (!isNum(fp) || !isNum(fm)) return null
    const q = (fp - fm) / (2 * h)
    return isNum(q) ? q : null
  }

  // ---- 固定步长模式 ----
  if (opts.h !== undefined && opts.h !== null) {
    const raw = Math.abs(Number(opts.h))
    if (!Number.isFinite(raw) || raw === 0) return invalid('步长必须是非零有限数')
    if (!stepUsable(x, raw)) {
      return invalid('步长小于该点的浮点分辨率（x ± h 在双精度下仍等于 x），差商没有意义')
    }
    const q = central(raw)
    if (q === null) return invalid('函数在邻域内取值不可用')
    const fscale = Math.max(Math.abs(f(x) || 0), 1)
    return {
      ok: true,
      value: q,
      error: (8 * EPS * fscale) / (2 * raw),
      h: raw,
      method: '固定步长中心差分',
      note: '这是按指定步长算出的差商，只用于观察步长的影响，不等于该点的导数。'
    }
  }

  // ---- 自适应模式 ----
  const ladder = [1e-4, 1e-5, 1e-6, 1e-7].map((k) => k * scale).filter((h) => stepUsable(x, h))
  if (!ladder.length) {
    return invalid('该点附近找不到可用的差分步长（浮点分辨率不足）')
  }

  let fallback = null
  let fallbackH = null
  for (const h of ladder) {
    const q1 = central(h)
    const q2 = central(h / 2)
    if (q1 === null || q2 === null) continue
    const rich = (4 * q2 - q1) / 3
    if (!isNum(rich)) continue
    if (fallback === null) {
      fallback = rich
      fallbackH = h
    }
    const spread = Math.abs(q2 - q1)
    // 相邻两个尺度的差必须显著小于结果本身，否则说明还没进入渐近区
    if (spread <= 0.05 * Math.max(Math.abs(rich), Number.MIN_VALUE)) {
      return {
        ok: true,
        value: rich,
        error: spread,
        h,
        method: '自适应中心差分 + Richardson',
        note: ''
      }
    }
  }
  if (fallback === null) return invalid('函数在邻域内取值不可用')
  return {
    ok: true,
    value: fallback,
    error: null,
    h: fallbackH,
    method: '自适应中心差分 + Richardson',
    note: '不同步长给出的导数不一致，该数值只作参考。'
  }
}
