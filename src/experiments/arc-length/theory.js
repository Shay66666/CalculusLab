/**
 * 弧长与旋转曲面面积 · 教学文本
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
      id: 'arclen',
      title: '弧长',
      blocks: [
        H('1.1 从折线到弧长'),
        P('把曲线分成 n 段，每段用直线代替，长度是 √(Δx² + Δy²)。取极限就得到弧长：'),
        TEX(String.raw`L=\lim\sum\sqrt{\Delta x^{2}+\Delta y^{2}}=\int_a^b\sqrt{1+\left(y'\right)^{2}}\,dx`),
        H('1.2 收敛速度'),
        LIST([
          '折线误差是 O(1/n²)：n 加倍，误差约缩小 4 倍；',
          '曲率越大收敛越慢；',
          '直线情形误差恒为 0 —— 折线本来就是精确的。'
        ]),
        NOTE('把分割数从 8 拖到 16，看面板里「缩小几倍」那一行：光滑曲线上大约是 4。')
      ]
    },
    {
      id: 'area',
      title: '旋转曲面面积',
      blocks: [
        H('2.1 微元：一条斜着的小圆带'),
        P('曲线上一小段 ds 绕轴旋转，扫出一圈「斜的圆台」。圆台侧面积是 2π·半径·母线长：'),
        TEX(String.raw`dS=2\pi\left|y\right|\,ds=2\pi\left|y\right|\sqrt{1+y'^{2}}\,dx`),
        TEX(String.raw`S=2\pi\int_a^b\left|y\right|\sqrt{1+y'^{2}}\,dx`),
        WARN(
          '半径是 |y| 的**一次方**。写成 y² 是把「体积」和「面积」搞混了：' +
            '体积里出现 r²，是因为截面是圆（面积 πr²）；面积里出现 r，是因为侧面积 2πr·h。'
        ),
        H('2.2 经典校验'),
        P('单位圆 x² + y² = 1 的第一象限弧绕 x 轴旋转得到半球面，面积 2πR² = 2π。预设「圆弧」做的就是这个。')
      ]
    },
    {
      id: 'limits',
      title: '边界与适用条件',
      blocks: [
        H('3.1 端点处的竖直切线'),
        P('√x 在 0 处导数为 ∞，被积函数 √(1+1/(4x)) 在 0 附近无界 —— 但积分仍然收敛。'),
        WARN(
          '计算时不能直接在 0 处采样，否则会误判「取不到值」。本实验从 1e-6 开始，并在面板里注明这个处理。'
        ),
        H('3.2 不是所有曲线都有有限弧长'),
        P('处处不可导的曲线（例如某些分形边界）弧长可能无穷；本实验只处理分段光滑的曲线。')
      ]
    }
  ],
  questions: [
    {
      q: '直线预设里，把分割数从 1 拖到 200，折线长度变了吗？',
      hint: '没变。直线上的折线就是曲线本身，误差恒为 0 —— 面板里「缩小几倍」会显示「折线已经精确」。'
    },
    {
      q: '圆弧预设里，弧长积分给出约 1.5708，手推是 π/2。曲面面积为什么是 2π？',
      hint: '因为 ds = dx/√(1−x²)，而 y = √(1−x²)，两者相乘正好是 1，积分变成 2π∫₀¹dx = 2π。'
    },
    {
      q: '为什么曲面面积公式里是 |y| 而不是 y²？',
      hint: '圆台的侧面积是 2πr·l，只有一个半径因子。y² 出现在体积公式里（截面面积 πr²）。'
    }
  ]
}
