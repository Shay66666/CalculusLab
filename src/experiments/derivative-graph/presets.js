/**
 * 原函数与导函数联动 · 教学预设
 *
 * 每个预设都给出：
 *  - f 与**手推的**解析导数 df（不可导点返回 NaN，绝不返回一个看起来合理的数）；
 *  - 区间 [a, b] 与视窗；
 *  - 已知不可导点 breaks；
 *  - 一句话目标。
 *
 * 选用这 5 组，是因为它们把「f′ 的三种典型形态」都覆盖了：
 * 恒定符号（eˣ）、变号一次（−x²）、变号多次（sin）、尖点（|x|）、振荡（x·sin(1/x)）。
 */

export const presets = [
  {
    id: 'exp',
    name: 'eˣ：f′ 恒正',
    expr: 'e^x',
    f: (x) => Math.exp(x),
    df: Math.exp,
    ddf: Math.exp,
    a: -2.2,
    b: 1.6,
    view: { xmin: -2.4, xmax: 1.8, ymin: -1, ymax: 6 },
    viewDf: { xmin: -2.4, xmax: 1.8, ymin: -1, ymax: 6 },
    x0: -0.6,
    breaks: [],
    breaksDf: [],
    goal: 'f′ = f：导函数与函数长得一模一样。f′ 处处为正 ⇒ f 在整个区间上单调递增。',
    note: '注意「值相等」与「函数相等」不是一回事 —— 通解是 Ceˣ，eˣ 只是 C = 1 那一个。'
  },
  {
    id: 'negQuad',
    name: '−x²：f′ 变号一次',
    expr: '-x^2',
    f: (x) => -(x * x),
    df: (x) => -2 * x,
    ddf: () => -2,
    a: -2.2,
    b: 2.2,
    view: { xmin: -2.4, xmax: 2.4, ymin: -5.4, ymax: 1.2 },
    viewDf: { xmin: -2.4, xmax: 2.4, ymin: -5, ymax: 5 },
    fixedY: true,
    x0: -1.2,
    breaks: [],
    breaksDf: [],
    snapPoints: [0],
    goal: 'f′ 在 x = 0 处从正变负 ⇒ f 先增后减，0 是极大值点。',
    note: 'f′(0) = 0 只说明「切线水平」，是极值的**必要**条件，不是充分条件。'
  },
  {
    id: 'sin',
    name: 'sin x：f′ 反复变号',
    expr: 'sin(x)',
    f: Math.sin,
    df: Math.cos,
    ddf: (x) => -Math.sin(x),
    a: -7,
    b: 7,
    view: { xmin: -7.2, xmax: 7.2, ymin: -1.6, ymax: 1.6 },
    viewDf: { xmin: -7.2, xmax: 7.2, ymin: -1.6, ymax: 1.6 },
    fixedY: true,
    x0: 0.9,
    breaks: [],
    breaksDf: [],
    goal: '每半个周期变号一次：f′ 的正负区间就是 f 的增区间与减区间。',
    note: '单调区间是开区间：(f′) 在极值点为零，那里既不属于增区间也不属于减区间。'
  },
  {
    id: 'abs',
    name: '|x|：f′ 在 0 处不存在',
    expr: '|x|',
    f: Math.abs,
    df: (x) => (x === 0 ? NaN : Math.sign(x)),
    ddf: (x) => (x === 0 ? NaN : 0),
    a: -2.2,
    b: 2.2,
    view: { xmin: -2.4, xmax: 2.4, ymin: -1.2, ymax: 2.6 },
    viewDf: { xmin: -2.4, xmax: 2.4, ymin: -1.8, ymax: 1.8 },
    fixedY: true,
    x0: 1.2,
    breaks: [0],
    breaksDf: [0],
    goal: 'f 在 0 处连续但不可导：f′ 的图在 0 处**断开**，不留任何连线的假象。',
    note: '0 仍然是极小值点 —— 说明极值点不必是可导点。'
  },
  {
    id: 'osc',
    name: 'x·sin(1/x)：f′ 处处振荡',
    expr: 'x*sin(1/x)',
    f: (x) => (x === 0 ? 0 : x * Math.sin(1 / x)),
    df: (x) => (x === 0 ? NaN : Math.sin(1 / x) - Math.cos(1 / x) / x),
    ddf: null,
    a: -0.6,
    b: 0.6,
    view: { xmin: -0.62, xmax: 0.62, ymin: -0.62, ymax: 0.62 },
    viewDf: { xmin: -0.62, xmax: 0.62, ymin: -1.6, ymax: 1.6 },
    x0: 0.35,
    breaks: [],
    breaksDf: [0],
    monotonicSafe: false,
    goal: 'f 处处可导，但 f′ 在 0 附近无限次变号 —— 谈「单调区间」在这里没有意义。',
    note: '这不是绘图出错。任何有限采样都会放过无穷多次变号，所以界面只给 f′ 的形状，不给单调区间结论。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
