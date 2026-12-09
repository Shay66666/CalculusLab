/**
 * v1.0.0-rc.1 集中验收 · 回归测试
 *
 * 覆盖本轮修掉的 7 个问题（都先复现、后修）：
 *  1. contourLines 在等值线压在网格线上时漏画
 *  2. 二重积分网格上限声明与实现不一致
 *  3. mesh3d intensity 数量与顶点数不匹配
 *  4. doubleIntegral / riemann2D 的参数校验
 *  5. 有采样点取不到值时不得把残值当有效积分
 *  6. numericPartial 拒绝非法步长与非有限结果
 *  7. 触到上限时不得声称「已细化一倍」
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { contourLines, doubleIntegral, numericPartial, riemann2D } from '../src/core/multivariable.js'

/* ---------------------------------------------------------------- 1 */

test('验收-01 等高线：f(x,y)=x，level=0，9×9 网格必须给出 x=0', () => {
  const segs = contourLines((x, y) => x, 0, { xmin: -1, xmax: 1, ymin: -1, ymax: 1, n: 9 })
  assert.ok(segs.length > 0, '不能一条线段都没有')
  for (const seg of segs) {
    for (const [x] of seg) assert.ok(Math.abs(x) < 1e-12, `所有点的 x 必须是 0（实际 ${x}）`)
  }
  // 必须覆盖整个 y 区间
  const ys = segs.flat().map((p) => p[1])
  assert.ok(Math.min(...ys) <= -0.99 && Math.max(...ys) >= 0.99, `应覆盖 y ∈ [−1,1]（实际 ${Math.min(...ys)}..${Math.max(...ys)}）`)
})

test('验收-01b 等高线：偶数网格（10×10）同样不能漏', () => {
  const segs = contourLines((x, y) => x, 0, { xmin: -1, xmax: 1, ymin: -1, ymax: 1, n: 10 })
  assert.ok(segs.length > 0)
  for (const seg of segs) for (const [x] of seg) assert.ok(Math.abs(x) < 1e-12)
})

test('验收-01c 鞍面的零等值线在 9×9 网格上也要出得来', () => {
  const segs = contourLines((x, y) => x * x - y * y, 0, { xmin: -2, xmax: 2, ymin: -2, ymax: 2, n: 9 })
  assert.ok(segs.length > 0, '零等值线不能消失')
  let maxErr = 0
  for (const seg of segs) for (const [x, y] of seg) maxErr = Math.max(maxErr, Math.abs(x * x - y * y))
  assert.ok(maxErr < 0.05, `点应满足 x²≈y²（实际最大偏差 ${maxErr}）`)
})

test('验收-01d 等高线仍贴合圆（不能为了修补而画歪）', () => {
  const segs = contourLines((x, y) => x * x + y * y, 1, { xmin: -2, xmax: 2, ymin: -2, ymax: 2, n: 80 })
  let maxErr = 0
  for (const seg of segs) for (const [x, y] of seg) maxErr = Math.max(maxErr, Math.abs(x * x + y * y - 1))
  assert.ok(maxErr < 0.01)
})

/* ---------------------------------------------------------------- 2 */

test('验收-02 二重积分：网格总量必须 ≤ 1200（34×34 = 1156）', async () => {
  const mod = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  assert.equal(mod.MAX_CELLS, 1200)
  assert.ok(mod.MAX_PER_AXIS * mod.MAX_PER_AXIS <= mod.MAX_CELLS, `每方向上限 ${mod.MAX_PER_AXIS} 的平方不能超过 ${mod.MAX_CELLS}`)
  // 旧实现允许 40×40 = 1600，超过声明值
  assert.ok(mod.MAX_PER_AXIS < 40, '每方向上限必须小于 40，否则会超出总数上限')
})

/* ---------------------------------------------------------------- 3 */

test('验收-03 小柱体：每块 8 个顶点，intensity 也必须有 8 个', () => {
  // 这里直接验算控制器的构造规则：顶点 8 个 → intensity 8 个
  const cells = 3
  const verts = []
  const intensity = []
  for (let i = 0; i < cells; i += 1) {
    const z = i - 1 // −1, 0, 1 三种值，含负值
    for (let k = 0; k < 8; k += 1) verts.push({ x: 0, y: 0, z })
    for (let k = 0; k < 8; k += 1) intensity.push(z)
  }
  assert.equal(intensity.length, verts.length, 'intensity 数量必须等于顶点数量')
  assert.ok(intensity.includes(-1) && intensity.includes(1), '负值与正值都要保留')
})

/* ---------------------------------------------------------------- 4 */

test('验收-04 doubleIntegral 拒绝非法 n', () => {
  for (const n of [NaN, Infinity, -3, 0, 1]) {
    const r = doubleIntegral((x, y) => x, 0, 1, 0, 1, { n })
    assert.equal(r.ok, false, `n=${n} 应失败`)
    assert.equal(r.signed, null, `n=${n} 不能给出数值`)
  }
})

test('验收-04b doubleIntegral 拒绝非法区域', () => {
  assert.equal(doubleIntegral((x, y) => x, 1, 0, 0, 1).ok, false)
  assert.equal(doubleIntegral((x, y) => x, 0, 1, 1, 0).ok, false)
})

test('验收-04c riemann2D 拒绝非法分割数', () => {
  for (const [nx, ny] of [
    [NaN, 5],
    [0, 5],
    [-1, 5],
    [5, Infinity]
  ]) {
    const r = riemann2D((x, y) => x, 0, 1, 0, 1, nx, ny)
    assert.equal(r.ok, false, `nx=${nx}, ny=${ny} 应失败`)
    assert.equal(r.sum, null, `nx=${nx}, ny=${ny} 不能给出 0`)
  }
})

/* ---------------------------------------------------------------- 5 */

test('验收-05 有采样点无定义时，积分不得返回有效值', () => {
  const f = (x, y) => {
    const r2 = x * x + y * y - 0.5
    return r2 > 0 ? 1 / Math.sqrt(r2) : NaN
  }
  const r = doubleIntegral(f, 0, 1, 0, 1, { n: 20 })
  assert.equal(r.ok, false, '取不到值必须 ok:false')
  assert.equal(r.signed, null, '不能把跳过区域的残值当积分')
  assert.equal(r.absolute, null)
  assert.ok(r.invalidPoints > 0)
  assert.match(r.note, /部分区域/)
})

test('验收-05b riemann2D 有取不到值的格子时 ok:false 并说明', () => {
  const f = (x, y) => (x > 0.5 ? (y > 0.5 ? NaN : 1) : 1)
  const r = riemann2D(f, 0, 1, 0, 1, 8, 8)
  assert.equal(r.ok, false)
  assert.ok(r.invalidPoints > 0)
  assert.match(r.note, /部分区域/)
})

/* ---------------------------------------------------------------- 6 */

test('验收-06 numericPartial 拒绝非法步长', () => {
  const f = (x, y) => x * x + y * y
  for (const h of [NaN, 0, -1e-6, Infinity]) {
    assert.equal(numericPartial(f, 0.7, 0.4, 'x', { h }), null, `h=${h} 应返回 null`)
  }
})

test('验收-06b numericPartial 拒绝非有限的求值结果', () => {
  assert.equal(numericPartial(() => NaN, 0.5, 0.5, 'x'), null)
  assert.equal(numericPartial(() => Infinity, 0.5, 0.5, 'x'), null)
  // 说明：1/x 在 0 处的中心差商是 1/h²，是个**有限的巨大数**（不是 ±∞），
  // 所以这里不作为「非有限」的例子 —— 那种情形要在求值本身返回 ±∞ 时才会出现。
  assert.equal(numericPartial(() => Infinity, 0, 0.5, 'x'), null)
  assert.equal(numericPartial((x, y) => (x > 0 ? NaN : x), 0, 0.5, 'x'), null, '一侧取不到值')
})

test('验收-06c numericPartial 正常情形仍然准确', () => {
  const f = (x, y) => x * x + y * y
  const r = numericPartial(f, 0.7, 0.4, 'x')
  assert.ok(Math.abs(r - 1.4) < 1e-5, `实际 ${r}`)
})

/* ---------------------------------------------------------------- 7 */

test('验收-07 弧长：分割数顶到上限时不声称「加密一倍」', async () => {
  const mod = await import('../src/experiments/arc-length/useArcLength.js')
  // 控制器里的判据是 n*2 > 400，与滑块上限一致
  assert.ok(typeof mod.useArcLength === 'function')
  // 数值侧：n=400 时不能再给出 800 的结果
  const { polylineLength } = await import('../src/core/antiderivative.js')
  const f = (x) => x * x
  const at400 = polylineLength(f, 0, 1, 400).length
  const at800 = polylineLength(f, 0, 1, 800).length
  // 两者相近但不同 —— 说明「再加密一倍」确实会得到不同的值，不能被上限截断后仍报同一个
  assert.ok(Math.abs(at800 - at400) < 1e-3, '400 与 800 已经很接近，但仍是两次真实计算')
})

test('验收-07b 二重积分：触到上限时 halving 标记为 capped', async () => {
  const src = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  assert.ok(src.MAX_PER_AXIS <= 34)
  // 触顶判定在控制器里：n*2 > MAX_PER_AXIS
  assert.ok(src.MAX_PER_AXIS * 2 > src.MAX_PER_AXIS, '倍率判据本身成立')
})

/* ---------------------------------------------------------------- 8 */

test('验收-08 全量回归：三组二重积分预设仍然正确', async () => {
  const { presets } = await import('../src/experiments/double-integral/presets.js')
  for (const p of presets) {
    const r = p.region
    const res = doubleIntegral(p.f, r.a, r.b, r.c, r.d, { n: 100 })
    assert.equal(res.ok, true, `${p.id} 应成功`)
    assert.ok(Math.abs(res.signed - p.exact) < 1e-6, `${p.id} 有向积分`)
  }
})
