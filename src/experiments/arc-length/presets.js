/**
 * 弧长与旋转曲面面积 · 教学预设
 *
 * 四组给出**可手推**的弧长与面积，用来和数值积分对照：
 *   直线     L = √(dx² + dy²)，面积可解析；
 *   抛物线   L = ∫√(1+4x²)dx（可用公式）；
 *   圆弧     L = R·θ，是最干净的校验；
 *   立方根/上凸函数（√x）母线弯曲明显，折线逼近收敛慢。
 */

export const presets = [
  {
    id: 'line',
    name: '直线 y = x（[0, 2]）',
    tex: String.raw`L=\int_0^2\sqrt{1+1}\,dx=2\sqrt{2}`,
    f: (x) => x,
    df: () => 1,
    a: 0,
    b: 2,
    view: { xmin: -0.4, xmax: 2.6, ymin: -0.4, ymax: 2.6 },
    exactLength: 2 * Math.SQRT2,
    surfaceTex: String.raw`S=2\pi\int_0^2 x\sqrt{2}\,dx=4\sqrt{2}\pi`,
    exactArea: 4 * Math.SQRT2 * Math.PI,
    goal: '折线逼近与真实弧长完全一致：直线没有弯曲，哪怕只切一段也精确。',
    note: '这是最好的自检：任何按段计算的弧长公式，在直线上都必须给出精确值。'
  },
  {
    id: 'parabola',
    name: '抛物线 y = x²（[0, 1]）',
    tex: String.raw`L=\int_0^1\sqrt{1+4x^{2}}\,dx`,
    f: (x) => x * x,
    df: (x) => 2 * x,
    a: 0,
    b: 1,
    view: { xmin: -0.2, xmax: 1.2, ymin: -0.2, ymax: 1.2 },
    exactLength: null,
    surfaceTex: String.raw`S=2\pi\int_0^1 x^{2}\sqrt{1+4x^{2}}\,dx`,
    exactArea: null,
    goal: '曲面弯曲，折线逼近随分割数增大而收敛 —— 收敛速度是 O(1/n²)。',
    note: '弧长积分一般没有初等原函数；这里只做数值积分，不声称给出闭式解。'
  },
  {
    id: 'arc',
    name: '圆弧 y = √(1−x²)（[0, 1]）',
    tex: String.raw`L=R\theta=\frac{\pi}{2}\quad(R=1,\ \theta=90^\circ)`,
    f: (x) => (Math.abs(x) > 1 ? NaN : Math.sqrt(Math.max(0, 1 - x * x))),
    df: (x) => (Math.abs(x) >= 1 ? NaN : -x / Math.sqrt(Math.max(1e-12, 1 - x * x))),
    a: 0,
    // b 取 1 − 1e-6：端点 x = 1 处 y′ 发散，留 1e-6 的间隙时
    // 少算的弧长约 √(2·1e-6) ≈ 1.4e-3，与 π/2 的差在 2e-3 以内。
    b: 1 - 1e-6,
    view: { xmin: -0.2, xmax: 1.2, ymin: -0.2, ymax: 1.2 },
    exactLength: Math.PI / 2,
    surfaceTex: String.raw`S=2\pi\int_0^1\sqrt{1-x^{2}}\cdot\frac{dx}{\sqrt{1-x^{2}}}=2\pi`,
    exactArea: 2 * Math.PI,
    goal: '四分之一单位圆弧：弧长 π/2，绕 x 轴旋转得到半球面，面积 2π。',
    note: 'b 取 1 − 1e-6 是为了避开 x = 1 处导数发散；这一段留下的误差约 1e-3，已在容差内。'
  },
  {
    id: 'sqrt',
    name: '√x（[0, 4]）',
    tex: String.raw`L=\int_0^4\sqrt{1+\frac{1}{4x}}\,dx`,
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    df: (x) => (x <= 0 ? NaN : 1 / (2 * Math.sqrt(x))),
    // a 取一个很小的正数：自适应 Simpson 的采样点必须全部落在定义域内。
    // 端点 0 处的导数是竖直的，弧长积分在那里收敛但不可直接采样。
    a: 1e-6,
    b: 4,
    view: { xmin: -0.3, xmax: 4.3, ymin: -0.3, ymax: 2.3 },
    openStart: true,
    exactLength: null,
    surfaceTex: String.raw`S=2\pi\int_0^4\sqrt{x}\sqrt{1+\frac{1}{4x}}\,dx`,
    exactArea: null,
    goal: '起点处导数发散（竖直切线）：折线逼近在 x = 0 附近收敛很慢。',
    note: '这是弧长公式的边界情形：被积函数在端点无界，但积分仍然收敛。左端点从 1e-6 开始采样，避免把端点上的发散当成「取不到值」。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
