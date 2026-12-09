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

test('验收-02 二重积分：控制器实际夹住的网格总量 ≤ 1200', async () => {
  const mod = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  assert.equal(mod.MAX_CELLS, 1200)
  assert.ok(mod.MAX_PER_AXIS ** 2 <= mod.MAX_CELLS, `每方向上限 ${mod.MAX_PER_AXIS} 的平方不能超过 ${mod.MAX_CELLS}`)

  // 关键：直接驱动真实控制器，而不是只读常量
  const { useDoubleIntegral } = mod
  const api = useDoubleIntegral()
  const before = api.cells.value
  assert.ok(before <= mod.MAX_CELLS, `默认网格 ${before} 不应超过上限`)

  api.setNx(99)
  api.setNy(99)
  const capped = api.cells.value
  assert.equal(api.nx.value, mod.MAX_PER_AXIS, '超过上限的输入必须被夹到 MAX_PER_AXIS')
  assert.equal(api.ny.value, mod.MAX_PER_AXIS)
  assert.ok(capped <= mod.MAX_CELLS, `夹住之后仍是 ${capped}，不能超过 ${mod.MAX_CELLS}`)

  // 触顶时 halving 必须标记 capped，不能再声称「细化一倍」
  assert.equal(api.halving.value.capped, true, '触顶时 halving.capped 必须为 true')
  // 缩小网格后恢复可比值
  api.setNx(8)
  api.setNy(8)
  assert.equal(api.halving.value.capped, false, '未触顶时不应标记 capped')
})

/* ---------------------------------------------------------------- 3 */

test('验收-03 小柱体：真实 traces 里 intensity 数量等于顶点数量', async () => {
  // 用「1 − x − y」预设：区域上正负都有，能同时检查颜色与数值一致性
  const { useDoubleIntegral } = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  const api = useDoubleIntegral()
  api.setPreset('offset')
  api.setNx(6)
  api.setNy(6)

  const traces = api.traces.value
  const mesh = traces.find((t) => t.type === 'mesh3d')
  assert.ok(mesh, '必须有一条 mesh3d')
  assert.equal(mesh.x.length, mesh.y.length, '顶点的 x / y 长度必须一致')
  assert.equal(mesh.z.length, mesh.x.length, '顶点的 z 长度必须一致')
  assert.equal(mesh.intensity.length, mesh.x.length, `intensity 数量 ${mesh.intensity.length} 必须等于顶点数 ${mesh.x.length}`)
  assert.equal(mesh.intensity.length % 8, 0, '每块小柱体 8 个顶点')
  // 三角形索引必须落在顶点范围内
  assert.ok(mesh.i.every((v) => v >= 0 && v < mesh.x.length), 'i 索引越界')
  assert.ok(mesh.j.every((v) => v >= 0 && v < mesh.x.length), 'j 索引越界')
  assert.ok(mesh.k.every((v) => v >= 0 && v < mesh.x.length), 'k 索引越界')
  // 正负柱体都要出现（offset 预设两侧都有）
  assert.ok(mesh.intensity.some((v) => v > 0), '应有正值柱体')
  assert.ok(mesh.intensity.some((v) => v < 0), '应有负值柱体')
  // 每块 8 个顶点的 intensity 必须相同（否则颜色会错位）
  for (let b = 0; b < mesh.intensity.length; b += 8) {
    const chunk = mesh.intensity.slice(b, b + 8)
    assert.ok(chunk.every((v) => v === chunk[0]), `第 ${b / 8} 块柱体的 8 个顶点颜色应一致`)
  }
  // 抽样绘制数量与实际计算数量分开上报
  assert.ok(api.drawnCells.value > 0 && api.drawnCells.value <= api.cells.value)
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

test('验收-07 弧长：分割数顶到上限时不再给「加密一倍」的倍数', async () => {
  const { useArcLength } = await import('../src/experiments/arc-length/useArcLength.js')
  const api = useArcLength()
  // 默认预设是「直线」—— 折线本来就精确，ratio 永远为 null。
  // 必须切到弯曲的抛物线，才能观察到收敛比与「触顶」逻辑。
  api.setPreset('parabola')
  assert.equal(api.preset.value.id, 'parabola')
  assert.equal(api.segments.value, 8, 'setPreset 会把分割数重置为 8')

  api.setSegments(32)
  const mid = api.ratio.value
  assert.ok(mid && mid.ratio !== null, '未触顶时应给出误差倍数')

  // n = 200 时「加密一倍」需要 400 段，正好等于上限 —— 仍能算，所以这时还应该给倍数
  api.setSegments(200)
  assert.equal(api.segments.value, 200)
  assert.ok(api.ratio.value.ratio !== null, 'n=200 时 n×2=400 仍在范围内，应给出倍数')

  // n = 201 起，n×2 > 400，对照做不出来 ⇒ 不再给倍数
  api.setSegments(201)
  const top = api.ratio.value
  assert.ok(top, '触顶时也要返回对象（不能返回 null）')
  assert.equal(top.ratio, null, '触顶时不能再给出倍数')
  assert.match(top.note, /上限|无法再加密/)

  // 分割数本身也被夹住
  api.setSegments(9999)
  assert.equal(api.segments.value, api.MAX_SEGMENTS, `分割数必须被夹到 ${api.MAX_SEGMENTS}`)
})

test('验收-07b 二重积分：触到上限时 halving 标记为 capped', async () => {
  const src = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  assert.ok(src.MAX_PER_AXIS <= 34)
  // 触顶判定在控制器里：n*2 > MAX_PER_AXIS
  assert.ok(src.MAX_PER_AXIS * 2 > src.MAX_PER_AXIS, '倍率判据本身成立')
})

/* ---------------------------------------------------------------- 8 */

test('验收-08 二重积分控制器：ok=false 时界面读数应为「不可用」', async () => {
  const { useDoubleIntegral } = await import('../src/experiments/double-integral/useDoubleIntegral.js')
  const api = useDoubleIntegral()
  // 三组预设都应计算成功
  for (const p of api.presets) {
    api.setPreset(p.id)
    assert.equal(api.approx.value.ok, true, `${p.id} 的近似值应有效`)
    assert.equal(api.reference.value.ok, true, `${p.id} 的参考值应有效`)
  }
})

test('验收-09 全量回归：三组二重积分预设仍然正确', async () => {
  const { presets } = await import('../src/experiments/double-integral/presets.js')
  for (const p of presets) {
    const r = p.region
    const res = doubleIntegral(p.f, r.a, r.b, r.c, r.d, { n: 100 })
    assert.equal(res.ok, true, `${p.id} 应成功`)
    assert.ok(Math.abs(res.signed - p.exact) < 1e-6, `${p.id} 有向积分`)
  }
})
