/**
 * ============================================================
 * 累积量与总量 · 五个教学案例
 * ------------------------------------------------------------
 * 每个案例都是一个「变化率 → 累积量」的模型，统一结构：
 *   { q(u), u0, A0, symbol, rateSymbol, name, units, presets, sections }
 *
 * 五个案例的物理情景与单位各不相同 —— 这正是本实验要教的第一件事：
 * **积分是同一个数学动作，但每个情景里的名字和单位都不一样。**
 *
 *  - 水箱：q = 净流量 (cm³/s)，累积量 = 体积 (cm³)
 *  - 电流：q = 电流 (A)，累积量 = 电荷 (C)
 *  - 功率：q = 功率 (W)，累积量 = 电能 (J / Wh / kWh)
 *  - 变力：q = 力 (N)，累积量 = 功 (J)，**自变量是位移 x 不是时间**
 *  - 运动学：q = 速度 (m/s)，累积量 = 位移 (m)；q = 速率，累积量 = 路程
 * ============================================================
 */

const PARA = (text) => ({ type: 'p', text })
const TEX = (tex, caption = '') => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const H = (text) => ({ type: 'h', text })
const LIST = (items) => ({ type: 'list', items })

/* ================================================================== */
/* 案例 1：水箱进水与排水                                              */
/* ================================================================== */

const tankPresets = [
  {
    id: 'constant',
    name: '恒定流量',
    tag: 'q(t) = q₀',
    q0: 2,
    A: 0,
    omega: 0,
    phase: 0,
    domain: [0, 10],
    qTex: String.raw`q(t)=q_0`,
    analyticTex: String.raw`V(t)=V_0+q_0 t`,
    note: '最干净的情形：净变化量是线性的，累计总量与净变化量相等（流量不变号）。'
  },
  {
    id: 'linear',
    name: '线性流量',
    tag: 'q(t) = q₀ + kt',
    q0: 1,
    A: 1.2,
    omega: 0,
    phase: 0,
    domain: [0, 8],
    qTex: String.raw`q(t)=q_0+kt`,
    analyticTex: String.raw`V(t)=V_0+q_0 t+\tfrac12 k t^{2}`,
    note: '流量随时间线性增大：曲线是抛物线，累计总量仍然单调不减。'
  },
  {
    id: 'periodic',
    name: '周期流量',
    tag: 'q(t) = B + A·sin(ωt)',
    q0: 0,
    A: 2,
    omega: 1,
    phase: 0,
    domain: [0, 12.566370614359172],
    qTex: String.raw`q(t)=B+A\sin(\omega t)`,
    analyticTex: String.raw`V(t)=V_0+Bt-\frac{A}{\omega}\big(\cos(\omega t)-1\big)`,
    note: '**正负交替**：净变化量在正负之间摆动（可以回到初始值），但累计总量只增不减。'
  },
  {
    id: 'piecewise',
    name: '分段流量',
    tag: '已知分段点',
    q0: 0,
    A: 0,
    omega: 0,
    phase: 0,
    domain: [0, 12],
    breakAt: [4, 8],
    qTex: String.raw`q(t)=\begin{cases}3 & 0\le t<4\\ 0 & 4\le t<8\\ -2 & 8\le t\le 12\end{cases}`,
    analyticTex: String.raw`V(t)=V_0+\int_0^t q(s)\,\mathrm{d}s`,
    note: '分段函数必须给出已知分段点分别积分；不显示分段点会让积分跨过跳跃。'
  }
]

const tankSections = [
  {
    id: 'problem',
    index: '一',
    title: '实际问题',
    blocks: [
      PARA('一个水箱，初始储水 V₀。进水管的净流量随时间变化，记作 q(t)（cm³/s）。问：任意时刻水箱里有多少水？'),
      PARA('这里 q 是**净流量**：正数表示进水，负数表示排水。我们不区分「同时进多少、出多少」，' +
        '只讨论净效果 —— 这是一个明确的简化模型。'),
      NOTE('正因为用的是净流量，「累计进水量」与「累计排水量」只能理解为**按净流量方向**切出来的两部分，' +
        '不能反推出「某一刻同时进了多少、出了多少」。这一点必须写清楚，否则会把模型当成真实过程。')
    ]
  },
  {
    id: 'assumptions',
    index: '二',
    title: '模型假设',
    blocks: [
      LIST([
        '水不可压缩：体积可以直接相加。',
        '**进排水不同时发生**：q 的正负只表示净方向的翻转，不是两股水流同时进行。',
        '流量 q(t) 由预设给定（恒定 / 线性 / 周期 / 分段），不随水位变化。',
        '水箱有容量上限：达到上限后模型失效（真实会溢流）。',
        '达到 0 时同理：真实会抽空并进入空气，模型没有这一段的物理。'
      ])
    ]
  },
  {
    id: 'variables',
    index: '三',
    title: '变量与单位',
    blocks: [
      LIST([
        't：时间，s',
        'q(t)：净流量，cm³/s',
        'V(t)：储水体积，cm³',
        'V₀：初始储水，cm³',
        '正向累积量：累计进水量，cm³',
        '反向累积量：累计排水量（取绝对值显示），cm³',
        '净变化量：ΔV，cm³（可正可负）',
        '累计总量：∫|q|dt，cm³（单调不减）'
      ]),
      TEX(
        String.raw`V(t)=V_0+\int_0^t q(s)\,\mathrm{d}s,\qquad \Delta V=\underbrace{\int q^{+}}_{进}-\underbrace{\int q^{-}}_{出}`,
        '净变化量 = 累计进水量 − 累计排水量'
      )
    ]
  },
  {
    id: 'constraint',
    index: '四',
    title: '物理约束与守恒',
    blocks: [
      PARA('整个模型只有一条守恒：**体积的变化量恰好等于流量对时间的积分**。'),
      TEX(String.raw`V(t)-V(0)=\int_0^t q(s)\,\mathrm{d}s`),
      PARA('这条式子的逆命题就是微积分基本定理：如果 V 是 q 的原函数，那么 V′ = q。' +
        '换句话说，「体积的瞬时变化率就是流量」和「体积是流量的积分」是同一件事。'),
      NOTE('累计总量 ∫|q|dt 与净变化量 ΔV 的关系：ΔV ≤ |ΔV| ≤ ∫|q|dt。' +
        '等号成立的条件是「流量不变号」—— 一旦变号，来回的部分就被计入累计总量，' +
        '但在净变化量里互相抵消了。')
    ]
  },
  {
    id: 'derivation',
    index: '五',
    title: '积分推导',
    blocks: [
      H('为什么要分成正负两部分？'),
      PARA('净积分 ∫q dt 会把「进水」与「排水」直接相减。如果问的是「一共进了多少水」，' +
        '这个相减就把信息抹掉了。所以必须分开：'),
      TEX(
        String.raw`q^{+}(t)=\max(q(t),0),\qquad q^{-}(t)=\min(q(t),0)`,
        '把流量拆成只进、只出两半'
      ),
      TEX(
        String.raw`\int q\,\mathrm{d}t=\underbrace{\int q^{+}\mathrm{d}t}_{进}-\underbrace{\left|\int q^{-}\mathrm{d}t\right|}_{出}`,
        '净变化量 = 进 − 出'
      ),
      TEX(
        String.raw`\int|q|\,\mathrm{d}t=\underbrace{\int q^{+}\mathrm{d}t}_{进}+\underbrace{\left|\int q^{-}\mathrm{d}t\right|}_{出}`,
        '累计总量 = 进 + 出（这才是「一共动了多少水」）'
      ),
      H('例子：q(t) = 2 sin t'),
      PARA('一个周期 [0, 2π] 上：'),
      LIST([
        '净变化量 ΔV = ∫₀^{2π} 2 sin t dt = 0（先进 4，再出 4）',
        '累计进水量 = ∫ max(2 sin t, 0) dt = 4',
        '累计排水量 = |∫ min(2 sin t, 0) dt| = 4',
        '累计总量 = 4 + 4 = 8'
      ]),
      NOTE('净变化量为 0 **不**意味着「什么都没发生」。水箱里确实进过 4 个单位、又出了 4 个单位，' +
        '只是最后回到了原样。累计总量 8 才是「一共搬动了多少水」。')
    ]
  },
  {
    id: 'evaluation',
    index: '六',
    title: '模型评价',
    blocks: [
      LIST([
        '这是「净流量」模型，适合讲清楚净变化量与累计总量的区别。',
        '它**不能**回答「进水阀和排水阀各自开了多久」这类问题 —— 那需要同时记录两股流量。',
        '达到容量上限或抽空时，真实系统会换一段物理过程（溢流 / 进空气），本模型只能停下来说明。',
        '恒定流量是理想化：真实水泵流量随水压变化。'
      ])
    ]
  },
  {
    id: 'tasks',
    index: '七',
    title: '探究任务',
    blocks: [
      LIST([
        '用「恒定流量」预设，验证 V(5) = V₀ + 5q₀。',
        '切到「周期流量」，在一个整周期处观察：净变化量回到 0，但累计总量停在 8。',
        '把游标拖到半个周期，比较此时净变化量与累计总量（它们相等吗？）。',
        '切到「分段流量」，在 t = 4 与 t = 8 处检查累计量的斜率是否突变。',
        '思考：如果 q 在两个方向上反复摆动 100 次，净变化量很小，累计总量会怎样？'
      ])
    ]
  }
]

export const tankCase = {
  id: 'tank',
  name: '水箱进水与排水',
  short: '水箱进出水',
  tag: '净变化量 vs 累计总量',
  symbol: 'V',
  symbolLabel: '储水体积 V',
  rateSymbol: 'q',
  rateLabel: '净流量 q',
  units: { axis: 's', axisLabel: 't / s', rate: 'cm³/s', amount: 'cm³' },
  amountName: '体积',
  positiveName: '累计进水量',
  negativeName: '累计排水量',
  netName: '净变化量 ΔV',
  grossName: '累计搬运总量',
  presets: tankPresets,
  sections: tankSections,
  /** 由预设构造 q(u) 与解析累积量 */
  build(preset, params) {
    const p = preset
    const V0 = params.V0 ?? 0
    const cap = params.capacity ?? 200
    let q
    let analytic
    if (p.id === 'constant') {
      q = () => p.q0
      analytic = (t) => V0 + p.q0 * t
    } else if (p.id === 'linear') {
      q = (t) => p.q0 + p.A * t
      analytic = (t) => V0 + p.q0 * t + 0.5 * p.A * t * t
    } else if (p.id === 'periodic') {
      q = (t) => p.phase + p.A * Math.sin(p.omega * t)
      analytic = (t) => V0 + p.phase * t - (p.A / p.omega) * (Math.cos(p.omega * t) - 1)
    } else {
      // 分段
      q = (t) => {
        if (t < 0) return 3
        if (t < 4) return 3
        if (t < 8) return 0
        return -2
      }
      analytic = (t) => {
        if (t <= 0) return V0
        if (t < 4) return V0 + 3 * t
        if (t < 8) return V0 + 12
        return V0 + 12 - 2 * (t - 8)
      }
    }
    return { q, analytic, u0: 0, A0: V0, capacity: cap, breakAt: p.breakAt ?? [] }
  },
  paramSchemaFor(preset) {
    if (preset.id === 'periodic') {
      return [
        { key: 'V0', label: '初始储水 V₀', min: 0, max: 50, step: 1, value: 20, unit: 'cm³' },
        { key: 'capacity', label: '水箱容量', min: 40, max: 300, step: 10, value: 120, unit: 'cm³' }
      ]
    }
    return [
      { key: 'V0', label: '初始储水 V₀', min: 0, max: 50, step: 1, value: 10, unit: 'cm³' },
      { key: 'capacity', label: '水箱容量', min: 40, max: 300, step: 10, value: 120, unit: 'cm³' }
    ]
  }
}

/* ================================================================== */
/* 案例 2：电流与电荷                                                  */
/* ================================================================== */

const currentPresets = [
  {
    id: 'dc',
    name: '恒定直流',
    tag: 'I(t) = I₀',
    kind: 'dc',
    I0: 2,
    A: 0,
    omega: 0,
    bias: 0,
    domain: [0, 10],
    qTex: String.raw`I(t)=I_0`,
    analyticTex: String.raw`Q(t)=Q_0+I_0 t`,
    note: '电流不变号：净电荷转移量与累计双向电荷转移量相等。'
  },
  {
    id: 'linear',
    name: '线性变化电流',
    tag: 'I(t) = I₀ + kt',
    kind: 'linear',
    I0: 1,
    A: 0.4,
    omega: 0,
    bias: 0,
    domain: [0, 8],
    qTex: String.raw`I(t)=I_0+kt`,
    analyticTex: String.raw`Q(t)=Q_0+I_0 t+\tfrac12 k t^{2}`,
    note: '电流随时间线性增大，电荷按抛物线增长。'
  },
  {
    id: 'ac',
    name: '正弦交流',
    tag: 'I(t) = I₀ sin(ωt)',
    kind: 'ac',
    I0: 0,
    A: 2,
    omega: 1,
    bias: 0,
    domain: [0, 12.566370614359172],
    qTex: String.raw`I(t)=I_0\sin(\omega t)`,
    analyticTex: String.raw`Q(t)=Q_0-\frac{I_0}{\omega}\cos(\omega t)+\frac{I_0}{\omega}`,
    note: '**一个整周期净电荷为 0**，但累计双向电荷转移量不为 0（2 sin t 在 [0,2π] 上是 8 C）。'
  },
  {
    id: 'biased',
    name: '带直流偏置的交流',
    tag: 'I(t) = B + A sin(ωt)',
    kind: 'biased',
    I0: 0,
    A: 2,
    omega: 1,
    bias: 1,
    domain: [0, 12.566370614359172],
    qTex: String.raw`I(t)=B+A\sin(\omega t)`,
    analyticTex: String.raw`Q(t)=Q_0+Bt-\frac{A}{\omega}\big(\cos(\omega t)-1\big)`,
    note: '偏置让电流**不再变号**（B > A）：此时净电荷 = 累计双向电荷，正负分解退化为一半。'
  }
]

const currentSections = [
  {
    id: 'problem',
    index: '一',
    title: '实际问题',
    blocks: [
      PARA('一根导线里流着电流 I(t)（安培）。电流就是**电荷的流动速率**：I = dQ/dt。' +
        '问：从 t = 0 开始，通过导线横截面的净电荷是多少？'),
      PARA('这个问题直接就是「变化率的积分」：Q(t) = Q₀ + ∫₀ᵗ I(s) ds。')
    ]
  },
  {
    id: 'assumptions',
    index: '二',
    title: '模型假设',
    blocks: [
      LIST([
        '导线是理想导体，电流处处相同（没有电荷在导线里堆积）。',
        '电流方向按约定：正电流表示正电荷向正方向流动。',
        '不区分电荷载流子的种类（电子 / 离子）：模型中只有「正电荷的净流动」这一个量。',
        '不考虑电容效应（电荷不会停在线段里）。'
      ])
    ]
  },
  {
    id: 'variables',
    index: '三',
    title: '变量与单位',
    blocks: [
      LIST([
        't：时间，s',
        'I(t)：电流，A（= C/s）',
        'Q(t)：通过截面的净电荷，C',
        'Q₀：初始电荷，C',
        '累计双向电荷转移量：∫|I|dt，C'
      ]),
      TEX(
        String.raw`[I]=\mathrm{A}=\frac{\mathrm{C}}{\mathrm{s}},\qquad [Q]=\mathrm{C}`,
        '电流的单位本身就已经把「除以时间」写进去了'
      )
    ]
  },
  {
    id: 'constraint',
    index: '四',
    title: '物理约束',
    blocks: [
      TEX(String.raw`I(t)=\frac{\mathrm{d}Q}{\mathrm{d}t}\quad\Longleftrightarrow\quad Q(t)=Q_0+\int_0^t I(s)\,\mathrm{d}s`),
      PARA('这一对式子是微积分基本定理在电路里的样子。左边说「电荷的瞬时变化率就是电流」，' +
        '右边说「电荷是电流的积分」。两者是同一件事。'),
      NOTE('交流电里最容易混的一点：**一个周期的平均电流为 0**，但这不代表「导线里什么都没流过」。' +
        '电荷来来回回搬运了很多次，只是最后回到了原处。这就是累计双向电荷转移量要单独显示的原因。')
    ]
  },
  {
    id: 'derivation',
    index: '五',
    title: '积分推导',
    blocks: [
      H('正弦交流：算一个整周期'),
      PARA('设 I(t) = I₀ sin(ωt)，取 ω = 1、I₀ = 2，区间 [0, 2π]：'),
      TEX(
        String.raw`Q_{\text{net}}=\int_0^{2\pi}2\sin t\,\mathrm{d}t=\Big[-2\cos t\Big]_0^{2\pi}=-2+2=0`,
        '整周期的净电荷为 0'
      ),
      TEX(
        String.raw`Q_{\text{双向}}=\int_0^{2\pi}|2\sin t|\,\mathrm{d}t=2\int_0^{\pi}2\sin t\,\mathrm{d}t=2\times 4=8\ \mathrm{C}`,
        '双向搬运量是 8 C（正半周 4 C + 负半周 4 C）'
      ),
      H('为什么双向量要取绝对值的积分？'),
      PARA('因为电荷是「搬过去又搬回来」的。取绝对值相当于把两个方向都当成「搬运量」累加，' +
        '而不让它们相减。这在很多工程场景里才是有意义的量（例如电池充放电循环的损耗、' +
        '导线的发热都与双向搬运量有关，而不是净电荷）。'),
      H('带偏置的情形'),
      PARA('若 I(t) = B + A sin(ωt) 且 B > A，则电流**永远为正**，不再变号。此时：'),
      TEX(
        String.raw`\int|I|\,\mathrm{d}t=\int I\,\mathrm{d}t\quad(B\ge A)`,
        '不变号时，累计总量就等于净变化量'
      ),
      NOTE('这是一条很有用的判据：**先看变化率有没有变号，再决定要不要区分两个量**。' +
        '不变号时两者相等，区分了也是白区分；一旦变号，就必须分开。')
    ]
  },
  {
    id: 'evaluation',
    index: '六',
    title: '模型评价',
    blocks: [
      LIST([
        '模型极简，但它把「变化率积分 = 累积量」这条主线讲得最干净。',
        '忽略电容与电感：真实电路里电荷可能积累在电容上，那时 I ≠ dQ/dt 的简单形式。',
        '不区分载流子：真实导线里是电子在动，「正电流」是约定方向。',
        '交流电的「净电荷为 0」只在整周期成立；半周期时净电荷是 4 C。'
      ])
    ]
  },
  {
    id: 'tasks',
    index: '七',
    title: '探究任务',
    blocks: [
      LIST([
        '用「恒定直流」预设，验证 Q(4) = Q₀ + 4I₀。',
        '切到「正弦交流」，游标拖到一个整周期：净电荷 0，累计双向量 8 —— 两者为什么不同？',
        '把游标停在半个周期（t = π），此时净电荷是多少？',
        '切到「带直流偏置」，把偏置调小到小于振幅，观察电流开始变号后两个量如何分道扬镳。',
        '思考：如果要计算导线发热，应该用净电荷还是双向搬运量？为什么？'
      ])
    ]
  }
]

export const currentCase = {
  id: 'current',
  name: '电流与电荷',
  short: '电流与电荷',
  tag: '交流电的净电荷与双向搬运',
  symbol: 'Q',
  symbolLabel: '净电荷 Q',
  rateSymbol: 'I',
  rateLabel: '电流 I',
  units: { axis: 's', axisLabel: 't / s', rate: 'A', amount: 'C' },
  amountName: '电荷',
  positiveName: '正向电荷转移量',
  negativeName: '反向电荷转移量',
  netName: '净电荷转移量',
  grossName: '累计双向电荷转移量',
  presets: currentPresets,
  sections: currentSections,
  build(preset, params) {
    const p = preset
    const Q0 = params.Q0 ?? 0
    let q
    let analytic
    if (p.kind === 'dc') {
      q = () => p.I0
      analytic = (t) => Q0 + p.I0 * t
    } else if (p.kind === 'linear') {
      q = (t) => p.I0 + p.A * t
      analytic = (t) => Q0 + p.I0 * t + 0.5 * p.A * t * t
    } else if (p.kind === 'ac') {
      q = (t) => p.A * Math.sin(p.omega * t)
      analytic = (t) => Q0 - (p.A / p.omega) * Math.cos(p.omega * t) + p.A / p.omega
    } else {
      q = (t) => p.bias + p.A * Math.sin(p.omega * t)
      analytic = (t) => Q0 + p.bias * t - (p.A / p.omega) * (Math.cos(p.omega * t) - 1)
    }
    return { q, analytic, u0: 0, A0: Q0, breakAt: [] }
  },
  paramSchemaFor() {
    return [
      { key: 'Q0', label: '初始电荷 Q₀', min: -10, max: 10, step: 1, value: 0, unit: 'C' }
    ]
  }
}

/* ================================================================== */
/* 案例 3：功率与电能                                                  */
/* ================================================================== */

const powerPresets = [
  {
    id: 'constant',
    name: '恒定功率',
    tag: 'P(t) = P₀',
    kind: 'constant',
    P0: 1000,
    domain: [0, 7200], // 2 小时，单位 s
    qTex: String.raw`P(t)=P_0`,
    analyticTex: String.raw`E(t)=E_0+P_0 t`,
    note: '1000 W 工作 2 小时（7200 s）消耗 7 200 000 J = 2 kWh。'
  },
  {
    id: 'piecewise',
    name: '分段功率',
    tag: '不同档位',
    kind: 'piecewise',
    P0: 0,
    domain: [0, 7200],
    breakAt: [1800, 5400],
    qTex: String.raw`P(t)=\begin{cases}2000 & 0\le t<1800\\ 200 & 1800\le t<5400\\ 1500 & 5400\le t\le 7200\end{cases}`,
    analyticTex: String.raw`E(t)=E_0+\int_0^t P(s)\,\mathrm{d}s`,
    note: '三段不同功率：总电能是每段的面积之和。分段点必须显式给出。'
  },
  {
    id: 'periodic',
    name: '周期变化功率',
    tag: '开关型负载',
    kind: 'periodic',
    P0: 0,
    domain: [0, 7200],
    qTex: String.raw`P(t)=P_{\text{avg}}\big(1+\sin(\omega t)\big)`,
    analyticTex: String.raw`E(t)=E_0+P_{\text{avg}}\Big(t-\frac{\cos(\omega t)-1}{\omega}\Big)`,
    note: '功率始终非负（1 + sin ≥ 0）：净电能与累计总量相等。'
  }
]

const powerSections = [
  {
    id: 'problem',
    index: '一',
    title: '实际问题',
    blocks: [
      PARA('一台电器的功率是 P(t)（瓦特）。功率就是**能量的消耗速率**：P = dE/dt。' +
        '问：从开始使用到现在，一共消耗了多少电能？'),
      PARA('这正是「变化率的积分」：E(t) = E₀ + ∫₀ᵗ P(s) ds。'),
      NOTE('日常生活里的「1 度电」就是 1 kWh = 3 600 000 J。' +
        '电费单上的读数，本质上是功率对时间的积分。')
    ]
  },
  {
    id: 'assumptions',
    index: '二',
    title: '模型假设',
    blocks: [
      LIST([
        '功率 P(t) 由预设给定，不随电压波动变化（理想电网）。',
        'P ≥ 0 表示耗电；若出现负功率，表示**能量回馈**（例如刹车回馈、光伏发电并入电网），' +
          '不是「负的耗电量」。',
        '不考虑能量转换效率：P 已经是实际消耗的电功率。',
        '时间单位用秒，能量单位用焦耳；显示时会换算成 Wh / kWh。'
      ])
    ]
  },
  {
    id: 'variables',
    index: '三',
    title: '变量与单位',
    blocks: [
      LIST([
        't：时间，s',
        'P(t)：功率，W（= J/s）',
        'E(t)：累计电能，J',
        '平均功率：E / t，W',
        '单位换算：1 Wh = 3600 J，1 kWh = 3.6×10⁶ J'
      ]),
      TEX(
        String.raw`1\ \mathrm{kWh}=1000\ \mathrm{W}\times3600\ \mathrm{s}=3.6\times10^{6}\ \mathrm{J}`,
        'kWh 就是「功率 × 时间」，不是功率'
      )
    ]
  },
  {
    id: 'constraint',
    index: '四',
    title: '物理约束',
    blocks: [
      TEX(String.raw`P(t)=\frac{\mathrm{d}E}{\mathrm{d}t}\quad\Longleftrightarrow\quad E(t)=E_0+\int_0^t P(s)\,\mathrm{d}s`),
      PARA('平均功率是把总电能摊到整段时间上：'),
      TEX(
        String.raw`\bar P=\frac{1}{\Delta t}\int_{t_1}^{t_2}P(s)\,\mathrm{d}s=\frac{E(t_2)-E(t_1)}{t_2-t_1}`,
        '平均变化率 = 净变化量 ÷ 时间跨度'
      ),
      NOTE('平均功率不是「瞬时功率」的平均值那么简单：它等于净电能除以时间。' +
        '如果功率有正有负（能量回馈），平均功率可能比「功率绝对值的平均」小很多。')
    ]
  },
  {
    id: 'derivation',
    index: '五',
    title: '积分推导',
    blocks: [
      H('恒定功率'),
      TEX(
        String.raw`E=P_0 t\quad\Longrightarrow\quad 1000\ \mathrm{W}\times7200\ \mathrm{s}=7.2\times10^{6}\ \mathrm{J}=2\ \mathrm{kWh}`
      ),
      H('换算步骤'),
      LIST([
        '7 200 000 J ÷ 3600 = 2000 Wh',
        '2000 Wh ÷ 1000 = 2 kWh',
        '等价写法：1 kWh = 3.6×10⁶ J，所以 7.2×10⁶ J ÷ 3.6×10⁶ = 2 kWh'
      ]),
      H('分段功率'),
      PARA('如果功率分三段（例如电饭锅先大火 2000 W 用 30 分钟，再保温 200 W 用 1 小时，' +
        '最后 1500 W 用 30 分钟），总电能就是三段面积之和：'),
      TEX(
        String.raw`E=2000\times1800+200\times3600+1500\times1800=3.6\times10^{6}+0.72\times10^{6}+2.7\times10^{6}=7.02\times10^{6}\ \mathrm{J}`,
        '约 1.95 kWh'
      ),
      NOTE('分段点必须显式给出。若让数值积分自己去找「功率突变」，它会跨过跳跃点求积，' +
        '结果依赖采样密度 —— 那不是一个可靠的答案。')
    ]
  },
  {
    id: 'evaluation',
    index: '六',
    title: '模型评价',
    blocks: [
      LIST([
        '功率—能量是最贴近日常生活的例子：电费单、电池容量（mAh × 电压）、空调铭牌都用它。',
        '忽略电压波动与功率因素：真实交流电的瞬时功率是 P = UI cos φ，会有脉动。',
        '电池的「mAh」是电荷量（不是能量）：必须乘上电压才是 Wh。这个坑很多人踩。',
        '负功率的物理含义是能量回馈，界面上会单独标注。'
      ])
    ]
  },
  {
    id: 'tasks',
    index: '七',
    title: '探究任务',
    blocks: [
      LIST([
        '用「恒定功率」预设，验证 2 小时后电能 = 2 kWh = 7.2×10⁶ J。',
        '切到「分段功率」，在 t = 1800 处观察累计量曲线的斜率是否突变，并手算核对总量。',
        '把恒定功率改成 500 W，观察消耗同样电能需要几倍时间。',
        '思考：一块 10 000 mAh、3.7 V 的充电宝，能量是多少 Wh？',
        '思考：如果功率在某段时间为负（回馈），「累计总量」与「净电能」会怎样分离？'
      ])
    ]
  }
]

export const powerCase = {
  id: 'power',
  name: '功率与电能',
  short: '功率与电能',
  tag: 'J / Wh / kWh 换算',
  symbol: 'E',
  symbolLabel: '累计电能 E',
  rateSymbol: 'P',
  rateLabel: '功率 P',
  units: { axis: 's', axisLabel: 't / s', rate: 'W', amount: 'J' },
  amountName: '电能',
  positiveName: '正向电能（耗电）',
  negativeName: '回馈电能',
  netName: '净电能',
  grossName: '累计电能总量',
  presets: powerPresets,
  sections: powerSections,
  build(preset, params) {
    const p = preset
    const E0 = params.E0 ?? 0
    let q
    let analytic
    if (p.kind === 'constant') {
      q = () => p.P0
      analytic = (t) => E0 + p.P0 * t
    } else if (p.kind === 'piecewise') {
      q = (t) => {
        if (t < 1800) return 2000
        if (t < 5400) return 200
        return 1500
      }
      analytic = (t) => {
        if (t <= 0) return E0
        if (t <= 1800) return E0 + 2000 * t
        if (t <= 5400) return E0 + 2000 * 1800 + 200 * (t - 1800)
        return E0 + 2000 * 1800 + 200 * 3600 + 1500 * (t - 5400)
      }
    } else {
      const omega = (2 * Math.PI) / 1800 // 30 分钟一个周期
      q = (t) => 500 * (1 + Math.sin(omega * t))
      analytic = (t) => E0 + 500 * (t - (Math.cos(omega * t) - 1) / omega)
    }
    return { q, analytic, u0: 0, A0: E0, breakAt: p.breakAt ?? [] }
  },
  paramSchemaFor() {
    return [{ key: 'E0', label: '初始电能 E₀', min: 0, max: 1e6, step: 1000, value: 0, unit: 'J' }]
  }
}

/* ================================================================== */
/* 案例 4：变力做功                                                    */
/* ================================================================== */

const workPresets = [
  {
    id: 'constant',
    name: '恒定力做功',
    tag: 'F(x) = F₀',
    kind: 'constant',
    F0: 10,
    k: 0,
    x0: 0,
    x1: 4,
    domain: [0, 4],
    qTex: String.raw`F(x)=F_0`,
    analyticTex: String.raw`W(x)=F_0\,(x-x_0)`,
    note: '恒力推进 4 m：W = 10 × 4 = 40 J。'
  },
  {
    id: 'linear',
    name: '随位置线性变化的力',
    tag: 'F(x) = F₀ + kx',
    kind: 'linear',
    F0: 0,
    k: 5,
    x0: 0,
    x1: 4,
    domain: [0, 4],
    qTex: String.raw`F(x)=F_0+kx`,
    analyticTex: String.raw`W(x)=F_0(x-x_0)+\tfrac12 k(x^{2}-x_0^{2})`,
    note: '力随位移线性增大：功是 F–x 图下的梯形面积。'
  },
  {
    id: 'spring',
    name: '理想弹簧（外力）',
    tag: 'F_ext = kx',
    kind: 'spring',
    F0: 0,
    k: 20,
    x0: 0,
    x1: 0.3,
    domain: [0, 0.3],
    qTex: String.raw`F_{\text{ext}}(x)=kx`,
    analyticTex: String.raw`W_{\text{ext}}=\tfrac12 k x^{2}`,
    note: '从自然长度缓慢拉到 x：外力做 +kx²/2，弹簧恢复力做 −kx²/2。两者大小相等、符号相反。'
  },
  {
    id: 'signs',
    name: '正负力区间',
    tag: '有向功',
    kind: 'signs',
    F0: 0,
    k: 6,
    x0: 0,
    x1: 4,
    domain: [0, 4],
    qTex: String.raw`F(x)=F_0\cos(\pi x/2)\ \text{（示意）}`,
    analyticTex: String.raw`W(x)=\int_{x_0}^{x}F(s)\,\mathrm{d}s`,
    note: '力在某些区间为负：净功可能很小，但累计总量（∫|F|dx）记录了所有的来回。'
  }
]

const workSections = [
  {
    id: 'problem',
    index: '一',
    title: '实际问题',
    blocks: [
      PARA('一个物体在一条直线上被力 F 推动。力可能随位置变化。问：从位置 x₀ 移动到 x，这个力一共做了多少功？'),
      PARA('功的定义是「力 × 位移」，但只有力恒定时才能直接相乘。力随位置变化时，' +
        '要把位移切成很多小段，每段的功 ≈ F(x)·Δx，再加起来取极限：'),
      TEX(
        String.raw`W=\int_{x_0}^{x}F(s)\,\mathrm{d}s`,
        '**自变量是位移 x，不是时间 t**'
      ),
      NOTE('这是本实验里唯一一个「横轴不是时间」的案例。正因为如此，它最能说明' +
        '「积分变量可以换」—— 只要变化率和累积量之间是「导数—原函数」的关系，' +
        '横轴是时间还是位置都不影响积分的含义。')
    ]
  },
  {
    id: 'assumptions',
    index: '二',
    title: '模型假设',
    blocks: [
      LIST([
        '一维运动：物体只沿一条直线移动，力也只有沿这条直线的分量。',
        '**缓慢过程**：弹簧案例里要求「缓慢拉伸」，这样动能变化可以忽略，' +
          '外力做的功全部转化为弹性势能。',
        '不考虑摩擦：否则还要减去摩擦力做的负功。',
        '力的方向与位移方向同向为正：F > 0 表示力推着物体前进，F < 0 表示力与位移反向。'
      ]),
      NOTE('「缓慢」这个条件很容易被忽略。如果快速拉伸弹簧，外力做功 = 弹性势能 + 动能，' +
        '就不等于 kx²/2 了。')
    ]
  },
  {
    id: 'variables',
    index: '三',
    title: '变量与单位',
    blocks: [
      LIST([
        'x：位移，m（自变量）',
        'F(x)：力，N',
        'W(x)：功，J（= N·m）',
        'k：弹簧劲度系数，N/m'
      ]),
      TEX(String.raw`[W]=\mathrm{N}\cdot\mathrm{m}=\mathrm{J}`),
      PARA('注意 W = ∫F dx 的单位是 N·m，而 E = ∫P dt 的单位是 W·s，两者都等于焦耳 ——' +
        '这说明「功」和「能量」在物理上是同一个量纲。')
    ]
  },
  {
    id: 'constraint',
    index: '四',
    title: '物理约束',
    blocks: [
      TEX(String.raw`F(x)=\frac{\mathrm{d}W}{\mathrm{d}x}\quad\Longleftrightarrow\quad W(x)=W_0+\int_{x_0}^{x}F(s)\,\mathrm{d}s`),
      H('外力与弹簧恢复力'),
      PARA('这一条最容易混。弹簧伸长 x 时：'),
      LIST([
        '**外力**（你拉弹簧的力）方向与位移同向：F_ext = +kx，做**正功** kx²/2；',
        '**弹簧恢复力**（弹簧拉你的力）方向与位移反向：F_restore = −kx，做**负功** −kx²/2。'
      ]),
      TEX(
        String.raw`W_{\text{ext}}=\int_0^{x}ks\,\mathrm{d}s=\tfrac12 kx^{2},\qquad W_{\text{恢复}}=-\tfrac12 kx^{2}`,
        '大小相等、符号相反 —— 因为两个力的方向相反'
      ),
      NOTE('很多人问「弹簧的功到底是正的还是负的」。答案是：**要先说清是哪个力**。' +
        '外力做正功（你把能量存进弹簧），恢复力做负功（弹簧把能量还给你）。' +
        '两者的功加起来是 0，能量守恒。')
    ]
  },
  {
    id: 'derivation',
    index: '五',
    title: '积分推导',
    blocks: [
      H('恒力'),
      TEX(String.raw`W=\int_{x_0}^{x}F_0\,\mathrm{d}s=F_0(x-x_0)`),
      H('线性力'),
      TEX(String.raw`W=\int_{x_0}^{x}(F_0+ks)\,\mathrm{d}s=F_0(x-x_0)+\tfrac12 k(x^{2}-x_0^{2})`),
      H('弹簧（从自然长度 x₀ = 0 拉到 x）'),
      TEX(
        String.raw`W_{\text{ext}}=\int_0^{x}ks\,\mathrm{d}s=\Big[\tfrac12 ks^{2}\Big]_0^{x}=\tfrac12 kx^{2}`,
        '外力做的功'
      ),
      TEX(
        String.raw`W_{\text{恢复}}=\int_0^{x}(-ks)\,\mathrm{d}s=-\tfrac12 kx^{2}`,
        '恢复力做的功'
      ),
      H('有向功与累计总量'),
      PARA('如果力在某些区间为负（例如物体来回移动时），净功 = ∫F dx 可能很小，' +
        '但「一共做了多少功（不分方向）」是 ∫|F| dx：'),
      TEX(
        String.raw`W_{\text{净}}=\int F\,\mathrm{d}x,\qquad W_{\text{总}}=\int|F|\,\mathrm{d}x`,
        '与水箱案例里的「净变化量 / 累计总量」是同一对概念'
      )
    ]
  },
  {
    id: 'evaluation',
    index: '六',
    title: '模型评价',
    blocks: [
      LIST([
        '一维模型忽略力的方向变化，适合讲「功 = 力对位移的积分」。',
        '「缓慢过程」保证动能不变，否则外力做功要分一部分给动能。',
        '忽略摩擦会让结论偏理想：真实弹簧拉伸后松开不会完全回到原长（有滞回）。',
        '弹簧的 F = kx 只在弹性限度内成立；超过会永久变形。'
      ])
    ]
  },
  {
    id: 'tasks',
    index: '七',
    title: '探究任务',
    blocks: [
      LIST([
        '用「恒定力」预设，验证 10 N 推 4 m 做功 40 J。',
        '切到「线性力」，把 F–x 图画出来：功是不是梯形面积？',
        '切到「弹簧」，把 k 调到 40，验证外力做功变成原来的 2 倍（kx²/2 关于 k 是线性的）。',
        '在弹簧案例里，比较「外力做功」与「恢复力做功」的读数：它们的和是多少？',
        '思考：为什么弹簧的功公式里是 x²/2 而不是 x²？'
      ])
    ]
  }
]

export const workCase = {
  id: 'work',
  name: '变力做功',
  short: '变力做功',
  tag: '横轴是位移 x',
  symbol: 'W',
  symbolLabel: '功 W',
  rateSymbol: 'F',
  rateLabel: '力 F',
  units: { axis: 'm', axisLabel: 'x / m', rate: 'N', amount: 'J' },
  amountName: '功',
  positiveName: '正功',
  negativeName: '负功',
  netName: '净功',
  grossName: '累计做功总量',
  presets: workPresets,
  sections: workSections,
  build(preset, params) {
    const p = preset
    let q
    let analytic
    if (p.kind === 'constant') {
      q = () => p.F0
      analytic = (x) => p.F0 * (x - p.x0)
    } else if (p.kind === 'linear') {
      q = (x) => p.F0 + p.k * x
      analytic = (x) => p.F0 * (x - p.x0) + 0.5 * p.k * (x * x - p.x0 * p.x0)
    } else if (p.kind === 'spring') {
      q = (x) => p.k * x
      analytic = (x) => 0.5 * p.k * (x * x - p.x0 * p.x0)
    } else {
      q = (x) => p.k * Math.cos((Math.PI * x) / 2)
      analytic = (x) => (p.k * 2) / Math.PI * (Math.sin((Math.PI * x) / 2) - Math.sin((Math.PI * p.x0) / 2))
    }
    return { q, analytic, u0: p.x0, A0: 0, breakAt: [] }
  },
  paramSchemaFor(preset) {
    const base = [{ key: 'k', label: '劲度系数 k', min: 5, max: 80, step: 5, value: preset.k || 20, unit: 'N/m' }]
    return base
  }
}

/* ================================================================== */
/* 案例 5：运动学累积量（复用已有内核的结论，不重复实现）              */
/* ================================================================== */

const kinematicsSections = [
  {
    id: 'problem',
    index: '一',
    title: '实际问题',
    blocks: [
      PARA('这个案例不重新实现运动学，只把已有的结论**收拢到「累积量」这条主线上**：'),
      LIST([
        '速度对时间积分 → 位移：s(t) − s(0) = ∫₀ᵗ v(τ)dτ',
        '速率对时间积分 → 累计路程：∫₀ᵗ |v(τ)|dτ',
        '加速度对时间积分 → 速度增量：v(t) − v(0) = ∫₀ᵗ a(τ)dτ'
      ])
    ]
  },
  {
    id: 'insight',
    index: '二',
    title: '与前面四个案例的统一',
    blocks: [
      PARA('下面这张对应表说明了本实验的核心：**同一个数学结构，在不同的物理情景里叫不同的名字**。'),
      LIST([
        '水箱：变化率 = 流量，累积量 = 体积',
        '电流：变化率 = 电流，累积量 = 电荷',
        '功率：变化率 = 功率，累积量 = 电能',
        '力：变化率 = 力（对位移），累积量 = 功',
        '运动学：变化率 = 速度，累积量 = 位移'
      ]),
      TEX(
        String.raw`A(u)=A_0+\int q\,\mathrm{d}u\quad\text{对全部五个案例都成立}`,
        '统一形式'
      ),
      NOTE('运动学里还有一对特别重要的量：**位移 = ∫v dt**（可正可负，是净变化量），' +
        '**路程 = ∫|v| dt**（单调不减，是累计总量）。这正是本实验「净 vs 总」的对子在物理里的样子。')
    ]
  },
  {
    id: 'goto',
    index: '三',
    title: '去看完整实验',
    blocks: [
      PARA('完整的运动学实验在「一维运动学：位置—速度—加速度」里，包含八组预设、三图联动、' +
        '分段不可导点与微积分闭环验证。本案例只做「累积量视角」的对照，不重复实现。'),
      PARA('页面下方提供了跳转按钮，会带着当前的时间与预设打开那个实验。')
    ]
  }
]

export const kinematicsCase = {
  id: 'kinematics',
  name: '运动学累积量',
  short: '运动学累积量',
  tag: '位移 / 路程 / 速度增量',
  symbol: 's',
  symbolLabel: '位移 s',
  rateSymbol: 'v',
  rateLabel: '速度 v',
  units: { axis: 's', axisLabel: 't / s', rate: 'm/s', amount: 'm' },
  amountName: '位移',
  positiveName: '正向位移',
  negativeName: '反向位移',
  netName: '净位移',
  grossName: '累计路程',
  presets: [],
  sections: kinematicsSections,
  isLinkOnly: true,
  link: { slug: 'kinematics' },
  build() {
    return null
  },
  paramSchemaFor() {
    return []
  }
}

export const cases = [tankCase, currentCase, powerCase, workCase, kinematicsCase]

export function caseById(id) {
  return cases.find((c) => c.id === id) ?? null
}

export function presetById(caseDef, id) {
  return caseDef?.presets?.find((p) => p.id === id) ?? null
}

export function defaultParams(caseDef, preset) {
  const out = {}
  for (const item of caseDef?.paramSchemaFor?.(preset) ?? []) out[item.key] = item.value
  return out
}
