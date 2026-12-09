/**
 * 二重积分的分割求和 · 教学文本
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
      id: 'definition',
      title: '二重积分的定义',
      blocks: [
        H('1.1 分割 → 求和 → 取极限'),
        TEX(String.raw`\iint_D f(x,y)\,dA=\lim_{\max\Delta A_i\to0}\sum_i f(\xi_i,\eta_i)\,\Delta A_i`),
        P('把区域 D 切成很多小块，每块用中点值乘上面积，加起来再让分割无限细。'),
        LIST([
          '小块的**面积**是 ΔA，不是边长；',
          '高度取在块内某一点（常用中点）；',
          '「无限细」是取极限，不是把网格调得很小就算完。'
        ]),
        NOTE('界面上拖网格数就是在做「分割 + 求和」，近似值会随网格变细而收敛。')
      ]
    },
    {
      id: 'iterated',
      title: '累次积分',
      blocks: [
        H('2.1 矩形区域：顺序无关'),
        TEX(String.raw`\iint_{[a,b]\times[c,d]} f\,dA=\int_a^b\!\!\int_c^d f\,dy\,dx=\int_c^d\!\!\int_a^b f\,dx\,dy`),
        P('矩形区域上 Fubini 定理保证两种顺序结果相同。界面给出的解析值就是按这条算的。'),
        WARN('非矩形区域时上下限会互相依赖，顺序不能随便换 —— 本实验只做矩形区域。')
      ]
    },
    {
      id: 'signed',
      title: '有向积分 ≠ 几何体积',
      blocks: [
        H('3.1 两个不同的量'),
        TEX(String.raw`V_{\text{几何}}=\iint_D \left|f(x,y)\right|\,dA\quad\text{而}\quad I=\iint_D f(x,y)\,dA`),
        P('f 取负值时，二重积分要**减掉**那部分；几何体积则要把它**加上**。'),
        LIST([
          'z = x·y 在 [−1,1]² 上：有向积分为 0，几何体积约 1；',
          'z = 1 − x − y 在 [0,1]² 上：正负各半，有向积分 0，几何体积 ≈ 1/3。'
        ]),
        WARN('「二重积分等于 0」只说明正负抵消，不说明那里没有体积。这是最容易混的一处。')
      ]
    }
  ],
  questions: [
    {
      q: '把 z = 1 − x − y 的网格从 5 拖到 40，近似值往哪走？',
      hint: '一直往 0 靠。正负抵消得越来越准确，但几何体积始终是 1/3 左右，不会变。'
    },
    {
      q: '为什么 z = x·y 在 [−1,1]² 上的有向积分是 0，几何体积却不为 0？',
      hint: '四个象限两正两负，完全抵消；但每个柱体都有自己的体积，取绝对值后加总就不是 0。'
    },
    {
      q: '网格细化一倍，误差大约缩小几倍？',
      hint: '中点法则在光滑函数上是 O(1/n²)，n 加倍误差约缩 4 倍。看面板里的「细化一倍」那一行。'
    }
  ]
}
