/**
 * 连续性与间断点分类 —— 数学内核。
 *
 * ## 三个条件必须分别检查
 *
 * f 在 x₀ 连续 ⇔
 *   ① f(x₀) 有定义；
 *   ② lim_{x→x₀} f(x) 存在（有限）；
 *   ③ 两者相等。
 *
 * 缺一不可，而且**每一条都要能单独说明是否成立** —— 只给一个
 * 「连续 / 不连续」的布尔值，学生无法知道自己错在哪一步。
 *
 * ## 定义域端点：相对连续性
 *
 * √x 在 x₀ = 0 处：左侧没有定义，所以「双侧极限」不存在。但按**相对于定义域**的
 * 连续性定义，它只需要右极限等于 f(0) —— 因此 √x 在 0 处**是连续的**（在它的定义域上）。
 *
 * 这是一个非常容易被判错的地方。本模块显式区分：
 *   - `two-sided`：普通的双侧连续
 *   - `left-continuous` / `right-continuous`：定义域端点上的单侧连续
 *   - `not-continuous`
 *
 * ## 间断点四分类（本模块采用的约定）
 *
 * | 类型 | 判据 |
 * | --- | --- |
 * | 可去 | 双侧极限存在且有限，但不等于 f(x₀)（或 f(x₀) 无定义） |
 * | 跳跃 | 左右极限都存在且有限，但**不相等** |
 * | 无穷 | 至少一侧趋于 ±∞ |
 * | 振荡 | 至少一侧在有限范围内来回，无极限 |
 *
 * 教材里的「第一类 / 第二类」按这个约定是：第一类 = 可去 + 跳跃（两侧极限都存在）；
 * 第二类 = 无穷 + 振荡 + 无法判断（至少一侧极限不存在）。
 *
 * ## 有限采样只能给候选
 *
 * `scanDiscontinuities` 在采样网格上找「疑似间断」的位置，再逐个分类。
 * 这只是**候选**：采样间距比间断尺度大的时候会漏。
 * 返回值的 `complete` 恒为 false，界面必须写明「只扫描了采样点附近的候选」。
 */

import { approachSamples, combineSides, estimateOneSided } from './functionLimit.js'

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

export const fmt = (v, d = 4) => {
  if (!isNum(v)) return '—'
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-4 || a >= 1e6)) return v.toExponential(Math.max(1, d - 2))
  return Number(v.toPrecision(d + 1)).toString()
}

/* ================================================================== */
/* 一、连续性判定                                                      */
/* ================================================================== */

export const CONTINUITY = {
  continuous: '连续',
  'left-continuous': '左连续（定义域端点）',
  'right-continuous': '右连续（定义域端点）',
  'not-continuous': '不连续',
  undefined: '该点不在定义域内'
}

/**
 * 在 x₀ 处判定连续性。
 *
 * @param {object} spec
 * @param {(x:number)=>number} spec.f
 * @param {number} spec.x0
 * @param {(x:number)=>number} [spec.original]  补定义之前的原函数（省略即不用补定义）
 * @param {object} [opts]  { hStart, domain: [lo,hi] }
 *
 * @returns {{
 *   status: string,
 *   defined: boolean,
 *   at: number|null,
 *   limit: object,          // combineSides 的结果
 *   condition1: boolean, condition2: boolean, condition3: boolean,
 *   domainEndpoint: 'left'|'right'|null,
 *   note: string
 * }}
 */
export function analyzeContinuity(spec, opts = {}) {
  const f = spec.f
  const x0 = spec.x0
  const hStart = Number(opts.hStart ?? Math.max(1e-3, Math.abs(x0) * 0.1 + 0.1))

  const at = f(x0)
  const defined = isNum(at)

  const left = estimateOneSided(approachSamples(f, x0, 'left', { hStart }))
  const right = estimateOneSided(approachSamples(f, x0, 'right', { hStart }))
  const limit = combineSides(left, right)

  // ---- 定义域端点判定 ----
  // 若一侧「完全无定义」（undefined），而另一侧有值，说明 x₀ 是定义域端点。
  let domainEndpoint = null
  if (left.status === 'undefined' && right.status !== 'undefined') domainEndpoint = 'left'
  else if (right.status === 'undefined' && left.status !== 'undefined') domainEndpoint = 'right'

  const condition1 = defined
  // 条件②：极限存在且有限。端点情形只要求那一侧的极限。
  const oneSidedValue = domainEndpoint === 'left' ? right : domainEndpoint === 'right' ? left : null
  const condition2 = domainEndpoint
    ? oneSidedValue.status === 'finite'
    : limit.status === 'finite' && limit.value !== null
  // 条件③：极限 = 函数值
  const limitValue = domainEndpoint ? (oneSidedValue.status === 'finite' ? oneSidedValue.value : null) : limit.value
  // 条件③：极限 = 函数值。
  //
  // 容差必须与**单侧数值估计本身的误差**匹配：极限那一栏是算出来的（Richardson 外推），
  // 典型相对误差在 1e-6 量级。用 1e-9 这种「机器精度式」的容差，
  // 会把 x² 在 1 处（估计 1.0000006 vs 真值 1）判成「不连续」。
  //
  // 用 1e-4 相对容差：比估计误差宽一个量级，但仍远小于任何真实的「函数值与极限不同」
  // （那类差异是 O(1) 量级的，例如 f(1) = 5 与极限 2）。
  const EQ_TOL = 1e-4
  // 两侧都接近 0 时（|x| 在 0 处的极限估计是 −2.7e-20）相对容差会失效，
  // 必须加一个绝对下限 —— 那是浮点噪声量级，不是「数学上允许的差异」。
  const ABS_FLOOR = 1e-12
  const condition3 =
    condition1 && condition2 && isNum(limitValue) && isNum(at)
      ? Math.abs(limitValue - at) <=
        EQ_TOL * Math.max(Math.abs(at), Math.abs(limitValue)) + ABS_FLOOR
      : false

  let status
  const notes = []
  if (!defined && !domainEndpoint) {
    status = 'not-continuous'
    notes.push('f(x₀) 没有定义（条件①不成立）。但极限仍可能存在 —— 先看极限那一栏。')
  } else if (domainEndpoint && !defined) {
    status = 'undefined'
    notes.push('该点是单侧定义域的端点，但函数在端点本身没有取值，因此谈不上连续。')
  } else if (!condition1) {
    status = 'not-continuous'
    notes.push('条件①不成立：f(x₀) 无定义。')
  } else if (!condition2) {
    status = 'not-continuous'
    notes.push(
      domainEndpoint
        ? `条件②不成立：定义域这一侧的极限不是有限值（${oneSidedValue.status}）。`
        : `条件②不成立：双侧极限不存在或不有限（${limit.status}）。`
    )
  } else if (!condition3) {
    status = 'not-continuous'
    notes.push(
      `条件③不成立：极限 ${fmt(limitValue)} ≠ f(x₀) = ${fmt(at)}。` +
        '这是可去间断点 —— 只要把 f(x₀) 改成极限值就能修好。'
    )
  } else {
    status = domainEndpoint === 'left' ? 'right-continuous' : domainEndpoint === 'right' ? 'left-continuous' : 'continuous'
    notes.push(
      domainEndpoint
        ? `三个条件在定义域内的那一侧都成立：这是${status === 'right-continuous' ? '右' : '左'}连续。` +
          '按「相对于定义域」的连续性定义，该函数在它的定义域上是连续的。'
        : '三个条件全部成立：双侧极限存在且等于函数值。'
    )
  }

  return {
    status,
    label: CONTINUITY[status] ?? status,
    defined,
    at: defined ? at : null,
    left,
    right,
    limit,
    limitValue: isNum(limitValue) ? limitValue : null,
    condition1,
    condition2,
    condition3,
    domainEndpoint,
    note: notes.join(' ')
  }
}

/* ================================================================== */
/* 二、间断点分类                                                      */
/* ================================================================== */

export const DISCONTINUITY = {
  removable: '可去间断点',
  jump: '跳跃间断点',
  infinite: '无穷间断点',
  oscillatory: '振荡间断点',
  unknown: '无法判断'
}

/** 教材约定：第一类 = 两侧极限都存在（可去 + 跳跃）；第二类 = 其余 */
export const DISCONTINUITY_CLASS = {
  removable: '第一类',
  jump: '第一类',
  infinite: '第二类',
  oscillatory: '第二类',
  unknown: '未定'
}

/**
 * 对给定的 x₀ 分类间断点类型。
 *
 * 前提：函数在 x₀ 处不连续。若连续，返回 null。
 */
export function classifyDiscontinuity(spec, opts = {}) {
  const r = analyzeContinuity(spec, opts)
  // 连续（含定义域端点上的单侧连续）就没有间断点可言 —— 返回 null。
  if (r.status === 'continuous' || r.status === 'left-continuous' || r.status === 'right-continuous') {
    return null
  }
  // 端点本身没有定义：这不是「间断点」，而是「定义域之外」，也返回 null。
  if (r.status === 'undefined') {
    return null
  }

  const { left, right, limit } = r
  const lFinite = left.status === 'finite' && isNum(left.value)
  const rFinite = right.status === 'finite' && isNum(right.value)

  let kind = 'unknown'
  let note = ''

  if (left.status === 'infinite' || right.status === 'infinite') {
    kind = 'infinite'
    note =
      left.status === 'infinite' && right.status === 'infinite'
        ? '两侧都无界地增大（不是「函数值很大」，而是任意大的 M 都能被超过）。'
        : '至少一侧无界地增大。'
  } else if (left.status === 'oscillate' || right.status === 'oscillate') {
    kind = 'oscillatory'
    note = '至少一侧在有限范围内反复跳动，没有极限。'
  } else if (lFinite && rFinite) {
    if (Math.abs(left.value - right.value) > 1e-9 * Math.max(1, Math.abs(left.value), Math.abs(right.value))) {
      kind = 'jump'
      note = `左右极限都存在但不等（${fmt(left.value)} vs ${fmt(right.value)}）：跳跃的幅度就是它们的差。`
    } else {
      kind = 'removable'
      note = r.defined
        ? `双侧极限存在（${fmt(limit.value)}）但不等于 f(x₀)（${fmt(r.at)}）：改一个点的值就能修好。`
        : `双侧极限存在（${fmt(limit.value)}），但 f(x₀) 无定义：补一个值就能修好。`
    }
  } else {
    // 一侧有限、另一侧 unknown —— 不能硬分类
    kind = 'unknown'
    note = '至少一侧的极限无法可靠判断，因此间断类型也无法确定。'
  }

  // 注意顺序：`...r` 里也有一个 `label`（连续性的「不连续」），
  // 它会把这里的 label 覆盖掉 —— 必须先展开 r，再写间断类型自己的字段。
  return {
    ...r,
    kind,
    label: DISCONTINUITY[kind],
    class: DISCONTINUITY_CLASS[kind],
    continuityLabel: r.label,
    note: note + (r.note ? ' ' + r.note : ''),
    /** 能否通过只在 x₀ 处补定义修复 */
    fixableByRedefinition: kind === 'removable'
  }
}

/* ================================================================== */
/* 三、补定义                                                          */
/* ================================================================== */

/**
 * 构造「只在 x₀ 处改值」的函数。
 *
 * 关键：只改**一个点**。任何区间内的替换都必须禁止 ——
 * 那会把「可去间断」偷换成「整段常数」，数学上是另一个函数。
 *
 * @param {(x:number)=>number} f
 * @param {number} x0
 * @param {number|null} value  null 表示「把这一点挖掉（设为无定义）」
 */
export function redefinedAt(f, x0, value) {
  const g = (x) => {
    if (x === x0) return value === null ? NaN : value
    return f(x)
  }
  g.redefinedAt = x0
  g.redefinedValue = value
  g.original = f
  return g
}

/**
 * 检验「补定义只影响一个点」。
 *
 * 在 x₀ 的邻域内取若干点（排除 x₀ 本身），比较补定义前后的值。
 */
export function verifySinglePointChange(original, patched, x0, opts = {}) {
  const r = Math.max(1e-6, Number(opts.radius ?? 1e-3))
  const n = Math.max(5, Math.floor(Number(opts.count ?? 21)))
  let changed = 0
  let checked = 0
  for (let i = 0; i < n; i += 1) {
    const x = x0 + r * ((2 * i) / (n - 1) - 1)
    if (x === x0) continue
    const a = original(x)
    const b = patched(x)
    checked += 1
    if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) changed += 1
  }
  return {
    checked,
    changed,
    singlePointOnly: changed === 0,
    note:
      changed === 0
        ? `邻域内 ${checked} 个点（不含 x₀）的值都没有改变 —— 确实只改了那一个点。`
        : `邻域内有 ${changed} 个点的值被改变了，这不是「只补一个点」。`
  }
}

/* ================================================================== */
/* 四、间断点扫描（只给候选）                                          */
/* ================================================================== */

/**
 * 在网格上扫描疑似间断点。
 *
 * 判据：相邻采样值跳变过大、或函数值突然不可用。**只给候选**。
 */
export function scanDiscontinuities(f, lo, hi, opts = {}) {
  const n = Math.max(32, Math.floor(Number(opts.samples ?? 800)))
  const candidates = []
  const seen = new Set()

  // 同一个间断点会被相邻几对采样点重复检测到（二分细化后可能落在两侧各一次），
  // 所以要按「相对区间宽度的 1e-4」去重，而不是按绝对精度。
  const dedupeTol = Math.max(1e-12, Math.abs(hi - lo) * 1e-4)
  const push = (x) => {
    for (const c of candidates) if (Math.abs(c - x) <= dedupeTol) return
    candidates.push(x)
  }

  let prevX = lo
  let prevV = f(lo)
  for (let i = 1; i <= n; i += 1) {
    const x = lo + ((hi - lo) * i) / n
    const v = f(x)
    const prevOk = isNum(prevV)
    const curOk = isNum(v)
    if (prevOk && curOk) {
      // 跳跃检测：相邻采样值的差相对**两者的量级**明显不为零。
      // sign(x) 在 0 附近：−1 → 1，差 2，相对量级 1 ⇒ 必然被检测到。
      // 连续函数相邻采样差趋于 0（随采样加密而变小）⇒ 不会被误报。
      const jump = Math.abs(v - prevV)
      const scale = Math.max(Math.abs(v), Math.abs(prevV), 1e-12)
      if (jump > 0.5 * scale) {
        // 二分细化：把「跳变发生在 [prevX, x] 之间」这一点压到一个很窄的区间，
        // 取其中点作为候选。不细化的话，候选点可能落在跳跃的某一侧（那里其实是连续的），
        // 后续分类就会得出 null 而丢掉这个间断点。
        let a = prevX
        let bb = x
        const ya = prevV
        for (let k = 0; k < 60 && bb - a > Math.abs(hi - lo) * 1e-12; k += 1) {
          const mid = (a + bb) / 2
          const vm = f(mid)
          if (!isNum(vm)) break
          // 跳变仍在 [a, mid] 里 ⇒ 收缩到左半
          if (Math.abs(vm - ya) > 0.5 * Math.max(Math.abs(vm), Math.abs(ya), 1e-12)) bb = mid
          else a = mid
        }
        push((a + bb) / 2)
      }
    } else if (prevOk !== curOk) {
      // 定义域边界
      push(curOk ? prevX : x)
    }
    prevX = x
    prevV = v
  }

  // 逐个分类（只保留真正不连续的）
  const items = []
  for (const x of candidates) {
    const c = classifyDiscontinuity({ f, x0: x }, { hStart: Math.max(1e-6, (hi - lo) / 1000) })
    if (c) items.push(c)
  }

  return {
    items,
    complete: false,
    scanned: candidates.length,
    note:
      `在 ${n} 个采样点上找到 ${items.length} 个间断点候选。` +
      '这是**候选**：采样间距比间断尺度大的时候会漏，也不是「全部间断点」。'
  }
}

/* ================================================================== */
/* 五、教学预设                                                        */
/* ================================================================== */

/**
 * 创建一条连续性预设。
 *
 * @param {object} spec
 * @param {string} spec.id
 * @param {(x:number)=>number} spec.f
 * @param {number} spec.x0
 * @param {string} spec.expectStatus   手推的连续性结论
 * @param {string|null} spec.expectKind 手推的间断类型
 */
export function createContinuityCase(spec) {
  return { ...spec, f: spec.f }
}

const signAt = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)

export const continuityCases = [
  createContinuityCase({
    id: 'hole',
    name: '(x²−1)/(x−1)，x₀ = 1',
    f: (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1)),
    x0: 1,
    expectStatus: 'not-continuous',
    expectKind: 'removable',
    fixValue: 2,
    tex: String.raw`f(x)=\frac{x^{2}-1}{x-1}`,
    goal: '可去间断点。补定义 f(1) = 2 后立刻连续；但补成别的值就仍不连续。'
  }),
  createContinuityCase({
    id: 'sinc',
    name: 'sin x / x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(x) / x),
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'removable',
    fixValue: 1,
    tex: String.raw`f(x)=\frac{\sin x}{x}`,
    goal: '极限存在且等于 1，但 f(0) 无定义。补定义 f(0) = 1 后连续。'
  }),
  createContinuityCase({
    id: 'redefine',
    name: '极限 2 但 f(1) = 5',
    f: (x) => (x === 1 ? 5 : (x * x - 1) / (x - 1)),
    x0: 1,
    expectStatus: 'not-continuous',
    expectKind: 'removable',
    fixValue: 2,
    tex: String.raw`f(x)=x+1\ (x\ne1),\quad f(1)=5`,
    goal: '极限存在（2），但函数值被改成了 5。这也是可去间断 —— 补定义能修好。'
  }),
  createContinuityCase({
    id: 'sign',
    name: 'sign(x)，x₀ = 0',
    f: signAt,
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'jump',
    fixValue: null,
    tex: String.raw`f(x)=\operatorname{sign}x`,
    goal: '跳跃间断。改 f(0) 无论取什么值都修不好 —— 两侧极限本身就不等。'
  }),
  createContinuityCase({
    id: 'step',
    name: '阶梯函数（x ≥ 0 时取 3）',
    f: (x) => (x >= 0 ? 3 : 0),
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'jump',
    fixValue: null,
    tex: String.raw`f(x)=\begin{cases}0,&x<0\\3,&x\ge0\end{cases}`,
    goal: '另一种跳跃：跳幅为 3。跳幅多大都改变不了「跳跃」这个类型。'
  }),
  createContinuityCase({
    id: 'recip',
    name: '1/x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / x),
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'infinite',
    fixValue: null,
    tex: String.raw`f(x)=\frac{1}{x}`,
    goal: '无穷间断：两侧分别趋于 ∓∞。补定义无法修复（极限不存在）。'
  }),
  createContinuityCase({
    id: 'recip2',
    name: '1/x²，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / (x * x)),
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'infinite',
    fixValue: null,
    tex: String.raw`f(x)=\frac{1}{x^{2}}`,
    goal: '两侧都趋于 +∞。与 1/x 同为无穷间断，但这一侧的方向一致。'
  }),
  createContinuityCase({
    id: 'sin1x',
    name: 'sin(1/x)，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(1 / x)),
    x0: 0,
    expectStatus: 'not-continuous',
    expectKind: 'oscillatory',
    fixValue: null,
    tex: String.raw`f(x)=\sin\frac{1}{x}`,
    goal: '振荡间断：任何 δ 内都取到 ±1 附近的值。补定义无法修复。'
  }),
  createContinuityCase({
    id: 'sqrt',
    name: '√x，x₀ = 0（定义域端点）',
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    x0: 0,
    expectStatus: 'right-continuous',
    expectKind: null,
    fixValue: 0,
    domain: [0, Infinity],
    tex: String.raw`f(x)=\sqrt{x}`,
    goal: '定义域端点：只有右极限，且等于 f(0) = 0。按相对于定义域的连续性定义，它在这点右连续。'
  }),
  createContinuityCase({
    id: 'abs',
    name: '|x|，x₀ = 0（连续但不可导）',
    f: Math.abs,
    x0: 0,
    expectStatus: 'continuous',
    expectKind: null,
    fixValue: 0,
    tex: String.raw`f(x)=|x|`,
    goal: '连续与可导是两件事。|x| 在 0 处连续（三个条件都成立），但左导 −1、右导 +1，不可导。'
  }),
  createContinuityCase({
    id: 'x2',
    name: 'x²，x₀ = 1（普通连续点）',
    f: (x) => x * x,
    x0: 1,
    expectStatus: 'continuous',
    expectKind: null,
    fixValue: 1,
    tex: String.raw`f(x)=x^{2}`,
    goal: '最普通的连续点。三个条件逐个验证一遍，作为对照。'
  })
]

export const continuityById = (id) => continuityCases.find((c) => c.id === id) ?? null

/* ================================================================== */
/* 六、连续函数的两个定理                                              */
/* ================================================================== */

/**
 * 介值定理 / 零点定理的演示。
 *
 * 给定 f 与区间 [a, b]，找出 f 在这段上的取值范围 [m, M]；
 * 对任取的 c ∈ (m, M)，数值上找一个 x 使 f(x) = c。
 *
 * 注意：**只找第一个遇到的零点**，不声称唯一。
 */
export function intermediateValueDemo(f, a, b, c, opts = {}) {
  const n = Math.max(64, Math.floor(Number(opts.samples ?? 600)))
  const xs = []
  const ys = []
  for (let i = 0; i <= n; i += 1) {
    const x = a + ((b - a) * i) / n
    xs.push(x)
    ys.push(f(x))
  }
  const finite = ys.filter(isNum)
  if (!finite.length) return { ok: false, note: '区间内没有可用的函数值。' }
  const m = Math.min(...finite)
  const M = Math.max(...finite)

  if (!isNum(c) || c < m || c > M) {
    return {
      ok: false,
      m,
      M,
      note: `c = ${fmt(c)} 不在值域 [${fmt(m)}, ${fmt(M)}] 内：介值定理只能保证值域内的值被取到。`
    }
  }

  // 找第一个跨越 c 的子区间，二分
  const roots = []
  for (let i = 1; i < ys.length; i += 1) {
    const y0 = ys[i - 1] - c
    const y1 = ys[i] - c
    if (!isNum(y0) || !isNum(y1)) continue
    if (y0 === 0) roots.push(xs[i - 1])
    else if (y0 * y1 < 0) {
      let lo = xs[i - 1]
      let hi = xs[i]
      for (let k = 0; k < 80 && hi - lo > 1e-15; k += 1) {
        const mid = (lo + hi) / 2
        const vm = f(mid) - c
        if (!isNum(vm)) break
        if ((y0 < 0) === (vm < 0)) lo = mid
        else hi = mid
      }
      const mid = (lo + hi) / 2
      const vm = f(mid)
      // 复核：二分只保证了端点异号。若函数在 [lo, hi] 上发生**跳跃**，
      // 端点异号但中间并没有取到 c —— 这时不能算作解。
      if (isNum(vm) && Math.abs(vm - c) <= 1e-6 * Math.max(1, Math.abs(c)) + 1e-9) {
        roots.push(mid)
      }
    }
  }
  if (Math.abs(f(b) - c) < 1e-12) roots.push(b)

  return {
    ok: roots.length > 0,
    m,
    M,
    roots: roots.slice(0, 8),
    rootCount: roots.length,
    interval: [a, b],
    note:
      roots.length > 0
        ? `找到了 ${roots.length} 个满足 f(x) = ${fmt(c)} 的点。介值定理只保证存在，不保证唯一 —— 这里就出现了多个。`
        : '在采样精度内没有找到交点（可能是被采样跳过了极窄的区间）。'
  }
}

/**
 * 最值定理的演示：在闭区间上找最大 / 最小值出现的位置。
 */
export function extremeValueDemo(f, a, b, opts = {}) {
  const n = Math.max(64, Math.floor(Number(opts.samples ?? 1200)))
  let bestX = null
  let bestY = -Infinity
  let worstX = null
  let worstY = Infinity
  for (let i = 0; i <= n; i += 1) {
    const x = a + ((b - a) * i) / n
    const y = f(x)
    if (!isNum(y)) continue
    if (y > bestY) {
      bestY = y
      bestX = x
    }
    if (y < worstY) {
      worstY = y
      worstX = x
    }
  }
  // 细化（三分搜索局部最优）
  const refine = (lo, hi, sense) => {
    for (let k = 0; k < 120 && hi - lo > 1e-14; k += 1) {
      const m1 = lo + (hi - lo) / 3
      const m2 = hi - (hi - lo) / 3
      const v1 = f(m1)
      const v2 = f(m2)
      if (!isNum(v1) || !isNum(v2)) break
      if (sense * v1 < sense * v2) lo = m1
      else hi = m2
    }
    return (lo + hi) / 2
  }
  if (isNum(bestX)) {
    const d = (b - a) / n
    const rx = refine(Math.max(a, bestX - d), Math.min(b, bestX + d), 1)
    const ry = f(rx)
    if (isNum(ry) && ry >= bestY) {
      bestY = ry
      bestX = rx
    }
  }
  if (isNum(worstX)) {
    const d = (b - a) / n
    const rx = refine(Math.max(a, worstX - d), Math.min(b, worstX + d), -1)
    const ry = f(rx)
    if (isNum(ry) && ry <= worstY) {
      worstY = ry
      worstX = rx
    }
  }
  return {
    max: isNum(bestX) ? { x: bestX, y: bestY } : null,
    min: isNum(worstX) ? { x: worstX, y: worstY } : null,
    note: '最值定理保证的是「闭区间上连续函数一定取到最大与最小值」，这是充分条件，不是必要条件。'
  }
}
