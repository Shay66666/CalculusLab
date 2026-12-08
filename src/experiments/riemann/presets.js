/**
 * ============================================================
 * 黎曼和与定积分 · 预设教学案例
 * ------------------------------------------------------------
 * 每个案例都带三样东西：
 *   goal      —— 这个案例在课堂上要讲清楚的那一件事
 *   questions —— 学生可以当场在图上验证的问题
 *   exact     —— 若已知解析解，给出精确值（UI 才会显示「精确值」）
 *               没有 exact 的一律只显示「数值参考值」
 * ============================================================
 */

export const presets = [
  {
    id: 'parabola',
    name: '抛物线下的面积',
    tag: '入门',
    expr: 'x^2',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: 2,
    method: 'left',
    n: 4,
    view: { xmin: -1, xmax: 3.2, ymin: -0.9, ymax: 4.8 },
    exact: 8 / 3,
    exactTex: '\\dfrac{8}{3}',
    goal: '把「面积」翻译成「一堆矩形面积之和」，再让矩形越来越细。',
    questions: [
      '分割数从 4 增到 50，左端点和为什么一直偏小？',
      '右端点和为什么一直偏大？把两者相加再除以 2 会得到什么？',
      '中点法与梯形法在 n = 4 时的误差分别是多少？谁更接近 8/3？'
    ]
  },
  {
    id: 'sine-arch',
    name: '正弦拱形',
    tag: '三角',
    expr: 'sin(x)',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: Math.PI,
    method: 'midpoint',
    n: 6,
    view: { xmin: -0.8, xmax: 3.95, ymin: -0.75, ymax: 1.75 },
    exact: 2,
    exactTex: '2',
    goal: '曲边图形的面积也可以精确算出来，而且这个数恰好很干净。',
    questions: [
      '为什么左端点法在这里偏大、右端点法偏小？（提示：看单调性）',
      'n = 4 与 n = 8 的误差相差多少倍？和 1/n² 成比例吗？',
      '把上下限改成 [0, 2π]，面积变成 4，但定积分变成 0，为什么？'
    ]
  },
  {
    id: 'sine-cancel',
    name: '正负抵消',
    tag: '重点',
    expr: 'sin(x)',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: 2 * Math.PI,
    method: 'left',
    n: 8,
    view: { xmin: -0.9, xmax: 7.25, ymin: -1.65, ymax: 1.65 },
    exact: 0,
    exactTex: '0',
    goal: '定积分是「有向面积」，x 轴下方的部分要记负号，所以整体可以是 0。',
    questions: [
      '正区域面积与负区域面积各是多少？它们的和为什么是 0？',
      '几何总面积（正面积 + 负面积）是多少？它和定积分相等吗？',
      '如果题目问「曲线与 x 轴围成的面积」，答案应该是 0 还是 4？'
    ]
  },
  {
    id: 'odd-line',
    name: '奇函数的对消',
    tag: '对称',
    expr: 'x',
    params: { a: 1, b: 1, c: 0 },
    a: -1,
    b: 1,
    method: 'midpoint',
    n: 6,
    view: { xmin: -1.65, xmax: 1.65, ymin: -1.65, ymax: 1.65 },
    exact: 0,
    exactTex: '0',
    goal: '对称区间上的奇函数，定积分必为 0——但面积不是 0。',
    questions: [
      '把积分区间改成 [−1, 2]，定积分还是 0 吗？为什么？',
      '奇函数在对称区间上积分为 0，这个结论成立的条件是什么？',
      '偶函数在对称区间上呢？试试把被积函数换成 x²。'
    ]
  },
  {
    id: 'parabola-down',
    name: '开口向下的抛物线',
    tag: '重点',
    expr: '1-x^2',
    params: { a: 1, b: 1, c: 0 },
    a: -2,
    b: 2,
    method: 'trapezoid',
    n: 8,
    view: { xmin: -2.75, xmax: 2.75, ymin: -3.6, ymax: 1.7 },
    exact: -4 / 3,
    exactTex: '-\\dfrac{4}{3}',
    goal: '区间被零点切成三段，正负面积必须分别算，不能整体取绝对值。',
    questions: [
      '曲线在 [−2,2] 内与 x 轴有几个交点？它们把区间分成了几段？',
      '三段的定积分分别是多少？加起来为什么是 −4/3？',
      '几何总面积是多少？为什么它比 |−4/3| 大得多？'
    ]
  },
  {
    id: 'exponential',
    name: '指数曲线',
    tag: '超越函数',
    expr: 'exp(x)',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: 1,
    method: 'trapezoid',
    n: 5,
    view: { xmin: -0.45, xmax: 1.55, ymin: -0.35, ymax: 3.1 },
    exact: Math.E - 1,
    exactTex: 'e - 1',
    goal: '非多项式函数同样可以用矩形逼近，梯形法在这里几乎贴住曲线。',
    questions: [
      '为什么梯形法的误差比左端点法小这么多？',
      'n = 5 的梯形法与 e − 1 ≈ 1.71828 差多少？',
      '如果把区间改成 [0, 2]，误差会变大还是变小？为什么？'
    ]
  },
  {
    id: 'absolute',
    name: '折线 |x|',
    tag: '连续但不可导',
    expr: 'abs(x)',
    params: { a: 1, b: 1, c: 0 },
    a: -1,
    b: 1,
    method: 'midpoint',
    n: 4,
    view: { xmin: -1.6, xmax: 1.6, ymin: -0.5, ymax: 2.0 },
    exact: 1,
    exactTex: '1',
    goal: '可积不要求函数光滑，甚至不要求在 x = 0 处可导，只要连续即可。',
    questions: [
      'f(x) = |x| 在 x = 0 处可导吗？影响它可积吗？',
      '把分割点设在 x = 0 与不设在 x = 0，黎曼和有没有区别？',
      '换成分段函数 sign(x)，它还在 [−1,1] 上可积吗？'
    ]
  },
  {
    id: 'constant',
    name: '常数函数',
    tag: '入门',
    expr: '5',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: 2,
    method: 'left',
    n: 4,
    view: { xmin: -0.7, xmax: 2.75, ymin: -1, ymax: 6.3 },
    exact: 10,
    exactTex: '10',
    goal: '矩形法则的最简情形：任何分割数下，四种方法的结果都完全相同。',
    questions: [
      '为什么无论 n 取多少，四种方法的和都等于 10？',
      '把分割数改成 1 和 500，结果有变化吗？',
      '这说明误差公式里的哪一部分消失了？'
    ]
  },
  {
    id: 'reversed',
    name: '交换上下限',
    tag: '约定',
    expr: 'x^2',
    params: { a: 1, b: 1, c: 0 },
    a: 2,
    b: 0,
    method: 'left',
    n: 4,
    view: { xmin: -1, xmax: 3.2, ymin: -0.9, ymax: 4.8 },
    exact: -8 / 3,
    exactTex: '-\\dfrac{8}{3}',
    goal: '上下限反过来时，定积分整体变号，但几何面积不变。',
    questions: [
      '为什么规定 ∫₂⁰ = −∫₀²？不这么规定会出什么问题？',
      '面积和定积分在这张图上分别是多少？为什么符号不同、大小相同？',
      '如果再把被积函数换成 −x²，符号会怎么变？'
    ]
  },
  {
    id: 'degenerate',
    name: '上下限相等',
    tag: '约定',
    expr: 'x^2',
    params: { a: 1, b: 1, c: 0 },
    a: 1,
    b: 1,
    method: 'left',
    n: 4,
    view: { xmin: 0.2, xmax: 1.8, ymin: -0.4, ymax: 2.0 },
    exact: 0,
    exactTex: '0',
    goal: '区间退化成一个点，面积自然是 0；这是区间可加性公式能自洽的前提。',
    questions: [
      '∫ₐᵃ f = 0 这个规定，是为了让哪条性质成立？',
      '画面上还有矩形吗？分割数还有意义吗？',
      '若强行让 b 略大于 a，结果会连续地趋向 0 吗？'
    ]
  },
  {
    id: 'hyperbola',
    name: '双曲线的一段',
    tag: '对数',
    expr: '1/x',
    params: { a: 1, b: 1, c: 0 },
    a: 0.5,
    b: 2,
    method: 'trapezoid',
    n: 6,
    view: { xmin: 0.2, xmax: 2.5, ymin: -0.4, ymax: 3.3 },
    exact: Math.log(4),
    exactTex: '\\ln 4',
    goal: '避开奇点后 1/x 完全可积，而且结果恰好是对数。',
    questions: [
      '为什么积分区间必须避开 x = 0？',
      '把下限改成 0.1、0.01，结果会趋于无穷吗？这说明了什么？',
      '把区间整体放大 k 倍，积分值为什么不变？'
    ]
  },
  {
    id: 'sqrt-root',
    name: '根号函数',
    tag: '端点无界导数',
    expr: 'sqrt(x)',
    params: { a: 1, b: 1, c: 0 },
    a: 0,
    b: 1,
    method: 'midpoint',
    n: 6,
    view: { xmin: -0.35, xmax: 1.4, ymin: -0.35, ymax: 1.4 },
    exact: 2 / 3,
    exactTex: '\\dfrac{2}{3}',
    goal: '被积函数连续、有界，就一定黎曼可积——哪怕它在 0 处导数无穷大。',
    questions: [
      '√x 在 x = 0 处的导数是什么？它影响可积性吗？',
      '左端点法在 n 较小时误差偏大，原因是什么？',
      '把下限换成 −1 会发生什么？为什么？'
    ]
  },
  {
    id: 'singular',
    name: '反例：1/x 在 [−1,1]',
    tag: '警示',
    expr: '1/x',
    params: { a: 1, b: 1, c: 0 },
    a: -1,
    b: 1,
    method: 'left',
    n: 8,
    view: { xmin: -1.65, xmax: 1.65, ymin: -4.2, ymax: 4.2 },
    exact: null,
    exactTex: '',
    goal: '被积函数无界时，黎曼积分根本不存在；此时「左右抵消为 0」是错的。',
    questions: [
      '为什么不能因为图形左右对称就说积分等于 0？',
      '柯西主值等于 0，为什么它不是定积分？',
      '把区间改成 [0.001, 1]，积分值是多少？它随下限趋于 0 会怎样？'
    ]
  }
]

export const presetById = (id) => presets.find((p) => p.id === id) ?? presets[0]

/** 教学案例里出现的被积函数提示（用于输入框下方的帮助文案） */
export const expressionHints = [
  '支持 sin cos tan exp log sqrt abs 等函数，参数 a b c 可拖动',
  '指数用 ^，例如 x^3、x^(1/2)、exp(-x)',
  '注意：x 是积分变量，a b c 是常数参数，两者不要混用'
]
