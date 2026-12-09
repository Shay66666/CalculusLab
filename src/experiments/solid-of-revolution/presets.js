/**
 * 旋转体体积 · 教学预设
 *
 * 四组覆盖三种典型情形：
 *   圆锥（直线绕轴）、抛物线旋转体（弯曲母线）、圆柱（常函数）、
 *   圆环（两段曲线之间的区域 —— 必须用 R² − r²，不是 (R−r)²）。
 *
 * 每组给 `kind` 说明能不能用圆盘法：只有「区域紧贴旋转轴」时才没有内半径。
 */

export const presets = [
  {
    id: 'cone',
    name: '直线 y = x 绕 x 轴（圆锥）',
    tex: String.raw`V=\pi\int_0^{2}x^{2}\,dx=\frac{8\pi}{3}`,
    f: (x) => x,
    df: () => 1,
    a: 0,
    b: 2,
    kind: 'disk',
    view: { xmin: -0.4, xmax: 2.6, ymin: -2.6, ymax: 2.6 },
    goal: 'y = x 在 [0, 2] 上绕 x 轴旋转，得到底面半径 2、高 2 的圆锥。',
    note: '圆锥体积 ⅓πr²h = 8π/3，与积分结果一致 —— 这是积分公式的第一个校验点。'
  },
  {
    id: 'parabola',
    name: '抛物线 y = √x 绕 x 轴',
    tex: String.raw`V=\pi\int_0^{4}x\,dx=8\pi`,
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    df: (x) => (x <= 0 ? NaN : 1 / (2 * Math.sqrt(x))),
    a: 0,
    b: 4,
    kind: 'disk',
    view: { xmin: -0.4, xmax: 4.4, ymin: -2.4, ymax: 2.4 },
    goal: '母线是弯的，截面半径按 √x 增长，截面积按 x 线性增长 —— 所以积分异常简单。',
    note: '∫₀⁴ x dx 就是三角形的面积；π 藏在半径里（A = πR²），不在积分本身。'
  },
  {
    id: 'cylinder',
    name: '常数 y = 1 绕 x 轴（圆柱）',
    tex: String.raw`V=\pi\int_0^{3}1\,dx=3\pi`,
    f: () => 1,
    df: () => 0,
    a: 0,
    b: 3,
    kind: 'disk',
    view: { xmin: -0.4, xmax: 3.4, ymin: -1.6, ymax: 1.6 },
    goal: '最简单的旋转体：每一片截面都一模一样，积分退化成「面积 × 长度」。',
    note: '如果算出的圆柱体积不是 πr²h，一定是公式抄错了 —— 它是最好的自检案例。'
  },
  {
    id: 'washer',
    name: '圆环：y = √x 与 y = x² 之间',
    tex: String.raw`V=\pi\int_0^{1}\big(x-x^{4}\big)\,dx=\frac{3\pi}{10}`,
    R: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    r: (x) => x * x,
    a: 0,
    b: 1,
    kind: 'washer',
    view: { xmin: -0.3, xmax: 1.3, ymin: -1.3, ymax: 1.3 },
    goal: '两段曲线围成的区域绕 x 轴旋转：截面是一个圆环，面积 π(R² − r²)。',
    note: '一定要用 R² − r²，不是 (R − r)² —— 后者算的是另一个立体（截面不是圆环）。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
