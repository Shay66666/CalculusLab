/**
 * 方向场 · 教学预设
 *
 * 每组都给「解析解 + 定义域 + 平衡解」，绘图必须遵守这三件事：
 *  - 解曲线在**定义域外**不画（1/x 跨不过 x = 0）；
 *  - 平衡解单独一条水平线，并说明「从上面 / 下面出发的解永远碰不到它」；
 *  - 斜率场照实画，不截断陡的地方。
 *
 * **解析解必须以初值点 (x0, y0) 为基准**：
 *   y′ = y   ⇒ y = y₀·e^{x−x₀}（不是 y₀·eˣ）
 *   y′ = −y  ⇒ y = y₀·e^{−(x−x₀)}
 * 早期版本漏了 x−x₀，曲线不经过用户拖到的初值点。
 *
 * Logistic 的解**不一定在全实轴上存在**：
 *   y₀ ∈ (0, K) 时是全体实数；y₀ < 0 或 y₀ > K 时，分母 1 + c·e^{−rx}
 *   会在某个有限 x* 处为 0，解在那里爆掉（垂直渐近线）。必须算出来并只画到那里。
 */

export const presets = [
  {
    id: 'exp-growth',
    name: "y′ = y（指数增长）",
    field: (x, y) => y,
    tex: "y' = y",
    // y(0) = y0 时 y = y0·e^{x−x0}；x0 由调用方传入
    exact: (x, y0) => (x0 = 0) => (t) => y0 * Math.exp(t - x0),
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
    exact: (x, y0) => (x0 = 0) => (t) => y0 * Math.exp(-(t - x0)),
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
    exact: (x, y0) => (x0 = 0) => {
      const K = 4
      const r = 1
      if (y0 === 0) return () => 0
      // 用「以 x0 为基准」的形式：c 取 e^{r·x0} 的因子，保证 y(x0) = y0
      const c = (K - y0) / y0
      return (t) => {
        const den = 1 + c * Math.exp(-r * (t - x0))
        if (Math.abs(den) < 1e-12) return NaN
        return K / den
      }
    },
    K: 4,
    r: 1,
    equilibria: [
      { y: 0, stable: false },
      { y: 4, stable: true }
    ],
    view: { xmin: -1, xmax: 8, ymin: -1.5, ymax: 6.5 },
    x0: 0,
    y0: 0.5,
    xEnd: 7,
    domainNote: '方程在全平面有定义，但**解**不一定在全实轴上存在：y₀ ∈ [0, 4] 时解在全实轴上存在；y₀ < 0 或 y₀ > 4 时解会在有限时刻爆掉（垂直渐近线）。',
    goal: '两个平衡解：y = 0（不稳定）与 y = 4（稳定）。初值在 (0, 4) 内的解都单调增向 4。',
    note: '把 y₀ 拖到 5：解从上方递减到 4，但在 x ≈ −1.61 处有一条垂直渐近线，那里之前没有解。把 y₀ 拖到 −1：解在 x ≈ 1.61 处爆掉。'
  }
]

/**
 * Logistic 解的有限时间奇点：
 *
 *   y(x) = K / (1 + c·e^{−r(x−x0)}),  c = (K − y₀)/y₀
 *
 * 分母为 0 ⇔ e^{−r(x−x0)} = −1/c ⇔ x = x₀ − (1/r)·ln(−1/c)，仅当 c < 0 时有实解。
 *   c < 0 ⇔ y₀ > K（在其**左侧**爆掉）或 y₀ < 0（在其**右侧**爆掉）。
 *
 * @returns {{x:number, side:'left'|'right'}[]}  没有奇点时返回空数组
 */
export function logisticPoles(K, r, x0, y0) {
  if (!(y0 !== 0)) return []
  const c = (K - y0) / y0
  if (!(c < 0)) return []
  const xp = x0 - Math.log(-1 / c) / r
  if (!Number.isFinite(xp)) return []
  // y₀ > K 时解在 x* 的左侧存在；y₀ < 0 时在右侧存在
  return [{ x: xp, side: y0 > K ? 'left' : 'right' }]
}

/**
 * 包含初值点的最大解区间。有奇点时被奇点截断，无奇点时返回 null（表示全实轴）。
 */
export function logisticSolutionInterval(K, r, x0, y0) {
  const poles = logisticPoles(K, r, x0, y0)
  let lo = -Infinity
  let hi = Infinity
  for (const p of poles) {
    if (p.side === 'left') lo = Math.max(lo, p.x)
    else hi = Math.min(hi, p.x)
  }
  if (!Number.isFinite(lo) && !Number.isFinite(hi)) return { lo: -Infinity, hi: Infinity, poles }
  return { lo, hi, poles }
}

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
