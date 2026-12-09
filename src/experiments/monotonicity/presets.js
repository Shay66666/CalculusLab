/**
 * 单调性与极值 · 教学预设
 *
 * 选这 5 组，是因为它们覆盖了「驻点、极值、单调性」的全部易错组合：
 *   x³           驻点不是极值（f′ 不变号）；
 *   x⁴           f′ = 0 且是极小值，但 f″ = 0 判不出来；
 *   x³ − 3x      两个极值点，f′ 变号两次；
 *   |x|·(x−2)    不可导点处出现极值；
 *   2 + sin x    周期函数，极值点成串出现。
 */

export const presets = [
  {
    id: 'cubic',
    name: 'x³：驻点不是极值',
    expr: 'x^3',
    f: (x) => x * x * x,
    df: (x) => 3 * x * x,
    ddf: (x) => 6 * x,
    a: -2,
    b: 2,
    view: { xmin: -2.4, xmax: 2.4, ymin: -8, ymax: 8 },
    breaks: [],
    goal: 'f′(0) = 0，但 f′ 在两侧都为正 —— 曲线只是「平了一下」又继续上升。',
    note: '驻点只是「切线水平」。要把驻点升级为极值点，必须看到 f′ 的符号在它两侧发生变化。'
  },
  {
    id: 'quartic',
    name: 'x⁴：f″ = 0 也判不出来',
    expr: 'x^4',
    f: (x) => x ** 4,
    df: (x) => 4 * x * x * x,
    ddf: (x) => 12 * x * x,
    a: -1.8,
    b: 1.8,
    view: { xmin: -2, xmax: 2, ymin: -1, ymax: 8 },
    breaks: [],
    goal: '0 处 f′(0) = 0 且 f″(0) = 0：第二充分条件失效，但第一充分条件（符号变化）仍然判得出极小值。',
    note: '把 f 换成 −x⁴，0 处变成极大值 —— 说明 f″ = 0 时真的什么也说明不了。'
  },
  {
    id: 'classic',
    name: 'x³ − 3x：两个极值点',
    expr: 'x^3-3*x',
    f: (x) => x * x * x - 3 * x,
    df: (x) => 3 * x * x - 3,
    ddf: (x) => 6 * x,
    a: -2.4,
    b: 2.4,
    view: { xmin: -2.8, xmax: 2.8, ymin: -4, ymax: 4 },
    breaks: [],
    goal: 'f′ = 3(x² − 1) 在 ±1 变号：左正右负是极大，左负右正是极小。',
    note: '注意 f′ 的两个零点 1 与 −1 分别对应极大与极小，顺序不要记反。'
  },
  {
    id: 'corner',
    name: '|x|·(x−2)：极值在不可导点',
    expr: '|x|*(x-2)',
    f: (x) => Math.abs(x) * (x - 2),
    df: (x) => (x === 0 ? NaN : x > 0 ? 2 * x - 2 : -2 * x + 2),
    ddf: (x) => (x === 0 ? NaN : x > 0 ? 2 : -2),
    a: -1.4,
    b: 2.6,
    view: { xmin: -1.8, xmax: 3, ymin: -1.6, ymax: 3 },
    breaks: [0],
    goal: 'x = 0 处 f′ 不存在，但它是一个极大值点：左导 +2、右导 −2，符号确实变了。',
    note: '「极值点一定是驻点」是错的。正确说法是：可导的极值点一定是驻点。'
  },
  {
    id: 'periodic',
    name: '2 + sin x：周期函数',
    expr: '2+sin(x)',
    f: (x) => 2 + Math.sin(x),
    df: Math.cos,
    ddf: (x) => -Math.sin(x),
    a: -2 * Math.PI,
    b: 2 * Math.PI,
    view: { xmin: -2 * Math.PI - 0.5, xmax: 2 * Math.PI + 0.5, ymin: 0.4, ymax: 3.6 },
    breaks: [],
    goal: 'f′ = cos x 在每半个周期变一次号：极大出现在 π/2 + 2kπ，极小出现在 −π/2 + 2kπ。',
    note: '函数没有「最值候选有限」这回事了 —— 驻点无穷多个，极值点也无穷多个。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
