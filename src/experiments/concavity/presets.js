/**
 * 凹凸性与拐点 · 教学预设
 *
 * 术语约定（与国内主流教材一致，界面必须写明）：
 *   f″ > 0 ⇒ 凹（开口向上 ∪）；f″ < 0 ⇒ 凸（开口向下 ∩）。
 *
 * 这 4 组针对四个易错点：
 *   x²        f″ 恒正，处处凹，没有拐点；
 *   x³        f″(0) = 0 且变号 ⇒ 拐点；
 *   x⁴        f″(0) = 0 但**不变号** ⇒ 不是拐点；
 *   x·e⁻ˣ     两个拐点，凹 / 凸 / 凹三段，拐点不在驻点处。
 */

export const presets = [
  {
    id: 'quad',
    name: 'x²：处处凹，无拐点',
    expr: 'x^2',
    f: (x) => x * x,
    df: (x) => 2 * x,
    ddf: () => 2,
    a: -2.4,
    b: 2.4,
    view: { xmin: -2.6, xmax: 2.6, ymin: -1, ymax: 6 },
    viewDdf: { xmin: -2.6, xmax: 2.6, ymin: -1, ymax: 3 },
    breaks: [],
    goal: 'f″ = 2 > 0 在全区间成立：整条抛物线都是凹的（∪），没有拐点。',
    note: '凹（∪）的直观含义是「曲线上的点都在切线的上方」—— 这正是 f″ > 0 的几何表现。'
  },
  {
    id: 'cube',
    name: 'x³：0 处是拐点',
    expr: 'x^3',
    f: (x) => x * x * x,
    df: (x) => 3 * x * x,
    ddf: (x) => 6 * x,
    a: -2,
    b: 2,
    view: { xmin: -2.3, xmax: 2.3, ymin: -8, ymax: 8 },
    viewDdf: { xmin: -2.3, xmax: 2.3, ymin: -12, ymax: 12 },
    breaks: [],
    goal: 'f″ = 6x 在 0 处由负变正：0 左边是凸（∩），右边是凹（∪）。',
    note: '拐点是**凹凸性的分界点**，不是「曲线走平」的点。x³ 在 0 处恰好也是驻点，但那只是巧合。'
  },
  {
    id: 'quartic',
    name: 'x⁴：f″ = 0 但不是拐点',
    expr: 'x^4',
    f: (x) => x ** 4,
    df: (x) => 4 * x * x * x,
    ddf: (x) => 12 * x * x,
    a: -1.6,
    b: 1.6,
    view: { xmin: -1.9, xmax: 1.9, ymin: -0.8, ymax: 7 },
    viewDdf: { xmin: -1.9, xmax: 1.9, ymin: -4, ymax: 32 },
    breaks: [],
    goal: 'f″(0) = 0，但 f″ = 12x² 在两侧**都为正**：没有变号，所以不是拐点。',
    note: '这是最重要的反例。「f″ = 0」只是拐点的必要条件，不是充分条件。'
  },
  {
    id: 'xexp',
    name: 'x·e⁻ˣ：两个拐点',
    expr: 'x*e^(-x)',
    f: (x) => x * Math.exp(-x),
    df: (x) => (1 - x) * Math.exp(-x),
    ddf: (x) => (x - 2) * Math.exp(-x),
    a: -1,
    b: 5,
    view: { xmin: -1.2, xmax: 5.2, ymin: -0.6, ymax: 1.2 },
    viewDdf: { xmin: -1.2, xmax: 5.2, ymin: -0.8, ymax: 0.6 },
    breaks: [],
    goal: 'f″ = (x − 2)e⁻ˣ 只在 x = 2 变号，所以只有一个拐点；而 x = 1 处的驻点（极大值）与它并不重合。',
    note: '把「极值点」与「拐点」混为一谈是最常见的错误：前者看 f′，后者看 f″，两者没有必然联系。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
