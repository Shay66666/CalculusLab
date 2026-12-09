/**
 * ============================================================
 * 一维运动学 · 八组教学预设
 * ------------------------------------------------------------
 * 每一组都给出：
 *   物理背景 / 模型假设 / 公式推导 / 参数说明 / 探究任务
 *
 * 约定：
 *  - 位置一律记作 s(t)，时间变量是 t（不是 x）。
 *  - 预设的 s / v / a 都是手推的闭式表达式，数值验证走另一条路径
 *    （见 core/kinematics.js 的 verifyClosure）。
 *  - 参数名刻意避开 a：加速度在物理里是 a，参数用 v0 / acc / A / omega，
 *    免得「a = 2」到底是参数还是加速度都说不清。
 *  - 理想一维质点模型：忽略空气阻力、轮胎形变、传动系惯量等真实车辆动力学。
 * ============================================================
 */

// 用相对路径而不是 @ 别名：本文件要被 node --test 直接加载，
// Node 的 ESM 解析器不认识 Vite 的 alias。
import { createKinematics } from '../../core/kinematics.js'

const P = (text) => ({ type: 'p', text })
const TEX = (tex, caption = '') => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const H = (text) => ({ type: 'h', text })
const LIST = (items) => ({ type: 'list', items })

const IDEAL_ASSUMPTIONS = [
  '把车（或人、球）看成一个质点：没有大小、没有转动，位置只用一条坐标轴上的一个数 s 表示。',
  '运动严格限制在一条直线上，只讨论一个方向上的分量，不涉及转弯。',
  '忽略空气阻力、滚动阻力、轮胎形变与传动系惯量 —— 这些都是真实车辆动力学，不在本模型里。',
  '时间与位置都用理想化的实数表示，不考虑测量误差与相对论效应。'
]

export const presets = [
  /* ------------------------------------------------------------ 1 */
  {
    id: 'uniform',
    name: '匀速直线运动',
    tag: 'v 恒定 · a = 0',
    kind: 'A',
    analytic: true,
    domain: [0, 10],
    s0: 0,
    v0: 5,
    paramSchema: [{ key: 'speed', label: '速度 v', min: -10, max: 10, step: 0.5, value: 5, unit: 'm/s' }],
    s: (t, p) => p.speed * t,
    v: (t, p) => p.speed,
    a: () => 0,
    source: (t, p) => p.speed * t,
    breaksOf: () => [],
    background:
      '一辆车在平直公路上以恒定速率行驶。这是最简单的一维运动：位置随时间线性增长，速度表指针不动，加速度恒为 0。',
    assumptions: IDEAL_ASSUMPTIONS,
    derivation: [
      P('模型 A：位置由时间直接给出 s(t) = v·t。求导得速度，再求导得加速度：'),
      TEX(String.raw`v(t)=s'(t)=\frac{\mathrm{d}}{\mathrm{d}t}(vt)=v`),
      TEX(String.raw`a(t)=v'(t)=\frac{\mathrm{d}}{\mathrm{d}t}(v)=0`),
      P('反过来看积分：位移等于速度图下方面积，s(t) − s(0) = ∫₀ᵗ v dτ = v·t，正好回到原式。'),
      NOTE('匀速（速度不变号）时「路程」= |位移| —— 因为 ∫|v|dt = |∫v dt|；' +
        '只有当速度始终非负时，路程才正好等于有向位移本身。一旦速度变成负的，路程是 |位移| 而位移带负号；' +
        '一旦速度变号（折返），连 |位移| 和路程也不等了 —— 路程会把来回都算上。')
    ],
    paramNotes: [
      '速度 v 可正可负：v < 0 表示沿坐标轴负方向运动，位置线性减小。',
      'v 改变时，s(t) 的斜率随之改变，但仍然是直线。'
    ],
    tasks: [
      '把速度调到 −4，观察位置图和速度图的符号如何同步变化。',
      '让时间游标走一遍全程，确认累计路程与位移的读数始终相等。',
      '思考：匀速运动里加速度图是一条什么线？为什么它与横轴重合？'
    ],
    expect: {
      // 供测试使用
      at: { 5: { s: 25, v: 5, a: 0 } },
      displacement: { 0: 0, 5: 25, 10: 50 },
      path: { 0: 0, 5: 25, 10: 50 },
      zeroTimes: []
    }
  },

  /* ------------------------------------------------------------ 2 */
  {
    id: 'uniform-accel',
    name: '匀加速直线运动',
    tag: 'a 恒定 · 抛物线位置',
    kind: 'A',
    analytic: true,
    domain: [0, 6],
    s0: 0,
    v0: 2,
    paramSchema: [
      { key: 'v0', label: '初速度 v₀', min: -10, max: 10, step: 0.5, value: 2, unit: 'm/s' },
      { key: 'acc', label: '加速度 a', min: -5, max: 5, step: 0.5, value: 2, unit: 'm/s²' }
    ],
    s: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    v: (t, p) => p.v0 + p.acc * t,
    a: (t, p) => p.acc,
    source: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    breaksOf: () => [],
    background:
      '一辆车从静止起步后稳定踩油门：速度每秒增加同样的量。位置曲线是一条抛物线，速度曲线是一条直线，加速度曲线是水平线。',
    assumptions: IDEAL_ASSUMPTIONS,
    derivation: [
      P('模型 A：位置给定为 s(t) = v₀t + ½at²。一次求导得速度，二次求导得加速度：'),
      TEX(String.raw`v(t)=s'(t)=v_0+at`),
      TEX(String.raw`a(t)=v'(t)=a\quad\text{（常数）}`),
      P('从积分一侧看：速度是匀加速的，速度图下方是梯形，面积正好是'),
      TEX(String.raw`\int_0^t (v_0+a\tau)\,\mathrm{d}\tau=v_0t+\tfrac12 at^2=s(t)-s(0)`),
      NOTE('匀加速、匀速、简谐振动、三次函数运动都有初等闭式解 —— 匀加速只是其中最常被拿来当起点的那一个，不是什么唯一。' +
        '它的特殊性在于：**加速度是常数**，于是所有的积分都能用 n 次多项式一步写出来，所以公式最干净。')
    ],
    paramNotes: [
      'v₀ 是 t = 0 时刻的速度，a 是恒定的加速度（单位 m/s²）。',
      'a 与 v₀ 同号时速率越来越大（加速）；异号时速率越来越小（减速），但位置曲线的开口方向只由 a 决定。',
      '注意参数名用 acc，与物理量 a 区分：界面上「参数」和「加速度读数」不是同一个东西。'
    ],
    tasks: [
      '把 acc 调成负值，找到速度恰好为 0 的时刻，看看位置曲线在那里发生了什么。',
      '把 v₀ 设为 0，验证 s(t) = ½at²，并核对 t = 2 时位移是不是 4（当 a = 2）。',
      '思考：加速度为正，物体一定在加速吗？把 v₀ 调到 −5 再回答。'
    ],
    expect: {
      at: { 3: { s: 15, v: 8, a: 2 } },
      displacement: { 0: 0, 2: 8, 6: 48 },
      path: { 0: 0, 2: 8, 6: 48 },
      zeroTimes: []
    }
  },

  /* ------------------------------------------------------------ 3 */
  {
    id: 'braking',
    name: '制动至停止（分段模型）',
    tag: 'v 分段 · t* 处 a 不存在',
    kind: 'B',
    analytic: true,
    domain: [0, 10],
    s0: 0,
    v0: 8,
    paramSchema: [
      { key: 'v0', label: '初速度 v₀', min: 2, max: 20, step: 1, value: 8, unit: 'm/s' },
      { key: 'decel', label: '制动减速度大小 b', min: 0.5, max: 8, step: 0.5, value: 2, unit: 'm/s²' }
    ],
    stopTime: (p) => p.v0 / p.decel,
    s: (t, p) => {
      const tStop = p.v0 / p.decel
      return t <= tStop ? p.v0 * t - 0.5 * p.decel * t * t : (p.v0 * p.v0) / (2 * p.decel)
    },
    v: (t, p) => Math.max(p.v0 - p.decel * t, 0),
    a: (t, p) => {
      const tStop = p.v0 / p.decel
      if (t < tStop) return -p.decel
      if (t > tStop) return 0
      return NaN // t = t* 处速度表达式换段，加速度不存在
    },
    // 加速度在 t* 处不存在，但它有左、右两个单侧极限：
    // 积分要用的是「单侧延拓」，而不是「把这一点改成 0」。
    // 注意这两个函数**只用在积分内部**，stateAt(t*) 依然如实报告「不存在」。
    aLeft: (t, p) => {
      const tStop = p.v0 / p.decel
      return t <= tStop ? -p.decel : 0
    },
    aRight: (t, p) => {
      const tStop = p.v0 / p.decel
      return t < tStop ? -p.decel : 0
    },
    source: (t, p) => Math.max(p.v0 - p.decel * t, 0),
    breaksOf: (p) => [
      {
        t: p.v0 / p.decel,
        kind: 'corner',
        // 位置在这里**可导**：左导数与右导数都等于 0（速度连续且为 0）。
        // 不可导的是速度 —— 它的左导数是 −b，右导数是 0。
        positionDifferentiable: true,
        velocityDifferentiable: false,
        note:
          '制动结束的瞬间：速度连续但换段。位置在这里可导，s′(t*) = 0；' +
          '速度不可导（左导数 −b、右导数 0），所以加速度不存在 —— 但加速度仍然可积。'
      }
    ],
    background:
      '一辆车以 8 m/s 行驶，司机踩下刹车，减速度大小恒为 2 m/s²。4 秒后车停下，此后保持静止。这是一个分段模型：停下前后是两条不同的公式。',
    assumptions: [
      ...IDEAL_ASSUMPTIONS,
      '制动力恒定，因此减速度大小恒定，直到速度降为 0 为止。',
      '车停下后不再移动（不溜车、不倒退），所以 t ≥ t* 时速度恒为 0。'
    ],
    derivation: [
      P('模型 B：先给定速度 v(t) = max(v₀ − bt, 0)，位置由积分得到。令 t* = v₀ / b 为停止时刻。'),
      P('第一阶段 0 ≤ t ≤ t*：'),
      TEX(String.raw`s(t)=\int_0^t (v_0-b\tau)\,\mathrm{d}\tau=v_0t-\tfrac12 bt^2`),
      P('第二阶段 t ≥ t*：速度已经是 0，位置不再变化，停在'),
      TEX(String.raw`s(t^*)=v_0t^*-\tfrac12 b(t^*)^2=\frac{v_0^2}{2b}`),
      P('加速度在 t < t* 时是 −b，在 t > t* 时是 0，而在 t = t* 处不存在：'),
      TEX(String.raw`a(t^*)\ \text{不存在：}\quad \lim_{t\to t^{*-}}a=-b,\qquad \lim_{t\to t^{*+}}a=0`),
      P('但要分清「不存在」和「不可积」：加速度在 t* 处没有值，它在这一点上只是**一个点**，' +
        '积分时它贡献的测度为零，所以速度增量照样算得出来：'),
      TEX(
        String.raw`\int_0^{t^*} a\,\mathrm{d}t=\int_0^{t^*}(-b)\,\mathrm{d}t=-bt^*=-v_0,\qquad \int_0^{6}a\,\mathrm{d}t=-8`,
        't = t* 处 a 不存在，但 ∫a dt 仍然存在'
      ),
      P('同时也要分清「位置可导」和「速度可导」：位置 s 在 t* 处左导数、右导数都是 0，' +
        '所以 s 在这里**可导**，且 s′(t*) = 0；不可导的是速度 v。'),
      NOTE('这就是为什么本实验在 t = t* 处不给加速度值、也不画一条「连续」的加速度曲线 —— 那会掩盖一个真实的不可导点。' +
        '但闭环验证里 ∫a dt 那一行依然会给出 −8，因为「该点没有定义」不等于「积分不存在」。')
    ],
    paramNotes: [
      'v₀ 是刹车瞬间的速度，b 是减速度的大小（正值）。',
      '停止时刻 t* = v₀ / b，停止位置 s* = v₀² / (2b)：这两个量都由参数决定。',
      '调大 b，刹车距离变短但减速度更大；调大 v₀，刹车距离按平方增长 —— 这就是「速度翻倍、刹车距离四倍」。'
    ],
    tasks: [
      '把 v₀ 从 8 改成 16，观察刹车距离是不是变成 4 倍，并用 s* = v₀²/(2b) 核对。',
      '把时间游标停在 t = t* 上，确认界面显示「加速度不存在」而不是某个数字。',
      '思考：t = t* 之后速度恒为 0，此时加速度是 0 还是「不存在」？两者分别对应什么物理情形？'
    ],
    expect: {
      at: { 2: { s: 12, v: 4, a: -2 }, 6: { s: 16, v: 0, a: 0 } },
      displacement: { 0: 0, 4: 16, 10: 16 },
      path: { 0: 0, 4: 16, 10: 16 },
      stopTime: 4,
      stopPosition: 16,
      // 速度在 t = 4 之后恒为 0：这是「持续静止的区间」，不是一个孤立零点
      zeroTimes: [],
      restIntervals: [[4, 10]]
    }
  },

  /* ------------------------------------------------------------ 4 */
  {
    id: 'reverse',
    name: '恒定负加速度与反向',
    tag: '折返 · 路程 32',
    kind: 'A',
    analytic: true,
    domain: [0, 10],
    s0: 0,
    v0: 8,
    paramSchema: [
      { key: 'v0', label: '初速度 v₀', min: 2, max: 12, step: 1, value: 8, unit: 'm/s' },
      { key: 'acc', label: '加速度 a', min: -6, max: -0.5, step: 0.5, value: -2, unit: 'm/s²' }
    ],
    s: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    v: (t, p) => p.v0 + p.acc * t,
    a: (t, p) => p.acc,
    source: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    breaksOf: () => [],
    background:
      '一个物体以 8 m/s 向正方向抛出，同时受到一个恒定的、指向负方向的力（例如沿斜面上滑的滑块，重力沿斜面的分量恒定）。它会先减速、停下、然后反向加速回来。',
    assumptions: [
      ...IDEAL_ASSUMPTIONS,
      '作用力恒定且始终指向负方向 —— 注意这不是「阻力」：阻力会随速度反向，而这个力不随速度改变方向。',
      '模型允许物体穿过起点继续向负方向运动（没有地面、没有挡板）。'
    ],
    derivation: [
      P('模型 A：s(t) = v₀t + ½at²，其中 a = −2 m/s²，v₀ = 8 m/s。'),
      TEX(String.raw`v(t)=s'(t)=v_0+at=8-2t`),
      P('令 v(t) = 0 得折返时刻 t = 4 s，此时位置取到最大值 s(4) = 16 m。'),
      P('再令 s(t) = 0 得 t(8 − t) = 0，即 t = 8 s 时回到起点。'),
      P('累计路程要按「去程 + 回程」分段算，因为速度在 t = 4 变号：'),
      TEX(String.raw`\int_0^8|v|\,\mathrm{d}t=\int_0^4 v\,\mathrm{d}t+\int_4^8(-v)\,\mathrm{d}t=16+16=32`),
      NOTE('而位移 s(8) − s(0) = 0 —— 回到起点，位移为 0，路程却是 32 m。这是「位移」与「路程」差别最直观的例子。')
    ],
    paramNotes: [
      'v₀ 决定折返前能走多远，a 的绝对值决定减速有多快。',
      '折返时刻 t* = −v₀/a，折返位置 s* = −v₀²/(2a)。',
      '只要 a < 0 且 v₀ > 0，就一定会折返；折返后速度变负，但加速度仍然是负的 —— 此时 v 与 a 同号，物体在加速（沿负方向越来越快）。'
    ],
    tasks: [
      '在 t = 4 附近慢慢移动游标，确认速度由正变负、累计路程继续增大而位移开始减小。',
      '在 t = 6 处看加速/减速判据：v < 0 且 a < 0，同号 ⇒ 加速。这与「加速度是负的所以减速」矛盾吗？',
      '把时间游标停在 t = 8，核对位移为 0、路程为 32。',
      '思考：如果把 a 改成 −4，折返时刻和折返位置各变成多少？'
    ],
    expect: {
      at: { 4: { s: 16, v: 0, a: -2 }, 8: { s: 0, v: -8, a: -2 } },
      displacement: { 0: 0, 4: 16, 8: 0, 10: -20 },
      path: { 0: 0, 4: 16, 8: 32, 10: 52 },
      turningTime: 4,
      turningPosition: 16,
      // t = 4 是折返点（v 变号）；t = 8 只是回到原点，此刻 v = −8 ≠ 0
      zeroTimes: [4]
    }
  },

  /* ------------------------------------------------------------ 5 */
  {
    id: 'cubic',
    name: '变加速运动',
    tag: 'a 随时间线性增长',
    kind: 'A',
    analytic: true,
    domain: [0, 3],
    s0: 0,
    v0: 0,
    paramSchema: [{ key: 'k', label: '系数 k', min: 0.2, max: 3, step: 0.1, value: 1, unit: 'm/s³' }],
    s: (t, p) => p.k * t * t * t,
    v: (t, p) => 3 * p.k * t * t,
    a: (t, p) => 6 * p.k * t,
    source: (t, p) => p.k * t * t * t,
    breaksOf: () => [],
    background:
      '一辆车起步时油门越踩越深：加速度不再是常数，而是随时间线性增大。位置是三次函数，速度是抛物线，加速度是一条斜直线。',
    assumptions: IDEAL_ASSUMPTIONS,
    derivation: [
      P('模型 A：s(t) = kt³。逐次求导：'),
      TEX(String.raw`v(t)=s'(t)=3kt^2`),
      TEX(String.raw`a(t)=v'(t)=6kt`),
      P('加速度不是常数，因此匀加速公式 v² − v₀² = 2a·Δs 在这里不能直接用 —— 它要求 a 恒定。'),
      P('验证积分关系：'),
      TEX(String.raw`\int_0^t 3k\tau^2\,\mathrm{d}\tau=kt^3=s(t)-s(0)`),
      NOTE('这个例子专门用来打破「加速度 = 常数」的思维定式：a 是 t 的函数，速度图不再是一条直线，位移也不能用 ½at² 计算。')
    ],
    paramNotes: [
      'k 的量纲是 m/s³：它决定加速度增长的快慢，a(t) = 6kt。',
      'k 越大，同样的时间走得越远，且位移按 k 线性缩放、速度也按 k 线性缩放。'
    ],
    tasks: [
      '在 t = 1 和 t = 2 处分别读出速度，验证 v 的比值是不是 1 : 4。',
      '观察加速度图：它是一条过原点的直线，说明什么？',
      '思考：为什么「匀加速公式」在这里会给出错误答案？试着用它算 t = 2 的位移，再和真值比较。'
    ],
    expect: {
      at: { 1: { s: 1, v: 3, a: 6 }, 2: { s: 8, v: 12, a: 12 } },
      displacement: { 0: 0, 2: 8, 3: 27 },
      path: { 0: 0, 2: 8, 3: 27 },
      // v = 3kt² 在定义域起点 t = 0 恰好为 0（起步，不是折返）
      zeroTimes: [0]
    }
  },

  /* ------------------------------------------------------------ 6 */
  {
    id: 'sine',
    name: '正弦往复运动',
    tag: '周期运动 · 反复折返',
    kind: 'A',
    analytic: true,
    domain: [0, 12.566370614359172],
    s0: 0,
    v0: 2,
    paramSchema: [
      { key: 'A', label: '振幅 A', min: 0.5, max: 5, step: 0.5, value: 2, unit: 'm' },
      { key: 'omega', label: '角频率 ω', min: 0.3, max: 2, step: 0.1, value: 1, unit: 'rad/s' }
    ],
    s: (t, p) => p.A * Math.sin(p.omega * t),
    v: (t, p) => p.A * p.omega * Math.cos(p.omega * t),
    a: (t, p) => -p.A * p.omega * p.omega * Math.sin(p.omega * t),
    source: (t, p) => p.A * Math.sin(p.omega * t),
    breaksOf: () => [],
    background:
      '弹簧振子、单摆的小角度摆动、音叉的振动：位置在平衡位置附近来回摆动，速度和加速度都按同一频率周期性变化，但相位彼此错开。',
    assumptions: [
      ...IDEAL_ASSUMPTIONS,
      '恢复力与位移成正比（胡克定律），因此运动是严格的正弦形式 —— 这是简谐振动，不是任意周期运动。',
      '没有阻尼：振幅不会衰减。'
    ],
    derivation: [
      P('模型 A：s(t) = A sin(ωt)。逐次求导：'),
      TEX(String.raw`v(t)=s'(t)=A\omega\cos(\omega t)`),
      TEX(String.raw`a(t)=v'(t)=-A\omega^2\sin(\omega t)=-\omega^2 s(t)`),
      P('最后这个关系 a = −ω²s 就是简谐振动的定义式：加速度总是指向平衡位置，大小与位移成正比。'),
      P('速度与位移相位差 90°，所以位移最大时速度为零、位移为零时速度最大：'),
      TEX(String.raw`s=0\ \Rightarrow\ |v|=A\omega\ \text{（最大）};\qquad s=\pm A\ \Rightarrow\ v=0`),
      NOTE('每个 v = 0 的位置都是折返点，每半个周期折返一次。累计路程随时间单调增长，而位移始终在 [−A, A] 之间来回。')
    ],
    paramNotes: [
      'A 是振幅（最大位移），ω 是角频率，周期 T = 2π/ω。',
      'A 只改变摆动的幅度，不改变周期；ω 改变快慢，同时影响速度与加速度的峰值（分别按 ω 与 ω² 增长）。'
    ],
    tasks: [
      '在位移最大处停下来，读出速度（应该是 0）和加速度（应该是最大且指向平衡位置）。',
      '在平衡位置停下来，读出速度（应该是最大）和加速度（应该是 0）。',
      '让时间游标走过一个完整周期，比较位移（回到 0）与累计路程（不为 0）。',
      '思考：为什么加速度的峰值按 ω² 增长，而速度的峰值只按 ω 增长？'
    ],
    expect: {
      at: {
        0: { s: 0, v: 2, a: 0 },
        [Math.PI / 2]: { s: 2, v: 0, a: -2 }
      },
      turningTimes: [Math.PI / 2, (3 * Math.PI) / 2],
      zeroTimes: [Math.PI / 2, (3 * Math.PI) / 2, (5 * Math.PI) / 2, (7 * Math.PI) / 2]
    }
  },

  /* ------------------------------------------------------------ 7 */
  {
    id: 'rest',
    name: '静止',
    tag: 's 恒定 · v = a = 0',
    kind: 'A',
    analytic: true,
    domain: [0, 10],
    s0: 3,
    v0: 0,
    paramSchema: [{ key: 'pos', label: '位置 s₀', min: -5, max: 10, step: 0.5, value: 3, unit: 'm' }],
    s: (t, p) => p.pos,
    v: () => 0,
    a: () => 0,
    source: (t, p) => p.pos,
    breaksOf: () => [],
    background:
      '一个物体停在原处不动。这是最容易被忽略的「平凡」情形，但它恰恰是判断「静止」「折返」「匀速」时最需要先想清楚的基准。',
    assumptions: IDEAL_ASSUMPTIONS,
    derivation: [
      P('模型 A：s(t) ≡ s₀（常函数）。'),
      TEX(String.raw`v(t)=s'(t)=0,\qquad a(t)=v'(t)=0`),
      P('位移与路程都恒为 0，速度图与加速度图都与横轴重合。'),
      NOTE('注意区分两件事：这里速度恒等于 0（一段区间上都是 0，属于持续静止）；而折返点是速度只在一点为 0、前后变号。二者都满足 v = 0，物理含义完全不同。')
    ],
    paramNotes: ['s₀ 只改变位置的取值，不改变任何速度、加速度与位移的结论。'],
    tasks: [
      '把 s₀ 调到 −4，确认位置图整体平移但速度图、加速度图完全不变。',
      '思考：如果一个物体只在这一瞬间 v = 0，能说它「静止」吗？和本预设有什么区别？'
    ],
    expect: {
      at: { 5: { s: 3, v: 0, a: 0 } },
      displacement: { 0: 0, 5: 0, 10: 0 },
      path: { 0: 0, 5: 0, 10: 0 },
      zeroTimes: []
    }
  },

  /* ------------------------------------------------------------ 8 */
  {
    id: 'negative-both',
    name: '速度与加速度均为负',
    tag: '沿负方向加速',
    kind: 'A',
    analytic: true,
    domain: [0, 6],
    s0: 0,
    v0: -2,
    paramSchema: [
      { key: 'v0', label: '初速度 v₀', min: -8, max: -0.5, step: 0.5, value: -2, unit: 'm/s' },
      { key: 'acc', label: '加速度 a', min: -4, max: -0.5, step: 0.5, value: -2, unit: 'm/s²' }
    ],
    s: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    v: (t, p) => p.v0 + p.acc * t,
    a: (t, p) => p.acc,
    source: (t, p) => p.v0 * t + 0.5 * p.acc * t * t,
    breaksOf: () => [],
    background:
      '物体一开始就在向负方向运动，同时受到一个同样指向负方向的恒力：它越来越快地往负方向走。速度是负的，加速度也是负的 —— 这是「加速」，不是「减速」。',
    assumptions: IDEAL_ASSUMPTIONS,
    derivation: [
      P('模型 A：s(t) = v₀t + ½at²，其中 v₀ = −2 m/s，a = −2 m/s²。'),
      TEX(String.raw`v(t)=v_0+at=-2-2t<0`),
      TEX(String.raw`a(t)=-2<0`),
      P('v 与 a 同号（都为负），因此速率 |v| = 2 + 2t 在增大 —— 这是加速。'),
      P('位置越来越负，位移为负值，但累计路程取的是 |v| 的积分，是正数且在增长：'),
      TEX(String.raw`s(t)=-2t-t^2,\qquad \int_0^t|v|\,\mathrm{d}\tau=2t+t^2`),
      NOTE('这一组专门用来纠正「加速度为负就是减速」这个最常见的错误。判据永远是 v 与 a 是否同号，不是 a 本身的正负。')
    ],
    paramNotes: [
      'v₀ 与 acc 都为负值时，速率单调增大。',
      '如果把 acc 改成正值，物体先减速到 0、再折返 —— 那就变成另一个预设的情形了。'
    ],
    tasks: [
      '读出 t = 2 处的 v 与 a，判断是加速还是减速，并说明理由。',
      '比较位移读数与路程读数：为什么位移是负的而路程是正的？',
      '思考：如果加速度是负的、速度是正的，那是什么运动？举一个例子。'
    ],
    expect: {
      at: { 2: { s: -8, v: -6, a: -2 } },
      displacement: { 0: 0, 2: -8, 6: -48 },
      path: { 0: 0, 2: 8, 6: 48 },
      zeroTimes: []
    }
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? null
}

/** 取预设的默认参数对象 */
export function defaultParams(preset) {
  const out = {}
  for (const item of preset?.paramSchema ?? []) out[item.key] = item.value
  return out
}

/**
 * 用当前参数把预设构造成一个可求值的运动学模型。
 * 解析函数通过闭包绑定参数，因此改参数 = 换一组闭式表达式，而不是改数值。
 */
export function buildModel(preset, params = {}) {
  const p = { ...defaultParams(preset), ...params }
  const wrap = (fn) => (typeof fn === 'function' ? (t) => fn(t, p) : null)
  const s = wrap(preset.s)
  const v = wrap(preset.v)
  const a = wrap(preset.a)
  const source = wrap(preset.source) ?? s

  return createKinematics({
    kind: preset.kind,
    analytic: preset.analytic !== false,
    domain: preset.domain,
    s0: preset.s0,
    v0: preset.v0,
    s,
    v,
    a,
    // 单侧延拓只用于积分（该点无定义但有单侧极限）
    aLeft: wrap(preset.aLeft),
    aRight: wrap(preset.aRight),
    source,
    breaks: typeof preset.breaksOf === 'function' ? preset.breaksOf(p) : []
  })
}
