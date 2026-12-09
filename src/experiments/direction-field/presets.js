/**
 * 方向场 · 教学预设
 *
 * 每组都给「解析解 + 定义域 + 平衡解」，绘图必须遵守这三件事：
 *  - 解曲线在**定义域外**不画（1/x 跨不过 x = 0）；
 *  - 平衡解单独一条水平线，并说明「从上面 / 下面出发的解永远碰不到它」；
 *  - 斜率场照实画，不截断陡的地方。
 */

export const presets = [
  {
    id: 'exp-growth',
    name: "y′ = y（指数增长）",
    field: (x, y) => y,
    tex: "y' = y",
    exact: (x, y0) => (x) => y0 * Math.exp(x),
    equilibria: [{ y: 0, stable: false }],
    view: { xmin: -2.5, xmax: 2, ymin: -3.5, ymax: 4 },
    x0: 0,
    y0: 1,
    xEnd: 1.6,
    domainNote: '全平面有定义，解在全实轴上存在。',
    goal: 'y = 0 是平衡解：初值取 0 就永远停在 0；初值为正就指数增长，永远不会变成 0。',
    note: '「平衡解」不是「所有解最终都趋于它」。这里恰好相反：离 y = 0 越远，跑得越快。'
  },
  {
    id: 'decay',
    name: "y′ = −y（指数衰减）",
    field: (x, y) => -y,
    tex: "y' = -y",
    exact: (x, y0) => (x) => y0 * Math.exp(-x),
    equilibria: [{ y: 0, stable: true }],
    view: { xmin: -1, xmax: 5, ymin: -3, ymax: 4.5 },
    x0: 0,
    y0: 3,
    xEnd: 4.5,
    domainNote: '全平面有定义，解在全实轴上存在。',
    goal: 'y = 0 是渐近稳定的平衡解：初值多高都会衰减到 0，但**永远到不了**。',
    note: '这也是欧拉法在步长过大时「数值不稳定」的那条方程 —— 数值解会振荡放大，而解析解只会衰减。'
  },
  {
    id: 'logistic',
    name: 'Logistic：y′ = y(1 − y/4)',
    field: (x, y) => y * (1 - y / 4),
    tex: "y' = y\\left(1-\\frac{y}{4}\\right)",
    exact: (x, y0) => {
      const K = 4
      const r = 1
      return (x) => (y0 === 0 ? 0 : K / (1 + ((K - y0) / y0) * Math.exp(-r * x)))
    },
    equilibria: [
      { y: 0, stable: false },
      { y: 4, stable: true }
    ],
    view: { xmin: -1, xmax: 8, ymin: -1.5, ymax: 6.5 },
    x0: 0,
    y0: 0.5,
    xEnd: 7,
    domainNote: '全平面有定义；解在全实轴上存在且不会越过 0 与 4。',
    goal: '两个平衡解：y = 0（不稳定）与 y = 4（稳定）。初值在 (0, 4) 内的解都单调增向 4。',
    note: '初值在 (4, ∞) 内会从上方递减到 4；初值为负则会发散去 −∞。平衡解把它分成三个区。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
