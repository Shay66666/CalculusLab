/**
 * 二元函数曲面与等高线 · 教学文本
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
      id: 'surface',
      title: '曲面与高度图',
      blocks: [
        H('1.1 二元函数是一张曲面'),
        P('z = f(x, y) 在三维空间里是一张曲面。把 (x, y) 看成地面上的坐标，z 就是那里的高度。'),
        H('1.2 等高线 = 高度相同的点'),
        TEX(String.raw`f(x,y)=c\quad\Longrightarrow\quad \text{平面上的曲线}`),
        LIST([
          '等高线越密，曲面越陡；',
          '等高线不相交（函数在一点只有一个值）；',
          '等高线闭合成圈 ⇒ 圈里必有极大或极小。'
        ]),
        NOTE('剖开曲面看等高线，是把三维对象压回二维去看 —— 地图上的等高线就是这么来的。')
      ]
    },
    {
      id: 'gradient',
      title: '梯度',
      blocks: [
        H('2.1 两个偏导数拼成一个向量'),
        TEX(String.raw`\nabla f=\left(\frac{\partial f}{\partial x},\ \frac{\partial f}{\partial y}\right)`),
        LIST([
          '∂f/∂x 是沿 x 方向切一刀看到的斜率；',
          '∂f/∂y 是沿 y 方向切一刀看到的斜率；',
          '两者都只描述**一个方向**上的变化。'
        ]),
        H('2.2 梯度的三条性质'),
        LIST(['方向垂直于等高线；', '指向函数值增长最快的方向；', '|∇f| = 该方向上的变化率。']),
        WARN('梯度为零不等于极值。鞍面 x² − y² 在原点梯度为零，但它既不是极大也不是极小。')
      ]
    },
    {
      id: 'critical',
      title: '临界点与鞍点',
      blocks: [
        H('3.1 三种临界点'),
        LIST(['极小：各方向都上升；', '极大：各方向都下降；', '鞍点：有升有降。']),
        H('3.2 怎么判'),
        TEX(String.raw`D=f_{xx}f_{yy}-f_{xy}^{2},\quad D>0\ \text{且}\ f_{xx}>0\Rightarrow\text{极小}`),
        P('D < 0 时是鞍点。这条二阶判别法只对光滑函数在临界点附近有效。')
      ]
    }
  ],
  questions: [
    {
      q: '把当前点移到原点，z = x² + y² 与 z = x² − y² 的梯度都是 0，它们的区别在哪？',
      hint: '看等高线：抛物面是闭合的同心圆（极值），鞍面是两条交叉的双曲线（鞍点）。'
    },
    {
      q: '等高线密的地方，梯度大还是小？',
      hint: '大。等高线间隔越小，说明同样的高度差在更短的水平距离内完成，坡度更陡。'
    },
    {
      q: '截面图里的两条曲线，为什么一条是开口向上、另一条可能向下？',
      hint: '因为它们切的方向不同。在鞍面上，沿 x 切是抛物线开口向上，沿 y 切开口向下。'
    }
  ]
}
