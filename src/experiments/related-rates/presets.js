/**
 * ============================================================
 * 相关变化率 · 四个教学案例的预设与教学内容
 * ------------------------------------------------------------
 * 每个案例给足十段：
 *   1 实际问题 → 2 模型假设 → 3 变量与单位 → 4 几何或物理约束
 *   → 5 对时间求导的详细过程 → 6 动态仿真 → 7 实时参数控制
 *   → 8 图像联动 → 9 解析与数值差分对照 → 10 探究任务与模型评价
 *
 * 约定：
 *  - 时间一律记作 t，长度的单位一律 cm（影子用 m），时间用 s；
 *  - 每个案例都有 `paramSchema`，界面据此生成滑块；
 *  - `expect` 里的数会被测试直接断言，写进文案就要能被验证。
 * ============================================================
 */

const PARA = (text) => ({ type: 'p', text })
const TEX = (tex, caption = '') => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const H = (text) => ({ type: 'h', text })
const LIST = (items) => ({ type: 'list', items })

/* ================================================================== */
/* 案例 1：圆柱水箱                                                    */
/* ================================================================== */

export const cylinderCase = {
  id: 'cylinder',
  name: '圆柱水箱注水',
  short: '圆柱水箱',
  tag: '等截面 · dh/dt 是常数',
  symbol: 'h',
  symbolLabel: '水位 h',
  units: { length: 'cm', volume: 'cm³', time: 's', area: 'cm²' },
  primaryRate: 'dhdt',
  primaryRateLabel: 'dh/dt',
  primaryRateUnit: 'cm/s',

  paramSchema: [
    { key: 'R', label: '水箱半径 R', min: 0.5, max: 6, step: 0.5, value: 2, unit: 'cm' },
    { key: 'H', label: '水箱高度 H', min: 4, max: 30, step: 1, value: 12, unit: 'cm' },
    { key: 'h0', label: '初始水位 h₀', min: 0, max: 20, step: 0.5, value: 0, unit: 'cm' },
    // step 取 0.5 而不是 1：默认值 4π ≈ 12.566 需要能被精确取到，
    // 否则界面上显示的值和公式里的 Q 不是同一个数（会导致 dh/dt ≠ 1）。
    { key: 'Q', label: '注水流量 Q', min: -20, max: 40, step: 0.5, value: 4 * Math.PI, unit: 'cm³/s' }
  ],

  goal: '圆柱是等截面的：水位每上升 1 cm，永远需要同样多的水。所以 dh/dt 与水位无关。',

  sections: [
    {
      id: 'problem',
      index: '一',
      title: '实际问题',
      blocks: [
        PARA('一个圆柱形水箱，半径固定为 R，底部已经在 h₀ 高处有水。现在以恒定流量 Q 往里注水，问：**水位上升得有多快？**'),
        PARA('注意我们已知的是「体积的变化率」（流量 Q 就是 dV/dt），要求的是「水位的变化率」dh/dt。' +
          '中间的桥梁是几何关系 V 与 h 的那个公式。'),
        NOTE('这类问题在微积分里叫「相关变化率」：两个量都随时间变化，一个的变化率已知，通过它们之间的方程求另一个的变化率。')
      ]
    },
    {
      id: 'assumptions',
      index: '二',
      title: '模型假设',
      blocks: [
        LIST([
          '水箱严格是圆柱：底面是圆、侧壁垂直，半径处处相同。',
          '水不可压缩，密度恒定 → 体积可以直接相加。',
          '流量 Q 恒定，与水位无关（真实水泵在水压增大时流量会下降）。',
          '**没有溢流**：水箱注满之后本模型失效，必须单独处理（见下面的边界）。',
          '不考虑水面波动与水面张力，水位是一个干净的标量 h(t)。'
        ])
      ]
    },
    {
      id: 'variables',
      index: '三',
      title: '变量与单位',
      blocks: [
        PARA('先把每个量的单位和「谁是已知、谁是未知」写清楚，这是不搞混的前提。'),
        LIST([
          'R：水箱半径，cm，常数（不随时间变）；',
          'h(t)：水位，cm，要求的目标；',
          'V(t)：水的体积，cm³，由 h 决定；',
          'Q = dV/dt：注水流量，cm³/s，**已知常数**；',
          'dh/dt：水位变化率，cm/s，**要求的量**。'
        ]),
        TEX(
          String.raw`[h]=\mathrm{cm},\quad [V]=\mathrm{cm^{3}},\quad \left[\frac{\mathrm{d}V}{\mathrm{d}t}\right]=\frac{\mathrm{cm^{3}}}{\mathrm{s}},\quad \left[\frac{\mathrm{d}h}{\mathrm{d}t}\right]=\frac{\mathrm{cm}}{\mathrm{s}}`,
          '单位：体积变化率除以面积，正好得到长度变化率'
        ),
        PARA('单位的一致性本身就是一种检查：cm³/s 除以 cm² 得到 cm/s，量纲对得上，说明「除以面积」这个动作是对的。')
      ]
    },
    {
      id: 'constraint',
      index: '四',
      title: '几何约束',
      blocks: [
        PARA('圆柱的体积与水位之间是一个**线性**关系：'),
        TEX(String.raw`V=\pi R^{2}h`),
        PARA('这个式子对任何时刻都成立（因为 R 是常数），所以可以对两边同时求导。这就是整个方法的关键：' +
          '**先把约束写成恒等式，再对时间求导。**'),
        TEX(
          String.raw`0\le h\le H,\qquad 0\le V\le \pi R^{2}H`,
          '物理可行域：水位不能低于 0，也不能超过水箱高度'
        )
      ]
    },
    {
      id: 'derivation',
      index: '五',
      title: '对时间求导',
      blocks: [
        H('第 1 步：写出约束'),
        TEX(String.raw`V(t)=\pi R^{2}\,h(t)`),
        H('第 2 步：两边对 t 求导'),
        PARA('R 是常数，所以 πR² 也是常数，可以直接提出来。h 是 t 的函数，所以要用链式法则：'),
        TEX(String.raw`\frac{\mathrm{d}V}{\mathrm{d}t}=\pi R^{2}\cdot\frac{\mathrm{d}h}{\mathrm{d}t}`),
        H('第 3 步：代入已知的 dV/dt = Q'),
        TEX(String.raw`Q=\pi R^{2}\frac{\mathrm{d}h}{\mathrm{d}t}\quad\Longrightarrow\quad \frac{\mathrm{d}h}{\mathrm{d}t}=\frac{Q}{\pi R^{2}}`),
        H('第 4 步：读结论'),
        PARA('结果里**没有 h**。也就是说：无论水箱里现在是 1 cm 还是 10 cm 深，水位上升的速度都一样，' +
          '只取决于流量和底面积。这就是「等截面」的含义。'),
        NOTE('把这一条和圆锥案例对照看，差别会非常明显：圆锥里 dh/dt ∝ 1/h²，水位越高上升越慢。' +
          '同一个「注水」动作，容器的形状决定了变化率的样子。')
      ]
    },
    {
      id: 'simulation',
      index: '六',
      title: '动态仿真',
      blocks: [
        PARA('仿真区画的是水箱的正视图：水面高度随物理时间累加，水位标尺给出刻度，右侧读出 V、h 与 dh/dt。'),
        LIST([
          '物理时间与动画倍速分开：倍速只改变「多久走到这个时刻」，不改变任何读数；',
          '单步、拖动时间条、重置都能用；',
          '水箱注满时水面停在顶部，状态栏切换成「模型已达边界」，dh/dt 归零并说明原因；',
          'Q 允许取负值（抽水），此时水位下降，dh/dt 为负。'
        ]),
        NOTE('注满之后把 dh/dt 显示为 0 不是「计算结果」，而是模型边界的一种处理：真实的注水会全部溢出，' +
          '水位确实不再上升。界面上必须说清这一点，否则读者会以为「dh/dt 本来就会变成 0」。')
      ]
    },
    {
      id: 'controls',
      index: '七',
      title: '实时参数控制',
      blocks: [
        LIST([
          '调 R：底面积按 R² 变化，dh/dt 按 1/R² 变化。半径翻倍，水位上升速度变成四分之一。',
          '调 H：只影响「多久注满」，不影响 dh/dt。',
          '调 h₀：同样不影响 dh/dt，只改变起点。',
          '调 Q：dh/dt 与 Q 成正比。'
        ]),
        PARA('这四个参数里，只有 R 和 Q 会改变 dh/dt —— 这个结论可以直接从公式读出来，' +
          '但让学生自己拖一遍滑块再确认一次，比直接告诉他们更有价值。')
      ]
    },
    {
      id: 'charts',
      index: '八',
      title: '图像联动',
      blocks: [
        PARA('三张图共享同一条时间轴与同一个时间游标：'),
        LIST([
          'h(t)：水位随时间线性上升（因为 dh/dt 是常数）；',
          'dh/dt(t)：一条水平线 —— 这是「等截面」最直观的图像证据；',
          'dh/dt–h：把上式消去 t 得到的相图，同样是一条水平线。'
        ]),
        NOTE('如果 dh/dt(t) 不是水平线，说明要么截面在变（去看圆锥案例），要么模型里还有别的变量。' +
          '这两张图放在一起，就是在让学生「用眼睛验证公式」。')
      ]
    },
    {
      id: 'verify',
      index: '九',
      title: '解析与数值对照',
      blocks: [
        PARA('解析值来自刚推的公式 Q/(πR²)。数值值来自**完全不同的路径**：对 h(t) 这条状态曲线做中心差分，' +
          '根本不用上面的公式。'),
        TEX(
          String.raw`\left.\frac{\mathrm{d}h}{\mathrm{d}t}\right|_{t}\approx\frac{h(t+\Delta t)-h(t-\Delta t)}{2\Delta t}`,
          '数值对照：只用到状态函数 h(t) 的取值'
        ),
        PARA('两者一致，说明「手推的公式」和「实际跑出来的水位曲线」是自洽的。不一致则说明有一处算错了。'),
        NOTE('数值差分本身有误差：截断误差 O(Δt²) 与舍入误差 ε|h|/Δt 互相拉扯。' +
          '界面上给的是**误差估计**，不是严格误差界。')
      ]
    },
    {
      id: 'tasks',
      index: '十',
      title: '探究任务与模型评价',
      blocks: [
        H('探究任务'),
        LIST([
          '取 R = 2、Q = 4π，验证 dh/dt = 1 cm/s。',
          '把 R 改成 4，dh/dt 变成原来的几分之一？为什么是四分之一而不是二分之一？',
          '把 Q 调成负值，观察水位下降与 dh/dt 的符号。',
          '把 h₀ 调到接近 H，观察「注满」那一刻界面的状态变化。'
        ]),
        H('模型评价'),
        LIST([
          '这个模型最大的优点是干净：约束是线性的，求导后 dh/dt 与状态无关。它适合用来第一次讲「相关变化率」。',
          '缺点是太特殊：等截面容器在现实中很少见（多为锥形、球形）。别把「dh/dt 是常数」当成普遍规律。',
          '没有溢流项，所以注满之后必须停下。真实的溢流可以用「入流 − 溢流 = dV/dt」建模，那会得到一个非线性方程。',
          '流量恒定也是理想化：真实水泵扬程随水位升高而下降，Q 其实是 h 的函数。'
        ])
      ]
    }
  ],

  expect: {
    // R = 2, Q = 4π → dh/dt = 4π / (4π) = 1
    case1: { R: 2, H: 10, h0: 0, Q: 4 * Math.PI, dhdt: 1 },
    // R 翻倍 → dh/dt 变 1/4
    scaleWithRadius: 4
  }
}

/* ================================================================== */
/* 案例 2：倒圆锥水箱                                                  */
/* ================================================================== */

export const coneCase = {
  id: 'cone',
  name: '倒圆锥水箱注水',
  short: '圆锥水箱',
  tag: '变截面 · 空箱时无界',
  symbol: 'h',
  symbolLabel: '水位 h',
  units: { length: 'cm', volume: 'cm³', time: 's', area: 'cm²' },
  primaryRate: 'dhdt',
  primaryRateLabel: 'dh/dt',
  primaryRateUnit: 'cm/s',

  paramSchema: [
    { key: 'R', label: '顶部半径 R', min: 0.5, max: 6, step: 0.5, value: 2, unit: 'cm' },
    { key: 'H', label: '总高度 H', min: 2, max: 20, step: 1, value: 4, unit: 'cm' },
    { key: 'h0', label: '初始水位 h₀', min: 0, max: 20, step: 0.5, value: 0, unit: 'cm' },
    // step 0.1：π ≈ 3.1416 需要能被取到（否则 h=2 时 dh/dt 不等于 1）
    { key: 'Q', label: '注水流量 Q', min: 0.1, max: 20, step: 0.1, value: Math.PI, unit: 'cm³/s' }
  ],

  goal: '截面随水位变化：水位越高，水面越宽，同样多的水只能让水位升得更少。所以 dh/dt 与 h² 成反比。',

  sections: [
    {
      id: 'problem',
      index: '一',
      title: '实际问题',
      blocks: [
        PARA('一个倒置的圆锥形水箱（尖头朝下，开口朝上），顶部半径 R、总高 H。以恒定流量 Q 注水，问水位上升得多快。'),
        PARA('和圆柱案例的区别只有一处：**水面半径不是常数**，它随水位变化。' +
          '这一处差别让 dh/dt 从「常数」变成「随水位下降的函数」，也让空箱时刻出现了奇点。')
      ]
    },
    {
      id: 'assumptions',
      index: '二',
      title: '模型假设',
      blocks: [
        LIST([
          '水箱严格是圆锥（母线是直线），不是旋转抛物面或其它曲面。',
          '顶部开口，注水时水面始终是水平的圆面。',
          '流量 Q 恒定，无溢流。',
          '忽略表面张力与水面波动 —— 空箱瞬间的「水膜铺开」过程不做细究。',
          '水不可压缩。'
        ]),
        NOTE('最后一条值得强调：真实液体在极小面积上有毛细现象，h = 0 附近的真实行为并不遵循 dh/dt → ∞。' +
          '我们的模型只保证「几何上」的结论，超出部分如实标为模型局限。')
      ]
    },
    {
      id: 'variables',
      index: '三',
      title: '变量与单位',
      blocks: [
        LIST([
          'R：顶部半径，cm，常数；',
          'H：总高度，cm，常数；',
          'h(t)：水位，cm；',
          'r(t)：当前水面半径，cm —— **它随 h 变**；',
          'V(t)：体积，cm³；',
          'Q = dV/dt：流量，cm³/s，常数；',
          'dh/dt：目标量，cm/s。'
        ]),
        TEX(
          String.raw`\frac{r(t)}{h(t)}=\frac{R}{H}\quad\Longrightarrow\quad r(t)=\frac{R}{H}h(t)`,
          '相似三角形把两个变量绑成一个'
        )
      ]
    },
    {
      id: 'constraint',
      index: '四',
      title: '几何约束',
      blocks: [
        H('第 1 步：用相似三角形消去 r'),
        PARA('圆锥的母线是直线，所以任何高度处的截面半径与高度成同一比例。这就是「相似三角形」在这里的作用：' +
          '把 r 与 h 两个未知量压成一个。'),
        TEX(String.raw`\frac{r}{h}=\frac{R}{H}`),
        H('第 2 步：圆锥体积公式'),
        TEX(String.raw`V=\frac{\pi}{3}r^{2}h`),
        H('第 3 步：代入 r，得到只含 h 的表达式'),
        TEX(
          String.raw`V=\frac{\pi}{3}\left(\frac{R}{H}h\right)^{2}h=\frac{\pi R^{2}}{3H^{2}}h^{3}`,
          '体积与水位是三次方关系 —— 这是 dh/dt ∝ 1/h² 的根源'
        ),
        TEX(String.raw`0\le h\le H,\qquad 0\le V\le \frac{\pi R^{2}H}{3}`)
      ]
    },
    {
      id: 'derivation',
      index: '五',
      title: '对时间求导',
      blocks: [
        H('第 1 步：从三次关系出发'),
        TEX(String.raw`V(t)=\frac{\pi R^{2}}{3H^{2}}\,h(t)^{3}`),
        H('第 2 步：两边对 t 求导（链式法则 + 幂法则）'),
        TEX(String.raw`\frac{\mathrm{d}V}{\mathrm{d}t}=\frac{\pi R^{2}}{3H^{2}}\cdot 3h^{2}\cdot\frac{\mathrm{d}h}{\mathrm{d}t}=\frac{\pi R^{2}h^{2}}{H^{2}}\frac{\mathrm{d}h}{\mathrm{d}t}`),
        H('第 3 步：代入 dV/dt = Q'),
        TEX(
          String.raw`Q=\frac{\pi R^{2}h^{2}}{H^{2}}\frac{\mathrm{d}h}{\mathrm{d}t}\quad\Longrightarrow\quad \frac{\mathrm{d}h}{\mathrm{d}t}=\frac{QH^{2}}{\pi R^{2}h^{2}}`,
          '与题目给出的公式一致'
        ),
        H('第 4 步：读结论'),
        LIST([
          'dh/dt ∝ 1/h²：水位越高，上升越慢（水面越宽，分摊到每 cm 需要的水越多）；',
          'h → 0⁺ 时 dh/dt → +∞：底部是尖的，最初那点水铺在趋近于零的面积上。',
          'h = H 时 dh/dt 取到最小值 QH²/(πR²H²) = Q/(πR²) —— 恰好等于同半径圆柱的答案。'
        ]),
        NOTE('最后这条不是巧合：圆锥在顶部那一刻的水面就是一个半径 R 的圆。' +
          '「圆锥的上端看起来像圆柱」，这就是两条公式在 h = H 处相接的原因。')
      ]
    },
    {
      id: 'singular',
      index: '六',
      title: '空箱奇点：不允许除零，也不假装是 0',
      blocks: [
        PARA('h = 0 时公式分母为 0。这不是「程序算错了」，而是**模型本身在这一点的结论就是无界**：' +
          '体积与 h³ 成正比，所以 dh/dV ∝ h⁻²，在 h = 0 处发散。'),
        TEX(
          String.raw`\lim_{h\to 0^{+}}\frac{\mathrm{d}h}{\mathrm{d}t}=\lim_{h\to 0^{+}}\frac{QH^{2}}{\pi R^{2}h^{2}}=+\infty`,
          '单侧极限是 +∞，不是 0，也不是某个有限数'
        ),
        PARA('界面在 h = 0 处显示「变化率无界」并给出原因，**不显示 0**（那是在撒谎），' +
          '**也不显示一个巨大的有限数**（那会让人误以为是个正常读数）。'),
        H('仿真怎么绕过奇点？'),
        PARA('用**体积**而不是水位来驱动仿真：体积随时间线性增长 V(t) = V₀ + Qt（这是确定的），' +
          '再由 V = k·h³ 反解水位：'),
        TEX(
          String.raw`h(t)=\sqrt[3]{\frac{3H^{2}V(t)}{\pi R^{2}}}`,
          '从体积反解水位，全程不出现除法，t = 0 也安全'
        ),
        NOTE('这是一个通用的工程做法：**当某个量在端点奇异时，换一个在端点良态的量来驱动。**' +
          '这里体积是良态的（线性增长），水位是奇的，所以用体积驱动。')
      ]
    },
    {
      id: 'simulation',
      index: '七',
      title: '动态仿真与图像联动',
      blocks: [
        PARA('仿真区画出水箱剖面的正视图：水面是一个随高度变宽的横向线段，右侧标出当前 r 与 h，' +
          '虚线画出相似三角形的对应边。'),
        LIST([
          'h(t)：水位曲线 —— 起点斜率很陡，随后逐渐变平（∝ t^(1/3)）；',
          'dh/dt(t)：变化率曲线 —— 从上方冲下来，随时间衰减；',
          'dh/dt–h：消去 t 后的相图 —— 一条 ∝ 1/h² 的曲线，空箱附近冲向无穷。'
        ]),
        NOTE('第三张图最能说明问题：它把「时间」消掉了，直接展示 dh/dt 与 h 的函数关系。' +
          '在圆柱案例里这条线是水平的，在这里是一条陡降曲线 —— 两张图并排看，差别一目了然。')
      ]
    },
    {
      id: 'verify',
      index: '八',
      title: '解析与数值对照',
      blocks: [
        PARA('解析：QH²/(πR²h²)。数值：对状态函数 h(t) 做中心差分。'),
        PARA('两者在 h 远离 0 时吻合得很好。但**在 h → 0 附近必然不一致**：' +
          '解析值是 +∞，数值差分只能给出一个很大的有限数（大致 ∝ t^(-2/3)）。'),
        NOTE('这不是数值方法的 bug，而是「无穷大」这个概念无法用浮点数表示。' +
          '界面上会把这一处单独标注为「解析无界，数值只作参考」，而不是简单地说「两者不符」。')
      ]
    },
    {
      id: 'tasks',
      index: '九',
      title: '探究任务与模型评价',
      blocks: [
        H('探究任务'),
        LIST([
          '取 R = 2、H = 4、h = 2、Q = π，验证 dh/dt = 1 cm/s。',
          '固定 Q，观察 h 从 0.5 涨到 H 时 dh/dt 如何变化。它是在加速下降还是在减速？',
          '把 R 与 H 按同一比例放大 2 倍，dh/dt 会变成原来的多少？（提示：看公式里 R 与 H 的位置）',
          '把 h₀ 设为 0，观察 t = 0 那一刻界面显示什么。'
        ]),
        H('模型评价'),
        LIST([
          '这正是「变截面」的标准模型：dh/dt ∝ 1/（截面积）。圆柱是 Dh/dt = Q/A 的特例（A 是常数）。',
          '空箱奇点是几何理想化的产物。真实的锥形底部有圆角，面积不会真的到 0，所以 dh/dt 是有限的。',
          '没有溢流项，注满后模型失效。',
          '恒定流量同样是理想化。'
        ])
      ]
    }
  ],

  expect: {
    // R = 2, H = 4, h = 2, Q = π → dh/dt = π·16/(π·4·4) = 1
    case2: { R: 2, H: 4, h: 2, Q: Math.PI, dhdt: 1 },
    singularAtZero: true
  }
}

/* ================================================================== */
/* 案例 3：路灯下的影子                                                */
/* ================================================================== */

export const shadowCase = {
  id: 'shadow',
  name: '路灯下的影子',
  short: '路灯影子',
  tag: '相似三角形 · 两个变化率',
  symbol: 'y',
  symbolLabel: '影长 y',
  units: { length: 'm', volume: '', time: 's', area: 'm²' },
  primaryRate: 'dydt',
  primaryRateLabel: 'dy/dt',
  primaryRateUnit: 'm/s',

  paramSchema: [
    { key: 'H', label: '路灯高度 H', min: 3, max: 12, step: 0.5, value: 6, unit: 'm' },
    { key: 'h', label: '行人高度 h', min: 1, max: 2.2, step: 0.1, value: 2, unit: 'm' },
    { key: 'x0', label: '初始距离 x₀', min: 0, max: 30, step: 1, value: 0, unit: 'm' },
    { key: 'vx', label: '行走速度 dx/dt', min: 0.2, max: 4, step: 0.1, value: 1, unit: 'm/s' }
  ],

  goal: '相似三角形给出 y = hx/(H−h)：影长与距离成正比，所以 dy/dt = h/(H−h)·dx/dt 也是常数 —— 但它不等于dx/dt。',

  sections: [
    {
      id: 'problem',
      index: '一',
      title: '实际问题',
      blocks: [
        PARA('夜里，路灯高 H，一个人高 h 从灯柱脚下匀速走远。问：影子的长度变长得多快？影子**末端**走得多快？'),
        PARA('这里最容易出错的地方是：影长变化率和影子末端速度**不是一回事**。' +
          '末端的位置是 x + y，它比影长多了一个「行人自己也在走」的部分。'),
        NOTE('题目里如果只问「影子移动得多快」，必须追问一句：指的是影长，还是影子末端？这是同一场景里两个不同的量。')
      ]
    },
    {
      id: 'assumptions',
      index: '二',
      title: '模型假设',
      blocks: [
        LIST([
          '路灯是一个点光源，位于灯柱顶端；行人看作一条竖直线段。',
          '地面是水平平面，光线沿直线传播，不考虑大气折射。',
          '路灯足够高：H > h > 0，否则行人在灯下不会投出（有限的）影子。',
          '行人沿垂直于灯柱的直线匀速走远，起始距离 x₀ ≥ 0。',
          '**x ≥ 0**：行人始终在灯柱的同一侧。走到另一侧时几何关系会变（影子翻到另一边），模型不再适用。'
        ])
      ]
    },
    {
      id: 'variables',
      index: '三',
      title: '变量与单位',
      blocks: [
        LIST([
          'H：路灯高度，m，常数；',
          'h：行人高度，m，常数；',
          'x(t)：人与灯柱的水平距离，m；',
          'y(t)：影子长度，m；',
          'x + y：影子末端到灯柱的距离，m；',
          'dx/dt：行走速度，m/s，已知常数；',
          'dy/dt：影长变化率，m/s，目标之一；',
          'd(x+y)/dt：末端速度，m/s，目标之二。'
        ])
      ]
    },
    {
      id: 'constraint',
      index: '四',
      title: '几何约束',
      blocks: [
        PARA('画图：从灯顶 L 出发的光线擦过人的头顶 P，落到地面 Q。这时形成两个相似三角形：'),
        LIST([
          '大三角形：灯柱高 H，底边 x + y（从灯柱到影子末端）；',
          '小三角形：人的高度 h，底边 y（从人的脚下到影子末端）。'
        ]),
        TEX(String.raw`\frac{H}{x+y}=\frac{h}{y}`, '相似三角形：高之比 = 底边之比'),
        H('解出 y'),
        TEX(
          String.raw`Hy=h(x+y)\ \Longrightarrow\ (H-h)y=hx\ \Longrightarrow\ y=\frac{hx}{H-h}`,
          '影长是距离的线性函数'
        ),
        TEX(
          String.raw`\frac{h}{H-h}=\text{常数}=\kappa`,
          '记这个比例系数为 κ；κ 只由两个高度决定'
        )
      ]
    },
    {
      id: 'derivation',
      index: '五',
      title: '对时间求导',
      blocks: [
        H('第 1 步：对 y = κx 求导'),
        TEX(String.raw`y(t)=\kappa\,x(t)\quad\Longrightarrow\quad \frac{\mathrm{d}y}{\mathrm{d}t}=\kappa\frac{\mathrm{d}x}{\mathrm{d}t}=\frac{h}{H-h}\frac{\mathrm{d}x}{\mathrm{d}t}`),
        H('第 2 步：影子末端位置'),
        TEX(String.raw`p(t)=x(t)+y(t)=x(t)\left(1+\kappa\right)=\frac{H}{H-h}x(t)`),
        H('第 3 步：末端的运动速度'),
        TEX(
          String.raw`\frac{\mathrm{d}p}{\mathrm{d}t}=\frac{H}{H-h}\frac{\mathrm{d}x}{\mathrm{d}t}`,
          '比影长变化率更大 —— 因为末端既跟着人走，也随着影子变长'
        ),
        H('第 4 步：两者的关系'),
        TEX(
          String.raw`\frac{\mathrm{d}p}{\mathrm{d}t}-\frac{\mathrm{d}y}{\mathrm{d}t}=\frac{\mathrm{d}x}{\mathrm{d}t}`,
          '末端速度 − 影长变化率 = 行人速度（这是最容易漏掉的一条）'
        ),
        PARA('换句话说：影子末端的速度 = 行人速度 + 影长增长速度。这符合直觉 —— 末端同时受到两个因素推动。'),
        NOTE('当 H → h⁺ 时 κ → +∞：路灯只剩比人高一点，影子会拉得极长，末端速度也趋于无穷。' +
          'H = h 时影子根本不存在（光线与人的头顶平行）。')
      ]
    },
    {
      id: 'simulation',
      index: '六',
      title: '动态仿真与图像联动',
      blocks: [
        PARA('仿真区画出侧视图：灯柱、灯顶的光线、行人与影子。光线用一条从灯顶斜向地面的线表示，' +
          '影子的起点在人脚下、终点在光线落地处。'),
        LIST([
          'x(t)：行人距离随时间线性增长；',
          'y(t)：影长随时间线性增长，斜率更缓；',
          'dy/dt(t) 与 d(x+y)/dt(t)：两条水平线，且后者在**上方** —— 一眼就能看出「两个速度不一样」。'
        ]),
        NOTE('把两条水平线画在同一张图上，是这一组案例里最有说服力的画面：' +
          '它们平行，说明都是常数；它们不重合，说明不能混为一谈。')
      ]
    },
    {
      id: 'verify',
      index: '七',
      title: '解析与数值对照',
      blocks: [
        PARA('解析：dy/dt = κ·dx/dt。数值：对 y(t) 做中心差分。两条路径独立。'),
        PARA('还要额外对照「末端速度」：d(x+y)/dt 用差分算，再和解析值比。' +
          '这一项最容易在建模时漏掉行人自己那一份，对照能把它逼出来。')
      ]
    },
    {
      id: 'tasks',
      index: '八',
      title: '探究任务与模型评价',
      blocks: [
        H('探究任务'),
        LIST([
          '取 H = 6、h = 2、x₀ = 0、dx/dt = 1，验证 x = 3 时 y = 1.5、dy/dt = 0.5、末端速度 1.5。',
          '把 h 从 1 调到 2.2（接近 H = 6），观察 κ 如何变化，影长被拉长到什么程度。',
          '证明：在任何参数下，末端速度都恰好等于 dy/dt + dx/dt。',
          '思考：如果行人朝灯柱走来（dx/dt < 0），影子会怎样？'
        ]),
        H('模型评价'),
        LIST([
          '模型抓住了「相似三角形 + 比例」这个核心，结论非常干净：影长 ∝ 距离。',
          '点光源假设是理想化的：真实路灯有一定尺寸，影子的边缘是模糊的（半影）。',
          'x ≥ 0 的约束必须保留。行人越过灯柱后，影子翻到另一侧，相似三角形的朝向变了，公式要重写。',
          'h < H 也必须保留：h ≥ H 时相似三角形无解，物理上意味着「人比灯高，光打不到地面上的影子」。'
        ])
      ]
    }
  ],

  expect: {
    // H=6, h=2, x=3, dx/dt=1 → y=1.5, dy/dt=0.5, 末端速度 1.5
    case3: { H: 6, h: 2, x: 3, vx: 1, y: 1.5, dydt: 0.5, tipRate: 1.5 }
  }
}

/* ================================================================== */
/* 案例 4：溶液稀释                                                    */
/* ================================================================== */

export const dilutionCase = {
  id: 'dilution',
  name: '溶液稀释',
  short: '溶液稀释',
  tag: '商的变化率 · 质量守恒',
  symbol: 'C',
  symbolLabel: '浓度 C',
  units: { length: 'cm', volume: 'L', time: 's', area: '' },
  primaryRate: 'dCdt',
  primaryRateLabel: 'dC/dt',
  primaryRateUnit: 'g/L·s',

  paramSchema: [
    { key: 'V0', label: '初始体积 V₀', min: 2, max: 50, step: 1, value: 10, unit: 'L' },
    { key: 'M0', label: '溶质质量 M₀', min: 2, max: 100, step: 2, value: 20, unit: 'g' },
    { key: 'Q', label: '注水流量 Q', min: 0.2, max: 10, step: 0.2, value: 2, unit: 'L/s' },
    { key: 'Vmax', label: '容器容量上限', min: 20, max: 200, step: 10, value: 60, unit: 'L' }
  ],

  goal: '浓度是「质量 ÷ 体积」，分子不变、分母线性增长。商的求导给出 dC/dt = −M₀Q/V²：永远是负的，且越来越接近 0。',

  sections: [
    {
      id: 'problem',
      index: '一',
      title: '实际问题',
      blocks: [
        PARA('一个水箱里有 V₀ 升溶液，溶有 M₀ 克溶质。现在以恒定流量 Q 注入**纯水**，同时没有流出。' +
          '问：浓度下降得多快？'),
        PARA('这是一个简化的稀释模型：真实工艺里往往是「边进边出」的连续搅拌釜，' +
          '那时浓度会趋于一个非零的稳态。这里只有进没有出，浓度会一路降到 0（但不等于 0）。')
      ]
    },
    {
      id: 'assumptions',
      index: '二',
      title: '模型假设',
      blocks: [
        LIST([
          '注入的是纯水：带进来的溶质质量为零。',
          '**没有流出**：溶质不会随液体离开，所以 M(t) ≡ M₀ 恒定（质量守恒）。',
          '充分混合：任何时刻浓度在容器内处处相同。',
          '体积可以直接相加（不可压缩、无体积收缩）。',
          '容器容量有限：超过上限之后模型失效（真实会溢出）。'
        ]),
        NOTE('「没有流出」与「充分混合」是这一组案例与真实工艺差距最大的两条。' +
          '如果加上等流量流出，方程会变成 dC/dt = −QC/V，解是指数衰减 —— 那是一个微分方程问题，不在本实验范围。')
      ]
    },
    {
      id: 'variables',
      index: '三',
      title: '变量与单位',
      blocks: [
        LIST([
          'V₀：初始体积，L；',
          'M₀：溶质质量，g，**常数**；',
          'V(t) = V₀ + Qt：体积，L；',
          'C(t)：浓度，g/L；',
          'Q：注水流量，L/s；',
          'dC/dt：浓度变化率，g/(L·s)，目标量。'
        ]),
        TEX(
          String.raw`[C]=\frac{\mathrm{g}}{\mathrm{L}},\qquad \left[\frac{\mathrm{d}C}{\mathrm{d}t}\right]=\frac{\mathrm{g}}{\mathrm{L}\cdot\mathrm{s}}`,
          '浓度的单位是质量除以体积，变化率再除以时间'
        )
      ]
    },
    {
      id: 'constraint',
      index: '四',
      title: '物理约束',
      blocks: [
        TEX(String.raw`V(t)=V_0+Qt`),
        TEX(
          String.raw`M(t)=M_0\quad\text{（质量守恒）}`,
          '这是本案例的核心约束：分子不变'
        ),
        TEX(String.raw`C(t)=\frac{M_0}{V_0+Qt}`),
        PARA('质量守恒在这里不是一个抽象说法，而是一条可以直接写进方程的前提：' +
          '只加水不带走溶质，所以 M 对 t 的导数是 0。'),
        TEX(String.raw`0\le V\le V_{\max},\qquad 0<C\le C_0`)
      ]
    },
    {
      id: 'derivation',
      index: '五',
      title: '对时间求导（商的法则）',
      blocks: [
        H('第 1 步：把 C 写成商'),
        TEX(String.raw`C(t)=\frac{M(t)}{V(t)}=\frac{M_0}{V_0+Qt}`),
        H('第 2 步：商的求导法则'),
        TEX(
          String.raw`\frac{\mathrm{d}}{\mathrm{d}t}\left(\frac{u}{v}\right)=\frac{u'v-uv'}{v^{2}}`,
          'u = M₀（常数 → u′ = 0），v = V₀ + Qt（v′ = Q）'
        ),
        H('第 3 步：代入'),
        TEX(
          String.raw`\frac{\mathrm{d}C}{\mathrm{d}t}=\frac{0\cdot V-M_0\cdot Q}{V^{2}}=-\frac{M_0Q}{V^{2}}`,
          '分子那一项直接消失 —— 这正是「质量守恒」在公式里的样子'
        ),
        H('第 4 步：换成只含 t 的形式'),
        TEX(String.raw`\frac{\mathrm{d}C}{\mathrm{d}t}=-\frac{M_0Q}{(V_0+Qt)^{2}}`),
        H('第 5 步：读结论'),
        LIST([
          'dC/dt < 0 恒成立（M₀ > 0、Q > 0）：浓度只会降不会升；',
          '变化率随时间趋于 0（分母 ∝ t²），但**浓度本身不趋于 0** —— 它按 1/t 衰减；',
          'dC/dt 的绝对值与 M₀Q 成正比：溶质越多或注水越快，初期降得越猛。'
        ]),
        NOTE('「变化率趋于 0」和「浓度趋于 0」是两件事。前者说的是下降的**速度**，后者说的是一路降到底。' +
          '浓度按 1/t 衰减，永远为正，永远不到 0 —— 这跟「抽干容器把溶质全带走」完全不同。')
      ]
    },
    {
      id: 'simulation',
      index: '六',
      title: '动态仿真与图像联动',
      blocks: [
        PARA('仿真区画出溶液箱：左侧水位示意体积增长，右侧显示溶质质量（恒定）与浓度读数。'),
        LIST([
          'V(t)：线性增长；',
          'C(t)：双曲线式下降；',
          'dC/dt(t)：负值，绝对值单调减小，趋于 0；',
          'dC/dt–C：消去 t 后的相图 —— 一条直线段（因为 dC/dt = −(Q/M₀)·C²，与 C² 成正比）。'
        ]),
        NOTE('第四张图值得单独看：把 V 换成 M₀/C 代回去，dC/dt = −Q C²/M₀。' +
          '相图上它与 C² 成正比，所以不是直线而是抛物线形状。这一点可以让学生自己推一遍。')
      ]
    },
    {
      id: 'verify',
      index: '七',
      title: '解析与数值对照',
      blocks: [
        PARA('解析：−M₀Q/V²。数值：对 C(t) 做中心差分。'),
        PARA('这里有一个值得注意的细节：C 的量级随时间变小，而差分步长固定，' +
          '所以后期舍入误差的相对影响会变大。界面会显示误差估计，' +
          '并在数值明显不可靠时说明「此时差分已接近噪声」。')
      ]
    },
    {
      id: 'tasks',
      index: '八',
      title: '探究任务与模型评价',
      blocks: [
        H('探究任务'),
        LIST([
          '取 V₀ = 10、M₀ = 20、Q = 2，验证 t = 5 时 C = 1 g/L、dC/dt = −0.1。',
          '把 Q 翻倍，t = 5 时的 dC/dt 变成原来的几分之一？（提示：分母里 V 也变了）',
          '把 M₀ 翻倍，观察浓度曲线与变化率曲线分别怎么变。',
          '思考：如果把「没有流出」改成「等流量流出」，浓度会怎样变化？'
        ]),
        H('模型评价'),
        LIST([
          '这个模型把「商的求导」用得最直接：分子是常数、分母线性变化，结果形式极简。',
          '「没有流出」是它最大的简化。真实工艺里几乎总有出料，那时需要解一阶微分方程。',
          '充分混合假设在小容器里成立，在大池子里往往不成立（会出现分层）。',
          '容量上限之外模型失效，界面会明确提示。'
        ])
      ]
    }
  ],

  expect: {
    // V0=10, M0=20, Q=2, t=5 → C=20/20=1, dC/dt=-20*2/400=-0.1
    case4: { V0: 10, M0: 20, Q: 2, t: 5, C: 1, dCdt: -0.1 }
  }
}

export const cases = [cylinderCase, coneCase, shadowCase, dilutionCase]

export function caseById(id) {
  return cases.find((c) => c.id === id) ?? null
}

export function defaultParams(c) {
  const out = {}
  for (const item of c?.paramSchema ?? []) out[item.key] = item.value
  return out
}
