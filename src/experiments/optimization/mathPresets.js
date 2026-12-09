/**
 * ============================================================
 * 最优化 · 数学极值模式的八组预设
 * ------------------------------------------------------------
 * 这一组预设只关心「函数本身」，用来演示极值判别法的边界：
 *  - 驻点不一定是极值（x³）
 *  - f″ = 0 时二阶判别法失效（x⁴ 与 −x⁴，一个极小一个极大）
 *  - 不可导点也可能是极值（|x|）
 *  - 多个临界点时的比较（x³ − x）
 *  - 单调函数的最值在端点（受限区间上的 eˣ 或 x）
 *
 * 每个预设都显式给出：
 *  - `f` / `fTex`       目标函数
 *  - `analyticDf`       手推导数（与数值导数对照，不是数值结果）
 *  - `analyticD2`       手推二阶导数
 *  - `knownCritical`    手推的临界点（含不可导点），用于校验数值搜索
 *  - `expect`           可被测试断言的结论
 * ============================================================
 */

const P = (text) => ({ type: 'p', text })
const TEX = (tex, caption = '') => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const LIST = (items) => ({ type: 'list', items })

/** 极值预设在「数学模式」下的统一字段 */
function mk(spec) {
  return {
    mode: 'math',
    sense: spec.sense ?? 'both',
    domain: spec.domain,
    ...spec
  }
}

export const mathPresets = [
  /* ------------------------------------------------------------ 1 */
  mk({
    id: 'x2',
    name: 'x²：驻点即极小值',
    tag: '入门 · 二阶判据成立',
    f: (x) => x * x,
    fTex: String.raw`f(x)=x^{2}`,
    dfTex: String.raw`f'(x)=2x`,
    d2Tex: String.raw`f''(x)=2`,
    analyticDf: (x) => 2 * x,
    analyticD2: () => 2,
    knownCritical: [{ x: 0, kind: 'stationary', classify: 'min' }],
    domain: [-3, 3],
    sense: 'min',
    goal: '最标准的情形：f′(0) = 0 且 f″(0) = 2 > 0，二阶判据给出「极小」。',
    points: [
      'f′(0) = 0：切线水平',
      'f″(0) = 2 > 0：开口向上',
      '一阶导数在 0 左右由负变正'
    ],
    background: '抛物线开口向上，最低点在原点。这是所有极值判别法的参照物。',
    task: '把游标拖到 0 附近，确认一阶导数由负变正、二阶导数始终为正。',
    expect: {
      critical: [0],
      min: { x: 0, y: 0 },
      secondDerivativeAtCritical: 2
    }
  }),

  /* ------------------------------------------------------------ 2 */
  mk({
    id: 'negx2',
    name: '−x²：驻点即极大值',
    tag: '二阶判据成立（f″ < 0）',
    f: (x) => -x * x,
    fTex: String.raw`f(x)=-x^{2}`,
    dfTex: String.raw`f'(x)=-2x`,
    d2Tex: String.raw`f''(x)=-2`,
    analyticDf: (x) => -2 * x,
    analyticD2: () => -2,
    knownCritical: [{ x: 0, kind: 'stationary', classify: 'max' }],
    domain: [-3, 3],
    sense: 'max',
    goal: '把上一条的符号翻过来：f″(0) = −2 < 0，二阶判据给出「极大」。',
    points: ['f′(0) = 0', 'f″(0) = −2 < 0：开口向下', '一阶导数在 0 左右由正变负'],
    background: '抛物线开口向下，最高点在原点。与 x² 只差一个负号，但极值类型完全相反。',
    task: '对比 x² 与 −x² 两条曲线：驻点位置一样，但极值类型相反。',
    expect: { critical: [0], max: { x: 0, y: 0 }, secondDerivativeAtCritical: -2 }
  }),

  /* ------------------------------------------------------------ 3 */
  mk({
    id: 'x3',
    name: 'x³：驻点不是极值',
    tag: '一阶判据否 · 关键反例',
    f: (x) => x * x * x,
    fTex: String.raw`f(x)=x^{3}`,
    dfTex: String.raw`f'(x)=3x^{2}`,
    d2Tex: String.raw`f''(x)=6x`,
    analyticDf: (x) => 3 * x * x,
    analyticD2: (x) => 6 * x,
    knownCritical: [{ x: 0, kind: 'stationary', classify: 'neither' }],
    domain: [-2.2, 2.2],
    sense: 'both',
    goal: 'f′(0) = 0，但 0 不是极值点 —— 「导数为 0」只是必要条件。',
    points: [
      'f′(0) = 0：切线是水平的',
      'f′(x) = 3x² ≥ 0 且在 0 两侧都为正：函数在整个区间上单调递增',
      'f″(0) = 0：二阶判据在这里也失效'
    ],
    background:
      '三次函数在原点处有一个「水平拐点」：切线是平的，但函数穿过切线继续上升，既不取得极大也不取得极小。这是最常被误解的一个例子。',
    task: '把游标放在 0 附近左右移动，观察函数值一直在增大，而导数始终 ≥ 0。',
    expect: {
      critical: [0],
      neither: [0],
      note: '驻点不是极值'
    }
  }),

  /* ------------------------------------------------------------ 4 */
  mk({
    id: 'x4',
    name: 'x⁴：f″ = 0 但仍是极小',
    tag: '二阶判据失效 · 必须回退一阶',
    f: (x) => x * x * x * x,
    fTex: String.raw`f(x)=x^{4}`,
    dfTex: String.raw`f'(x)=4x^{3}`,
    d2Tex: String.raw`f''(x)=12x^{2}`,
    analyticDf: (x) => 4 * x * x * x,
    analyticD2: (x) => 12 * x * x,
    knownCritical: [{ x: 0, kind: 'stationary', classify: 'min' }],
    domain: [-2, 2],
    sense: 'min',
    goal: 'f″(0) = 0，二阶判别法给不出结论 —— 但一阶导数确实由负变正，所以 0 是极小值点。',
    points: [
      'f′(0) = 0',
      'f″(0) = 0：二阶判据失效',
      'f′ 在 0 左右由负变正 ⇒ 一阶判据给出「极小」'
    ],
    background:
      '四次函数在原点平得非常厉害：不仅一阶导数为 0，二阶导数也为 0。二阶判别法只给了两个充分条件（f″ > 0 极小、f″ < 0 极大），用不上时必须回退到一阶判据。',
    task: '观察二阶导数在 0 处确实是 0，然后看一阶导数的符号变化，得出「极小」的结论。',
    expect: { critical: [0], min: { x: 0, y: 0 }, secondDerivativeAtCritical: 0 }
  }),

  /* ------------------------------------------------------------ 5 */
  mk({
    id: 'negx4',
    name: '−x⁴：f″ = 0 但是极大',
    tag: '与 x⁴ 对照 · 二阶判据完全失效',
    f: (x) => -(x * x * x * x),
    fTex: String.raw`f(x)=-x^{4}`,
    dfTex: String.raw`f'(x)=-4x^{3}`,
    d2Tex: String.raw`f''(x)=-12x^{2}`,
    analyticDf: (x) => -4 * x * x * x,
    analyticD2: (x) => -12 * x * x,
    knownCritical: [{ x: 0, kind: 'stationary', classify: 'max' }],
    domain: [-2, 2],
    sense: 'max',
    goal: '与 x⁴ 的 f″(0) 一样都是 0，但这次 0 是极大值点 —— 说明「f″ = 0」绝不能推出「没有极值」。',
    points: ['f′(0) = 0', 'f″(0) = 0', 'f′ 在 0 左右由正变负 ⇒ 极大'],
    background:
      '把 x⁴ 翻过来。两个函数在驻点处的二阶导数都是 0，一个是极小一个是极大 —— 这一对预设专门用来打破「f″ = 0 就没有极值」的错觉。',
    task: '把 x⁴ 与 −x⁴ 并排看：驻点、f′(0)、f″(0) 的数值完全一样，结论却相反。',
    expect: { critical: [0], max: { x: 0, y: 0 }, secondDerivativeAtCritical: 0 }
  }),

  /* ------------------------------------------------------------ 6 */
  mk({
    id: 'absx',
    name: '|x|：不可导点也可以是极值',
    tag: '不可导 · 极值点不是驻点',
    f: (x) => Math.abs(x),
    fTex: String.raw`f(x)=|x|`,
    dfTex: String.raw`f'(x)=\operatorname{sign}(x)\ (x\ne 0),\quad f'(0)\ \text{不存在}`,
    d2Tex: String.raw`f''(x)=0\ (x\ne 0),\quad f''(0)\ \text{不存在}`,
    analyticDf: (x) => (x > 0 ? 1 : x < 0 ? -1 : NaN),
    analyticD2: (x) => (x === 0 ? NaN : 0),
    knownCritical: [{ x: 0, kind: 'singular', classify: 'min' }],
    domain: [-2.5, 2.5],
    sense: 'min',
    goal: '极值点不一定是驻点：|x| 在 0 处根本不可导，但它显然是一个极小值点。',
    points: [
      'f′(0) 不存在（左导数 −1、右导数 +1）',
      '函数在 0 处连续，且两侧函数值都大于 f(0) = 0',
      '结论只能靠「函数值比较」而不是「导数为 0」'
    ],
    background:
      '绝对值函数在原点有一个尖角。这里没有切线，求导完全用不上 —— 但极小值确确实实存在。这说明「候选点」必须同时包含不可导点。',
    task: '观察导函数在 0 处左右跳变，确认它不存在；再看函数值确实在 0 取得最小。',
    expect: { critical: [0], singularAt: [0], min: { x: 0, y: 0 } }
  }),

  /* ------------------------------------------------------------ 7 */
  mk({
    id: 'x3minusx',
    name: 'x³ − x：多个临界点',
    tag: '两个驻点 · 一极大一极小',
    f: (x) => x * x * x - x,
    fTex: String.raw`f(x)=x^{3}-x`,
    dfTex: String.raw`f'(x)=3x^{2}-1`,
    d2Tex: String.raw`f''(x)=6x`,
    analyticDf: (x) => 3 * x * x - 1,
    analyticD2: (x) => 6 * x,
    knownCritical: [
      { x: -1 / Math.sqrt(3), kind: 'stationary', classify: 'max' },
      { x: 1 / Math.sqrt(3), kind: 'stationary', classify: 'min' }
    ],
    domain: [-2, 2],
    sense: 'both',
    goal: '一个函数可以同时有极大值和极小值。局部最大（小）不等于全局最大（小）。',
    points: [
      'f′(x) = 3x² − 1，两个零点 x = ±1/√3 ≈ ±0.5774',
      '左侧驻点：f″ < 0 ⇒ 极大',
      '右侧驻点：f″ > 0 ⇒ 极小',
      '在可行域 [−2, 2] 上，全局最大值其实出现在端点 x = 2 处'
    ],
    background:
      '三次曲线先上升、再下降、再上升，形成「山峰 + 山谷」。这种形状是理解「局部极值 vs 全局最值」的标准素材。',
    task: '对比两个驻点的函数值，再对比端点 x = ±2 的函数值 —— 全局最大在哪里？',
    expect: {
      critical: [-(1 / Math.sqrt(3)), 1 / Math.sqrt(3)],
      maxAt: -(1 / Math.sqrt(3)),
      minAt: 1 / Math.sqrt(3),
      globalMaxAtEndpoint: true
    }
  }),

  /* ------------------------------------------------------------ 8 */
  mk({
    id: 'monotone',
    name: '受限区间上的单调函数',
    tag: '全局最值在端点',
    f: (x) => x * x * x - 3 * x * x + 4 * x,
    fTex: String.raw`f(x)=x^{3}-3x^{2}+4x`,
    dfTex: String.raw`f'(x)=3x^{2}-6x+4=3(x-1)^{2}+1>0`,
    d2Tex: String.raw`f''(x)=6x-6`,
    analyticDf: (x) => 3 * x * x - 6 * x + 4,
    analyticD2: (x) => 6 * x - 6,
    knownCritical: [],
    domain: [0.5, 2.5],
    sense: 'both',
    goal: 'f′(x) = 3(x−1)² + 1 恒大于 0：函数严格单调，一个驻点都没有。最值只能落在端点。',
    points: [
      'f′(x) = 3(x−1)² + 1 ≥ 1 > 0：导数恒正，无驻点',
      '函数在整个可行域上严格递增',
      '最小值在左端点 x = 0.5，最大值在右端点 x = 2.5'
    ],
    background:
      '「令导数为 0」找不到任何点，但最值当然存在（闭区间上的连续函数必有最值）。这类情形说明：端点是不可省略的候选。',
    task: '确认导函数始终为正（没有任何零点），然后比较两个端点的函数值。',
    expect: {
      critical: [],
      minAtLeft: true,
      maxAtRight: true
    }
  })
]

export function mathPresetById(id) {
  return mathPresets.find((p) => p.id === id) ?? null
}
