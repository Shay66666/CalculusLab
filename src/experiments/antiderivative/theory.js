/**
 * 原函数族与积分曲线 · 教学文本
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
      id: 'definition',
      title: '原函数与不定积分',
      blocks: [
        H('1.1 两个说法，一件事'),
        TEX(String.raw`F'(x)=f(x)\ \ (x\in I)\quad\Longleftrightarrow\quad \int f(x)\,dx=F(x)+C`),
        LIST([
          'F 叫 f 在区间 I 上的一个**原函数**；',
          'F + C 叫 f 的**不定积分**，它是一族函数，不是一个函数；',
          'C 是任意常数 —— 不同的 C 给出不同但同样合法的原函数。'
        ]),
        H('1.2 为什么要加 C'),
        P('常数的导数是 0，所以 F 加上任何常数后导数不变。反过来：'),
        TEX(String.raw`F_1'=F_2'\ \text{于区间}\ I\quad\Longrightarrow\quad F_1-F_2\equiv \text{常数}`),
        NOTE('这条逆命题依赖「在**一个区间**上」这个前提。区间一断，结论就失效 —— 见下面的 1/x。')
      ]
    },
    {
      id: 'interval',
      title: '定义区间：1/x 的两支',
      blocks: [
        H('2.1 一个函数，两个定义区间'),
        P('f(x) = 1/x 的定义域是 (−∞, 0) ∪ (0, +∞)，它是**两个互不相连的区间**。'),
        TEX(String.raw`\int \frac{dx}{x}=\ln|x|+C`),
        WARN(
          '这里的 C 在每个连通区间上可以分别取值：x < 0 上取 C₁，x > 0 上取 C₂，C₁ 与 C₂ 不必相等。' +
            '写成「一个 C」是惰性写法，严格来说只在一个连通区间上成立。'
        ),
        H('2.2 图上的样子'),
        P('把 C 与 C_b 分别拖动：两支曲线各自上下平移，互不相干。没有任何一条曲线能跨过 y 轴 —— 那里函数没有定义。')
      ]
    },
    {
      id: 'diff',
      title: '与原函数族的几何关系',
      blocks: [
        H('3.1 族 = 竖直平移'),
        P('同一族的任意两条曲线，在同一个 x 处**斜率相同、高度相差一个常数**。'),
        TEX(String.raw`(F+C)'=F'`),
        H('3.2 已知一点能定出 C'),
        P('若要求原函数经过点 (x₀, y₀)，则 C = y₀ − F(x₀)。这是「初值问题」的原型，也是下一节定积分的入口。'),
        NOTE('拖动考察点 x₀，看斜率读数怎样跟着 f(x₀) 变 —— 这就是「F′ = f」的图面含义。')
      ]
    }
  ],
  questions: [
    {
      q: '把 C 从 0 拖到 3，曲线上的点怎么动？每一点的切线斜率变了吗？',
      hint: '整体上移 3 个单位；斜率不变，因为 (F+3)′ = F′。读数里的「数值差商」始终等于 f(x₀)。'
    },
    {
      q: '1/x 预设里，为什么两支曲线可以有不同的常数？',
      hint: '因为 f 的定义域断成了两段。原函数族在每一段上各自独立，C 只保证「同一段内两条曲线相差常数」。'
    },
    {
      q: '如果两个函数 F₁、F₂ 满足 F₁′ = F₂′ 于 (−3, −1) ∪ (1, 3)，能推出 F₁ − F₂ 是常数吗？',
      hint: '不能，只能在各段上分别是常数。两支之间没有连接，差值在左右两侧可以不同 —— 1/x 就是标准例子。'
    }
  ]
}
