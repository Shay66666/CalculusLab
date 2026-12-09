/**
 * 二元函数曲面与等高线 · 教学预设
 *
 * 三组函数覆盖三种典型拓扑：
 *   x²+y²    旋转抛物面（同心圆等高线）；
 *   x²−y²    鞍面（双曲线等高线，有唯一的鞍点）；
 *   sin x cos y  周期起伏（等高线是「格子里的小圈」）。
 *
 * 每组都给**解析**偏导，供偏导数实验复用（两个实验共用这一份预设）。
 */

export const presets = [
  {
    id: 'paraboloid',
    name: 'z = x² + y²（旋转抛物面）',
    tex: 'z=x^{2}+y^{2}',
    f: (x, y) => x * x + y * y,
    // 接口统一成 (x, y) 形式（虽然 ∂z/∂x 其实只依赖 x）
    fx2: (x, y) => 2 * x,
    fy2: (x, y) => 2 * y,
    domain: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
    levels: [0.5, 1, 2, 3, 4, 5, 6],
    center: { x: 0, y: 0 },
    gradient: () => ({ x: 0, y: 0 }),
    note: '唯一的临界点 (0,0) 是极小值点；梯度在那里为 0。',
    goal: '等高线是一圈圈同心圆。沿 x 方向切开曲面，截面是一条抛物线。'
  },
  {
    id: 'saddle',
    name: 'z = x² − y²（鞍面）',
    tex: 'z=x^{2}-y^{2}',
    f: (x, y) => x * x - y * y,
    fx2: (x, y) => 2 * x,
    fy2: (x, y) => -2 * y,
    domain: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
    levels: [-3, -2, -1, 0, 1, 2, 3],
    center: { x: 0, y: 0 },
    gradient: () => ({ x: 0, y: 0 }),
    note: '鞍点 (0,0)：沿 x 是极小，沿 y 是极大。梯度为 0 不等于极值。',
    goal: '等高线是双曲线。零等值线在原点处交叉成两条直线，正是鞍点的特征。'
  },
  {
    id: 'waves',
    name: 'z = sin x · cos y（周期起伏）',
    tex: 'z=\\sin x\\cos y',
    f: (x, y) => Math.sin(x) * Math.cos(y),
    fx2: (x, y) => Math.cos(x) * Math.cos(y),
    fy2: (x, y) => -Math.sin(x) * Math.sin(y),
    domain: { xmin: -Math.PI, xmax: Math.PI, ymin: -Math.PI, ymax: Math.PI },
    levels: [-0.8, -0.4, 0, 0.4, 0.8],
    center: { x: 0.8, y: 0.6 },
    note: '临界点成组出现：极大、极小、鞍点交替。梯度长度随位置变化。',
    goal: '等高线是一圈圈被「格点」隔开的闭合曲线；曲面上有多个峰与谷。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}

/**
 * 当前点的梯度：只用于显示方向，不参与判定。
 * 数值核对靠 numericPartial（在 core/multivariable.js）。
 */
export function gradientAt(preset, x, y) {
  const gx = typeof preset.fx2 === 'function' ? preset.fx2(x, y) : null
  const gy = typeof preset.fy2 === 'function' ? preset.fy2(x, y) : null
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return null
  return { x: gx, y: gy, norm: Math.hypot(gx, gy) }
}
