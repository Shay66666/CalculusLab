/**
 * ============================================================
 * 导数的定义与几何意义 · 预设教学案例
 * ------------------------------------------------------------
 * 每个案例包含：
 *   expr / params —— 展示用表达式（与表达式层共用同一套语法）
 *   fn            —— 可选的自定义求值函数（用于 abs / sign / 分段等
 *                    表达式层不擅长、或需要在个别点返回 NaN 的情形）
 *   x0 / h        —— 初始基准点与 Δx
 *   view / viewDf —— 上图 f 与下图 f′ 的视窗
 *   patch         —— 可选：「补定义」开关（x²sin(1/x) 这类点）
 *   breaks        —— 已知不可导点，绘图时强制断开（不靠数值猜测）
 *   exactDf       —— 手推的导函数，用于「解析值 vs 数值差分」对照
 *
 * 注意：exactDf 是函数，不进 localStorage（存档只存 id）。
 * ============================================================
 */

export const presets = [
  {
    id: 'parabola',
    name: '抛物线 x²',
    tag: '入门',
    expr: 'x^2',
    params: { a: 1, b: 1, c: 0 },
    x0: 1,
    h: 1,
    view: { xmin: -2.6, xmax: 3.4, ymin: -1.5, ymax: 12.2 },
    viewDf: { xmin: -2.6, xmax: 3.4, ymin: -6, ymax: 7.4 },
    exactDf: (x) => 2 * x,
    exactDfTex: String.raw`f'(x)=2x`,
    goal: '把 Δx 从 1 一路调到 1e-7，看割线怎样倒向切线：差商 → 2x。',
    questions: [
      'Δx 取 1、0.1、0.01 时，割线斜率分别与 2 差多少？',
      '为什么 Δx 小到 1e-7 以下时，差商反而不再变准？',
      '导函数为什么是一条直线？它和原函数的开口方向有什么关系？'
    ]
  },
  {
    id: 'cubic',
    name: '三次函数 x³',
    tag: '驻点',
    expr: 'x^3',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 1,
    view: { xmin: -2, xmax: 2, ymin: -9.4, ymax: 9.4 },
    viewDf: { xmin: -2, xmax: 2, ymin: -2.5, ymax: 13.5 },
    exactDf: (x) => 3 * x * x,
    exactDfTex: String.raw`f'(x)=3x^{2}`,
    goal: 'f′(0) = 0，但 x = 0 不是极值点 —— 导数为零只是「驻点」，不是「极值点」的充分条件。',
    questions: [
      'x = 0 处切线是什么样子？函数在那里有极值吗？',
      '导函数 f′ = 3x² 在 0 的两侧符号如何？这说明什么？',
      '把切点拖到 x = 1，切线与原函数还有别的交点吗？'
    ]
  },
  {
    id: 'sine',
    name: '正弦 sin x',
    tag: '周期',
    expr: 'sin(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0.8,
    h: 1,
    view: { xmin: -1, xmax: 7.4, ymin: -1.8, ymax: 1.8 },
    viewDf: { xmin: -1, xmax: 7.4, ymin: -1.8, ymax: 1.8 },
    exactDf: (x) => Math.cos(x),
    exactDfTex: String.raw`f'(x)=\cos x`,
    goal: '原函数与导函数都是周期函数，但相位差 π/2：f 的峰对应 f′ 的零点。',
    questions: [
      'f 在 x = π/2 处取最大值，f′ 在那里等于多少？',
      'f′ = 0 的点，f 一定是极值吗？结合 x³ 的例子想一想。',
      '把切点拖过 π，切线斜率的符号怎么变？'
    ]
  },
  {
    id: 'exponential',
    name: '指数 eˣ',
    tag: '增长',
    expr: 'exp(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 1,
    view: { xmin: -2, xmax: 2.2, ymin: -1, ymax: 9.8 },
    viewDf: { xmin: -2, xmax: 2.2, ymin: -1, ymax: 9.8 },
    exactDf: (x) => Math.exp(x),
    exactDfTex: String.raw`f'(x)=e^{x}`,
    goal: 'f′ = f 的通解是 f(x) = C·eˣ（C 为任意常数），eˣ 只是其中 C = 1 的那一个。对这一个解，导函数与原函数的图像完全重合。',
    questions: [
      '下图 f′ 与上图 f 的曲线为什么几乎重合？',
      '把切点拖到 x = 1，切线斜率等于多少？和 f(1) 比较。',
      '如果换成 2ˣ，导函数还是自己吗？差在哪里？'
    ]
  },
  {
    id: 'logarithm',
    name: '对数 ln x',
    tag: '定义域',
    expr: 'log(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 1.5,
    h: 0.8,
    view: { xmin: 0.1, xmax: 6.2, ymin: -2.8, ymax: 2.4 },
    viewDf: { xmin: 0.1, xmax: 6.2, ymin: -0.8, ymax: 6.2 },
    // 解析导数只在定义域内部成立：ln x 的定义域是 (0, +∞)，
    // 对 x ≤ 0 返回 1/x 是**越界外推** —— 那些点根本不在定义域里，
    // 给一个「导数值」等于凭空造了一个结论。所以显式返回 NaN。
    exactDf: (x) => (x > 0 ? 1 / x : NaN),
    exactDfTex: String.raw`f'(x)=\dfrac{1}{x}\quad(x>0)`,
    goal: '定义域是 (0, +∞)：x = 0 处函数没有定义，也就谈不上导数；越靠近 0，切线越陡。',
    questions: [
      '把切点拖到 0.2 附近，切线斜率有多大？为什么越来越大？',
      'x = 0 在定义域内吗？「不可导」和「没有定义」是一回事吗？',
      'f′ = 1/x 在 x > 0 上恒为正，说明 f 的单调性如何？'
    ]
  },
  {
    id: 'absolute',
    name: '绝对值 |x|',
    tag: '尖角',
    expr: 'abs(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 1,
    view: { xmin: -3, xmax: 3, ymin: -1.2, ymax: 3.6 },
    viewDf: { xmin: -3, xmax: 3, ymin: -2.2, ymax: 2.2 },
    breaks: [0],
    // 0 处**必须**返回 NaN：|x| 在 0 处不可导，返回 0 会凭空造出一个
    // 「参考导数」，误差图也会跟着画出一条毫无意义的曲线。
    exactDf: (x) => (x === 0 ? NaN : Math.sign(x)),
    exactDfTex: String.raw`f'(x)=\operatorname{sign}x\quad(x\ne 0)`,
    goal: '连续但不可导的典型：左右导数分别是 −1 与 +1，在 0 处不相等。',
    questions: [
      '把基准点放在 0，左右差商分别趋于多少？它们相等吗？',
      '中心差商 (f(h) − f(−h))/(2h) 在 0 处等于多少？为什么它不能作为导数？',
      '导函数在 0 处为什么必须断开，而不能用一条竖线连起来？'
    ]
  },
  {
    id: 'cbrt',
    name: '立方根 ∛x',
    tag: '垂直切线',
    expr: 'cbrt(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 1,
    view: { xmin: -3, xmax: 3, ymin: -2.1, ymax: 2.1 },
    viewDf: { xmin: -3, xmax: 3, ymin: -6.5, ymax: 8.5 },
    breaks: [0],
    exactDf: (x) => (x === 0 ? NaN : 1 / (3 * Math.cbrt(x) * Math.cbrt(x))),
    exactDfTex: String.raw`f'(x)=\dfrac{1}{3\sqrt[3]{x^{2}}}\quad(x\ne 0)`,
    goal: '函数连续，但差商无界增长：切线在 0 处是竖直的，导数不存在（不是「等于无穷大」）。',
    questions: [
      '把 Δx 从 1 调到 1e-6，差商是变大还是变小？有上界吗？',
      '「垂直切线」算不算有导数？教材上是怎么定义的？',
      '导函数 1/(3∛(x²)) 在 0 附近为什么冲向正无穷？'
    ]
  },
  {
    id: 'sign',
    name: '符号函数 sign x',
    tag: '反例',
    expr: 'sign(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 1,
    view: { xmin: -3, xmax: 3, ymin: -2.2, ymax: 2.2 },
    viewDf: { xmin: -3, xmax: 3, ymin: -2.2, ymax: 2.2 },
    breaks: [0],
    exactDf: (x) => (x === 0 ? NaN : 0),
    exactDfTex: String.raw`f'(x)=0\quad(x\ne 0)`,
    goal: '在 0 处跳跃间断：不连续 ⇒ 不可导。注意 sign 0 = 0，所以左右差商分别是 [sign(−h) − 0]/(−h) 与 [sign(h) − 0]/h，两者都等于 1/h，**同号**地冲向 +∞。',
    questions: [
      'f 在 0 处连续吗？左右极限分别是多少？',
      '把基准点拖到 0.5，导数是多少？为什么那里可导？',
      '「不连续」和「不可导」之间是什么关系？反之成立吗？'
    ]
  },
  {
    id: 'oscillate',
    name: 'x·sin(1/x)',
    tag: '振荡',
    expr: 'x*sin(1/x)',
    fn: (x) => (x === 0 ? NaN : x * Math.sin(1 / x)),
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 0.2,
    view: { xmin: -0.8, xmax: 0.8, ymin: -0.9, ymax: 0.9 },
    viewDf: { xmin: -0.8, xmax: 0.8, ymin: -4.2, ymax: 4.2 },
    patch: { x: 0, y: 0, label: '补定义 f(0) = 0' },
    breaks: [0],
    exactDf: (x) => (x === 0 ? NaN : Math.sin(1 / x) - Math.cos(1 / x) / x),
    exactDfTex: String.raw`f'(x)=\sin\dfrac{1}{x}-\dfrac{1}{x}\cos\dfrac{1}{x}\quad(x\ne 0)`,
    goal: '原函数在 0 处无定义；补定义后连续，但差商 sin(1/h) 在 −1 与 1 之间无限次振荡，导数仍不存在。',
    questions: [
      '不补定义时，0 处的差商还能算吗？为什么？',
      '补定义 f(0) = 0 后，差商 (f(h) − f(0))/h 等于什么？它有极限吗？',
      '为什么「函数值趋于 0」不等于「差商趋于某个数」？'
    ]
  },
  {
    id: 'osc-square',
    name: 'x²·sin(1/x)',
    tag: '可导·f′不连续',
    expr: 'x^2*sin(1/x)',
    fn: (x) => (x === 0 ? NaN : x * x * Math.sin(1 / x)),
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 0.2,
    view: { xmin: -0.6, xmax: 0.6, ymin: -0.42, ymax: 0.42 },
    viewDf: { xmin: -0.6, xmax: 0.6, ymin: -2.2, ymax: 2.2 },
    patch: { x: 0, y: 0, label: '补定义 f(0) = 0' },
    breaks: [0],
    exactDf: (x) => (x === 0 ? NaN : 2 * x * Math.sin(1 / x) - Math.cos(1 / x)),
    exactDfTex: String.raw`f'(x)=2x\sin\dfrac{1}{x}-\cos\dfrac{1}{x}\quad(x\ne 0)`,
    goal: '补定义后 f′(0) = 0，但 f′ 在 0 附近剧烈振荡、没有极限 —— 可导不蕴含导函数连续。',
    // 已知解析结论。这些是**手推的严格结果**，不是数值估计；
    // 界面上必须与「数值差分得到的读数」分开展示，不能用理论值冒充数值验证。
    known: {
      patchOnlyAtPoint: true,
      derivativeAtPatch: 0,
      derivativeAtPatchTex: String.raw`f'(0)=\lim_{h\to0}\frac{f(h)-f(0)}{h}=\lim_{h\to0}h\sin\frac{1}{h}=0`,
      derivativeContinuous: false,
      facts: [
        '不补定义时，f 在 x = 0 处无定义，因此谈不上导数。',
        '补定义 f(0) = 0 之后，差商是 h·sin(1/h)，其绝对值不超过 |h|，所以 f′(0) = 0。这是严格结论，不是数值估计。',
        'x ≠ 0 时 f′(x) = 2x·sin(1/x) − cos(1/x)。当 x → 0 时 cos(1/x) 在 −1 与 1 之间反复取值，所以 f′ 在 0 处没有极限：f′ 在 0 处不连续。',
        '补定义只作用于 x = 0 这一个点，它附近任何一个函数值都不会被改动。'
      ]
    },
    questions: [
      '不补定义时，能说 f 在 0 处可导吗？为什么不能？',
      '补定义后，差商 (f(h) − f(0))/h = h·sin(1/h) 趋于多少？',
      'f′(0) = 0，但 f′ 在 0 的任意邻域内都取到 ±1 附近的值，这说明什么？'
    ]
  },
  {
    id: 'sqrt',
    name: '根号 √x',
    tag: '端点',
    expr: 'sqrt(x)',
    params: { a: 1, b: 1, c: 0 },
    x0: 0,
    h: 0.5,
    view: { xmin: -0.6, xmax: 4.4, ymin: -1.1, ymax: 2.6 },
    viewDf: { xmin: -0.6, xmax: 4.4, ymin: -0.8, ymax: 4.4 },
    breaks: [0],
    exactDf: (x) => (x <= 0 ? NaN : 1 / (2 * Math.sqrt(x))),
    exactDfTex: String.raw`f'(x)=\dfrac{1}{2\sqrt{x}}\quad(x>0)`,
    goal: '定义域端点 x = 0：只有右导数，而且右导数无界（垂直切线）；在 (0, +∞) 内部处处可导。',
    questions: [
      'x = 0 处左右两侧都有定义吗？「单侧导数」怎么定义？',
      '右差商 (√h − 0)/h = 1/√h 当 h → 0⁺ 时趋于多少？',
      '把切点拖到 4，切线斜率是多少？和公式 1/(2√x) 对得上吗？'
    ]
  },
  {
    id: 'constant',
    name: '常数函数',
    tag: '退化',
    expr: '2',
    params: { a: 1, b: 1, c: 0 },
    x0: 1,
    h: 1,
    view: { xmin: -3, xmax: 3, ymin: -1, ymax: 4.2 },
    viewDf: { xmin: -3, xmax: 3, ymin: -1.2, ymax: 1.6 },
    exactDf: () => 0,
    exactDfTex: String.raw`f'(x)=0`,
    goal: '最退化的情形：差商恒为 0，导函数是 x 轴本身。',
    questions: [
      '任意 Δx 下差商都是 0，这说明什么？',
      '常数函数的图像是一条水平线，它的切线是什么？',
      '导数为 0 的函数一定是常数吗？（结合「相差常数」想一想）'
    ]
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? null
}
