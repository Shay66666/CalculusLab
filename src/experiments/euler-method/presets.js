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
    // 增长方程：放大因子 1 + h > 1，与真解同步增长，**不存在**衰减方程的稳定域限制
    stabilityMode: 'growth',
    goal: '经典案例：误差随 h 线性减小（一阶方法）。h 减半，误差约减半。',
    note: '这是增长方程，显式欧拉在这里永远稳定（放大因子 1 + h > 1，跟着真解一起长大）。不要拿 y′ = −λy 的稳定域来套它。'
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
    stabilityMode: 'decay',
    stableLambda: 10,
    goal: '解析解迅速衰减到 0，但 h = 0.25 时欧拉法给出 |1 − 10h| = 1.5，解在正负之间振荡放大。',
    note: '这不是「算错了」，是显式欧拉的稳定域要求 0 < λh < 2（h < 0.2）。h = 0.2 恰好是临界振荡；h < 0.1 才单调衰减。'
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
    // 非线性方程没有全局常数 λ；下面的稳定性是**在平衡点附近线性化**得到的
    stabilityMode: 'linearized',
    linearize: { r: 1, K: 4, yStar: 4 },
    goal: '非线性：步长大时折线会冲过平衡解 4 再被拉回，甚至越过 0 变成负数 —— 而真解永远不会。',
    note: '稳定性只能对「平衡点附近」谈：在 y* = 4 处线性化得 λ ≈ 1，稳定域才是 0 < h < 2。这是局部结论，不是全局保证。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
