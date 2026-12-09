/**
 * 二重积分的分割求和 · 教学预设
 *
 * 三组覆盖「正、变号、负」三种情形，直接对应「有向积分 vs 几何体积」：
 *   x² + y²        在 [0,1]² 上恒正：有向 = |有向| = ⅔（几何体积相同）
 *   x·y            有正有负：有向 = ¼，几何体积更大
 *   1 − x − y      在 [0,1]² 上大面积为负：有向 < 0，几何体积为正
 *
 * 每组都给出手推的累次积分结果，与数值结果对照。
 */

export const presets = [
  {
    id: 'paraboloid',
    name: 'z = x² + y²（恒正）',
    tex: 'z=x^{2}+y^{2}',
    f: (x, y) => x * x + y * y,
    region: { a: 0, b: 1, c: 0, d: 1 },
    exact: 2 / 3,
    iteratedTex: String.raw`\int_0^1\!\!\int_0^1(x^{2}+y^{2})\,dx\,dy=\frac{1}{3}+\frac{1}{3}=\frac{2}{3}`,
    positive: true,
    goal: '被积函数全为正：有向积分与几何体积完全相同。',
    note: '这是最省心的一组：小柱体全在 xy 平面上方，「求和」与「体积」是同一个数。'
  },
  {
    id: 'saddle',
    name: 'z = x·y（跨象限，正负抵消）',
    tex: 'z=xy',
    f: (x, y) => x * y,
    // 取 [−1,1]²：四个象限里两正两负，有向积分恰好抵消为 0
    region: { a: -1, b: 1, c: -1, d: 1 },
    exact: 0,
    iteratedTex: String.raw`\int_{-1}^{1}\!\!\int_{-1}^{1} xy\,dx\,dy=0\quad(\text{奇函数，对称抵消})`,
    positive: false,
    goal: '四个象限里两正两负，完全抵消：有向积分为 0，但几何体积远大于 0。',
    note: '这是最能说明「有向积分 ≠ 体积」的一组：拖网格数量，近似值始终在 0 附近，而柱体明明有一大堆。'
  },
  {
    id: 'offset',
    name: 'z = 1 − x − y（大面积负）',
    tex: 'z=1-x-y',
    f: (x, y) => 1 - x - y,
    region: { a: 0, b: 1, c: 0, d: 1 },
    exact: 0,
    iteratedTex: String.raw`\int_0^1\!\!\int_0^1(1-x-y)\,dx\,dy=1-\frac{1}{2}-\frac{1}{2}=0`,
    positive: false,
    goal: '正负面积相等，有向积分恰好为 0；但几何体积显然不是 0。',
    note: '这一组专门用来说明「二重积分 = 0 ≠ 体积 = 0」。看小柱体：上半部分是正，下半部分是负。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
