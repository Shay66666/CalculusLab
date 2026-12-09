/**
 * 换元积分 · 教学文本
 */

const H = (text) => ({ type: 'h', text })
const P = (text) => ({ type: 'p', text })
const LIST = (items) => ({ type: 'list', items })
const TEX = (tex, caption) => ({ type: 'tex', tex, caption })
const NOTE = (text) => ({ type: 'note', text })
const WARN = (text) => ({ type: 'warn', text })

export const theory = {
  sections: [
    {
      id: 'formula',
      title: '换元公式',
      blocks: [
        H('1.1 不定积分'),
        TEX(String.raw`\int f(x)\,dx=\int f(\varphi(t))\,\varphi'(t)\,dt,\quad x=\varphi(t)`),
        P('公式里同时出现了三样东西：'),
        LIST([
          'x 换成 φ(t)（被积函数跟着变）；',
          "dx 换成 φ′(t)dt（**微分因子**，也叫 Jacobian）；",
          '上下限跟着换（定积分时）。'
        ]),
        WARN('只做第一项、忘了第二项，是换元法最常见也最隐蔽的错误：结果看起来「有模有样」，只是数值不对。'),
        H('1.2 定积分'),
        TEX(
          String.raw`\int_a^b f(x)\,dx=\int_{\varphi^{-1}(a)}^{\varphi^{-1}(b)} f(\varphi(t))\,\varphi'(t)\,dt`,
          '上下限必须同步换，不能一边用 x 一边用 t'
        )
      ]
    },
    {
      id: 'why',
      title: '为什么是 φ′(t)',
      blocks: [
        H('2.1 一句话证明'),
        P('设 F 是 f 的原函数，则 f(φ(t))φ′(t) 的原函数是 F(φ(t))：'),
        TEX(String.raw`\frac{d}{dt}F(\varphi(t))=F'(\varphi(t))\,\varphi'(t)=f(\varphi(t))\,\varphi'(t)`),
        NOTE('所以 ∫f(φ(t))φ′(t)dt = F(φ(t)) + C —— 这正是把 t 换回 x 之后的结果。'),
        H('2.2 微分因子在图上是什么'),
        P('下图横轴是 t，曲线是 f(φ(t))·φ′(t)。φ′(t) 大的地方曲线被抬得高，小的地方面积被压得窄。'),
        P('两条竖线把 t 区间的采样点对回 x 轴：**面积不变，形状变了**。这就是换元公式的几何含义。')
      ]
    },
    {
      id: 'conditions',
      title: '等价变换的条件',
      blocks: [
        H('3.1 三条'),
        LIST([
          'φ 在该区间上**单调**（否则 x ↔ t 不是一一对应，反函数不存在）；',
          'φ′ 在该区间上**不为 0**（否则 dx = φ′dt 会把区间压成一个点）；',
          'φ 的取值落在 f 的**定义域**内（否则 f(φ(t)) 没有意义）。'
        ]),
        WARN(
          '「等价变换」是说两个积分表示同一个数；它**不**等于「随便换都行」。' +
            '区间变形、φ 不单调、跑出定义域，都会让换元失效 —— 而数值积分照样能算出一个数，只是那个数不再是原积分。'
        ),
        H('3.2 别忘了换回来'),
        P('不定积分的结果必须换回原变量：最后写成 x 的式子，C 才代表全体原函数。')
      ]
    }
  ],
  questions: [
    {
      q: '∫2x·cos(x²)dx 里，为什么 2x 是「凑好的」？',
      hint: '因为 du = 2x dx。被积函数里正好有这个因子，换元后不需要额外补常数。看面板里「漏掉 φ′」那一行：差别很大。'
    },
    {
      q: '∫x·e^(x²)dx 换元后，为什么多出一个 1/2？',
      hint: 'x dx = ½du。换元只完成 x → t 这一步，½ 是「凑微分」时补上的，不是公式自动给的。'
    },
    {
      q: '如果 φ 在区间上来回振荡（不单调），换元还成立吗？',
      hint: '不成立。x 与 t 不是一一对应，反函数取不到唯一值，上下限就换不过去。面板里的「φ 单调」那一行会标红。'
    }
  ]
}
