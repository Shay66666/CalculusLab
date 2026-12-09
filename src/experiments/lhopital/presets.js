/**
 * 洛必达法则 · 教学预设
 *
 * 每个预设都用 `detectIndeterminate` 现场判定未定式类型（不用硬编码的标签），
 * 并给出「分子分母分别求导后的比值」。
 *
 * 两组反例的形态不同，必须分开讲：
 *   - x²·sin(1/x) / x：原比值 → 0，但 f′/g′ 在 0 处振荡，洛必达给不出结论；
 *   - (x + sin x) / x：原比值 → 1，f′/g′ = 1 + cos x 却振荡 —— 法则失效，但极限存在。
 * 两例共同说明：洛必达是**充分**工具，不是「求极限的必经之路」。
 */

/**
 * 求值包装：只把 NaN / 抛错视为「取不到值」。
 *
 * 注意**不能**把 ±∞ 也变成 NaN —— eˣ 在 x = 1e7 处会真的溢出成 Infinity，
 * 这正是「趋于无穷」的证据。把它抹成 NaN 会让未定式判定报「采样失败」。
 */
const safe = (fn) => (x) => {
  try {
    const v = fn(x)
    return typeof v === 'number' && !Number.isNaN(v) ? v : NaN
  } catch {
    return NaN
  }
}

export const presets = [
  {
    id: 'lin-over-sin',
    name: '（3x）/ sin x（x → 0）',
    expr: 'y = 3x / sin x',
    x0: 0,
    f: safe((x) => 3 * x),
    g: safe(Math.sin),
    df: () => 3,
    dg: Math.cos,
    view: { xmin: -3, xmax: 3, ymin: 0, ymax: 6 },
    limit: 3,
    limitTex: String.raw`\lim_{x\to0}\frac{3x}{\sin x}=3`,
    goal: '标准的 0/0：求导后 (3)/cos x → 3。两个比值几乎重合，说明「同极限」不是巧合。',
    note: '洛必达只处理未定式。若分子分母分别趋于 3 与 0，那就直接是无穷大，根本不用求导。'
  },
  {
    id: 'exp-over-cubic',
    name: 'eˣ / x³（x → +∞）',
    expr: 'y = eˣ / x³',
    x0: 0,
    f: safe(Math.exp),
    g: safe((x) => x ** 3),
    df: Math.exp,
    dg: (x) => 3 * x * x,
    view: { xmin: 0.6, xmax: 8, ymin: 0, ymax: 60 },
    ratioOnly: true,
    side: 'right',
    atInfinity: true,
    limit: Infinity,
    limitTex: String.raw`\lim_{x\to+\infty}\frac{e^{x}}{x^{3}}=+\infty`,
    goal: '∞/∞ 型。一次求导后仍是 ∞/∞，要连续用三次才渗出极限：eˣ 的增长最终跑赢任何多项式。',
    note: '反复使用洛必达时，每一步都要重新检验「是否仍是未定式」。若不是，就该停手。'
  },
  {
    id: 'oscillatory',
    name: '反例：x²·sin(1/x) / x（x → 0）',
    expr: 'y = x·sin(1/x)',
    x0: 0,
    f: safe((x) => (x === 0 ? 0 : x * x * Math.sin(1 / x))),
    g: safe((x) => x),
    df: safe((x) => (x === 0 ? NaN : 2 * x * Math.sin(1 / x) - Math.cos(1 / x))),
    dg: () => 1,
    view: { xmin: -0.6, xmax: 0.6, ymin: -0.7, ymax: 0.7 },
    limit: 0,
    limitTex: String.raw`\lim_{x\to0}\frac{x^{2}\sin(1/x)}{x}=\lim_{x\to0}x\sin\frac1x=0`,
    goal: '原比值趋于 0，但导数比值 2x·sin(1/x) − cos(1/x) 在 0 处**振荡不收敛**。',
    note: '这是「洛必达法则失效」的标准形态：它既不保证极限存在，也不保证极限不存在 —— 它只是什么也说不出来。'
  },
  {
    id: 'circular',
    name: '反例：(x + sin x) / x（x → +∞）',
    expr: 'y = (x + sin x) / x',
    x0: 0,
    f: safe((x) => x + Math.sin(x)),
    g: safe((x) => x),
    df: safe((x) => 1 + Math.cos(x)),
    dg: () => 1,
    view: { xmin: 1, xmax: 20, ymin: 0, ymax: 2.4 },
    side: 'right',
    atInfinity: true,
    limit: 1,
    limitTex: String.raw`\lim_{x\to+\infty}\frac{x+\sin x}{x}=1`,
    goal: '原比值 → 1 + sin x / x → 1；而导数比值 = 1 + cos x 在 0 与 2 之间振荡，没有极限。',
    note: '∞/∞ 型、条件也满足，但导数比值的极限不存在 —— 洛必达法则此时给不出结论，而原极限其实存在。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
