/**
 * 换元积分 · 教学预设
 *
 * 三组都把「漏掉微分因子会怎样」做成可看的对照：
 *   ∫f(φ(t))·φ′(t)dt 与 ∫f(φ(t))dt 的数值不一样，界面并排显示。
 *
 * **统一约定（全文件一致）**：
 *   x = φ(t)  ——  t 是新变量（下图的横轴），x 是原变量（上图的横轴）；
 *   dx = φ′(t) dt；
 *   tOfX = φ⁻¹，用来把 x 的上下限换成 t 的上下限。
 *
 * 早期版本在 ln 那一组把方向写反了（写成 t = ln x 却仍叫 φ），
 * 于是上图横轴与下图横轴混用正反向换元。现在三组都严格按 x = φ(t) 写。
 */

export const presets = [
  {
    id: 'cosx2',
    name: '∫ 2x·cos(x²) dx',
    tex: String.raw`\int 2x\cos(x^{2})\,dx`,
    /** 原被积函数 */
    f: (x) => 2 * x * Math.cos(x * x),
    phiTex: 'x^{2}',
    phi: (t) => t * t,
    dphiTex: '2t',
    dphi: (t) => 2 * t,
    tOfX: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    // t 的区间（x ∈ [0, π/2] 时 t ∈ [0, π/2]）
    // t 本身是「u = x²」：t ∈ [0, 1] 对应 x ∈ [0, 1]
    range: { lo: 0, hi: 1 },
    a: 0,
    b: 1,
    gTex: String.raw`g(t)=2t\cos(t^{2})\cdot 2t=4t^{2}\cos(t^{2})`,
    note: 'u = x²，du = 2x dx —— 被积函数里正好有 dx 前的这个 2x，所以换元是「把 du 补齐」。',
    goal: '原积分里已有 2x dx 这个因子，令 u = x² 后正好变成 du。漏掉它，结果会差一个因子。'
  },
  {
    id: 'xex2',
    name: '∫ x·e^(x²) dx',
    tex: String.raw`\int x\,e^{x^{2}}\,dx`,
    f: (x) => x * Math.exp(x * x),
    phiTex: 'x^{2}',
    phi: (t) => t * t,
    dphiTex: '2t',
    dphi: (t) => 2 * t,
    tOfX: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    range: { lo: 0, hi: 1 },
    a: 0,
    b: 1,
    /** 这组要额外补一个 1/2：∫x e^{x²}dx = ½∫e^u du */
    extraTex: String.raw`\tfrac{1}{2}`,
    // x = φ(t) = t^2 => dx = 2t dt；f(φ(t)) = t^2·e^(t^2)
    // => f(φ(t))·φ'(t) = 2t^3·e^(t^2)。换元只做 x → t，不会替你补 1/2
    gTex: String.raw`g(t)=t^{2}e^{t^{2}}\cdot 2t=2t^{3}e^{t^{2}}`,
    note: 'x dx = ½du。换元只完成「x → t」这一步，剩下的 ½ 要自己乘上去 —— 漏掉它，结果就错一倍。',
    goal: 'x dx 不是 du，而是 ½du。先看换元后的积分是什么，再决定那个 ½ 从哪来。'
  },
  {
    id: 'lnx',
    name: '∫ ln(x)/x dx',
    tex: String.raw`\int \frac{\ln x}{x}\,dx`,
    f: (x) => (x <= 0 ? NaN : Math.log(x) / x),
    // x = φ(t) = e^t：t 是「u = ln x」那个新变量
    phiTex: 'e^{t}',
    phi: (t) => Math.exp(t),
    dphiTex: 'e^{t}',
    dphi: (t) => Math.exp(t),
    // 反函数 t = ln x
    tOfX: (x) => (x <= 0 ? NaN : Math.log(x)),
    range: { lo: Math.log(0.4), hi: Math.log(4) },
    a: 0.4,
    b: 4,
    inverse: true,
    // x = φ(t) = e^t  =>  dx = e^t dt；f(x) = ln x / x = t·e^(-t)
    // => f(φ(t))·φ'(t) = t·e^(-t)·e^t = t
    gTex: String.raw`g(t)=\frac{t}{e^{t}}\cdot e^{t}=t`,
    note: '这里 x = eᵗ 是**对数**换元：dx = eᵗ dt，而 f = t·e⁻ᵗ，两边的指数因子正好抵消成 t。',
    goal: 'u = ln x ⇒ du = dx/x。被积函数恰好有一条 1/x，凑成 du。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
