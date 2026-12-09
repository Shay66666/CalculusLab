/**
 * 幂级数与收敛半径 · 教学预设
 *
 * 每组给出**闭式**部分和或直接逐项累加：
 *  几何级数 Σxⁿ：部分和有闭式 (1−x^{N+1})/(1−x)，|x|<1 收敛；
 *  eˣ：整条实轴都收敛，但远处部分和涨得极快；
 *  ln(1+x)：收敛区间 (−1, 1]，x = 1 时条件收敛（端点是单独讨论的）。
 *
 * `radius` 是收敛半径；`endpoints` 描述两个端点的结论 —— 端点的收敛性
 * **不能**由 |x| < R 推出，必须单独判定。
 */

export const presets = [
  {
    id: 'geom',
    name: 'Σ xⁿ（几何级数）',
    tex: String.raw`\sum_{n=0}^{\infty}x^{n}=\frac{1}{1-x}`,
    partialTex: 'S_N(x)=\\frac{1-x^{N+1}}{1-x}',
    target: (x) => (Math.abs(x) < 1 ? 1 / (1 - x) : NaN),
    term: (n, x) => x ** n,
    radius: 1,
    center: 0,
    endpoints: [
      {
        x: -1,
        label: 'x = −1',
        converge: false,
        // 部分和在 0 与 1 之间来回，不趋于任何值；且通项 (−1)ⁿ 不趋于 0 ⇒ 级数发散
        why: 'Σ(−1)ⁿ 的部分和在 0 与 1 之间振荡，没有极限；通项 (−1)ⁿ 不趋于 0 ⇒ 级数**发散**（振荡型发散）'
      },
      { x: 1, label: 'x = 1', converge: false, why: 'Σ1 通项不趋于 0，直接发散' }
    ],
    view: { xmin: -1.6, xmax: 1.6, ymin: -2, ymax: 6 },
    x0: 0.6,
    goal: '部分和 S_N 在 |x| < 1 内贴住 1/(1−x)，出了 −1 < x < 1 就越跑越远。',
    note: '几何级数是最干净的例子：系数全是 1，收敛半径却只有 1 —— 半径由奇点 x = 1 决定，不由系数大小决定。'
  },
  {
    id: 'exp',
    name: 'Σ xⁿ/n!（eˣ）',
    tex: String.raw`e^{x}=\sum_{n=0}^{\infty}\frac{x^{n}}{n!}`,
    partialTex: 'S_N(x)=\\sum_{n=0}^{N}\\frac{x^{n}}{n!}',
    target: Math.exp,
    term: (n, x) => {
      let fac = 1
      for (let k = 2; k <= n; k += 1) fac *= k
      return x ** n / fac
    },
    radius: Infinity,
    center: 0,
    endpoints: [],
    view: { xmin: -3, xmax: 3, ymin: -2, ymax: 12 },
    x0: 1,
    goal: '收敛半径 ∞：任何 x 都能收敛。但「能收敛」不等于「几步就准」。',
    note: '把 x 拖到 3：前几项反而在往错误方向跑，需要更多项才开始贴近。'
  },
  {
    id: 'log',
    name: 'Σ (−1)ⁿ⁺¹xⁿ/n（ln(1+x)）',
    tex: String.raw`\ln(1+x)=\sum_{n=1}^{\infty}(-1)^{n+1}\frac{x^{n}}{n}`,
    partialTex: 'S_N(x)=\\sum_{n=1}^{N}(-1)^{n+1}\\frac{x^{n}}{n}',
    target: (x) => (x <= -1 ? NaN : Math.log1p(x)),
    term: (n, x) => (n === 0 ? 0 : ((n % 2 === 1 ? 1 : -1) * x ** n) / n),
    radius: 1,
    center: 0,
    endpoints: [
      { x: -1, label: 'x = −1', converge: false, why: 'Σ1/n（调和级数）发散' },
      { x: 1, label: 'x = 1', converge: true, why: 'Σ(−1)ⁿ⁺¹/n 是交错级数，通项单调递减到 0，条件收敛到 ln 2' }
    ],
    view: { xmin: -1.2, xmax: 2.4, ymin: -3, ymax: 1.8 },
    x0: 1,
    goal: '两个端点的结论完全不同：x = −1 发散，x = 1 收敛。半径 1 只告诉我们「开区间」，端点必须单独判。',
    note: '这就是为什么教材写「收敛区间」而不是「收敛半径」：前者是集合，后者只是一个数。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}

/** 部分和：S_N(x) = Σ_{n=0}^{N} a_n(x) */
export function partialSum(preset, N, x) {
  let s = 0
  for (let n = 0; n <= N; n += 1) {
    const t = preset.term(n, x)
    if (!Number.isFinite(t)) return null
    s += t
  }
  return Number.isFinite(s) ? s : null
}

/**
 * 闭式部分和（只有几何级数给得起）。
 * 返回 null 表示该预设没有闭式 —— 不要用「数值凑一个」冒充闭式。
 */
export function closedForm(preset, N, x) {
  if (preset.id !== 'geom') return null
  if (Math.abs(x - 1) < 1e-12) return N + 1
  return (1 - x ** (N + 1)) / (1 - x)
}
