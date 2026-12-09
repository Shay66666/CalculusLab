/**
 * 偏导数与切平面 · 教学文本
 */
const H = (t) => ({ type: 'h', text: t })
const P = (t) => ({ type: 'p', text: t })
const LIST = (i) => ({ type: 'list', items: i })
const TEX = (tex, caption) => ({ type: 'tex', tex, caption })
const NOTE = (t) => ({ type: 'note', text: t })
const WARN = (t) => ({ type: 'warn', text: t })

export const theory = {
  sections: [
    {
      id: 'partial',
      title: '偏导数',
      blocks: [
        H('1.1 定义：只让一个变量动'),
        TEX(String.raw`\frac{\partial f}{\partial x}(x_0,y_0)=\lim_{h\to0}\frac{f(x_0+h,y_0)-f(x_0,y_0)}{h}`),
        P('求 ∂f/∂x 时把 y 当成常数。几何上就是「沿 x 方向切一刀，看截线的斜率」。'),
        LIST([
          '∂f/∂x 只描述 x 方向的变化；',
          '∂f/∂y 只描述 y 方向的变化；',
          '它们都**不**描述斜着走时的变化。'
        ]),
        NOTE('界面上的两条切线正是这两刀的斜率：粉色沿 x、紫色沿 y。')
      ]
    },
    {
      id: 'plane',
      title: '切平面',
      blocks: [
        H('2.1 公式'),
        TEX(String.raw`z=f(x_0,y_0)+f_x(x_0,y_0)(x-x_0)+f_y(x_0,y_0)(y-y_0)`),
        P('把两个方向的一次近似拼成一个平面。它在这两个方向上都与曲面相切。'),
        WARN(
          '切平面存在的前提是**可微**，而不只是两个偏导数存在。' +
            '本实验的三组函数都是光滑的，所以两者恰好一致 —— 但一般情形不是这样（见下一节）。'
        )
      ]
    },
    {
      id: 'differentiable',
      title: '偏导数存在 ≠ 可微',
      blocks: [
        H('3.1 反例'),
        TEX(String.raw`f(x,y)=\begin{cases}\dfrac{xy}{x^{2}+y^{2}},&(x,y)\neq(0,0)\\0,&(x,y)=(0,0)\end{cases}`),
        P('沿 x 轴（y = 0）f ≡ 0，所以在原点 ∂f/∂x = 0；沿 y 轴同理 ∂f/∂y = 0。但沿 y = x 方向 f ≡ 1/2，函数在原点根本不连续。'),
        WARN('两个偏导数都存在，函数却连连续都做不到，更谈不上可微。'),
        H('3.2 可微的正确判据'),
        TEX(String.raw`\Delta z=f_x\Delta x+f_y\Delta y+o\!\left(\sqrt{\Delta x^{2}+\Delta y^{2}}\right)`),
        P('要求的是「各个方向的误差都是高阶无穷小」，而不只是两个坐标轴方向。偏导数连续（C¹）是常用的充分条件。'),
        NOTE('所以「偏导数存在 ⇒ 可微」是错的；「偏导数连续 ⇒ 可微」才对。')
      ]
    }
  ],
  questions: [
    {
      q: '在鞍面 z = x² − y² 的原点，两个偏导数的符号是什么？',
      hint: '∂f/∂x = 2x = 0，∂f/∂y = −2y = 0，都是 0。但沿 x 是极小、沿 y 是极大 —— 梯度为 0 不等于极值。'
    },
    {
      q: '把切点拖到 (0,0)，切平面是什么？',
      hint: 'z = 0，就是 xy 平面。在抛物面上它是「底部」的水平切面；在鞍面上它是「交叉」的水平面。'
    },
    {
      q: '为什么说「偏导数存在」不足以推出「可微」？',
      hint: 'xy/(x²+y²) 在原点两个偏导数都是 0，但沿 y = x 函数值恒为 1/2，连连续都不成立。可微要求所有方向的线性近似都成立。'
    }
  ]
}
