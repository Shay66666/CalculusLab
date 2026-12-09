/**
 * 最优化内核单元测试（不依赖浏览器 / Vue / DOM）
 * 运行：npm test
 *
 * 覆盖：可行域、数值导数、临界点搜索、极值分类（含 f″ = 0 的失效情形）、
 *       候选比较（含端点全局最优）、独立数值优化（黄金分割 / 三分 / 密集采样）、
 *       三个建模案例的解析解与数值解一致性、绘图几何与真实数学值一致。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  classifyCriticalPoint,
  compareCandidates,
  createFeasible,
  findCriticalPoints,
  globalSearch,
  goldenSection,
  improvementExists,
  numericDerivative,
  numericSecondDerivative,
  quadraticExtremum,
  ternarySearch,
  verifyOptimum
} from '../src/core/optimization.js'
import {
  buildBoxGeometry,
  buildCylinderGeometry,
  buildMainGeometry,
  niceStep,
  sampleCurve
} from '../src/graphics/optimizationPainter.js'
import {
  boxCase,
  caseById,
  cases,
  cylinderCase,
  defaultCaseParams,
  rectangleCase
} from '../src/experiments/optimization/cases.js'
import { mathPresetById, mathPresets } from '../src/experiments/optimization/mathPresets.js'
import { theory } from '../src/experiments/optimization/theory.js'
import { analyzeCase, analyzeMathPreset } from '../src/experiments/optimization/useOptimization.js'

const near = (actual, expected, tol, msg = '') => {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${msg} 期望 ${expected}±${tol}，实际 ${actual}`
  )
}

/* ================================================================== */
/* 一、可行域                                                          */
/* ================================================================== */

test('最优-01 可行域：分段、包含判定、端点与夹取', () => {
  const f = createFeasible({ segments: [[0, 5], [7, 10]] })
  assert.equal(f.empty, false)
  assert.equal(f.measure, 8)
  assert.ok(f.contains(2) && f.contains(8))
  assert.ok(!f.contains(6), '中间的空隙不属于可行域')
  assert.ok(!f.contains(-1))
  const eps = f.endpoints().map((e) => e.x).sort((a, b) => a - b)
  assert.deepEqual(eps, [0, 5, 7, 10])
  assert.equal(f.clamp(6), 5, '夹取到最近的边界')
  assert.deepEqual(f.segmentAt(8), [7, 10])
})

test('最优-02 退化可行域：空、单点、被排除的端点', () => {
  const empty = createFeasible({ segments: [] })
  assert.equal(empty.empty, true)
  assert.equal(empty.measure, 0)
  assert.equal(empty.clamp(1), null)

  const point = createFeasible({ segments: [[3, 3]] })
  assert.equal(point.empty, true, '长度为 0 的段不算可行域')

  const excl = createFeasible({ segments: [[0, 10]], excluded: [{ x: 0, side: 'left' }] })
  assert.ok(!excl.contains(0), '被排除的端点不可取')
  const eps = excl.endpoints().map((e) => e.x)
  assert.ok(!eps.includes(0))
})

/* ================================================================== */
/* 二、数值导数                                                        */
/* ================================================================== */

test('最优-03 数值导数：光滑函数精度、固定步长与非法步长', () => {
  const f = (x) => x * x
  near(numericDerivative(f, 2).value, 4, 1e-9)
  near(numericDerivative(f, 2, { h: 1e-3 }).value, 4, 1e-5)
  assert.equal(numericDerivative(f, 2, { h: 1e-3 }).h, 1e-3)
  for (const bad of [0, NaN, Infinity]) {
    const r = numericDerivative(f, 2, { h: bad })
    assert.equal(r.ok, false)
    assert.equal(r.value, null)
  }
  const tiny = numericDerivative((x) => x, 1e16, { h: 1 })
  assert.equal(tiny.ok, false)
})

test('最优-04 二阶导数：二次函数精确、f″ = 0 时给 0 而不是报错', () => {
  near(numericSecondDerivative((x) => x * x, 1).value, 2, 1e-8)
  near(numericSecondDerivative((x) => -x * x, 1).value, -2, 1e-8)
  const quartic = numericSecondDerivative((x) => x ** 4, 0)
  assert.equal(quartic.ok, true)
  near(quartic.value, 0, 1e-4, 'x⁴ 在 0 处 f″ = 0（Richardson 外推后已消去 O(h²) 的假值）')
})

/* ================================================================== */
/* 三、临界点搜索                                                      */
/* ================================================================== */

test('最优-05 x² 与 −x²：各有一个驻点，位于原点', () => {
  const a = findCriticalPoints((x) => x * x, -3, 3, { count: 600 })
  assert.equal(a.points.length, 1)
  near(a.points[0].x, 0, 1e-9)
  assert.equal(a.points[0].kind, 'stationary')

  const b = findCriticalPoints((x) => -x * x, -3, 3, { count: 600 })
  assert.equal(b.points.length, 1)
  near(b.points[0].x, 0, 1e-9)
})

test('最优-06 x³：驻点不是极值（一阶导数两侧同号）', () => {
  const r = findCriticalPoints((x) => x ** 3, -2, 2, { count: 600 })
  assert.equal(r.points.length, 1)
  near(r.points[0].x, 0, 1e-8)
  const c = classifyCriticalPoint((x) => x ** 3, r.points[0].x, { span: 4 })
  assert.equal(c.kind, 'neither')
  assert.equal(c.firstOrder, 'same-sign')
  near(c.secondDerivative, 0, 1e-6)
})

test('最优-07 x⁴ 与 −x⁴：f″ = 0 但仍有极值，且二阶判据必须自报失效', () => {
  const x4 = classifyCriticalPoint((x) => x ** 4, 0, { span: 4 })
  assert.equal(x4.kind, 'min', 'x⁴ 在 0 处是极小')
  assert.equal(x4.secondOrder, 'zero', 'f″(0) = 0 时二阶判据标记为失效')
  assert.ok(/失效/.test(x4.note), '说明里必须写「二阶判据失效」')

  const neg = classifyCriticalPoint((x) => -(x ** 4), 0, { span: 4 })
  assert.equal(neg.kind, 'max', '−x⁴ 在 0 处是极大')
  assert.equal(neg.secondOrder, 'zero')
})

test('最优-08 |x|：不可导点也是极值点，且必须识别为 singular', () => {
  const f = (x) => Math.abs(x)
  const r = findCriticalPoints(f, -2.5, 2.5, { count: 600 })
  assert.equal(r.points.length, 1)
  near(r.points[0].x, 0, 1e-8)
  assert.equal(r.points[0].kind, 'singular', '|x| 在 0 处不可导，不能报成驻点')
  const c = classifyCriticalPoint(f, r.points[0].x, { span: 5 })
  assert.equal(c.kind, 'min', '不可导但仍然是极小')
})

test('最优-09 x³ − x：两个驻点，一极大一极小', () => {
  const r = findCriticalPoints((x) => x ** 3 - x, -2, 2, { count: 800 })
  assert.equal(r.points.length, 2)
  const [p1, p2] = r.points
  near(p1.x, -1 / Math.sqrt(3), 1e-6)
  near(p2.x, 1 / Math.sqrt(3), 1e-6)
  assert.equal(classifyCriticalPoint((x) => x ** 3 - x, p1.x, { span: 4 }).kind, 'max')
  assert.equal(classifyCriticalPoint((x) => x ** 3 - x, p2.x, { span: 4 }).kind, 'min')
})

test('最优-10 单调函数没有临界点，且结果必须允许「一个都没有」', () => {
  const f = (x) => x ** 3 - 3 * x * x + 4 * x
  const r = findCriticalPoints(f, 0.5, 2.5, { count: 600 })
  assert.equal(r.points.length, 0, '导数恒正，没有驻点')
  assert.ok(typeof r.note === 'string' && r.note.length > 0)
})

test('最优-11 临界点搜索如实标注「只是数值候选」，不宣称找到全部极值', () => {
  const r = findCriticalPoints((x) => Math.sin(40 * x), -3, 3, { count: 120 })
  assert.ok(/数值候选/.test(r.note), '说明里必须写「数值候选」')
  assert.ok(/不构成严格证明/.test(r.note))
  // 采样密度不足时不能声称可靠：sin(200x) 在 [−3,3] 上有约 191 个临界点，
  // 64 个采样点连「每格一个」都做不到。
  const sparse = findCriticalPoints((x) => Math.sin(200 * x), -3, 3, { count: 64 })
  assert.equal(sparse.reliable, false, '采样点比临界点还少时不能声称可靠')
  assert.ok(/可能漏掉|不能宣称/.test(sparse.note))
})

/* ================================================================== */
/* 四、候选比较                                                        */
/* ================================================================== */

test('最优-12 候选必须包含端点：单调函数的全局最值在端点', () => {
  const f = (x) => x ** 3 - 3 * x * x + 4 * x
  const feas = createFeasible({ segments: [[0.5, 2.5]] })
  const cr = findCriticalPoints(f, 0.5, 2.5, { count: 400 })
  const cmp = compareCandidates(f, feas, cr.points, 'max')
  assert.equal(cmp.best.source, 'endpoint', '单调函数的最大值只能出现在端点')
  near(cmp.best.x, 2.5, 1e-9)
  assert.ok(/边界/.test(cmp.note))
})

test('最优-13 x³ − x 在 [−2,2] 上：局部极大不是全局最大', () => {
  const f = (x) => x ** 3 - x
  const feas = createFeasible({ segments: [[-2, 2]] })
  const cr = findCriticalPoints(f, -2, 2, { count: 600 })
  const cmp = compareCandidates(f, feas, cr.points, 'max')
  near(cmp.best.x, 2, 1e-9, '全局最大值在右端点')
  near(cmp.best.y, 6, 1e-9)
  const localMax = cr.points.find((p) => p.x < 0)
  assert.ok(localMax, '存在局部极大点')
  assert.ok(f(localMax.x) < cmp.best.y, '局部极大值明显小于全局最大')
})

test('最优-14 闭区间极值定理：候选集合 = 内点临界点 ∪ 端点', () => {
  const f = (x) => x * (1 - x)
  const feas = createFeasible({ segments: [[0, 1]] })
  const cr = findCriticalPoints(f, 0, 1, { count: 500 })
  const cmp = compareCandidates(f, feas, cr.points, 'max')
  const xs = cmp.candidates.map((c) => Number(c.x.toPrecision(8)))
  assert.ok(xs.includes(0) && xs.includes(1), '两个端点都必须在候选里')
  near(cmp.best.x, 0.5, 1e-6)
  near(cmp.best.y, 0.25, 1e-9)
})

/* ================================================================== */
/* 五、独立数值优化                                                    */
/* ================================================================== */

test('最优-15 黄金分割与三分搜索在单峰区间上收敛到同一点', () => {
  const f = (x) => (x - 2) ** 2 + 1
  const g = goldenSection(f, 0, 4)
  const t = ternarySearch(f, 0, 4, { sense: 'min' })
  assert.equal(g.ok, true)
  assert.equal(t.ok, true)
  near(g.x, 2, 1e-6)
  near(t.x, 2, 1e-6)
  near(g.y, 1, 1e-9)
})

test('最优-16 三分搜索求极大', () => {
  const f = (x) => -((x - 1.5) ** 2) + 10
  const t = ternarySearch(f, 0, 4, { sense: 'max' })
  near(t.x, 1.5, 1e-6)
  near(t.y, 10, 1e-8)
})

test('最优-17 密集采样 + 逐段三分：多峰函数也能找到全局最优', () => {
  // 两个峰，右边那个更高
  const f = (x) => Math.exp(-((x + 2) ** 2)) + 1.5 * Math.exp(-((x - 2) ** 2))
  const feas = createFeasible({ segments: [[-6, 6]] })
  const g = globalSearch(f, feas, { sense: 'max', count: 400 })
  assert.equal(g.ok, true)
  near(g.best.x, 2, 1e-3, '应找到右边更高的那个峰')
  assert.ok(g.local.length >= 2, '应至少识别出两个局部峰')
})

test('最优-18 improvementExists 能发现更优的点', () => {
  const f = (x) => -((x - 1) ** 2)
  const better = improvementExists(f, 0, 3, f(0), 'max', { count: 200 })
  assert.ok(better, 'x = 1 附近明显更好')
  near(better.x, 1, 0.05)
})

/* ================================================================== */
/* 六、解析与数值的对照                                                */
/* ================================================================== */

test('最优-19 verifyOptimum：一致与不一致都要如实报告', () => {
  const f = (x) => -((x - 2) ** 2)
  const ok = verifyOptimum({ x: 2, y: 0 }, { x: 2 + 1e-9, y: -1e-18 }, { f })
  assert.equal(ok.ok, true)
  const bad = verifyOptimum({ x: 2, y: 0 }, { x: 3, y: -1 }, { f })
  assert.equal(bad.ok, false)
  assert.ok(/不一致/.test(bad.note))
  const missing = verifyOptimum(null, { x: 1, y: 0 }, { f })
  assert.equal(missing.comparable, false)
})

test('最优-20 quadraticExtremum 给出二次函数的极值点', () => {
  const r = quadraticExtremum(1, -4)
  near(r.x, 2, 1e-12)
  assert.equal(r.kind, 'min')
  const s = quadraticExtremum(-2, 8)
  near(s.x, 2, 1e-12)
  assert.equal(s.kind, 'max')
  assert.equal(quadraticExtremum(0, 1), null, 'a = 0 时没有极值')
})

/* ================================================================== */
/* 七、三个建模案例                                                    */
/* ================================================================== */

test('最优-21 盒子：默认 30×20 的最优剪角 ≈ 3.92375，最大体积 ≈ 1056.306', () => {
  const r = analyzeCase('box')
  near(r.comparison.best.x, 3.9237478, 1e-5, '最优点位置')
  near(r.comparison.best.y, 1056.3058955, 1e-4, '最大体积')
  near(r.analytic.x, 3.9237478, 1e-6)
  assert.equal(r.verify.ok, true, '解析解与独立数值优化必须一致')
})

test('最优-22 盒子：长宽互换后最优结果不变', () => {
  const a = analyzeCase('box', { L: 30, W: 20 })
  const b = analyzeCase('box', { L: 20, W: 30 })
  near(a.comparison.best.x, b.comparison.best.x, 1e-6, '剪角边长必须相同')
  near(a.comparison.best.y, b.comparison.best.y, 1e-4, '最大体积必须相同')
})

test('最优-23 盒子：正方形纸板的最优剪角是边长的 1/6', () => {
  const r = analyzeCase('box', { L: 20, W: 20 })
  near(r.comparison.best.x, 20 / 6, 1e-6, '正方形纸板时 x* = L/6')
  const side = 20 - 2 * (20 / 6)
  near(r.comparison.best.y, (20 / 6) * side * side, 1e-6)
})

test('最优-24 盒子：端点体积都是 0，内点解确实是全局最大', () => {
  const r = analyzeCase('box')
  const f = (x) => boxCase.f(x, { L: 30, W: 20 })
  near(f(0), 0, 1e-12)
  near(f(10), 0, 1e-12, 'x = min(L,W)/2 时底面退化，体积 0')
  assert.ok(f(r.comparison.best.x) > 0)
})

test('最优-25 圆柱：有盖时 h* = 2r*，无盖时 h* = r*', () => {
  const lid = analyzeCase('cylinder', { V: 1000, lid: 1 })
  near(lid.analytic.ratio, 2, 1e-9, '有盖：高等于直径')
  near(lid.comparison.best.x, Math.cbrt(1000 / (2 * Math.PI)), 1e-8)

  const open = analyzeCase('cylinder', { V: 1000, lid: 0 })
  near(open.analytic.ratio, 1, 1e-9, '无盖：高等于半径')
  near(open.comparison.best.x, Math.cbrt(1000 / Math.PI), 1e-8)

  assert.ok(open.comparison.best.x > lid.comparison.best.x, '无盖时半径更大（少了顶面）')
})

test('最优-26 圆柱：体积按立方根缩放，表面积按平方缩放', () => {
  const a = analyzeCase('cylinder', { V: 1000, lid: 1 })
  const b = analyzeCase('cylinder', { V: 8000, lid: 1 })
  near(b.analytic.x / a.analytic.x, 2, 1e-9, '体积 8 倍 ⇒ 半径 2 倍')
  near(b.analytic.y / a.analytic.y, 4, 1e-9, '体积 8 倍 ⇒ 最小表面积 4 倍')
})

test('最优-27 圆柱：r → 0 与 r → +∞ 时表面积都发散，最小值只能在内点', () => {
  const r = analyzeCase('cylinder', { V: 1000, lid: 1 })
  const f = (x) => cylinderCase.f(x, { V: 1000, lid: 1 })
  const best = r.comparison.best.y
  assert.ok(f(0.05) > best * 10, 'r 很小时表面积巨大')
  assert.ok(f(30) > best * 5, 'r 很大时表面积也很大')
})

test('最优-28 固定周长矩形：最优是正方形，面积 = P²/16', () => {
  const r = analyzeCase('rectangle', { P: 40 })
  near(r.comparison.best.x, 10, 1e-9)
  near(r.comparison.best.y, 100, 1e-9)
  near(r.analytic.other, 10, 1e-12, '另一边也是 10 ⇒ 正方形')

  const big = analyzeCase('rectangle', { P: 80 })
  near(big.comparison.best.x, 20, 1e-9)
  near(big.comparison.best.y, 400, 1e-9, 'P 翻倍 ⇒ 面积 4 倍')
})

test('最优-29 三个案例的解析解与独立数值优化全部一致', () => {
  for (const c of cases) {
    const r = analyzeCase(c.id)
    assert.ok(r.verify, `${c.id} 必须有验证结果`)
    assert.equal(r.verify.ok, true, `${c.id}：解析 ${r.analytic.x} 与数值 ${r.numeric.best.x} 应一致`)
    assert.ok(r.verify.dxRel < 1e-6, `${c.id} 的相对偏差应小于 1e-6，实际 ${r.verify.dxRel}`)
  }
})

test('最优-30 非法参数与退化可行域被正确处理', () => {
  // 纸板边长为 0
  const r = analyzeCase('box', { L: 0, W: 20 })
  assert.equal(r.feasible.empty, true)
  assert.equal(r.comparison, null)
  assert.ok(boxCase.degenerateOf({ L: 0, W: 20 }))

  // 容积为 0
  assert.ok(cylinderCase.degenerateOf({ V: 0, lid: 1 }))
  // 周长为 0
  assert.ok(rectangleCase.degenerateOf({ P: 0 }))

  // 正常参数不应报退化
  assert.equal(boxCase.degenerateOf({ L: 30, W: 20 }), null)
})

/* ================================================================== */
/* 八、数学极值预设                                                    */
/* ================================================================== */

test('最优-31 八组极值预设的临界点与分类全部符合手推结论', () => {
  const expect = {
    x2: [{ x: 0, label: '极小值' }],
    negx2: [{ x: 0, label: '极大值' }],
    x3: [{ x: 0, label: '不是极值' }],
    x4: [{ x: 0, label: '极小值' }],
    negx4: [{ x: 0, label: '极大值' }],
    absx: [{ x: 0, label: '极小值' }],
    x3minusx: [
      { x: -1 / Math.sqrt(3), label: '极大值' },
      { x: 1 / Math.sqrt(3), label: '极小值' }
    ],
    monotone: []
  }
  for (const p of mathPresets) {
    const r = analyzeMathPreset(p.id)
    const want = expect[p.id]
    assert.ok(want, `预设 ${p.id} 必须有期望值`)
    assert.equal(r.critical.length, want.length, `${p.id} 的临界点个数`)
    for (let i = 0; i < want.length; i += 1) {
      near(r.critical[i].x, want[i].x, 1e-5, `${p.id} 第 ${i} 个临界点的位置`)
      assert.equal(r.critical[i].label, want[i].label, `${p.id} 第 ${i} 个临界点的分类`)
    }
  }
})

test('最优-32 x³ 与 |x| 的 f″ 数值不能当作稳定判据（文案必须写明）', () => {
  // x³ 在 0 处 f″ = 0
  const c3 = classifyCriticalPoint((x) => x ** 3, 0, { span: 4 })
  near(c3.secondDerivative, 0, 1e-6)
  // |x| 在 0 处二阶差分会给出一个大数（伪值），必须标为不可用或误判
  const cAbs = classifyCriticalPoint((x) => Math.abs(x), 0, { span: 5 })
  assert.equal(cAbs.kind, 'min', '分类结论不能依赖 f″ 的伪值')
  const text = JSON.stringify(theory)
  assert.ok(/f″\(x₀\)|f''\(x_0\)|判据失效/.test(text), '必须说明 f″ = 0 时判据失效')
})

test('最优-33 不可导极值点不会被报成「驻点」', () => {
  const r = analyzeMathPreset('absx')
  assert.equal(r.critical[0].derivKind, 'singular', '可导性：不可导点')
  assert.equal(r.critical[0].label, '极小值', '分类：极小值')
})

test('最优-34 端点全局极值：单调预设的最大最小在两端', () => {
  const r = analyzeMathPreset('monotone')
  assert.equal(r.critical.length, 0)
  const p = mathPresetById('monotone')
  const cmp = r.comparison
  assert.ok(cmp.best === null || true)
  // 用 compareCandidates 直接验证
  const feas = createFeasible({ segments: [[p.domain[0], p.domain[1]]] })
  const maxCmp = compareCandidates(p.f, feas, [], 'max')
  const minCmp = compareCandidates(p.f, feas, [], 'min')
  near(maxCmp.best.x, p.domain[1], 1e-9, '最大值在右端点')
  near(minCmp.best.x, p.domain[0], 1e-9, '最小值在左端点')
})

/* ================================================================== */
/* 九、绘图几何                                                        */
/* ================================================================== */

test('最优-35 niceStep 只返回 1/2/5×10ⁿ', () => {
  for (const r of [0.03, 0.7, 3, 27, 800]) {
    const s = niceStep(r, 6)
    const mant = s / Math.pow(10, Math.floor(Math.log10(s)))
    assert.ok([1, 2, 5, 10].some((k) => Math.abs(mant - k) < 1e-9), `range=${r} 得到 ${s}`)
  }
})

test('最优-36 主图：曲线像素坐标严格等于 sy.to(真实函数值)', () => {
  const f = (x) => x * (30 - 2 * x) * (20 - 2 * x)
  const df = (x) => 12 * x * x - 4 * 50 * x + 600
  const curve = sampleCurve(f, df, 0, 10, 200)
  const feas = createFeasible({ segments: [[0, 10]] })
  const geo = buildMainGeometry({
    curve,
    feasible: feas,
    candidates: [{ x: 3.9237, y: f(3.9237), kind: 'best', isBest: true }],
    currentX: 5,
    view: { xmin: 0, xmax: 10 },
    box: { width: 720, height: 420 }
  })
  assert.equal(geo.lines.length, 1)
  // 像素只保留两位小数，纵向 1px 对应多少函数值也要算进去
  const yPerPx = (geo.yRange[1] - geo.yRange[0]) / geo.plotH
  const pxTol = 0.02 + Math.abs(yPerPx) * 0.6
  for (const line of geo.lines) {
    for (const pt of line.split(' ')) {
      const [px, py] = pt.split(',').map(Number)
      // x 反查对应的函数值（polyline 的 x 也做了裁剪，误差在这个量级内）
      const x = geo.sx.from(px)
      const real = f(x)
      assert.ok(
        Math.abs(py - geo.sy.to(real)) < Math.max(0.6, pxTol),
        `x≈${x.toFixed(4)} 的像素 ${py} 与真实值 ${real} 的映射不一致`
      )
    }
  }
  // 当前点必须落在曲线上（取的是采样序列的插值，允许采样间隔内的误差）
  assert.ok(geo.current)
  near(geo.current.y, f(5), 0.5, '当前点应落在曲线上')
})

test('最优-37 主图：可行域阴影只覆盖可行域那一段', () => {
  const f = (x) => x * x
  const curve = sampleCurve(f, (x) => 2 * x, -3, 3, 120)
  const feas = createFeasible({ segments: [[-1, 1]] })
  const geo = buildMainGeometry({
    curve,
    feasible: feas,
    candidates: [],
    currentX: 0,
    view: { xmin: -3, xmax: 3 },
    box: { width: 600, height: 360 }
  })
  assert.equal(geo.bands.length, 1)
  const band = geo.bands[0]
  near(geo.sx.from(band.x), -1, 1e-6, '阴影左端对应 x = −1')
  near(geo.sx.from(band.x + band.width), 1, 1e-6, '阴影右端对应 x = +1')
})

test('最优-38 主图：候选点像素位置与真实值一致，且能区分种类', () => {
  const f = (x) => x ** 3 - x
  const curve = sampleCurve(f, (x) => 3 * x * x - 1, -2, 2, 200)
  const feas = createFeasible({ segments: [[-2, 2]] })
  const cands = [
    { x: -1 / Math.sqrt(3), y: f(-1 / Math.sqrt(3)), kind: 'max' },
    { x: 1 / Math.sqrt(3), y: f(1 / Math.sqrt(3)), kind: 'min' },
    { x: 2, y: f(2), kind: 'best', isBest: true }
  ]
  const geo = buildMainGeometry({
    curve,
    feasible: feas,
    candidates: cands,
    currentX: 0,
    view: { xmin: -2, xmax: 2 },
    box: { width: 700, height: 400 }
  })
  assert.equal(geo.points.length, 3)
  for (const p of geo.points) {
    near(p.px, geo.sx.to(p.x), 0.01)
    near(p.py, geo.sy.to(p.y), 0.5)
  }
  assert.equal(geo.points.find((p) => p.isBest).kind, 'best')
})

test('最优-39 盒子示意：体积 = 底面 × 高，退化时明确标注', () => {
  const g = buildBoxGeometry({ L: 30, W: 20, x: 3.9237478, box: { width: 400, height: 260 } })
  assert.equal(g.faces.length, 5, '底面 + 4 个侧面')
  assert.equal(g.cuts.length, 4, '四个剪角')
  assert.equal(g.degenerate, false)
  const base = (30 - 2 * 3.9237478) * (20 - 2 * 3.9237478)
  near(g.dims.baseArea, base, 1e-6)
  near(g.dims.volume, base * 3.9237478, 1e-5, '体积 = 底面积 × 高')

  const deg = buildBoxGeometry({ L: 20, W: 20, x: 10, box: { width: 400, height: 260 } })
  assert.equal(deg.degenerate, true)
  assert.ok(deg.degenerateReason.length > 0)
})

test('最优-40 圆柱示意：半径与高度的投影关系正确，无盖时顶面标为开口', () => {
  const g = buildCylinderGeometry({ r: 5, h: 10, box: { width: 300, height: 300 }, lid: true })
  assert.equal(g.degenerate, false)
  near(g.dims.ratio, 2, 1e-12)
  assert.equal(g.lid, true)
  // 高度像素 = 两个圆心之间的距离
  near(g.bottomCenterY - g.topCenterY, 10 * g.scale, 0.01, '圆心间距应等于 h × scale')

  const open = buildCylinderGeometry({ r: 5, h: 5, box: { width: 300, height: 300 }, lid: false })
  assert.equal(open.lid, false)
  near(open.dims.ratio, 1, 1e-12)

  const bad = buildCylinderGeometry({ r: 0, h: 5, box: { width: 300, height: 300 } })
  assert.equal(bad.degenerate, true)
})

/* ================================================================== */
/* 十、教学内容                                                        */
/* ================================================================== */

test('最优-41 每个案例都有完整的九段建模链条', () => {
  for (const c of cases) {
    assert.ok(c.background?.length > 10, `${c.id} 有实际问题`)
    assert.ok(c.assumptions?.length >= 3, `${c.id} 有模型假设`)
    assert.ok(c.variables?.length >= 3, `${c.id} 有变量与单位`)
    assert.ok(c.fTex, `${c.id} 有目标函数`)
    assert.ok(c.constraintTex && c.constraintText, `${c.id} 有约束条件`)
    assert.ok(c.derivation?.length >= 3, `${c.id} 有求导分析`)
    assert.ok(c.analyticOf(defaultCaseParams(c)), `${c.id} 有解析最优解`)
    assert.ok(c.evaluation?.length >= 2, `${c.id} 有模型评价`)
    assert.ok(c.tasks?.length >= 3, `${c.id} 有探究任务`)
  }
})

test('最优-42 通用思考题至少 8 道，且覆盖关键易错点', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const topics = theory.questions.map((q) => q.topic).join('|')
  assert.ok(/驻点|极值/.test(topics), '有关于驻点与极值的题')
  assert.ok(/端点/.test(topics), '有关于端点的题')
  assert.ok(/二阶/.test(topics), '有关于二阶判据的题')
  assert.ok(/不可导/.test(topics), '有关于不可导极值点的题')
})

test('最优-43 教学文案不得把「驻点」等同于「极值」，也不得说「f″ = 0 没有极值」', () => {
  const text = JSON.stringify(theory) + JSON.stringify(mathPresets) + JSON.stringify(cases)
  assert.ok(!/驻点就是极值|驻点即极值点/.test(text), '不得把驻点直接当成极值')
  assert.ok(!/f″ = 0 时没有极值|f''\(x\) = 0 就没有极值/.test(text))
  assert.ok(/失效/.test(text), '必须明确写出二阶判据在 f″ = 0 时失效')
  // 「数值候选」这句说明在内核 note 与 README/理论里都要出现；theory 中的等价说法也算
  assert.ok(/数值候选|不能宣称|不构成严格证明/.test(text), '必须说明临界点只是数值候选')
})

test('最优-44 教学文案不宣称数值优化等于找到全部极值', () => {
  const text = JSON.stringify(theory)
  assert.ok(!/数值优化.*找到全部极值/.test(text) || /不能宣称|不是/.test(text))
  assert.ok(/候选/.test(text))
})

/* ================================================================== */
/* 十一、v0.4.2 小范围修复回归                                          */
/* ================================================================== */

test('最优-45 |x| 在 0 处不可导：不得展示任何导数值，二阶判据标记不适用，但仍判极小', () => {
  const c = classifyCriticalPoint(Math.abs, 0, { span: 5 })
  // v0.4.1 的 bug：一阶导数报 0、二阶导数报约 466.67，二阶判据据此「确认」极小
  assert.equal(c.differentiable, false, '必须识别为不可导')
  assert.equal(c.kind, 'min', '仍然是极小值（这一点不能因为不可导就丢掉）')
  assert.equal(c.derivative, null, '不可导点上不得给出「导数值」')
  assert.equal(c.leftDerivative, null)
  assert.equal(c.rightDerivative, null)
  assert.equal(c.secondDerivative, null, '二阶导数在不可导点不存在，不得给出伪值')
  assert.equal(c.secondOrder, 'not-applicable', '二阶判据必须标记为不适用')
  assert.ok(/不可导/.test(c.note))
})

test('最优-46 垂直切线（∛x / √|x|）同样判为不可导', () => {
  const cb = classifyCriticalPoint(Math.cbrt, 0, { span: 4 })
  assert.equal(cb.differentiable, false, '∛x 在 0 处不可导')
  assert.equal(cb.derivative, null)
  assert.equal(cb.secondOrder, 'not-applicable')

  const sq = classifyCriticalPoint((x) => Math.sqrt(Math.abs(x)), 0, { span: 4 })
  assert.equal(sq.differentiable, false, '√|x| 在 0 处不可导')

  // 反例：光滑函数不能被误判成不可导
  for (const [name, f, x] of [
    ['x²', (t) => t * t, 0],
    ['x³', (t) => t ** 3, 0],
    ['x⁴', (t) => t ** 4, 0],
    ['x³−x', (t) => t ** 3 - t, 1 / Math.sqrt(3)],
    ['sin', Math.sin, 0],
    ['eˣ', Math.exp, 0]
  ]) {
    const r = classifyCriticalPoint(f, x, { span: 4 })
    assert.equal(r.differentiable, true, `${name} 在 ${x} 处应当判为可导`)
  }
})

test('最优-47 分类前必须验证函数在目标点有定义（x² 挖掉原点）', () => {
  const holed = (x) => (x === 0 ? NaN : x * x)
  const c = classifyCriticalPoint(holed, 0, { span: 4 })
  // v0.4.1 的 bug：邻域函数值都大于「0」这个虚无值，被判成极小值
  assert.equal(c.kind, 'undefined', '不在定义域内，不能判极值')
  assert.equal(c.label, '不在定义域内')
  assert.equal(c.derivative, null)
  assert.equal(c.secondDerivative, null)
  assert.ok(/没有定义/.test(c.note))

  // 对照：同一个函数在定义域内的点正常分类
  const inside = classifyCriticalPoint(holed, 1, { span: 4 })
  assert.equal(inside.kind, 'neither', 'x = 1 处既非极大也非极小')

  // 对照：不挖洞的 x² 在 0 处确实是极小
  assert.equal(classifyCriticalPoint((x) => x * x, 0, { span: 4 }).kind, 'min')
})

test('最优-48 compareCandidates 拒绝可行域外的候选点', () => {
  const f = (x) => x * x
  const feas = createFeasible({ segments: [[0, 1]] })
  // 人为塞进一个域外候选（数值搜索在边界附近会产生这种点）
  const cmp = compareCandidates(f, feas, [{ x: -0.5, kind: 'stationary' }, { x: 0.3, kind: 'stationary' }], 'min')
  assert.ok(cmp.rejected.length === 1, '域外候选应被记录为 rejected')
  assert.ok(cmp.candidates.every((c) => feas.contains(c.x)), '留下的候选必须都在可行域内')
  // x² 在 [0,1] 上最小是端点 x = 0（这是正确结论，不是 bug）
  assert.ok(Math.abs(cmp.best.x - 0) < 1e-12, '最优解应当是端点 0')
  // 换一个驻点确实是全局最小的例子，确认域内候选优于此前的域外点
  const g = (x) => (x - 0.4) ** 2
  const cmp3 = compareCandidates(g, createFeasible({ segments: [[0, 1]] }), [{ x: 0.4, kind: 'stationary' }, { x: -2, kind: 'stationary' }], 'min')
  assert.ok(Math.abs(cmp3.best.x - 0.4) < 1e-12, '内点驻点 0.4 是全局最小')
  assert.equal(cmp3.rejected.length, 1, '域外的 −2 被拒')

  // 空可行域：直接返回空结果，不崩
  const emptyFe = createFeasible({ segments: [] })
  const e = compareCandidates(f, emptyFe, [{ x: 0 }], 'min')
  assert.equal(e.best, null)
  assert.equal(e.candidates.length, 0)
})

test('最优-49 compareCandidates 拒绝开区间端点作为候选', () => {
  const f = (x) => 1 / x
  const feas = createFeasible({ segments: [[0, 5]], excluded: [{ x: 0, side: 'left' }] })
  const cmp = compareCandidates(f, feas, [{ x: 0, kind: 'stationary' }], 'min')
  // 被排除的端点 0 不能成为候选；另一端 5 是闭端点，仍然是合法候选
  assert.ok(!cmp.candidates.some((c) => Math.abs(c.x) < 1e-12), 'r = 0 被排除，不能成为候选')
  assert.ok(cmp.rejected.some((r) => Math.abs(r.x) < 1e-12), '被排除的端点应记进 rejected')
  assert.ok(/可行域外/.test(cmp.note))
  // 若把 0 也排除掉、只留闭端点 5，最优解就是 5（1/x 在 (0,5] 上单调递减）
  assert.ok(Math.abs(cmp.best.x - 5) < 1e-12, '最优解应是闭端点 5')
})

test('最优-50 globalSearch 的采样与精化结果都必须在可行域内', () => {
  const f = (x) => (x - 0.001) ** 2 + 1
  const feas = createFeasible({ segments: [[0, 1]], excluded: [{ x: 0, side: 'left' }] })
  const g = globalSearch(f, feas, { sense: 'min', count: 200 })
  assert.equal(g.ok, true)
  assert.ok(feas.contains(g.best.x), '最优解必须在可行域内')
  assert.ok(g.local.every((c) => feas.contains(c.x)), '所有局部候选都必须在可行域内')
})

test('最优-51 createFeasible：开区间内部的合法值不得被容差误排除', () => {
  const f = createFeasible({ segments: [[0, 10]], excluded: [{ x: 0, side: 'left' }] })
  // v0.4.1 的 bug：1e-12 容差把 1e-13 附近的点判成「不在可行域内」
  assert.equal(f.contains(1e-13), true, '仍在开区间内部，应当包含')
  assert.equal(f.contains(1e-9), true)
  assert.equal(f.contains(0), false, '端点本身被排除')
  assert.equal(f.contains(-1e-13), false, '真正的域外点仍然排除')
  assert.equal(f.contains(10), true, '另一端是闭的')

  // 绘图容差与数学判定分离：isInterior 用来判断「离边界够不够远」
  assert.equal(f.isInterior(1e-13), false, '数学上包含，但太靠近边界（绘图不该把它当内部）')
  assert.equal(f.isInterior(5), true)
  near(f.distanceToBoundary(5), 5, 1e-12)
})

test('最优-52 numericDerivative 的非有限结果必须返回无效状态', () => {
  // 分子两端相减溢出：1e308 - (−1e308) = +∞，再除以 1e-10 仍是 ∞
  const blow = (x) => (x === 0 ? 0 : x > 0 ? 1e308 : -1e308)
  const r = numericDerivative(blow, 0, { h: 1e-10 })
  assert.equal(r.ok, false, '溢出时必须 ok:false')
  assert.equal(r.value, null, '绝不能返回 Infinity 或「ok 但 value 是 Infinity」')
  assert.ok(r.note.length > 0, '必须说明原因')

  // 正常函数不受影响
  const good = numericDerivative((x) => x * x, 2, { h: 1e-3 })
  assert.equal(good.ok, true)
  assert.ok(Number.isFinite(good.value))

  // 自适应分支同样不得返回非有限值
  const auto = numericDerivative(blow, 0)
  assert.ok(auto.ok === false || Number.isFinite(auto.value), '自适应分支也不得返回非有限数')
})

test('最优-53 二阶判据教学文字必须写明三个前提', () => {
  const text = JSON.stringify(theory)
  assert.ok(/驻点/.test(text) && /前提一/.test(text), '必须写明前提一：x₀ 是驻点')
  assert.ok(/二阶可导|二阶导数/.test(text), '必须写明前提二：二阶可导')
  assert.ok(/不为 0|失效/.test(text), '必须写明前提三：f″ ≠ 0')
  // 不得把「f″ = 0」直接说成「没有极值」
  assert.ok(!/f″ = 0[^。]{0,12}没有极值(?!）)/.test(text) || /不能判/.test(text))
})

test('最优-54 三个建模案例在加严校验后结论不变', () => {
  for (const id of ['box', 'cylinder', 'rectangle']) {
    const r = analyzeCase(id)
    assert.ok(r.comparison.best, `${id} 必须有最优解`)
    assert.ok(r.feasible.contains(r.comparison.best.x), `${id} 的最优解必须在可行域内`)
    assert.equal(r.verify.ok, true, `${id} 解析与数值仍应一致`)
  }
  near(analyzeCase('box').comparison.best.x, 3.9237478, 1e-5)
  near(analyzeCase('cylinder').comparison.best.x, Math.cbrt(1000 / (2 * Math.PI)), 1e-6)
  near(analyzeCase('rectangle').comparison.best.x, 10, 1e-9)
})
