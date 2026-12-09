/**
 * 欧拉法 · 教学预设
 *
 * 三组对应三种「步长效应」：
 *   y′ = y：步长越小越准，误差与 h 同阶（线性收敛）；
 *   y′ = −10y：h > 0.2 时 |1 − λh| > 1，显式欧拉**数值不稳定**（振荡放大）；
 *   Logistic：非线性，步长大时数值解会冲过平衡解 4 再被拉回。
 */

export const presets = [
  {
    id: 'growth',
    name: "y′ = y，y(0) = 1",
    tex: "y'=y,\\quad y(0)=1",
    field: (x, y) => y,
    exact: (x) => Math.exp(x),
    x0: 0,
    y0: 1,
    xEnd: 2,
    h0: 0.25,
    hRange: { lo: 0.01, hi: 1 },
    view: { xmin: -0.1, xmax: 2.1, ymin: 0, ymax: 9 },
    stableLambda: 1,
    goal: '经典案例：误差随 h 线性减小（一阶方法）。h 减半，误差约减半。',
    note: 'h = 1 时只有 2 步，折线几乎贴着三角形走 —— 但仍然「收敛」，只是收敛得慢。'
  },
  {
    id: 'stiff',
    name: 'y′ = −10y，y(0) = 1（数值不稳定）',
    tex: "y'=-10y,\\quad y(0)=1",
    field: (x, y) => -10 * y,
    exact: (x) => Math.exp(-10 * x),
    x0: 0,
    y0: 1,
    xEnd: 2,
    h0: 0.25,
    hRange: { lo: 0.01, hi: 0.5 },
    view: { xmin: -0.05, xmax: 2.05, ymin: -4, ymax: 4 },
    stableLambda: 10,
    goal: '解析解迅速衰减到 0，但 h = 0.25 时欧拉法给出 |1 − 10h| = 1.5，解在正负之间振荡放大。',
    note: '这不是「算错了」，是显式欧拉的稳定域要求 h < 2/λ = 0.2。把 h 拖到 0.19 以下，振荡立刻消失。'
  },
  {
    id: 'logistic',
    name: 'Logistic：y′ = y(1 − y/4)',
    tex: "y'=y\\left(1-\\frac{y}{4}\\right),\\quad y(0)=0.5",
    field: (x, y) => y * (1 - y / 4),
    exact: (x) => 4 / (1 + 7 * Math.exp(-x)),
    x0: 0,
    y0: 0.5,
    xEnd: 8,
    h0: 0.5,
    hRange: { lo: 0.02, hi: 2 },
    view: { xmin: -0.2, xmax: 8.2, ymin: 0, ymax: 5 },
    stableLambda: 1,
    goal: '非线性：步长大时折线会冲过平衡解 4 再被拉回，甚至越过 0 变成负数 —— 而真解永远不会。',
    note: '这就是「数值解只在 h 足够小时才像真解」的具体表现；欧拉法不会自动保证不越界。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
