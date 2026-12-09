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
    /**
     * −x² + 4：f′(ξ) = −2ξ，令 −2ξ = (f(b)−f(a))/(b−a) ⇒ ξ = −k/2。
     * 端点移动后 ξ 随之移动，不能固定写 0。
     */
    analyticXi: (a, b) => {
      const fa = 4 - a * a
      const fb = 4 - b * b
      const k = (fb - fa) / (b - a)
      const xi = -k / 2
      return xi > Math.min(a, b) + 1e-12 && xi < Math.max(a, b) - 1e-12 ? [xi] : []
    },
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
    /**
     * 解析 ξ 必须随区间端点重算，不能写死。
     * 令 f′(ξ) = k = (f(b)−f(a))/(b−a)，对 x³−3x 得 3ξ² − 3 = k
     * ⇒ ξ = ±√((k+3)/3)（要求 k ≥ −3，且 ξ 落在 (a,b) 内）。
     */
    analyticXi: (a, b) => {
      const fa = a * a * a - 3 * a
      const fb = b * b * b - 3 * b
      const k = (fb - fa) / (b - a)
      const inside = (x) => x > Math.min(a, b) + 1e-12 && x < Math.max(a, b) - 1e-12
      if (!(k + 3 >= 0)) return []
      const r = Math.sqrt((k + 3) / 3)
      return [-r, r].filter(inside)
    },
    theorem: 'lagrange',
    // 端点值：f(−2) = −8 + 6 = −2，f(2) = 8 − 6 = 2；割线斜率 = (2 − (−2))/4 = 1
    goal: 'f(−2) = −2、f(2) = 2，割线斜率 (2 − (−2))/4 = 1。ξ = ±2/√3 处 f′ = 1，切线平行于割线。',
    note: '两个 ξ 说明结论是「至少存在一个」，不保证唯一。注意 ξ = ±1 是 f′ = 0 的驻点，不是本题的答案。'
  },
  {
    id: 'lagrange-sqrt',
    name: '拉格朗日：√x（[0, 4]）',
    expr: 'sqrt(x)',
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    df: (x) => (x <= 0 ? NaN : 1 / (2 * Math.sqrt(x))),
    a: 0,
    b: 4,
    view: { xmin: -0.4, xmax: 4.4, ymin: -0.4, ymax: 2.4 },
    breaks: [0],
    /** √x：f′(ξ) = 1/(2√ξ) = k ⇒ ξ = 1/(4k²) */
    analyticXi: (a, b) => {
      const k = (Math.sqrt(b) - Math.sqrt(a)) / (b - a)
      if (!(k > 0)) return []
      const xi = 1 / (4 * k * k)
      return xi > a + 1e-12 && xi < b - 1e-12 ? [xi] : []
    },
    theorem: 'lagrange',
    dynamic: true,
    // 定理只要求「闭区间上连续、开区间内可导」，端点处不可导完全不违反条件。
    goal: '√x 在 [0, 4] 上满足中值定理：闭区间连续 ✓，开区间 (0, 4) 内可导 ✓，端点 0 处不可导不算违反条件。',
    note: 'ξ 满足 1/(2√ξ) = (2 − 0)/4 = 1/2，解得 ξ = 1。端点不要求可导 —— 这是定理条件里最常被多说的一句。'
  },
  {
    id: 'counter-discontinuous',
    name: '反例：跳跃间断（[−1, 1]）',
    expr: 'sign(x)',
    f: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0),
    // x ≠ 0 时 sign x 是常数 ±1，导数为 0；只有原点不可导（且那里还间断）
    df: (x) => (x === 0 ? NaN : 0),
    a: -1,
    b: 1,
    view: { xmin: -1.4, xmax: 1.4, ymin: -1.6, ymax: 1.6 },
    breaks: [0],
    analyticXi: () => [],
    theorem: 'lagrange',
    expectFail: true,
    goal: '在 0 处跳跃间断。割线斜率 (1 − (−1))/2 = 1，而开区间内 f′ 处处为 0 —— 没有任何 ξ 满足 f′(ξ) = 1。',
    note: '前提「闭区间连续」不成立，定理不适用。注意 f′ 在 x ≠ 0 时是存在且等于 0 的，缺的只是 0 这一点。'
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
    analyticXi: () => [],
    theorem: 'lagrange',
    expectFail: true,
    goal: '割线斜率 0，区间内 f′ 处处为 ±1，唯独 0 处不存在 —— 就差这一个点。',
    note: '注意端点等高，所以它同时是罗尔定理的反例。条件里的「开区间内可导」不能省。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
