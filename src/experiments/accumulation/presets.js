/**
 * ============================================================
 * 变上限积分与微积分基本定理 · 预设教学案例
 * ------------------------------------------------------------
 * 每个案例带三样东西：
 *   goal      —— 这个案例要讲清楚的那一件事
 *   questions —— 学生可以当场在图上验证的问题
 *   exactF    —— 解析的 F(x)（有才显示「解析值」，没有就只显示数值结果）
 *   exactTex  —— 解析 F 的 LaTeX，供公式区展示
 *
 * exactF 是函数，不进 localStorage（存档只存 id），所以不影响序列化。
 * ============================================================
 */

export const presets = [
  {
    id: 'parabola',
    name: '抛物线',
    tag: '入门',
    expr: 'x^2',
    params: { a: 1, b: 1, c: 0 },
    lower: 0,
    x: 1.6,
    h: 0.4,
    view: { xmin: -2.2, xmax: 2.6, ymin: -1.4, ymax: 7.2 },
    viewF: { xmin: -2.2, xmax: 2.6, ymin: -4.4, ymax: 6.8 },
    exactF: (x) => (x * x * x) / 3,
    exactTex: String.raw`F(x)=\dfrac{x^{3}}{3}`,
    goal: '先把「累积」这件事看明白：F(x) 不是面积公式，是「从左下界一路加过来」。',
    questions: [
      '把下限从 0 改成 −1，F 的图形是整体平移还是变形？为什么？',
      'F 在 x = 0 处的斜率是多少？和 f(0) 对得上吗？',
      'f 在 [−2,2] 上是偶函数，F 有对称性吗？'
    ]
  },
  {
    id: 'line',
    name: '一次函数',
    tag: '入门',
    expr: 'x',
    params: { a: 1, b: 1, c: 0 },
    lower: 0,
    x: 1.4,
    h: 0.4,
    view: { xmin: -2.4, xmax: 2.6, ymin: -2.6, ymax: 2.6 },
    viewF: { xmin: -2.4, xmax: 2.6, ymin: -1.2, ymax: 3.4 },
    exactF: (x) => (x * x) / 2,
    exactTex: String.raw`F(x)=\dfrac{x^{2}}{2}`,
    goal: '最简单的情形：F 是抛物线，而 f 是直线 —— 求导把次数降了一阶。',
    questions: [
      '把 x 拖到负半轴，F 为什么还在增大？此时面积是「负」的吗？',
      'F(0) 等于多少？它一定等于 0 吗？取决于什么？',
      '差商在 x 固定、h 变小时，误差怎么变化？'
    ]
  },
  {
    id: 'sine',
    name: '正弦',
    tag: '三角',
    expr: 'sin(x)',
    params: { a: 1, b: 1, c: 0 },
    lower: 0,
    x: 1.2,
    h: 0.4,
    view: { xmin: -1, xmax: 7.2, ymin: -1.6, ymax: 1.6 },
    viewF: { xmin: -1, xmax: 7.2, ymin: -0.4, ymax: 2.4 },
    exactF: (x) => 1 - Math.cos(x),
    exactTex: String.raw`F(x)=1-\cos x`,
    goal: 'f 从正变负（x = π）时，F 不再上升 —— 累积量停止增长，出现极大值。',
    questions: [
      '把 x 拖过 π，F 的切线为什么由上升转为下降？',
      'F 的最大值出现在哪里？和 f 的零点有什么关系？',
      'F 在 [0, 2π] 上先增后减，它的最大值是多少？'
    ]
  },
  {
    id: 'cosine',
    name: '余弦',
    tag: '三角',
    expr: 'cos(x)',
    params: { a: 1, b: 1, c: 0 },
    lower: 0,
    x: 1.2,
    h: 0.4,
    view: { xmin: -1.2, xmax: 7.2, ymin: -1.6, ymax: 1.6 },
    viewF: { xmin: -1.2, xmax: 7.2, ymin: -1.4, ymax: 1.4 },
    exactF: (x) => Math.sin(x),
    exactTex: String.raw`F(x)=\sin x`,
    goal: 'F 恰好就是 sin x —— 因为下限取 0 时 F(0)=0，常数项被「钉死」了。',
    questions: [
      '为什么这里 F 和 f 长得一样（只差相位）？',
      '把下限改成 π/2，F 变成什么？还是 sin x 吗？',
      'f 由负变正的位置，F 是极大还是极小？'
    ]
  },
  {
    id: 'exponential',
    name: '指数',
    tag: '增长',
    expr: 'exp(x)',
    params: { a: 1, b: 1, c: 0 },
    lower: 0,
    x: 0.8,
    h: 0.4,
    view: { xmin: -2, xmax: 1.8, ymin: -0.8, ymax: 6.2 },
    viewF: { xmin: -2, xmax: 1.8, ymin: -1.2, ymax: 6.2 },
    exactF: (x) => Math.exp(x) - 1,
    exactTex: String.raw`F(x)=e^{x}-1`,
    goal: 'F′ = f 的极端例子：F 与 f 只差一个常数 —— 指数函数是这个方程的唯一解（在相差常数的意义下）。',
    questions: [
      '把下限从 0 改成 1，F 的表达式怎么变？图形怎么动？',
      'F 与 f 的曲线在图上几乎重合，差在哪里？',
      '为什么 eˣ 的累积量还是 eˣ（差一个常数）？'
    ]
  },
  {
    id: 'abs',
    name: '绝对值',
    tag: '折点',
    expr: 'abs(x)',
    params: { a: 1, b: 1, c: 0 },
    lower: -1,
    x: 0.8,
    h: 0.4,
    view: { xmin: -2.2, xmax: 2.2, ymin: -0.6, ymax: 2.4 },
    viewF: { xmin: -2.2, xmax: 2.2, ymin: -2.6, ymax: 3.6 },
    exactF: (x) => (x < 0 ? (1 - x * x) / 2 : 0.5 + (x * x) / 2),
    exactTex: String.raw`F(x)=\begin{cases}\dfrac{1-x^{2}}{2}, & x<0\\[4pt] \dfrac{1}{2}+\dfrac{x^{2}}{2}, & x\ge 0\end{cases}`,
    goal: 'f 在 0 处不可导，但连续 —— 基本定理照样成立，F 在 0 处光滑。',
    questions: [
      'f 在 x = 0 有一个尖角，F 在那里有尖角吗？为什么？',
      'F′ 在 x = 0 存在吗？等于多少？',
      '这个例子说明了「f 连续」是基本定理的什么条件？'
    ]
  },
  {
    id: 'downward',
    name: '开口向下',
    tag: '极值',
    expr: '1-x^2',
    params: { a: 1, b: 1, c: 0 },
    lower: -1.5,
    x: 0.6,
    h: 0.4,
    view: { xmin: -2.4, xmax: 2.4, ymin: -5.2, ymax: 1.6 },
    viewF: { xmin: -2.4, xmax: 2.4, ymin: -2.6, ymax: 3.2 },
    exactF: (x) => x - (x * x * x) / 3 - (-1.5 - Math.pow(-1.5, 3) / 3),
    exactTex: String.raw`F(x)=x-\dfrac{x^{3}}{3}+C`,
    goal: 'f 在 ±1 两次变号，F 先增后减再增 —— 一个函数里同时看到极大与极小。',
    questions: [
      'F 的极大值出现在哪里？和 f 由正变负的位置一致吗？',
      '把 x 拖到 −1 的左侧，F 是上升还是下降？f 的符号是什么？',
      'f 在 [−1,1] 上为正，这段面积对 F 的贡献是正还是负？'
    ]
  },
  {
    id: 'sign',
    name: '符号函数',
    tag: '反例',
    expr: 'sign(x)',
    params: { a: 1, b: 1, c: 0 },
    lower: -1,
    x: 0.8,
    h: 0.4,
    view: { xmin: -2.4, xmax: 2.4, ymin: -1.6, ymax: 1.6 },
    viewF: { xmin: -2.4, xmax: 2.4, ymin: -1.4, ymax: 1.6 },
    exactF: (x) => Math.abs(x) - 1,
    exactTex: String.raw`F(x)=|x|-1`,
    goal: 'f 在 0 处跳跃间断，F 仍然连续，但在 0 处没有导数 —— 基本定理的适用条件在这里失效。',
    questions: [
      'F 在 x = 0 处连续吗？可导吗？用左右导数说话。',
      'f(0) = 0，但 F′(0) 存在吗？这说明「F′ = f」缺了什么条件？',
      '把上限拖到 0 附近，切线和割线分别是什么样子？'
    ]
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? null
}
