/**
 * 动态函数绘制 · 预设案例
 * 每个案例给出一组“课堂上值得停下来讨论”的表达式与视窗
 */

export const presets = [
  {
    id: 'quadratic',
    name: '二次函数',
    tag: '多项式',
    expr: 'x^2-2x-3',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -4.5, xmax: 6.5, cy: 0 },
    note: '开口方向、顶点、零点，一次看全。'
  },
  {
    id: 'cubic',
    name: '三次函数',
    tag: '多项式',
    expr: '0.25x^3-1.5x',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -5, xmax: 5, cy: 0 },
    note: '两个极值点 + 三个零点，注意增减区间的切换。'
  },
  {
    id: 'sine',
    name: '正弦族',
    tag: '三角',
    expr: 'a*sin(b*x+c)',
    params: { a: 1.6, b: 1, c: 0 },
    view: { xmin: -7, xmax: 7, cy: 0 },
    note: '拖动 a 看振幅、b 看周期、c 看相位。'
  },
  {
    id: 'exp',
    name: '指数衰减',
    tag: '指数',
    expr: 'exp(-0.4x)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -3, xmax: 12, cy: 1.6 },
    note: '水平渐近线 y = 0，函数永远取不到它。'
  },
  {
    id: 'log',
    name: '自然对数',
    tag: '对数',
    expr: 'log(x)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -3, xmax: 9, cy: 0.5 },
    note: 'x = 0 是定义域边界，不是间断点。'
  },
  {
    id: 'rational',
    name: '有理函数',
    tag: '有理',
    expr: '1/(x^2-1)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -5, xmax: 5, cy: 0 },
    note: '两条竖直渐近线 + 一条水平渐近线。'
  },
  {
    id: 'hyperbola',
    name: '反比例函数',
    tag: '有理',
    expr: '1/x',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -6, xmax: 6, cy: 0 },
    note: '左右极限分别是 -∞ 和 +∞，所以是无穷间断点。'
  },
  {
    id: 'removable',
    name: '可去间断',
    tag: '极限',
    expr: 'sin(x)/x',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -12, xmax: 12, cy: 0 },
    note: 'x = 0 无定义，但极限为 1 —— 空心圆画在 (0, 1)。'
  },
  {
    id: 'jump',
    name: '跳跃间断',
    tag: '极限',
    expr: 'sign(x-0.5)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -3, xmax: 4, cy: 0 },
    note: '两侧极限为 −1 与 1，各一个空心圆；f(0.5) = 0 是实心圆。'
  },
  {
    id: 'oscillate',
    name: '高频振荡',
    tag: '反例',
    expr: 'sin(1/x)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -1, xmax: 1, cy: 0 },
    note: 'x → 0 时无限次振荡，采样无法给出可靠结论 —— 面板会明确标注“无法判定”。'
  },
  {
    id: 'gauss',
    name: '高斯钟形',
    tag: '复合',
    expr: 'exp(-x^2)',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -3.2, xmax: 3.2, cy: 0.35 },
    note: '偶函数，最大值在 x = 0 处取到 1。'
  },
  {
    id: 'abs',
    name: '绝对值折线',
    tag: '分段感',
    expr: 'abs(x)-2',
    params: { a: 1, b: 1, c: 0 },
    view: { xmin: -5, xmax: 5, cy: 0 },
    note: 'x = 0 处连续但不可导，是“尖点”。'
  }
]
