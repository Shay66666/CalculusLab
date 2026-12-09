/**
 * 中值定理 · 教学预设
 *
 * 每个预设都带齐三样东西：
 *  1. 解析给出的 breaks（已知间断点 / 不可导点），用来核对定理条件；
 *  2. `expectFail`：这是「条件不满足」的反例，界面要说明「定理不适用」，
 *     而不是说「定理错了」；
 *  3. 可选的解析 ξ（手推值），与数值找到的 ξ 对照。
 */

export const presets = [
  {
    id: 'rolle-basic',
    name: '罗尔：−x² + 4（[−2, 2]）',
    expr: '-x^2+4',
    f: (x) => 4 - x * x,
    df: (x) => -2 * x,
    a: -2,
    b: 2,
    view: { xmin: -2.6, xmax: 2.6, ymin: -2, ymax: 5.4 },
    breaks: [],
    analyticXi: [0],
    theorem: 'rolle',
    goal: 'f(−2) = f(2) = 0：割线水平。ξ = 0 处切线水平，正好是顶点。',
    note: '罗尔定理 = 拉格朗日定理 + 端点等高，所以 ξ 就是「导数为 0 的点」。'
  },
  {
    id: 'lagrange-cubic',
    name: '拉格朗日：x³ − 3x（[−2, 2]）',
    expr: 'x^3-3*x',
    f: (x) => x * x * x - 3 * x,
    df: (x) => 3 * x * x - 3,
    a: -2,
    b: 2,
    view: { xmin: -2.6, xmax: 2.6, ymin: -4, ymax: 4 },
    breaks: [],
    analyticXi: [-2 / Math.sqrt(3), 2 / Math.sqrt(3)],
    theorem: 'lagrange',
    goal: 'f(−2) = f(2) = −2，割线水平；ξ = ±2/√3 ≈ ±1.155 处切线都水平，两个解。',
    note: '这个函数在 [−2, 2] 上有两个 ξ，说明定理的结论「至少存在一个」，不保证唯一。'
  },
  {
    id: 'lagrange-sqrt',
    name: '拉格朗日：√x（[0, 4]）',
    expr: 'sqrt(x)',
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    df: (x) => (x <= 0 ? NaN : 1 / (2 * Math.sqrt(x))),
    a: 0.25,
    b: 4,
    view: { xmin: -0.4, xmax: 4.4, ymin: -0.4, ymax: 2.4 },
    breaks: [0],
    analyticXi: null,
    theorem: 'lagrange',
    goal: '√x 在 0 处导数不存在，所以左端点故意不取 0：开区间可导这个条件必须避开它。',
    dynamic: true,
    note: '若把 a 拖到 0，条件「(a,b) 内可导」就断在端点上了 —— 这时定理不适用。'
  },
  {
    id: 'counter-discontinuous',
    name: '反例：跳跃间断（[−1, 1]）',
    expr: 'sign(x)',
    f: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0),
    df: (x) => NaN,
    a: -1,
    b: 1,
    view: { xmin: -1.4, xmax: 1.4, ymin: -1.6, ymax: 1.6 },
    breaks: [0],
    analyticXi: [],
    theorem: 'lagrange',
    expectFail: true,
    goal: '在 0 处跳跃间断。割线斜率 (1 − (−1))/2 = 1，但区间内 f′ 一处也不存在。',
    note: '结论彻底失败 —— 这不是定理错了，而是前提「闭区间连续」不成立，定理根本不适用。'
  },
  {
    id: 'counter-corner',
    name: '反例：|x| 在 [−1, 1]（缺一个点）',
    expr: '|x|',
    f: Math.abs,
    df: (x) => (x === 0 ? NaN : Math.sign(x)),
    a: -1,
    b: 1,
    view: { xmin: -1.4, xmax: 1.4, ymin: -0.4, ymax: 1.6 },
    breaks: [0],
    analyticXi: [],
    theorem: 'lagrange',
    expectFail: true,
    goal: '割线斜率 0，区间内 f′ 处处为 ±1，唯独 0 处不存在 —— 就差这一个点。',
    note: '注意端点等高，所以它同时是罗尔定理的反例。条件里的「开区间内可导」不能省。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
