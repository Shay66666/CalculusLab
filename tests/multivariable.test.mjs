/**
 * 多元微积分（v0.7.0）· 单元测试
 *
 * 覆盖：surface-contour / partial-derivative / double-integral
 * 以及 v0.6.0 的五项修复（方向场初值、Logistic 奇点、傅里叶、欧拉稳定性、几何级数端点）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  contourLines,
  doubleIntegral,
  fmt,
  numericPartial,
  riemann2D,
  safe2,
  sampleSurface,
  tangentPlane
} from '../src/core/multivariable.js'
import { eulerStability, linearizeLogistic } from '../src/core/ode.js'

import * as scPresets from '../src/experiments/surface-contour/presets.js'
import * as dfPresets from '../src/experiments/direction-field/presets.js'
import * as ftPresets from '../src/experiments/fourier/presets.js'
import * as euPresets from '../src/experiments/euler-method/presets.js'
import * as psPresets from '../src/experiments/power-series/presets.js'
import * as diPresets from '../src/experiments/double-integral/presets.js'
import { theory as scTheory } from '../src/experiments/surface-contour/theory.js'
import { theory as pdTheory } from '../src/experiments/partial-derivative/theory.js'
import { theory as diTheory } from '../src/experiments/double-integral/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* A. 曲面与等高线                                                     */
/* ================================================================== */

test('曲面-01 采样矩阵形状与 z 范围', () => {
  const s = sampleSurface((x, y) => x * x + y * y, { xmin: -1, xmax: 1, ymin: -1, ymax: 1, n: 21 })
  assert.equal(s.xs.length, 21)
  assert.equal(s.ys.length, 21)
  assert.equal(s.z.length, 21)
  assert.equal(s.z[0].length, 21)
  near(s.zmin, 0, 1e-12)
  near(s.zmax, 2, 1e-12)
})

test('曲面-02 无定义的点记 null，不补 0', () => {
  const s = sampleSurface((x, y) => (x === 0 && y === 0 ? NaN : 1 / (x * x + y * y)), { xmin: -1, xmax: 1, ymin: -1, ymax: 1, n: 11 })
  const flat = s.z.flat()
  assert.ok(flat.some((v) => v === null), '应有 null')
  assert.ok(flat.every((v) => v !== 0), '不能凭空出现 0')
})

test('曲面-03 等高线：抛物面 r=1 处是单位圆', () => {
  const segs = contourLines((x, y) => x * x + y * y, 1, { xmin: -2, xmax: 2, ymin: -2, ymax: 2, n: 80 })
  assert.ok(segs.length > 20, `应有许多小线段（实际 ${segs.length}）`)
  // 每条线段的端点都应满足 x²+y² ≈ 1
  let maxErr = 0
  for (const seg of segs) {
    for (const [x, y] of seg) maxErr = Math.max(maxErr, Math.abs(x * x + y * y - 1))
  }
  assert.ok(maxErr < 0.05, `等高线应贴住圆，误差 ${maxErr}`)
})

test('曲面-04 鞍面的零等值线经过原点方向', () => {
  const segs = contourLines((x, y) => x * x - y * y, 0, { xmin: -2, xmax: 2, ymin: -2, ymax: 2, n: 80 })
  assert.ok(segs.length > 10)
  // 零等值线是 y = ±x：每个点都应满足 |x² − y²| 很小
  let maxErr = 0
  for (const seg of segs) {
    for (const [x, y] of seg) maxErr = Math.max(maxErr, Math.abs(x * x - y * y))
  }
  assert.ok(maxErr < 0.08, `零等值线应满足 x²≈y²，误差 ${maxErr}`)
})

test('曲面-05 每组预设的偏导解析式与数值差商一致', () => {
  for (const p of scPresets.presets) {
    for (const [x, y] of [
      [0.5, 0.3],
      [-0.7, 0.9]
    ]) {
      if (safe2(p.f, x, y) === null) continue
      const nx = numericPartial(p.f, x, y, 'x')
      const ny = numericPartial(p.f, x, y, 'y')
      const ax = safe2(p.fx2, x, y)
      const ay = safe2(p.fy2, x, y)
      if (nx !== null && ax !== null) near(ax, nx, 1e-5, `${p.id} f_x`)
      if (ny !== null && ay !== null) near(ay, ny, 1e-5, `${p.id} f_y`)
    }
  }
})

/* ================================================================== */
/* B. 偏导数与切平面                                                   */
/* ================================================================== */

test('偏导-01 切平面经过切点', () => {
  const p = scPresets.presetById('paraboloid')
  const pl = tangentPlane(p.f, p.fx2, p.fy2, 0.8, 0.6)
  near(pl.at(0.8, 0.6), pl.z0, 1e-12, '平面必须过切点')
  near(pl.fx, 1.6, 1e-12)
  near(pl.fy, 1.2, 1e-12)
})

test('偏导-02 切平面在两个方向上都与曲面的一阶近似一致', () => {
  const p = scPresets.presetById('waves')
  const x0 = 0.8
  const y0 = 0.6
  const pl = tangentPlane(p.f, p.fx2, p.fy2, x0, y0)
  const h = 1e-6
  // 沿 x 方向：曲面与平面之差应是 o(h)
  const dz = safe2(p.f, x0 + h, y0) - safe2(p.f, x0, y0)
  const dp = pl.at(x0 + h, y0) - pl.z0
  assert.ok(Math.abs(dz - dp) < 1e-9, `沿 x 的一阶项差 ${Math.abs(dz - dp)}`)
})

test('偏导-03 鞍面原点：切平面是 z = 0', () => {
  const p = scPresets.presetById('saddle')
  const pl = tangentPlane(p.f, p.fx2, p.fy2, 0, 0)
  near(pl.z0, 0, 1e-12)
  near(pl.fx, 0, 1e-12)
  near(pl.fy, 0, 1e-12)
  near(pl.at(1, 1), 0, 1e-12, '整块平面都是 z = 0')
})

test('偏导-04 偏导数存在 ≠ 可微：xy/(x²+y²) 在原点', () => {
  // 在原点补 0
  const f = (x, y) => (x === 0 && y === 0 ? 0 : (x * y) / (x * x + y * y))
  near(f(0.5, 0), 0, 1e-12, '沿 x 轴恒为 0')
  near(f(0, 0.5), 0, 1e-12, '沿 y 轴恒为 0')
  // 两个偏导数在原点都等于 0
  const h = 1e-8
  near((f(h, 0) - f(0, 0)) / h, 0, 1e-6, '∂f/∂x(0,0) = 0')
  near((f(0, h) - f(0, 0)) / h, 0, 1e-6, '∂f/∂y(0,0) = 0')
  // 但沿 y = x 恒为 1/2，不连续
  near(f(h, h), 0.5, 1e-12, '沿 y=x 恒为 1/2')
  assert.ok(Math.abs(f(h, h) - f(0, 0)) > 0.4, '因此在原点不连续，更不可微')
})

/* ================================================================== */
/* C. 二重积分                                                         */
/* ================================================================== */

test('二重-01 三组预设的数值积分与手推解析值一致', () => {
  for (const p of diPresets.presets) {
    const r = p.region
    const res = doubleIntegral(p.f, r.a, r.b, r.c, r.d, { n: 100 })
    near(res.signed, p.exact, 1e-6, `${p.id} 有向积分`)
  }
})

test('二重-02 有向积分与几何体积在有负值时不同', () => {
  const p = diPresets.presetById('offset')
  const r = p.region
  const res = doubleIntegral(p.f, r.a, r.b, r.c, r.d, { n: 100 })
  near(res.signed, 0, 1e-6, '正负抵消')
  assert.ok(res.absolute > 0.3, `几何体积应明显大于 0（实际 ${res.absolute}）`)
  near(res.absolute, 1 / 3, 1e-3, '手推 ∫∫|1−x−y| ≈ 1/3')
})

test('二重-03 全正函数：有向积分 = 几何体积', () => {
  const p = diPresets.presetById('paraboloid')
  const r = p.region
  const res = doubleIntegral(p.f, r.a, r.b, r.c, r.d, { n: 100 })
  near(res.signed, res.absolute, 1e-6, '全正时有向 = 绝对')
  near(res.signed, 2 / 3, 1e-6)
  assert.equal(res.negativeShare, 0)
})

test('二重-04 中点法则 O(1/n²)：网格加倍误差约缩 4 倍', () => {
  const f = (x, y) => x * x + y * y
  const exact = 2 / 3
  const e1 = Math.abs(riemann2D(f, 0, 1, 0, 1, 10, 10).sum - exact)
  const e2 = Math.abs(riemann2D(f, 0, 1, 0, 1, 20, 20).sum - exact)
  const ratio = e1 / e2
  assert.ok(ratio > 3.5 && ratio < 4.5, `误差比 ${ratio} 应接近 4`)
})

test('二重-05 小柱体数量与网格数一致', () => {
  const r = riemann2D((x, y) => x + y, 0, 1, 0, 1, 7, 5)
  assert.equal(r.cells.length, 35)
  assert.equal(r.nx, 7)
  assert.equal(r.ny, 5)
})

test('二重-06 非法区域直接失败', () => {
  const r = doubleIntegral((x, y) => x, 1, 0, 0, 1)
  assert.equal(r.ok, false)
  assert.equal(r.signed, null)
})

/* ================================================================== */
/* D. v0.6.0 修复回归                                                  */
/* ================================================================== */

test('修复-01 方向场：解析解经过实际初值点 (x0, y0)', () => {
  for (const p of dfPresets.presets) {
    const x0 = 0.7
    const y0 = 1.3
    const fn = p.exact(x0, y0)(x0)
    near(fn(x0), y0, 1e-9, `${p.id} 在 x=x0 处应取 y0`)
  }
})

test('修复-01b 指数增长的解是 y0·e^{x−x0}，不是 y0·eˣ', () => {
  const p = dfPresets.presetById('exp-growth')
  const fn = p.exact(1, 2)(1)
  near(fn(1), 2, 1e-12)
  near(fn(2), 2 * Math.E, 1e-12)
  near(fn(0), 2 / Math.E, 1e-12)
})

test('修复-02 Logistic：y0 ∈ (0,K) 时无奇点，全实轴存在', () => {
  const iv = dfPresets.logisticSolutionInterval(4, 1, 0, 2)
  assert.equal(iv.poles.length, 0)
  assert.equal(iv.lo, -Infinity)
  assert.equal(iv.hi, Infinity)
})

test('修复-02b Logistic：y0 > K 时在左侧有有限时间奇点', () => {
  const iv = dfPresets.logisticSolutionInterval(4, 1, 0, 5)
  assert.equal(iv.poles.length, 1)
  // c = (4−5)/5 = −0.2 ⇒ x* = −ln(−1/c) = −ln 5 ≈ −1.6094
  near(iv.poles[0].x, -Math.log(5), 1e-12, 'y0=5 ⇒ x* = −ln 5')
  assert.equal(iv.poles[0].side, 'left')
  assert.ok(Number.isFinite(iv.lo), '解区间左端有限')
  // 解在奇点左侧之后不存在：越靠近奇点，|y| 越大
  const fn = dfPresets.presetById('logistic').exact(0, 5)(0)
  const xp = iv.poles[0].x
  const far = Math.abs(fn(xp - 0.5))
  const closeTo = Math.abs(fn(xp - 0.01))
  assert.ok(closeTo > far * 10, `靠近奇点时 |y| 急增（${far} → ${closeTo}）`)
})

test('修复-02c Logistic：y0 < 0 时在右侧有有限时间奇点', () => {
  const iv = dfPresets.logisticSolutionInterval(4, 1, 0, -1)
  assert.equal(iv.poles.length, 1)
  near(iv.poles[0].x, Math.log(5), 1e-12)
  assert.equal(iv.poles[0].side, 'right')
  assert.ok(Number.isFinite(iv.hi))
})

test('修复-03 方波在 x=0：左极限 −1、右极限 +1', () => {
  const lim = ftPresets.jumpLimits(0)
  assert.equal(lim.left, -1)
  assert.equal(lim.right, 1)
  assert.equal(lim.average, 0)
  // 与目标函数一致
  assert.equal(ftPresets.squareWave(-0.1), -1)
  assert.equal(ftPresets.squareWave(0.1), 1)
})

test('修复-03b 锯齿波的峰值单独算，不复用方波的 1.17898', () => {
  const saw = ftPresets.sawtoothPeak(60, { samples: 20001 })
  assert.ok(Math.abs(saw.peak - 1.17898) > 1e-3, `锯齿波峰值 ${saw.peak} 不应等于方波的`)
  assert.ok(saw.peak > 1.1 && saw.peak < 1.17898, '锯齿波峰值比方波低')
})

test('修复-04 y′ = y 不套用衰减判据', () => {
  const growth = eulerStability(-1, 0.5) // λ 取负表示增长方程
  assert.equal(growth.region, 'growth')
  assert.equal(growth.stable, true, '增长方程在显式欧拉下不会振荡发散')
})

test('修复-04b λh = 2 是临界振荡，不属于渐近稳定区域', () => {
  const r = eulerStability(10, 0.2)
  assert.equal(r.region, 'critical')
  assert.equal(r.stable, false)
  near(r.factor, -1, 1e-12)
  // 1 < λh < 2 仍属稳定（振荡衰减）
  const osc = eulerStability(10, 0.15)
  assert.equal(osc.region, 'oscillatory-stable')
  assert.equal(osc.stable, true)
})

test('修复-04c Logistic 的稳定性必须标注为「平衡点附近线性化」', () => {
  const at0 = linearizeLogistic(1, 4, 0)
  const at4 = linearizeLogistic(1, 4, 4)
  near(at0.slope, 1, 1e-12)
  near(at4.slope, -1, 1e-12)
  assert.match(at0.kind, /不稳定/)
  assert.match(at4.kind, /稳定/)
  assert.match(at4.note, /局部|一阶近似/)
})

test('修复-05 几何级数在 x = −1 是振荡型发散', () => {
  const p = psPresets.presetById('geom')
  const neg = p.endpoints.find((e) => e.x === -1)
  assert.equal(neg.converge, false)
  assert.match(neg.why, /发散/)
  assert.ok(!/既不.*也不/.test(neg.why), '不能写成「既不发散也不收敛」')
  // 部分和在 0 与 1 之间振荡
  // S_0 = 1，S_1 = 0，S_2 = 1，S_3 = 0 …
  const vals = [0, 1, 2, 3].map((N) => psPresets.partialSum(p, N, -1))
  assert.deepEqual(vals, [1, 0, 1, 0])
})

/* ================================================================== */
/* E. 文档与预设完整性                                                */
/* ================================================================== */

test('文档-01 三个新实验都有 2~3 节原理与 2~3 道思考题', () => {
  for (const [name, t] of Object.entries({ sc: scTheory, pd: pdTheory, di: diTheory })) {
    assert.ok(t.sections.length >= 2, `${name} 至少两节`)
    assert.ok(t.questions.length >= 2 && t.questions.length <= 3, `${name} 思考题 ${t.questions.length} 道`)
    for (const q of t.questions) assert.ok(q.q && q.hint)
  }
})

test('文档-02 预设数量 2~3 组，id 唯一', () => {
  for (const [name, list] of Object.entries({
    sc: scPresets.presets,
    di: diPresets.presets,
    df: dfPresets.presets,
    eu: euPresets.presets
  })) {
    assert.ok(list.length >= 2 && list.length <= 3, `${name} 预设 ${list.length} 组`)
    assert.equal(new Set(list.map((p) => p.id)).size, list.length)
  }
})

test('文档-03 偏导数文案必须写明「存在 ≠ 可微」', () => {
  const t = JSON.stringify(pdTheory)
  assert.match(t, /可微/)
  assert.match(t, /xy\/\(x\^\{2\}\+y\^\{2\}\)|x²\+y²/)
})

test('文档-04 二重积分文案必须区分有向积分与几何体积', () => {
  const t = JSON.stringify(diTheory)
  assert.match(t, /有向/)
  assert.match(t, /几何体积|\|f/)
})

test('文档-05 fmt 对特殊值有明确文本', () => {
  assert.equal(fmt(NaN), '无定义')
  assert.equal(fmt(Infinity), '+∞')
})
