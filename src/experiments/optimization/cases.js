/**
 * ============================================================
 * 最优化建模 · 三个实际建模案例
 * ------------------------------------------------------------
 * 每个案例都给出完整的建模链条：
 *   实际问题 → 模型假设 → 变量与单位 → 目标函数 → 约束条件
 *   → 求导分析 → 候选点比较 → 最优解 → 模型评价
 *
 * 约定：
 *  - 目标函数一律写成 `f(x, p)`，p 是参数对象；
 *  - `domainOf(p)` 返回可行域的段（可能多段），由 core/optimization.js 的
 *    createFeasible 包装；
 *  - `analyticOf(p)` 返回**手推的解析最优解**（含推导要点）。这个值只用于
 *    对照，独立数值优化由 globalSearch 另算，两条路径互不相干；
 *  - `degenerateOf(p)` 判断参数是否退化（例如剪角把纸板剪没了）。
 * ============================================================
 */

const PARA = (text) => ({ type: 'p', text })
const TEX = (tex, caption = '') => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const H = (text) => ({ type: 'h', text })
const LIST = (items) => ({ type: 'list', items })

/* ================================================================== */
/* 案例 1：无盖盒子的最大体积                                          */
/* ================================================================== */

/**
 * 把 L×W 的矩形纸板四角各剪去边长 x 的正方形，折成无盖盒子：
 *   V(x) = x(L − 2x)(W − 2x)，  0 ≤ x ≤ min(L, W)/2
 *
 * 解析最优：对 V 求导得 12x² − 4(L+W)x + LW = 0，
 *   x* = [(L+W) − √(L² − LW + W²)] / 6
 * 另一个根大于 min(L,W)/2，落在可行域外，必须排除。
 */
export const boxCase = {
  id: 'box',
  name: '无盖盒子：最大体积',
  short: '盒子的最大体积',
  tag: '三次目标函数 · 端点要检查',
  symbol: 'V',
  sense: 'max',
  unit: 'cm³',
  varSymbol: 'x',
  varUnit: 'cm',
  varLabel: '剪角边长 x',

  paramSchema: [
    { key: 'L', label: '纸板长度 L', min: 6, max: 60, step: 1, value: 30, unit: 'cm' },
    { key: 'W', label: '纸板宽度 W', min: 4, max: 60, step: 1, value: 20, unit: 'cm' }
  ],

  f: (x, p) => x * (p.L - 2 * x) * (p.W - 2 * x),
  fTex: String.raw`V(x)=x\,(L-2x)(W-2x)`,

  domainOf: (p) => {
    const hi = Math.min(p.L, p.W) / 2
    return hi > 0 ? [[0, hi]] : []
  },

  degenerateOf: (p) => {
    const hi = Math.min(p.L, p.W) / 2
    if (!(hi > 0)) return '纸板有一条边长度非正，无从剪裁。'
    if (hi <= 1e-9) return '纸板已退化成一条线，剪角边长的可行域为空。'
    return null
  },

  /** 手推导数（用于和数值导数对照，不是数值优化结果） */
  df: (x, p) => 12 * x * x - 4 * (p.L + p.W) * x + p.L * p.W,
  dfTex: String.raw`V'(x)=12x^2-4(L+W)x+LW`,

  analyticOf: (p) => {
    const { L, W } = p
    const disc = L * L - L * W + W * W
    if (disc < 0) return null
    const xStar = ((L + W) - Math.sqrt(disc)) / 6
    const hi = Math.min(L, W) / 2
    if (!(xStar > 0) || xStar >= hi) return null
    return {
      x: xStar,
      y: xStar * (L - 2 * xStar) * (W - 2 * xStar),
      formula: String.raw`x^{*}=\frac{(L+W)-\sqrt{L^{2}-LW+W^{2}}}{6}`,
      derivation: [
        PARA('展开目标函数：'),
        TEX(String.raw`V(x)=x(L-2x)(W-2x)=LWx-2(L+W)x^{2}+4x^{3}`),
        PARA('求导并令其为 0：'),
        TEX(String.raw`V'(x)=LW-4(L+W)x+12x^{2}=0`),
        PARA('这是关于 x 的一元二次方程，解出两个根，其中只有较小的那个落在可行域内：'),
        TEX(String.raw`x=\frac{4(L+W)\pm\sqrt{16(L+W)^{2}-48LW}}{24}=\frac{(L+W)\pm\sqrt{L^{2}-LW+W^{2}}}{6}`),
        PARA('较大的根大于 min(L,W)/2，对应的盒子高度已经超过纸板，必须排除。'),
        PARA('还要检查两个端点：x = 0 时盒子是平的（体积 0），x = min(L,W)/2 时一条边被剪光（体积也是 0）。' +
          '两端都是 0，所以内点解就是全局最大。'),
        NOTE('这一步不是形式主义：如果目标函数在端点取到更大的值，那么「令导数为 0」就会给出错误答案。' +
          '本实验有三组极值模式预设专门演示这件事。')
      ]
    }
  },

  background:
    '一张 L×W 的长方形硬纸板，在四个角各剪去一个边长为 x 的正方形，再把四边折起来做成一个无盖的盒子。x 太小盒子太浅，x 太大底面太小 —— 存在一个「刚刚好」的剪角边长让容积最大。',

  assumptions: [
    '纸板是理想的刚性平面，厚度忽略不计，剪裁无误差。',
    '折起后四壁与底面严格垂直，接缝处不重叠、不占体积。',
    '四个角剪去的是完全相同的小正方形，因此折成的是长方体而不是斜棱柱。',
    '不考虑纸张的弯曲回弹、也不考虑需要在边上留粘贴余量。'
  ],

  variables: [
    { sym: 'L, W', desc: '纸板的长度与宽度', unit: 'cm' },
    { sym: 'x', desc: '四角剪去的正方形边长，也是盒子的高', unit: 'cm' },
    { sym: 'V', desc: '盒子的容积（体积）', unit: 'cm³' }
  ],

  constraintTex: String.raw`0\le x\le \frac{\min(L,W)}{2}`,
  constraintText:
    '剪去的边长不能大于纸板短边的一半，否则底面边长为负，盒子不存在。x = 0 时盒子是平的，x = min(L,W)/2 时底面退化成一条线。',

  derivation: [
    H('目标函数'),
    PARA('折起后底面的两条边长分别是 L − 2x 与 W − 2x，高是 x，于是体积为'),
    TEX(String.raw`V(x)=x\,(L-2x)(W-2x)`),
    H('求导分析'),
    TEX(String.raw`V'(x)=LW-4(L+W)x+12x^{2}`),
    PARA('驻点由 V′(x) = 0 给出。判别极大极小可以用二阶导数：'),
    TEX(String.raw`V''(x)=-4(L+W)+24x`),
    PARA('在较小的那个根处 V″ < 0，所以是极大值点；较大的根处 V″ > 0，是极小值点（但它在可行域外，无意义）。'),
    H('端点检查'),
    PARA('可行域是闭区间 [0, min(L,W)/2]，两端都必须看：'),
    TEX(String.raw`V(0)=0,\qquad V\!\left(\frac{\min(L,W)}{2}\right)=0`),
    PARA('两端都是 0，内点驻点是唯一的极大值点，所以它同时也是全局最大值点。'),
    NOTE('这个「两端恰好都是 0」不是普遍现象，只是本例的巧合。换成别的尺度（例如纸板极窄），' +
      '内点驻点甚至可能落到可行域外，那时最优解就取在端点上。')
  ],

  evaluation: [
    '这是一个「三次目标函数 + 约束区间」的典型模型：求导给出的是**内点**候选，端点必须单独检查。',
    '现实里还要考虑纸板厚度、折叠处的圆角、以及为了黏合需要留的余量 —— 这些都会让最优剪角略小于理论值。',
    '如果纸板足够大，可以多做几个盒子做台阶式分档：这时 x 只能取离散值，最优解就不再是求导得到的那个实数，而是它附近的两个整数之一。'
  ],

  tasks: [
    '默认 L = 30、W = 20 时，读出最优剪角边长与最大体积，并用公式 x* = ((L+W) − √(L²−LW+W²))/6 手算核对。',
    '把 L 与 W 互换（L = 20、W = 30），确认最优解完全不变 —— 为什么？',
    '把 L 与 W 都设成 20（正方形纸板），求出最优剪角：它是不是边长的 1/6？',
    '把 x 拖到两个端点，观察体积都是 0，这说明「端点也必须检查」。',
    '思考：如果把「无盖」改成「有盖」（需要多一块顶），目标函数会变成什么？最优剪角会变吗？'
  ],

  expect: {
    defaultOptimum: { x: 3.9237478, y: 1056.3058955, tol: 1e-5 },
    squareOptimum: { L: 20, W: 20, x: 20 / 6, y: (20 / 6) * (20 - 2 * (20 / 6)) ** 2, tol: 1e-6 },
    invariantUnderSwap: true
  }
}

/* ================================================================== */
/* 案例 2：固定体积圆柱形容器的最省材料                                */
/* ================================================================== */

/**
 * 固定体积 V 的圆柱：
 *   有盖：h = V/(πr²)，S(r) = 2πr² + 2V/r  →  最优 h = 2r
 *   无盖：h = V/(πr²)，S(r) = πr² + 2V/r    →  最优 h = r
 *
 * 两个模型的差别只在「顶面要不要算材料」，但最优条件完全不同 ——
 * 这正是本案例的教学重点。
 */
export const cylinderCase = {
  id: 'cylinder',
  name: '圆柱容器：最省材料',
  short: '圆柱的最省材料',
  tag: '约束优化 · 两个模型对比',
  symbol: 'S',
  sense: 'min',
  unit: 'cm²',
  varSymbol: 'r',
  varUnit: 'cm',
  varLabel: '底面半径 r',

  paramSchema: [
    { key: 'V', label: '容积 V', min: 100, max: 8000, step: 50, value: 1000, unit: 'cm³' },
    { key: 'lid', label: '带盖（1 = 有盖，0 = 无盖）', min: 0, max: 1, step: 1, value: 1, unit: '' }
  ],

  /** lid = 1 有盖，0 无盖 */
  f: (r, p) => {
    const V = p.V
    const lid = Number(p.lid) >= 0.5
    const side = 2 * Math.PI * r * (V / (Math.PI * r * r)) // 侧面积 = 2πrh
    const caps = lid ? 2 * Math.PI * r * r : Math.PI * r * r
    return caps + side
  },
  fTex: String.raw`S(r)=2\pi r^{2}+\frac{2V}{r}\ \text{（有盖）},\qquad S(r)=\pi r^{2}+\frac{2V}{r}\ \text{（无盖）}`,

  domainOf: (p) => {
    // r > 0 是开约束：数值上用很小的下界，并把 r = 0 明确排除
    const rMax = Math.max(2, Math.cbrt((3 * p.V) / Math.PI) * 2.2)
    return [[1e-6, rMax]]
  },

  excludedOf: () => [{ x: 0, side: 'left', note: 'r = 0 时容器退化成一条线，体积约束无法满足。' }],

  degenerateOf: (p) => {
    if (!(p.V > 0)) return '容积必须为正 —— 体积为 0 的容器没有意义。'
    return null
  },

  df: (r, p) => {
    const lid = Number(p.lid) >= 0.5
    const caps = lid ? 2 : 1
    return 2 * caps * Math.PI * r - (2 * p.V) / (r * r)
  },
  dfTex: String.raw`S'(r)=4\pi r-\frac{2V}{r^{2}}\ \text{（有盖）},\qquad S'(r)=2\pi r-\frac{2V}{r^{2}}\ \text{（无盖）}`,

  analyticOf: (p) => {
    const V = p.V
    if (!(V > 0)) return null
    const lid = Number(p.lid) >= 0.5
    const k = lid ? 2 : 1 // 顶面 / 底面的个数（有盖 2 个，无盖 1 个）
    // S(r) = kπr² + 2V/r  →  S'(r) = 2kπr − 2V/r² = 0  →  r³ = V/(kπ)
    const r = Math.cbrt(V / (k * Math.PI))
    const h = V / (Math.PI * r * r)
    const y = k * Math.PI * r * r + (2 * V) / r
    return {
      x: r,
      y,
      h,
      ratio: h / r,
      formula: lid
        ? String.raw`r^{*}=\sqrt[3]{\frac{V}{2\pi}},\qquad h^{*}=2r^{*}`
        : String.raw`r^{*}=\sqrt[3]{\frac{V}{\pi}},\qquad h^{*}=r^{*}`,
      derivation: [
        H('有盖圆柱'),
        PARA('固定体积 V，高度由半径决定：'),
        TEX(String.raw`h=\frac{V}{\pi r^{2}}`),
        PARA('表面积 = 上下两个圆 + 侧面：'),
        TEX(String.raw`S(r)=2\pi r^{2}+2\pi r h=2\pi r^{2}+\frac{2V}{r}`),
        PARA('求导：'),
        TEX(String.raw`S'(r)=4\pi r-\frac{2V}{r^{2}}`),
        PARA('令 S′(r) = 0 解得：'),
        TEX(String.raw`r^{3}=\frac{V}{2\pi}\ \Longrightarrow\ r^{*}=\sqrt[3]{\frac{V}{2\pi}}`),
        PARA('代回高度公式，得到一个漂亮的关系：'),
        TEX(String.raw`h^{*}=\frac{V}{\pi (r^{*})^{2}}=2r^{*}`, '有盖圆柱的最优形状：高等于直径'),
        H('无盖圆柱'),
        PARA('只有底面、没有顶面，表面积少了一个 πr²：'),
        TEX(String.raw`S(r)=\pi r^{2}+\frac{2V}{r}\ \Longrightarrow\ S'(r)=2\pi r-\frac{2V}{r^{2}}=0`),
        TEX(String.raw`r^{3}=\frac{V}{\pi}\ \Longrightarrow\ r^{*}=\sqrt[3]{\frac{V}{\pi}},\qquad h^{*}=r^{*}`, '无盖圆柱的最优形状：高等于半径'),
        NOTE('两个模型的差别只有一项 πr²，但结论从「高 = 直径」变成了「高 = 半径」。' +
          '这说明目标函数里增删一项，最优条件会实质改变 —— 建模时把「要不要盖」写清楚不是细节。'),
        PARA('还要说明为什么它是最小值而不是最大值：S″(r) = 4π + 4V/r³ > 0（有盖）对所有 r > 0 成立，' +
          '所以 S 是凸函数，唯一的驻点就是全局最小点。'),
        PARA('边界行为：r → 0⁺ 时 2V/r → +∞；r → +∞ 时 2πr² → +∞。所以最小值在内点取得，端点不需要比较。')
      ]
    }
  },

  background:
    '要做一个容积固定的圆柱形罐头（或水桶），用什么形状最省材料？材料用量就是表面积，而体积被固定住了 —— 这是一个带约束的优化问题：先消去一个变量，把它变成一元函数，再求导。',

  assumptions: [
    '圆柱严格是正圆柱（底面是圆、侧壁垂直于底面），不是圆台或鼓形。',
    '材料的厚度完全忽略：表面积就是一个纯粹的几何量，不考虑「内壁比外壁小一圈」。',
    '不计接缝：罐身卷合的搭接宽度、罐底罐盖的翻边卷封都不算材料。真实的罐头接缝会占不少材料。',
    '不计加工损耗与下料排样：从一张大板材上裁圆会剩边角料，那属于二维下料问题，不在本模型里。',
    '「最省材料」等价于「表面积最小」—— 这依赖材料厚度处处相同。'
  ],

  variables: [
    { sym: 'V', desc: '容器的容积（约束，固定不变）', unit: 'cm³' },
    { sym: 'r', desc: '底面半径（自变量）', unit: 'cm' },
    { sym: 'h', desc: '高度（由 V 与 r 决定，不是自由变量）', unit: 'cm' },
    { sym: 'S', desc: '表面积 = 材料用量', unit: 'cm²' }
  ],

  constraintTex: String.raw`V=\pi r^{2}h=\text{常数},\qquad r>0`,
  constraintText:
    '体积是等式约束，可以用它把 h 表示成 r 的函数，从而把二元问题降成一元问题。r > 0 是开约束：r → 0 与 r → +∞ 都要单独看极限。',

  derivation: [
    H('消元：把约束用掉'),
    PARA('约束 V = πr²h 里可以解出 h，于是自由变量只剩 r 一个：'),
    TEX(String.raw`h=\frac{V}{\pi r^{2}}`),
    H('建立目标函数'),
    TEX(String.raw`S(r)=2\pi r^{2}+\frac{2V}{r}`),
    H('求导与最优条件'),
    TEX(String.raw`S'(r)=4\pi r-\frac{2V}{r^{2}}=0\ \Longrightarrow\ r^{*}=\sqrt[3]{\frac{V}{2\pi}},\quad h^{*}=2r^{*}`),
    H('端点与无界情形'),
    PARA('r → 0⁺ 时，2V/r → +∞；r → +∞ 时，2πr² → +∞。两端都发散，' +
      '所以最小值只可能在内部取得 —— 这正是「闭区间上的极值定理」在有界情形之外的一个常见变体：' +
      '开区间上最小值存在，是因为函数在两端趋于无穷。'),
    PARA('另外 S″(r) = 4π + 4V/r³ > 0 对所有 r > 0 成立，S 是凸函数，' +
      '所以唯一的驻点必然是全局最小点，不需要再比较其它候选。')
  ],

  evaluation: [
    '这个模型的结论（有盖时 h = 2r）在教科书里很常见，但现实中罐头往往比这个更「矮胖」或更「瘦高」—— 因为还要考虑接缝、堆叠稳定性和货架展示。',
    '如果材料厚度不能忽略，内表面积与外表面积不同，目标函数要改成「材料体积」而不是「表面积」，结论会变。',
    '如果还要求「同样体积下最省材料的形状」，那答案其实是球（A/V 最小），但球形容器不好倒出来、不好堆叠 —— 这说明最优化必须把「不能写成公式的约束」也考虑进来。'
  ],

  tasks: [
    '默认 V = 1000、有盖时，读出最优半径与高度，验证 h* = 2r*。',
    '把开关切到「无盖」，再读一次：h* 与 r* 的比值变成多少？',
    '把 V 改为原来的 8 倍，观察 r* 是不是变成 2 倍（因为 r* ∝ V^(1/3)）。',
    '把 r 拖到很小和很大两端，确认表面积都急剧上升 —— 这就是为什么最小值在内点。',
    '思考：如果要做一个「又省材料又能稳定放在桌上（重心低）」的容器，这个模型还缺什么？'
  ],

  expect: {
    lidRatio: 2,
    noLidRatio: 1,
    defaultV: 1000,
    scaleCubeRoot: true
  }
}

/* ================================================================== */
/* 案例 3：固定周长围成最大面积矩形                                    */
/* ================================================================== */

/**
 * 周长固定的矩形：A(x) = x(P/2 − x)，0 ≤ x ≤ P/2。
 * 最优是正方形，面积 P²/16。
 */
export const rectangleCase = {
  id: 'rectangle',
  name: '固定周长：最大面积',
  short: '固定周长的最大面积',
  tag: '二次目标函数 · 解析解很干净',
  symbol: 'A',
  sense: 'max',
  unit: 'm²',
  varSymbol: 'x',
  varUnit: 'm',
  varLabel: '矩形一边长 x',

  paramSchema: [{ key: 'P', label: '总周长 P', min: 4, max: 200, step: 2, value: 40, unit: 'm' }],

  f: (x, p) => x * (p.P / 2 - x),
  fTex: String.raw`A(x)=x\left(\frac{P}{2}-x\right)`,

  domainOf: (p) => (p.P > 0 ? [[0, p.P / 2]] : []),

  degenerateOf: (p) => {
    if (!(p.P > 0)) return '周长必须为正。'
    return null
  },

  df: (x, p) => p.P / 2 - 2 * x,
  dfTex: String.raw`A'(x)=\frac{P}{2}-2x`,

  analyticOf: (p) => {
    const P = p.P
    if (!(P > 0)) return null
    const x = P / 4
    return {
      x,
      y: x * (P / 2 - x),
      other: P / 2 - x,
      formula: String.raw`x^{*}=\frac{P}{4},\qquad A^{*}=\frac{P^{2}}{16}`,
      derivation: [
        PARA('设矩形的一边为 x，另一边就是 P/2 − x（因为半周长固定）。'),
        TEX(String.raw`A(x)=x\left(\frac{P}{2}-x\right)=\frac{P}{2}x-x^{2}`),
        PARA('求导：'),
        TEX(String.raw`A'(x)=\frac{P}{2}-2x`),
        PARA('令 A′(x) = 0：'),
        TEX(String.raw`x^{*}=\frac{P}{4}`),
        PARA('此时另一边也是 P/4，所以最优矩形是正方形。面积：'),
        TEX(String.raw`A^{*}=\left(\frac{P}{4}\right)^{2}=\frac{P^{2}}{16}`),
        PARA('二阶导数 A″(x) = −2 < 0 恒成立，所以 A 是凹函数，唯一的驻点就是全局最大点。端点 A(0) = A(P/2) = 0，更小。'),
        NOTE('用基本不等式也能得到同一个结论：(a+b)² ≥ 4ab，等号当且仅当 a = b 时成立。' +
          '所以「周长固定时正方形面积最大」有两条独立证明 —— 一条用微积分，一条用代数不等式。')
      ]
    }
  },

  background:
    '用一根固定长度的绳子围成一个矩形（比如圈一块菜地）。长宽怎么分配，围出的面积最大？这是最经典的最优化入门题：目标函数是二次的，最优解恰好是正方形。',

  assumptions: [
    '绳子长度就是总周长，不打结、不留余量。',
    '围出的矩形严格是矩形（四个角是直角），不考虑围成其他形状。',
    '不借助任何已有的墙或边界 —— 如果需要借用一面墙，问题会变成另一个（目标函数不同）。',
    '忽略地形起伏与边界厚度：这是一个纯平面几何问题。'
  ],

  variables: [
    { sym: 'P', desc: '总周长（约束，固定）', unit: 'm' },
    { sym: 'x', desc: '矩形的一边长（自变量）', unit: 'm' },
    { sym: 'P/2 − x', desc: '另一边长（由约束决定）', unit: 'm' },
    { sym: 'A', desc: '面积', unit: 'm²' }
  ],

  constraintTex: String.raw`2(x+y)=P\ \Longrightarrow\ y=\frac{P}{2}-x,\qquad 0\le x\le \frac{P}{2}`,
  constraintText:
    '周长约束是等式，可以直接消去 y。x 的可行域是 [0, P/2]：x = 0 或 x = P/2 时矩形退化成一条线段，面积为 0。',

  derivation: [
    H('消元'),
    TEX(String.raw`y=\frac{P}{2}-x\ \Longrightarrow\ A(x)=x\left(\frac{P}{2}-x\right)`),
    H('求导'),
    TEX(String.raw`A'(x)=\frac{P}{2}-2x=0\ \Longrightarrow\ x^{*}=\frac{P}{4}`),
    H('验证'),
    TEX(String.raw`A''(x)=-2<0\ \Longrightarrow\ x^{*}=\frac{P}{4}\ \text{是极大值点}`),
    PARA('再检查端点：x = 0 与 x = P/2 都使矩形退化成线段，面积 A = 0，小于 P²/16。' +
      '所以内点极大值同时也是全局最大值。'),
    PARA('三种候选（内点驻点、两个端点）全部比较过，这个结论才算完整。')
  ],

  evaluation: [
    '模型极简，结论极干净：正方形最优。这类「二次目标函数」的问题是教学起点，因为它把注意力集中在「建模 → 求导 → 检查端点」这条链上。',
    '现实中往往还要考虑围栏的材料单价不同（沿路一侧更贵），那时目标函数变成加权和，最优形状就不再是正方形。',
    '如果允许贴着一面已有的墙，只需围三边，最优形状是「长 = 2 × 宽」的矩形 —— 同一个问题，换个约束，答案就变了。'
  ],

  tasks: [
    '默认 P = 40 时，读出最优边长与最大面积，验证它是正方形。',
    '把 x 拖到 5、10、15、20，观察面积先增后减，最大值正好在 10。',
    '把 P 改成两倍，验证最大面积变成 4 倍（A* ∝ P²）。',
    '思考：如果允许贴着一面墙（只需围三边），最优长宽比是多少？',
    '思考：为什么用基本不等式也能得到同一个结论？两种证明各自的优点是什么？'
  ],

  expect: {
    defaultP: 40,
    defaultOptimum: { x: 10, y: 100, tol: 1e-9 },
    squareRatio: 1,
    quadraticScaling: true
  }
}

export const cases = [boxCase, cylinderCase, rectangleCase]

export function caseById(id) {
  return cases.find((c) => c.id === id) ?? null
}

/** 取案例的默认参数 */
export function defaultCaseParams(c) {
  const out = {}
  for (const item of c?.paramSchema ?? []) out[item.key] = item.value
  return out
}
