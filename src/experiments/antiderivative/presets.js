/**
 * 原函数族与积分曲线 · 教学预设
 *
 * 每组都给出**手推的**原函数 F（不带常数）与导数 f = F′。
 * 定义域用 `domains` 显式写出分段：1/x 的两支各是一个独立的定义区间，
 * 两支上的常数**可以不同** —— 这正是「不定积分」容易讲错的地方。
 *
 * view 的纵横比刻意保持等比，避免把 ∫曲线 画歪。
 */

export const presets = [
  {
    id: 'quad',
    name: 'f = x²：F = x³/3',
    expr: 'x^2',
    texF: String.raw`F(x)=\frac{x^{3}}{3}+C`,
    f: (x) => x * x,
    F: (x) => (x * x * x) / 3,
    view: { xmin: -2.4, xmax: 2.4, ymin: -5, ymax: 5 },
    C0: 0,
    domains: [{ lo: -2.4, hi: 2.4, label: '整个区间（只有一个连通定义域）' }],
    goal: 'F′ = x²：把 C 拖动，整族曲线同时上下平移，斜率处处不变。',
    note: '这组最干净：定义域是整条实轴，常数只有一个。'
  },
  {
    id: 'sin',
    name: 'f = cos x：F = sin x',
    expr: 'cos(x)',
    texF: String.raw`F(x)=\sin x+C`,
    f: Math.cos,
    F: Math.sin,
    view: { xmin: -7, xmax: 7, ymin: -2.6, ymax: 2.6 },
    C0: 0,
    domains: [{ lo: -7, hi: 7, label: '整条实轴（周期函数，族也是一条条正弦线）' }],
    goal: 'F′ = cos x。任取一条曲线，在 x 处的切线斜率就正好是 cos x。',
    note: '周期函数：整族之间不但上下平移，而且互相是「错位」的——换 C 只是其中一种移动。'
  },
  {
    id: 'exp',
    name: 'f = eˣ：F = eˣ',
    expr: 'e^x',
    texF: String.raw`F(x)=e^{x}+C`,
    f: Math.exp,
    F: Math.exp,
    view: { xmin: -2.2, xmax: 1.8, ymin: -2, ymax: 6.5 },
    C0: 0,
    domains: [{ lo: -2.2, hi: 1.8 }],
    goal: 'F′ = F：原函数族与原函数自己是同一个形状，只是位置不同。',
    note: '「eˣ 的原函数是 eˣ + C」—— 这句话里的 C 不能省，C = 0 的那条才是 eˣ 本身。'
  },
  {
    id: 'recip',
    name: 'f = 1/x：F = ln|x|（两支各一个常数）',
    expr: '1/x',
    texF: String.raw`F(x)=\ln|x|+C`,
    f: (x) => (x === 0 ? NaN : 1 / x),
    F: (x) => (x === 0 ? NaN : Math.log(Math.abs(x))),
    view: { xmin: -3, xmax: 3, ymin: -3, ymax: 3 },
    C0: 0,
    C0b: 0,
    split: true,
    domains: [
      { lo: -3, hi: -0.02, label: 'x < 0 的那一支' },
      { lo: 0.02, hi: 3, label: 'x > 0 的那一支' }
    ],
    goal: 'x = 0 处函数没定义：左支与右支是两个**独立的**定义区间，常数可以分别取。',
    note: '把 C 拖大、C_b 拖小：两支曲线各自平移，它们之间没有任何约束 —— 没有一条曲线能跨过 y 轴把它们连起来。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
