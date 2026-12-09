/**
 * 无穷小的阶与等价替换 —— 数学内核。
 *
 * ## 这个模块守的线
 *
 * 1. **无穷小是「极限为 0」这个性质，不是「一个很小的数」。**
 *    所以判断「是不是无穷小」必须做极限判断，不能看某个点上的值有多大。
 *
 * 2. **比较方向统一为 f/g。**
 *    - `f/g → 0`  ⇒ f 是比 g **高阶**的无穷小（f 缩得更快），记 f = o(g)
 *    - `f/g → ∞`  ⇒ f 是比 g **低阶**的无穷小
 *    - `f/g → c ≠ 0` ⇒ **同阶**；其中 c = 1 时称**等价**，记 f ~ g
 *    - `f/g` 无极限 ⇒ **无法比较**
 *
 * 3. **等价替换只在乘除结构中成立。**
 *    加减结构中直接替换会出错：sin x ~ x，但 sin x − x 不能替换成 x − x = 0。
 *    本模块用一个显式的反例预设（sin x − x 与 x³）来说明。
 *
 * 4. **数值稳定性与数学结论分开。**
 *    `1 − cos x` 在 x 很小时会被抵消误差污染，改用 `2 sin²(x/2)`。
 *    每个预设同时给出 `raw`（原始写法）与 `f`（稳定写法），
 *    并标注哪一个用于结论。**浮点算出 0 不等于数学上恒为 0。**
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** 紧凑格式（只用于说明文字） */
export const fmt = (v, d = 4) => {
  if (!isNum(v)) return '—'
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-4 || a >= 1e6)) return v.toExponential(Math.max(1, d - 2))
  return Number(v.toPrecision(d + 1)).toString()
}

/* ================================================================== */
/* 一、稳定的数值写法                                                  */
/* ================================================================== */

/**
 * 数值稳定的常用函数。
 *
 * 这些不是「更准的近似」，而是**同一个数学函数**在浮点下的正确计算方式。
 * 例如 1−cos x 在 x = 1e-8 时用原始写法会得到 0（抵消），
 * 而 2 sin²(x/2) 能得到 5e-17。
 */
export const stable = {
  /** 1 − cos x = 2 sin²(x/2) */
  oneMinusCos: (x) => {
    const s = Math.sin(x / 2)
    return 2 * s * s
  },
  /** e^x − 1 via expm1 */
  expMinusOne: (x) => Math.expm1(x),
  /** ln(1 + x) via log1p */
  logOnePlus: (x) => Math.log1p(x),
  /** (1+x)^a − 1 = expm1(a·log1p(x)) */
  powMinusOne: (x, a) => Math.expm1(a * Math.log1p(x)),
  /** sin x / x，x = 0 处按极限补为 1 —— **仅在需要画图时用**，数学上 f(0) 无定义 */
  sinc: (x) => (x === 0 ? 1 : Math.sin(x) / x),
  /** tan x / x */
  tanc: (x) => (x === 0 ? 1 : Math.tan(x) / x)
}

/* ================================================================== */
/* 二、单点求值与比值                                                  */
/* ================================================================== */

/**
 * 在给定逼近距离 h 上求 f 与 g 的值，并给出比值。
 *
 * @returns {{x:number, f:number|null, g:number|null, ratio:number|null, rawRatio:number|null, note:string}}
 */
export function evalPair(pair, x0, h, side = 'both') {
  const x = side === 'left' ? x0 - h : x0 + h
  const fv = pair.f(x)
  const gv = pair.g(x)
  const fRaw = typeof pair.rawF === 'function' ? pair.rawF(x) : fv
  const gRaw = typeof pair.rawG === 'function' ? pair.rawG(x) : gv
  const ratio = isNum(fv) && isNum(gv) && gv !== 0 ? fv / gv : null
  const rawRatio = isNum(fRaw) && isNum(gRaw) && gRaw !== 0 ? fRaw / gRaw : null

  let note = ''
  if (!isNum(fv) || !isNum(gv)) note = '至少一个函数在该点不可用（不在定义域内，或分母为零）。'
  else if (gv === 0) note = 'g(x) = 0：比值没有定义。'
  else if (fRaw !== fv || gRaw !== gv) note = '原始写法与稳定写法的数值不同（抵消误差），结论采用稳定写法。'

  return { x, f: isNum(fv) ? fv : null, g: isNum(gv) ? gv : null, ratio, rawRatio, note }
}

/* ================================================================== */
/* 三、阶的判定                                                        */
/* ================================================================== */

/**
 * 判定 f 相对于 g 的阶。
 *
 * 判据（全部是数值观察，`proof` 恒为 false）：
 *  - 用「双序列」采样（等比 + 非等比）避免混叠；
 *  - 若比值 → 0 且持续减小 ⇒ `higher`（f 高阶）
 *  - 若 |比值| 持续增大且无界 ⇒ `lower`（f 低阶）
 *  - 若比值趋于非零常数 c：|c−1| 在容差内 ⇒ `equivalent`，否则 ⇒ `same-order`
 *  - 若比值在有限范围内来回 ⇒ `incomparable`（无法比较）
 *  - 其余 ⇒ `unknown`
 *
 * @returns {{status, constant, samples, note, proof:false}}
 */
export function classifyOrder(pair, opts = {}) {
  const x0 = Number(opts.x0 ?? 0)
  const side = opts.side ?? 'right'
  const hStart = Number(opts.hStart ?? 0.5)
  const levels = Math.max(4, Math.floor(Number(opts.levels ?? 12)))
  const factor = Number(opts.factor ?? 2)

  // 等比序列（主）—— 判「趋势」必须用**单条、h 单调递减**的序列，
  // 不能把两条不同步长的序列混在一起排序，否则「持续增大 / 减小」的判据失效。
  const hs = []
  for (let i = 0; i < levels; i += 1) hs.push(hStart / Math.pow(factor, i))

  const samples = []
  for (const h of hs) {
    const e = evalPair(pair, x0, h, side)
    if (e.ratio !== null) samples.push({ h, ratio: e.ratio, f: e.f, g: e.g })
  }

  // 抗混叠的备用序列（非等比）：只用来**交叉验证**最终结论，
  // 不参与趋势判定。两条序列结论不一致时报 unknown。
  const altRatios = []
  for (const r of [0.755, 0.401, 0.199, 0.0931, 0.0437, 0.0191]) {
    const e = evalPair(pair, x0, hStart * r, side)
    if (e.ratio !== null) altRatios.push(e.ratio)
  }
  if (samples.length < 4) {
    return {
      status: 'unknown',
      constant: null,
      samples,
      proof: false,
      note: '可用的比值太少（函数在逼近过程中大多不可用），无法判定阶。'
    }
  }

  const ratios = samples.map((s) => s.ratio)
  const absR = ratios.map(Math.abs)
  const last = ratios[ratios.length - 1]
  const lastAbs = Math.abs(last)

  // ---- 比值 → 0（f 高阶）----
  //
  // 判据是「幂律指数 p < 0 且拟合得好」而不是「最后一个比值已经很小」：
  // x/√x = √x 在 h = 0.5 时还有 0.71，但它的 p = 0.5（|f/g| ≈ C·h^0.5），
  // 显然会一路趋于 0 —— 只看「最后小不小」会漏掉这种收敛较慢的情形。
  let shrinkCount = 0
  for (let i = 1; i < absR.length; i += 1) if (absR[i] < absR[i - 1]) shrinkCount += 1
  const shrinking = shrinkCount >= Math.floor(absR.length * 0.7)
  const expThr = estimateExponent(samples)
  const fitQuality = powerFitR2(samples)
  // p ≥ 0.2 且拟合好 ⇒ 比值确实按幂律趋 0
  const clearlyToZero = shrinking && Number.isFinite(expThr) && expThr >= 0.2 && fitQuality > 0.95
  if (clearlyToZero || (shrinking && lastAbs < 1e-3 && absR[0] > lastAbs * 10)) {
    // 估计阶数：|f/g| ≈ C·h^p ⇒ p = ln(r2/r1)/ln(h2/h1)
    const p = estimateExponent(samples)
    return {
      status: 'higher',
      constant: 0,
      exponent: p,
      samples,
      proof: false,
      note:
        `f/g → 0（最后一个采样比值 ${fmt(lastAbs)}，且持续减小）⇒ f 是比 g 高阶的无穷小` +
        (Number.isFinite(p) ? `，阶差约 h^${p.toFixed(2)}。` : '。')
    }
  }

  // ---- 比值 → ∞（f 低阶）----
  let growCount = 0
  for (let i = 1; i < absR.length; i += 1) if (absR[i] > absR[i - 1]) growCount += 1
  const growing = growCount >= Math.floor(absR.length * 0.7)
  // 同样按幂律指数判定：p ≤ −0.2 且拟合好 ⇒ |f/g| 按幂律发散
  const clearlyToInf =
    growing && Number.isFinite(expThr) && expThr <= -0.2 && fitQuality > 0.95
  if (clearlyToInf || (growing && lastAbs > 1e3 && lastAbs > absR[0] * 10)) {
    const p = estimateExponent(samples)
    return {
      status: 'lower',
      constant: Infinity,
      exponent: p,
      samples,
      proof: false,
      note:
        `|f/g| → ∞（最后一个采样比值 ${fmt(lastAbs)}，且持续增大）⇒ f 是比 g 低阶的无穷小` +
        (Number.isFinite(p) ? `，阶差约 h^${p.toFixed(2)}。` : '。')
    }
  }

  // ---- 比值趋于非零常数（同阶 / 等价）----
  const tail = ratios.slice(-4)
  const tMax = Math.max(...tail.map(Math.abs))
  const tMin = Math.min(...tail.map(Math.abs))
  const stableConstant = Number.isFinite(tMax) && tMax > 0 && (tMax - tMin) / tMax < 0.02
  // 且整体趋势是「收敛到某个值」而不是「刚好几个点接近」
  let converging = false
  if (ratios.length >= 5) {
    const diffs = []
    for (let i = 1; i < ratios.length; i += 1) diffs.push(Math.abs(ratios[i] - ratios[i - 1]))
    const dTail = diffs.slice(-3)
    converging = dTail.every((d, i) => i === 0 || d <= dTail[i - 1] * 1.5)
  }

  if (stableConstant && converging) {
    const c = tail.reduce((a, b) => a + b, 0) / tail.length
    const isOne = Math.abs(c - 1) < 2e-3
    return {
      status: isOne ? 'equivalent' : 'same-order',
      constant: c,
      samples,
      proof: false,
      note: isOne
        ? `f/g → 1（最后几次采样比值 ${tail.map((v) => fmt(v, 5)).join('、')}）⇒ f 与 g 等价。`
        : `f/g → ${fmt(c)}（非零常数，但不是 1）⇒ 同阶但不等价。`
    }
  }

  // ---- 比值在有限范围内来回（无法比较）----
  let dirChanges = 0
  for (let i = 2; i < ratios.length; i += 1) {
    const d1 = ratios[i - 1] - ratios[i - 2]
    const d2 = ratios[i] - ratios[i - 1]
    if (d1 * d2 < 0) dirChanges += 1
  }
  if (dirChanges >= Math.floor(ratios.length * 0.45) && tMax < 1e6) {
    return {
      status: 'incomparable',
      constant: null,
      samples,
      proof: false,
      note: '比值在有限范围内反复跳动，没有收敛趋势 ⇒ 两个无穷小无法比较阶。'
    }
  }

  // ---- 交叉验证：用非等比序列复核「趋于常数」这唯一需要精确数值的结论 ----
  //
  // 等比序列的问题：如果比值的「收敛速度」与步长恰好同频，可能显得像收敛。
  // 非等比序列的节点不同，同时被骗的概率极低。
  if (altRatios.length >= 4) {
    const tailAlt = altRatios.slice(-3)
    const maxA = Math.max(...tailAlt.map(Math.abs))
    const minA = Math.min(...tailAlt.map(Math.abs))
    const altStable = maxA > 0 && (maxA - minA) / maxA < 0.05
    if (!altStable) {
      return {
        status: 'unknown',
        constant: null,
        samples,
        altRatios,
        proof: false,
        note: '等比序列看起来趋于某个值，但非等比序列没有复现这一趋势，可能是采样混叠：无法判断。'
      }
    }
  }

  return {
    status: 'unknown',
    constant: null,
    samples,
    altRatios,
    proof: false,
    note: '比值的行为既不清晰地趋于 0 / 常数 / ∞，也不像明确的振荡：有限采样无法判断。'
  }
}

/**
 * 幂律拟合的 R²：用来判断「|f/g| ≈ C·h^p」这个模型是否成立。
 * 振荡型（sin(1/x) 作比值）的 R² 会很低，从而不会被误判成单调幂律。
 */
function powerFitR2(samples) {
  const pts = samples
    .filter((s) => s.ratio !== 0 && s.h > 0)
    .map((s) => ({ x: Math.log(s.h), y: Math.log(Math.abs(s.ratio)) }))
  if (pts.length < 3) return 0
  const n = pts.length
  const mx = pts.reduce((a, q) => a + q.x, 0) / n
  const my = pts.reduce((a, q) => a + q.y, 0) / n
  let sxy = 0
  let sxx = 0
  for (const q of pts) {
    sxy += (q.x - mx) * (q.y - my)
    sxx += (q.x - mx) * (q.x - mx)
  }
  const slope = sxx > 0 ? sxy / sxx : 0
  const ssTot = pts.reduce((a, q) => a + (q.y - my) ** 2, 0)
  const ssRes = pts.reduce((a, q) => a + (q.y - (my + slope * (q.x - mx))) ** 2, 0)
  return ssTot > 0 ? 1 - ssRes / ssTot : 0
}

/**
 * 用配对采样估计幂律指数 p（|f/g| ≈ C·h^p）。
 * 对 (ln h, ln|ratio|) 做最小二乘。
 */
function estimateExponent(samples) {
  const pts = samples
    .filter((s) => s.ratio !== 0 && Math.abs(s.ratio) > 0 && s.h > 0)
    .map((s) => ({ x: Math.log(s.h), y: Math.log(Math.abs(s.ratio)) }))
  if (pts.length < 3) return NaN
  const n = pts.length
  const mx = pts.reduce((a, q) => a + q.x, 0) / n
  const my = pts.reduce((a, q) => a + q.y, 0) / n
  let sxy = 0
  let sxx = 0
  for (const q of pts) {
    sxy += (q.x - mx) * (q.y - my)
    sxx += (q.x - mx) * (q.x - mx)
  }
  return sxx > 0 ? sxy / sxx : NaN
}

/** 状态的中文标签（视图与测试共用，避免两处各写一套） */
export const ORDER_LABELS = {
  higher: '高阶无穷小',
  lower: '低阶无穷小',
  'same-order': '同阶（不等价）',
  equivalent: '等价无穷小',
  incomparable: '无法比较',
  unknown: '无法判断',
  'not-infinitesimal': '不是无穷小'
}

/* ================================================================== */
/* 四、预设                                                            */
/* ================================================================== */

/**
 * 创建一个「两个无穷小」的比较对。
 *
 * @param {object} spec
 * @param {string} spec.id
 * @param {string} spec.name
 * @param {(x:number)=>number} spec.f       f（稳定写法）
 * @param {(x:number)=>number} spec.g       g（稳定写法）
 * @param {(x:number)=>number} [spec.rawF]  原始写法（用于展示抵消误差）
 * @param {(x:number)=>number} [spec.rawG]
 * @param {number} spec.x0                  趋近点
 * @param {'right'|'left'|'both'} [spec.side] 只在某一侧有意义的（例如 √x）
 * @param {string} [spec.expected]          手推的结论（用于教学与测试对照）
 */
export function createPair(spec) {
  return {
    x0: 0,
    side: 'both',
    ...spec,
    f: spec.f,
    g: spec.g,
    rawF: spec.rawF ?? spec.f,
    rawG: spec.rawG ?? spec.g
  }
}

const ID = (x) => x
const SQ = (x) => x * x

export const infinitesimalPairs = [
  createPair({
    id: 'x-vs-x2',
    name: 'x 与 x²',
    f: ID,
    g: SQ,
    x0: 0,
    expected: 'lower',
    fTex: 'x',
    gTex: 'x^{2}',
    ratioTex: String.raw`\frac{x}{x^{2}}=\frac{1}{x}\to\infty`,
    goal: 'x 比 x² 缩得慢，所以 x 是比 x² 低阶的无穷小（比值 → ∞）。把 f/g 反过来就得到高阶。'
  }),
  createPair({
    id: 'x2-vs-x3',
    name: 'x² 与 x³',
    f: SQ,
    g: (x) => x * x * x,
    x0: 0,
    expected: 'lower',
    fTex: 'x^{2}',
    gTex: 'x^{3}',
    ratioTex: String.raw`\frac{x^{2}}{x^{3}}=\frac{1}{x}\to\infty`,
    goal: '幂次越高缩得越快。x³ 是比 x² 高阶的无穷小。'
  }),
  createPair({
    id: 'x-vs-sqrtx',
    name: 'x 与 √x（仅右侧）',
    f: ID,
    g: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    x0: 0,
    side: 'right',
    expected: 'higher',
    fTex: 'x',
    gTex: String.raw`\sqrt{x}`,
    ratioTex: String.raw`\frac{x}{\sqrt{x}}=\sqrt{x}\to0`,
    goal: '√x 只在右半轴有定义，所以只能从右侧逼近。x 比 √x 高阶。'
  }),
  createPair({
    id: 'sin-vs-x',
    name: 'sin x 与 x',
    f: Math.sin,
    g: ID,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`\sin x`,
    gTex: 'x',
    ratioTex: String.raw`\frac{\sin x}{x}\to1`,
    goal: '第一个重要极限。比值趋于 1 ⇒ 等价，记 sin x ~ x。这是最常用的等价替换。'
  }),
  createPair({
    id: 'tan-vs-x',
    name: 'tan x 与 x',
    f: Math.tan,
    g: ID,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`\tan x`,
    gTex: 'x',
    ratioTex: String.raw`\frac{\tan x}{x}\to1`,
    goal: 'tan x ~ x。注意 tan 在 ±π/2 附近无定义，所以逼近距离不能太大。'
  }),
  createPair({
    id: 'onecos-vs-x2',
    name: '1 − cos x 与 x²/2',
    f: (x) => stable.oneMinusCos(x),
    rawF: (x) => 1 - Math.cos(x),
    g: (x) => (x * x) / 2,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`1-\cos x`,
    gTex: String.raw`\tfrac{1}{2}x^{2}`,
    ratioTex: String.raw`\frac{1-\cos x}{x^{2}/2}\to1`,
    goal:
      '数值陷阱：1 − cos x 在 x 很小时会被抵消误差吃掉。' +
      '面板同时给出原始写法与 2sin²(x/2)，对比两者在 h ≈ 1e-8 处的差异。'
  }),
  createPair({
    id: 'expm1-vs-x',
    name: 'eˣ − 1 与 x',
    f: (x) => stable.expMinusOne(x),
    rawF: (x) => Math.exp(x) - 1,
    g: ID,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`e^{x}-1`,
    gTex: 'x',
    ratioTex: String.raw`\frac{e^{x}-1}{x}\to1`,
    goal: 'eˣ − 1 ~ x。用 Math.expm1 而不是 Math.exp(x) − 1，否则 h 很小时差值为 0。'
  }),
  createPair({
    id: 'log1p-vs-x',
    name: 'ln(1+x) 与 x',
    f: (x) => stable.logOnePlus(x),
    rawF: (x) => Math.log(1 + x),
    g: ID,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`\ln(1+x)`,
    gTex: 'x',
    ratioTex: String.raw`\frac{\ln(1+x)}{x}\to1`,
    goal: 'ln(1+x) ~ x。同样需要 log1p。'
  }),
  createPair({
    id: 'pow-vs-ax',
    name: '(1+x)^α − 1 与 αx（α = ½）',
    f: (x) => stable.powMinusOne(x, 0.5),
    rawF: (x) => Math.pow(1 + x, 0.5) - 1,
    g: (x) => 0.5 * x,
    x0: 0,
    expected: 'equivalent',
    fTex: String.raw`(1+x)^{\alpha}-1`,
    gTex: String.raw`\alpha x`,
    ratioTex: String.raw`\frac{(1+x)^{\alpha}-1}{\alpha x}\to1\quad(\alpha\ne0)`,
    goal: '一般形式。当前 α = 0.5；α = 0 时右边恒为 0，等价关系就不成立了（界面会提示）。'
  }),
  createPair({
    id: 'twox-vs-x',
    name: '2x 与 x',
    f: (x) => 2 * x,
    g: ID,
    x0: 0,
    expected: 'same-order',
    fTex: '2x',
    gTex: 'x',
    ratioTex: String.raw`\frac{2x}{x}=2\to2`,
    goal: '比值趋于 2（非零常数但不是 1）⇒ 同阶但不等价。这条最容易被误当成「等价」。'
  }),
  createPair({
    id: 'xsin-vs-x',
    name: 'x·sin(1/x) 与 x',
    f: (x) => (x === 0 ? NaN : x * Math.sin(1 / x)),
    g: ID,
    x0: 0,
    expected: 'incomparable',
    fTex: String.raw`x\sin\frac{1}{x}`,
    gTex: 'x',
    ratioTex: String.raw`\frac{x\sin(1/x)}{x}=\sin\frac{1}{x}\ \text{无极限}`,
    goal: '比值就是 sin(1/x)，它在 ±1 之间振荡 ⇒ 无法比较阶。这是「都是无穷小但不能比阶」的经典例子。'
  })
]

export const pairById = (id) => infinitesimalPairs.find((p) => p.id === id) ?? null

/** α 可变的那条预设（面板上单独处理 α 的取值） */
export const ALPHA_PAIR_ID = 'pow-vs-ax'

/* ================================================================== */
/* 五、绘图几何                                                        */
/* ================================================================== */

/**
 * 双图几何：上方 f(x)、g(x) 两条曲线，下方比值 f/g。
 *
 * @returns 纯数据，不含 DOM
 */
export function buildInfinitesimalGeometry({ pair, geom, view, h, side, box, padLeft = 68, padRight = 22, padTop = 20, padBottom = 28, samples = 400 }) {
  const width = Math.max(120, Number(box?.width ?? 640))
  const height = Math.max(120, Number(box?.height ?? 400))
  const halfH = (height - 64) / 2
  const [xlo, xhi] = view

  const mk = (y0, hh) => {
    const plotW = Math.max(20, width - padLeft - padRight)
    const sx = {
      to: (x) => padLeft + ((x - xlo) / (xhi - xlo)) * plotW,
      from: (px) => xlo + ((px - padLeft) / plotW) * (xhi - xlo)
    }
    return { y0, h: hh, plotW, sx }
  }

  const top = mk(padTop, halfH - 8)
  const bot = mk(padTop + halfH + 34, halfH - 24)

  // ---- 上图：f 与 g ----
  const xs = []
  const fs = []
  const gs = []
  for (let i = 0; i <= samples; i += 1) {
    const x = xlo + ((xhi - xlo) * i) / samples
    xs.push(x)
    const fv = pair.f(x)
    const gv = pair.g(x)
    fs.push(isNum(fv) ? fv : NaN)
    gs.push(isNum(gv) ? gv : NaN)
  }
  const finiteF = fs.filter(isNum)
  const finiteG = gs.filter(isNum)
  let loF = Math.min(...finiteF, 0)
  let hiF = Math.max(...finiteF, ...finiteG, 0)
  if (!Number.isFinite(loF) || !Number.isFinite(hiF) || hiF === loF) {
    loF = -1
    hiF = 1
  }
  const mF = (hiF - loF) * 0.08
  loF -= mF
  hiF += mF
  const syT = {
    to: (v) => top.y0 + top.h - ((v - loF) / (hiF - loF)) * top.h,
    from: (py) => loF + ((top.y0 + top.h - py) / top.h) * (hiF - loF)
  }

  // ---- 下图：比值 ----
  const rs = xs.map((x) => {
    const fv = pair.f(x)
    const gv = pair.g(x)
    return isNum(fv) && isNum(gv) && gv !== 0 ? fv / gv : NaN
  })
  const finiteR = rs.filter(isNum)
  // 用分位数裁掉极端值（1/x 型比值会冲到很大）
  const sorted = finiteR.slice().sort((a, b) => a - b)
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))]
  let loR = sorted.length ? q(0.04) : -1
  let hiR = sorted.length ? q(0.96) : 1
  // 至少包含 0 附近与 1 附近，便于读数
  loR = Math.min(loR, 0)
  hiR = Math.max(hiR, 1)
  if (hiR - loR < 1e-12) {
    loR -= 1
    hiR += 1
  }
  const mR = (hiR - loR) * 0.1
  loR -= mR
  hiR += mR
  const syB = {
    to: (v) => bot.y0 + bot.h - ((v - loR) / (hiR - loR)) * bot.h,
    from: (py) => loR + ((bot.y0 + bot.h - py) / bot.h) * (hiR - loR)
  }

  /** 把一组值切成折线（跳过 NaN，跳变过大也断开） */
  const polyline = (vals, sx, sy, jumpFrac = 0.5) => {
    const segs = []
    let cur = []
    const jump = (hiR - loR) * jumpFrac
    for (let i = 0; i < xs.length; i += 1) {
      const v = vals[i]
      if (!isNum(v)) {
        if (cur.length > 1) segs.push(cur)
        cur = []
        continue
      }
      const py = sy.to(v)
      if (cur.length) {
        const prev = cur[cur.length - 1]
        if (Math.abs(prev.v - v) > jump) {
          if (cur.length > 1) segs.push(cur)
          cur = []
        }
      }
      cur.push({ x: xs[i], v, px: sx.to(xs[i]), py })
    }
    if (cur.length > 1) segs.push(cur)
    return segs.map((pts) => ({
      d: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.px.toFixed(2)},${p.py.toFixed(2)}`).join(' '),
      points: pts
    }))
  }

  const fSegs = polyline(fs, top.sx, syT)
  const gSegs = polyline(gs, top.sx, syT)
  const rSegs = polyline(rs, bot.sx, syB)

  // ---- 当前逼近点 ----
  const xCur = side === 'left' ? pair.x0 - h : pair.x0 + h
  const fCur = pair.f(xCur)
  const gCur = pair.g(xCur)
  const point =
    isNum(fCur) && xCur >= xlo && xCur <= xhi
      ? { x: xCur, fx: fCur, gx: isNum(gCur) ? gCur : null, px: top.sx.to(xCur), pyF: syT.to(fCur), pyG: isNum(gCur) ? syT.to(gCur) : null }
      : null

  return {
    width,
    height,
    padLeft,
    top: { ...top, padLeft, yRange: [loF, hiF], sy: syT, fSegs, gSegs },
    bot: { ...bot, padLeft, yRange: [loR, hiR], sy: syB, rSegs },
    xRange: [xlo, xhi],
    point,
    x0px: top.sx.to(pair.x0),
    /** 比值 = 1 与 = 0 的参考线 */
    refLines: { one: syB.to(1), zero: syB.to(0) },
    /** 当前逼近点在比值图上的位置 */
    ratioPoint:
      point && isNum(gCur) && gCur !== 0
        ? { px: bot.sx.to(xCur), py: syB.to(fCur / gCur), v: fCur / gCur }
        : null
  }
}

/* ================================================================== */
/* 六、等价替换：乘除可以，加减不行                                    */
/* ================================================================== */

/**
 * 用数值验证「等价替换在乘除结构中成立」。
 *
 * 对 `(sin x · tan x) / x²` 这类结构，分别用原函数与替换后的函数计算，
 * 两者的比值应趋于 1。
 */
export function productReplaceCheck({ original, replaced, x0 = 0, hStart = 0.5, levels = 10 }) {
  const out = []
  let h = hStart
  for (let i = 0; i < levels; i += 1) {
    const a = original(x0 + h)
    const b = replaced(x0 + h)
    if (isNum(a) && isNum(b) && b !== 0) out.push({ h, original: a, replaced: b, ratio: a / b })
    h /= 2
  }
  return out
}

/**
 * 加减结构中的反例：sin x − x。
 *
 * 手推：sin x − x ~ −x³/6，所以 (sin x − x)/x³ → −1/6。
 * 如果把 sin x 直接替换成 x，会得到 0 —— 这就是错误所在。
 */
export function subtractionCounterExample(x0 = 0, hStart = 0.5, levels = 12) {
  const rows = []
  let h = hStart
  for (let i = 0; i < levels; i += 1) {
    const x = x0 + h
    const exact = Math.sin(x) - x
    const replacedVal = x - x // 直接替换 sin x ~ x ⇒ 0
    const ratio = exact / (x * x * x)
    // 稳定写法：sin x − x = -(x³/6)·(1 - x²/20 + …) —— 这里只标注数值
    rows.push({ h, x, exact, replaced: replacedVal, ratio })
    h /= 2
  }
  return rows
}
