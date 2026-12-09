/**
 * 不定积分与定积分应用（v0.5.3）· 单元测试
 *
 * 覆盖：
 *   antiderivative / substitution / solid-of-revolution / arc-length
 *   以及 v0.5.2 的四项修复（洛必达 x→+∞、中值定理动态 ξ、√x 端点、sign(x) 导数）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  arcLength,
  checkSubstitution,
  diskVolume,
  familyRange,
  familySamples,
  fmt,
  polylineLength,
  shellSum,
  substitutionReport,
  surfaceArea,
  washerVolume
} from '../src/core/antiderivative.js'
import { lhopitalTrace, findLagrangePoints, checkMvtConditions } from '../src/core/calculusTheorems.js'
import { buildSolidScene, buildRegionScene } from '../src/graphics/solidPainter.js'

import * as adPresets from '../src/experiments/antiderivative/presets.js'
import * as subPresets from '../src/experiments/substitution/presets.js'
import * as solPresets from '../src/experiments/solid-of-revolution/presets.js'
import * as arcPresets from '../src/experiments/arc-length/presets.js'
import * as mvtPresets from '../src/experiments/mvt/presets.js'
import * as lhpPresets from '../src/experiments/lhopital/presets.js'
import { theory as adTheory } from '../src/experiments/antiderivative/theory.js'
import { theory as subTheory } from '../src/experiments/substitution/theory.js'
import { theory as solTheory } from '../src/experiments/solid-of-revolution/theory.js'
import { theory as arcTheory } from '../src/experiments/arc-length/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* A. 原函数族                                                        */
/* ================================================================== */

test('原函数-01 每组预设的 F′ 都等于 f（数值差商核对）', () => {
  for (const p of adPresets.presets) {
    for (const x of [0.3, 1.1, 1.7]) {
      const h = 1e-7
      const a = p.F(x - h)
      const b = p.F(x + h)
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue
      const num = (b - a) / (2 * h)
      const ana = p.f(x)
      if (!Number.isFinite(ana)) continue
      const scale = Math.max(1, Math.abs(ana))
      assert.ok(Math.abs(num - ana) <= 1e-4 * scale, `${p.id} 在 ${x}: ${num} vs ${ana}`)
    }
  }
})

test('原函数-02 常数 C 只改高度，不改斜率', () => {
  const p = adPresets.presetById('quad')
  const a = familySamples(p.F, 0, { lo: 0, hi: 2, count: 5 })
  const b = familySamples(p.F, 3, { lo: 0, hi: 2, count: 5 })
  for (let i = 0; i < a.ys.length; i += 1) near(b.ys[i] - a.ys[i], 3, 1e-12)
  const da = (a.ys[1] - a.ys[0]) / (a.xs[1] - a.xs[0])
  const db = (b.ys[1] - b.ys[0]) / (b.xs[1] - b.xs[0])
  near(da, db, 1e-9, '两条曲线的斜率必须相同')
})

test('原函数-03 1/x 分成两支，各自独立平移', () => {
  const p = adPresets.presetById('recip')
  assert.equal(p.domains.length, 2)
  // 左支与右支中间必须断开：0 处没有任何采样点
  assert.ok(p.domains[0].hi < 0 && p.domains[1].lo > 0)
  assert.equal(p.f(0), p.f(0)) // 只是确认不抛错；实际的 f(0) 是 NaN
  assert.ok(Number.isNaN(p.f(0)), '1/x 在 0 处无定义')
})

test('原函数-04 familyRange 给出有限且不退化的高度范围', () => {
  const p = adPresets.presetById('exp')
  const r = familyRange(p.F, p.domains[0].lo, p.domains[0].hi)
  assert.ok(Number.isFinite(r.span) && r.span > 0)
})

/* ================================================================== */
/* B. 换元                                                            */
/* ================================================================== */

test('换元-01 每组预设：原积分与换元后积分一致', () => {
  for (const p of subPresets.presets) {
    const r = substitutionReport({
      f: p.f,
      phi: p.phi,
      dphi: p.dphi,
      tOfX: p.tOfX,
      a: p.a,
      b: p.b,
      range: { lo: p.range.lo, hi: p.range.hi }
    })
    assert.equal(r.agree, true, `${p.id}：两条积分路径必须一致`)
  }
})

test('换元-02 漏掉微分因子的答案必须不同（三组都要能看出来）', () => {
  for (const p of subPresets.presets) {
    const r = substitutionReport({
      f: p.f,
      phi: p.phi,
      dphi: p.dphi,
      tOfX: p.tOfX,
      a: p.a,
      b: p.b,
      range: { lo: p.range.lo, hi: p.range.hi }
    })
    assert.equal(r.jacobianMatters, true, `${p.id}：漏掉 φ′ 后结果应明显不同`)
  }
})

test('换元-03 上下限确实按 φ⁻¹ 映射', () => {
  const p = subPresets.presetById('cosx2')
  const r = substitutionReport({ f: p.f, phi: p.phi, dphi: p.dphi, tOfX: p.tOfX, a: p.a, b: p.b })
  near(r.t0, Math.sqrt(p.a), 1e-9)
  near(r.t1, Math.sqrt(p.b), 1e-9)
})

test('换元-04 合法性：端点 φ′ = 0 是允许的，内部为 0 不允许', () => {
  const ok = checkSubstitution({ f: (x) => 2 * x * Math.cos(x * x), phi: (t) => t * t, dphi: (t) => 2 * t, range: { lo: 0, hi: 1.5 } })
  assert.equal(ok.ok, true, 't ∈ [0, 1.5] 上 φ′ = 2t，端点 0 处为 0 但不构成折叠')
  const bad = checkSubstitution({ f: (x) => x, phi: (t) => t * t - 0.25, dphi: (t) => 2 * t, range: { lo: -1, hi: 1 } })
  assert.equal(bad.ok, false)
  assert.equal(bad.jacobianZero, true, '内部 t = 0 处 φ′ = 0')
  assert.equal(bad.monotone, false, 'φ 在 [−1,1] 上不单调')
})

test('换元-05 反函数在原端点取不到值时明确报错', () => {
  const r = substitutionReport({
    f: (x) => x,
    phi: (t) => t * t,
    dphi: (t) => 2 * t,
    tOfX: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    a: -1,
    b: 1,
    range: { lo: 0, hi: 1 }
  })
  assert.equal(r.t0, null)
  assert.ok(r.notes.some((n) => /反函数/.test(n)))
})

/* ================================================================== */
/* C. 旋转体                                                          */
/* ================================================================== */

test('旋转体-01 四组预设的积分值与手推解析值一致', () => {
  const cone = diskVolume((x) => x, 0, 2)
  near(cone.volume, (8 * Math.PI) / 3, 1e-10, '圆锥')
  const para = diskVolume((x) => Math.sqrt(x), 0, 4)
  near(para.volume, 8 * Math.PI, 1e-9, '抛物线旋转体')
  const cyl = diskVolume(() => 1, 0, 3)
  near(cyl.volume, 3 * Math.PI, 1e-10, '圆柱')
  const ring = washerVolume((x) => Math.sqrt(x), (x) => x * x, 0, 1)
  near(ring.volume, (3 * Math.PI) / 10, 1e-10, '圆环')
})

test('旋转体-02 圆环法不能用 (R−r)² 代替 R²−r²', () => {
  const correct = washerVolume((x) => Math.sqrt(x), (x) => x * x, 0, 1).volume
  // 错误写法：把 (R − r)² 当成截面积（用同一个积分器，只是被积函数不同）
  const wrong = washerVolume((x) => Math.sqrt(x) - x * x, () => 0, 0, 1).volume
  assert.ok(Math.abs(wrong - correct) > 0.5 * correct, `两种写法的体积必须差得足够大（${wrong} vs ${correct}）`)
})

test('旋转体-03 截面积处处非负：曲线在轴下方也得到正体积', () => {
  const above = diskVolume((x) => Math.sqrt(x), 0, 4).volume
  const below = diskVolume((x) => -Math.sqrt(x), 0, 4).volume
  near(below, above, 1e-9, 'f 取负号，体积不变（f² 平方后相同）')
  assert.ok(above > 0)
})

test('旋转体-04 R < r 时必须报出来，不擅自交换', () => {
  const bad = washerVolume((x) => x * x, (x) => Math.sqrt(x), 0, 1)
  assert.equal(bad.swapped, true)
  assert.match(bad.note, /写反/)
})

test('旋转体-05 逐片求和与精确积分随切片数收敛', () => {
  const profile = (x) => ({ rIn: 0, rOut: x })
  const mk = (slices) => shellSum(buildSolidScene({ span: { a: 0, b: 2, rMax: 2 }, box: { width: 600, height: 320 }, profile, slices }).shells)
  const coarse = Math.abs(mk(4) - (8 * Math.PI) / 3)
  const fine = Math.abs(mk(64) - (8 * Math.PI) / 3)
  assert.ok(fine < coarse, '切片越多，逐片求和越接近精确值')
})

test('旋转体-06 伪三维场景的椭圆柱片数量与切片数一致', () => {
  const s = buildSolidScene({
    span: { a: 0, b: 2, rMax: 2 },
    box: { width: 600, height: 320 },
    profile: (x) => ({ rIn: 0, rOut: x }),
    slices: 20
  })
  assert.equal(s.shells.length, 20)
  assert.ok(s.shells.every((sh) => sh.rxOut >= 0 && sh.ryOut >= 0))
})

test('旋转体-07 区域视图给出闭环 path', () => {
  const r = buildRegionScene({
    span: { a: 0, b: 2, rMax: 2 },
    box: { width: 600, height: 200 },
    profile: (x) => ({ rIn: 0, rOut: x })
  })
  assert.ok(r.path.startsWith('M'))
  assert.ok(r.path.endsWith('Z'))
})

/* ================================================================== */
/* D. 弧长与曲面面积                                                  */
/* ================================================================== */

test('弧长-01 直线：折线从一开始就精确', () => {
  const f = (x) => x
  const df = () => 1
  near(arcLength(f, df, 0, 2).length, 2 * Math.SQRT2, 1e-12)
  near(polylineLength(f, 0, 2, 1).length, 2 * Math.SQRT2, 1e-12)
  near(polylineLength(f, 0, 2, 97).length, 2 * Math.SQRT2, 1e-12)
})

test('弧长-02 圆弧：L = π/2，S = 2π（半球面）', () => {
  const f = (x) => Math.sqrt(Math.max(0, 1 - x * x))
  const df = (x) => -x / Math.sqrt(Math.max(1e-12, 1 - x * x))
  // b 取 1 − 1e-6：端点处 y′ 发散，留一点点间隙。差值约 √(2·1e-6) ≈ 1.4e-3
  near(arcLength(f, df, 0, 1 - 1e-6).length, Math.PI / 2, 3e-3)
  near(surfaceArea(f, df, 0, 1 - 1e-6).area, 2 * Math.PI, 1e-2)
})

test('弧长-03 折线误差是 O(1/n²)：n 加倍误差约缩 4 倍', () => {
  const f = (x) => x * x
  const L = arcLength(f, (x) => 2 * x, 0, 1).length
  const e1 = Math.abs(polylineLength(f, 0, 1, 8).length - L)
  const e2 = Math.abs(polylineLength(f, 0, 1, 16).length - L)
  const ratio = e1 / e2
  assert.ok(ratio > 3 && ratio < 5, `误差比 ${ratio} 应接近 4`)
})

test('弧长-04 √x：手推值与数值积分一致（端点无界仍收敛）', () => {
  const f = (x) => Math.sqrt(x)
  const df = (x) => 1 / (2 * Math.sqrt(x))
  // 手推：∫√(1+1/(4x))dx = ∫√(4u²+1)du（u=√x）
  const F = (u) => 0.5 * u * Math.sqrt(4 * u * u + 1) + 0.25 * Math.asinh(2 * u)
  const manual = F(2) - F(1e-3)
  near(arcLength(f, df, 1e-6, 4).length, manual, 1e-4)
  const G = (u) => (Math.PI * ((4 * u * u + 1) ** 1.5 - 1)) / 6
  near(surfaceArea(f, df, 1e-6, 4).area, G(2) - G(1e-3), 1e-3)
})

test('弧长-05 曲面面积用 |f|：负半支也得到正面积', () => {
  const up = surfaceArea((x) => Math.sqrt(x), (x) => 1 / (2 * Math.sqrt(x)), 1, 4)
  const down = surfaceArea((x) => -Math.sqrt(x), (x) => -1 / (2 * Math.sqrt(x)), 1, 4)
  near(down.area, up.area, 1e-9)
  assert.equal(down.negativeRadius, true)
})

test('弧长-06 每组的弧长与面积都是有限正数', () => {
  for (const p of arcPresets.presets) {
    const L = arcLength(p.f, p.df, p.a, p.b).length
    const S = surfaceArea(p.f, p.df, p.a, p.b).area
    assert.ok(Number.isFinite(L) && L > 0, `${p.id} 弧长`)
    assert.ok(Number.isFinite(S) && S > 0, `${p.id} 面积`)
    // 圆弧的端点留了间隙，误差比别的预设大一些 —— 这里有 1e-2 量级的容差
    if (p.exactLength !== null) near(L, p.exactLength, 3e-2, `${p.id} 弧长对照手推值`)
    if (p.exactArea !== null) near(S, p.exactArea, 3e-2, `${p.id} 面积对照手推值`)
  }
})

/* ================================================================== */
/* E. v0.5.2 修复回归                                                  */
/* ================================================================== */

test('修复-01 洛必达 x → +∞：采样点必须增大，不能朝 0 走', () => {
  const p = lhpPresets.presetById('exp-over-cubic')
  const tr = lhopitalTrace(
    { x0: p.x0, f: p.f, g: p.g, df: p.df, dg: p.dg, side: 'right', atInfinity: true },
    { steps: 10, from: 1, to: 1e6 }
  )
  assert.equal(tr.byInfinity, true)
  assert.equal(tr.rows.length, 10)
  for (let i = 1; i < tr.rows.length; i += 1) {
    assert.ok(tr.rows[i].x > tr.rows[i - 1].x, `第 ${i} 步的 x 必须比上一步大`)
  }
  assert.ok(tr.rows[tr.rows.length - 1].x >= 1e5, '最后一步要真的走到很远')
})

test('修复-02 洛必达 x → x₀：采样点必须靠拢 x₀', () => {
  const p = lhpPresets.presetById('lin-over-sin')
  const tr = lhopitalTrace({ x0: p.x0, f: p.f, g: p.g, df: p.df, dg: p.dg, side: 'right' }, { steps: 10, from: 1, to: 1e-8 })
  assert.equal(tr.byInfinity, false)
  for (let i = 1; i < tr.rows.length; i += 1) {
    assert.ok(Math.abs(tr.rows[i].x) < Math.abs(tr.rows[i - 1].x))
  }
  near(tr.rows[tr.rows.length - 1].x, 1e-8, 1e-12)
})

test('修复-03 洛必达的 +∞ 取值必须保留（不能被抹成 null）', () => {
  const p = lhpPresets.presetById('exp-over-cubic')
  const tr = lhopitalTrace(
    { x0: p.x0, f: p.f, g: p.g, df: p.df, dg: p.dg, side: 'right', atInfinity: true },
    { steps: 8, from: 1, to: 1e6 }
  )
  const last = tr.rows[tr.rows.length - 1]
  assert.equal(last.ratio, Infinity, 'eˣ/x³ 在 x → +∞ 处的比值是 +∞')
})

test('修复-04 中值定理：解析 ξ 随区间端点重算', () => {
  const c = mvtPresets.presetById('lagrange-cubic')
  const x22 = c.analyticXi(-2, 2)
  near(x22[0], -2 / Math.sqrt(3), 1e-9)
  const x21 = c.analyticXi(-2, 1)
  assert.deepEqual(x21.map((v) => Number(v.toFixed(9))), [-1])
  // 与数值搜到的 ξ 一致
  const r = findLagrangePoints(c.f, c.df, { a: -2, b: 1, samples: 801 })
  assert.ok(r.points.some((p) => Math.abs(p.x - -1) < 1e-6))
})

test('修复-05 中值定理：−x² + 4 的 ξ 也随端点移动', () => {
  const p = mvtPresets.presetById('rolle-basic')
  near(p.analyticXi(-2, 2)[0], 0, 1e-9)
  near(p.analyticXi(-2, 1)[0], -0.5, 1e-9)
})

test('修复-06 √x 在 [0,4] 满足中值定理：端点不可导不算违反', () => {
  const p = mvtPresets.presetById('lagrange-sqrt')
  assert.equal(p.a, 0)
  assert.equal(p.b, 4)
  const c = checkMvtConditions({
    a: p.a,
    b: p.b,
    breaks: p.breaks,
    fAt: p.f,
    rightAt: (x) => p.f(x + 1e-8)
  })
  assert.equal(c.ok, true, `√x 在 [0,4] 上应满足条件（实际原因：${c.reasons.join('；')}）`)
  assert.deepEqual(c.endpointBad, [0], '0 位于端点，要标注出来但不算违反')
  // ξ = 1
  const xi = p.analyticXi(p.a, p.b)
  near(xi[0], 1, 1e-9)
  near(p.df(1), 0.5, 1e-12, 'f′(1) 应等于割线斜率 1/2')
})

test('修复-07 sign(x)：x ≠ 0 处导数为 0，仅原点不可导', () => {
  const p = mvtPresets.presetById('counter-discontinuous')
  assert.equal(p.df(1), 0)
  assert.equal(p.df(-1), 0)
  assert.ok(Number.isNaN(p.df(0)), '原点不可导')
  // 割线斜率 1，但开区间内 f′ 处处为 0 —— 结论确实不成立
  const r = findLagrangePoints(p.f, p.df, { a: p.a, b: p.b, samples: 801 })
  assert.equal(r.ok, false)
  assert.equal(r.points.length, 0)
  near(r.slope, 1, 1e-12)
})

test('修复-08 x³−3x 的端点值与割线斜率写对', () => {
  const p = mvtPresets.presetById('lagrange-cubic')
  near(p.f(-2), -2, 1e-12, 'f(−2) = −2')
  near(p.f(2), 2, 1e-12, 'f(2) = 2')
  near((p.f(2) - p.f(-2)) / 4, 1, 1e-12, '割线斜率 = 1')
  // ξ 满足 f′(ξ) = 1，而不是 f′(ξ) = 0
  for (const xi of p.analyticXi(p.a, p.b)) near(p.df(xi), 1, 1e-9)
})

/* ================================================================== */
/* F. 文档与预设完整性                                                */
/* ================================================================== */

test('文档-01 四个新实验都有 2~3 节原理与 2~3 道思考题', () => {
  const all = { ad: adTheory, sub: subTheory, sol: solTheory, arc: arcTheory }
  for (const [name, t] of Object.entries(all)) {
    assert.ok(t.sections.length >= 2, `${name} 至少两节`)
    assert.ok(t.questions.length >= 2 && t.questions.length <= 3, `${name} 思考题 ${t.questions.length} 道不在 2~3`)
    for (const q of t.questions) assert.ok(q.q && q.hint)
  }
})

test('文档-02 每个实验 2~4 组预设且 id 唯一', () => {
  const lists = { ad: adPresets.presets, sub: subPresets.presets, sol: solPresets.presets, arc: arcPresets.presets }
  for (const [name, list] of Object.entries(lists)) {
    assert.ok(list.length >= 2 && list.length <= 4, `${name} 预设 ${list.length} 组`)
    assert.equal(new Set(list.map((p) => p.id)).size, list.length)
  }
})

test('文档-03 圆环预设必须写明 R² − r²', () => {
  const p = solPresets.presetById('washer')
  assert.match(p.tex, /x-x\^\{4\}|x-/)
  const t = JSON.stringify(solTheory)
  assert.ok(t.includes('R² − r²') && t.includes('(R − r)²'), '文案必须同时写出正确与错误两种形式')
})

test('文档-04 换元文案必须提到微分因子', () => {
  const t = JSON.stringify(subTheory)
  assert.match(t, /微分因子|φ'|\\varphi'/)
})

test('文档-05 fmt 对特殊值有明确文本', () => {
  assert.equal(fmt(NaN), '无定义')
  assert.equal(fmt(Infinity), '+∞')
})
