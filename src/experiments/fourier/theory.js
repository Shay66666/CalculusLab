/**
 * 傅里叶级数 · 教学文本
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
      id: 'series',
      title: '方波的傅里叶级数',
      blocks: [
        H('1.1 标准形式'),
        TEX(String.raw`S_N(x)=\frac{4}{\pi}\sum_{k=0}^{N-1}\frac{\sin\left((2k+1)x\right)}{2k+1}`),
        P('周期 2π、幅值 ±1 的奇方波只含**奇次**正弦项。系数 4/(π(2k+1)) 是 b_n = (2/π)∫₀^π f(x)sin(nx)dx 算出来的。'),
        H('1.2 为什么是 4/π'),
        TEX(String.raw`b_n=\frac{2}{\pi}\int_0^{\pi}\sin(nx)\,dx=\frac{2}{\pi}\cdot\frac{1-\cos n\pi}{n}`),
        P('n 为偶数时 cos nπ = 1，b_n = 0；n 为奇数时 b_n = 4/(πn)。这就是「只有奇次谐波」的来源。'),
        NOTE('衰减速度 1/n 决定了逼近的「毛糙」程度：系数衰减越慢，跳变附近的振荡越明显。')
      ]
    },
    {
      id: 'jump',
      title: '间断点收敛到平均值',
      blocks: [
        H('2.1 Dirichlet 定理的推论'),
        TEX(String.raw`\text{在跳跃点}\ x_0:\quad S_N(x_0)\to\frac{f(x_0^-)+f(x_0^+)}{2}`),
        P('方波在 x = 0 处左极限 1、右极限 −1，所以级数在那里收敛到 0 —— 正好是两者的平均。'),
        WARN('这与「函数在该点取什么值」无关。即使把方波在 0 处定义为 5，级数仍然收敛到 0。'),
        H('2.2 图上怎么看'),
        P('把考察点拖到 x = 0：S_N(0) 显示 0，而目标函数在那里是跳跃 —— 级数取的是两侧的中间值。')
      ]
    },
    {
      id: 'gibbs',
      title: '吉布斯现象',
      blocks: [
        H('3.1 现象'),
        P('在跳变点两侧，部分和会出现一个超过 1 的尖峰。随着 N 增大，尖峰**向跳变点收拢**，但**高度不变**。'),
        TEX(String.raw`\lim_{N\to\infty}\max S_N(x)\approx 1.17898`,
          '注意：不是 1'),
        H('3.2 两种基准'),
        LIST([
          '相对平台幅值 1：超调约 17.9%；',
          '相对跳变幅度 2：超调约 8.95%（教材里常说的「约 9%」）。'
        ]),
        WARN('只说「9%」而不说基准，容易让人以为平台值会高到 1.09 —— 实际峰值是 1.179。'),
        H('3.3 为什么不会消失'),
        P('这不是「项数不够」造成的，而是 Fourier 级数在间断点附近**一致收敛**失败的表现。增加项数只会让振荡区域变窄，不会降低峰值。')
      ]
    }
  ],
  questions: [
    {
      q: '把 N 从 5 拖到 60，跳变处的尖峰高度变了吗？位置呢？',
      hint: '高度几乎不变（≈1.179），位置向跳变点靠拢、振荡区间变窄。这就是吉布斯现象。'
    },
    {
      q: '在 x = 0 处，级数的值是 0 还是 1？',
      hint: '是 0，等于左右极限的平均值 (1 + (−1))/2。Dirichlet 定理给的就是平均值。'
    },
    {
      q: '为什么方波只有奇次谐波，而锯齿波含有全部谐波？',
      hint: '方波是奇函数且半波对称（f(x+π) = −f(x)），偶次系数全为 0；锯齿波没有这条对称性。'
    }
  ]
}
