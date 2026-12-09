/**
 * 导数及其应用（v0.5.2）· 单元测试
 *
 * 覆盖 6 个新实验的数学内核：
 *   derivative-graph / taylor / mvt / monotonicity / concavity / lhopital
 *
 * 纪律（与 AGENTS.md §2 一致）：
 *  - 不用绝对大小判性质；
 *  - 「不确定」是合法结论；
 *  - 解析结论、数值估计、采样上界三者分开断言。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  compileFn,
  errorAt,
  errorProfile,
  evalPolyAt,
  factorial,
  lagrangeEstimate,
  sampledRemainderBound,
  symbolicTaylor,
  truncate
} from '../src/core/taylor.js'
import {
  bisectRoot,
  checkMvtConditions,
  classifyCriticalBySecondDerivative,
  concavitySegments,
  detectIndeterminate,
  findInflections,
  findLagrangePoints,
  findRollePoints,
  fmt,
  lhopitalTrace,
  signSegments
} from '../src/core/calculusTheorems.js'
import {
  fmt as dgFmt,
  monotonicity,
  padRange,
  robustRange,
  samplePair,
  slopeAt
} from '../src/core/derivativeGraph.js'
import { padRange as geomPad, toPolylines, makeScale, ticksOf } from '../src/graphics/calculusGeometry.js'

import * as dgPresets from '../src/experiments/derivative-graph/presets.js'
import * as taylorPresets from '../src/experiments/taylor/presets.js'
import * as mvtPresets from '../src/experiments/mvt/presets.js'
import * as monoPresets from '../src/experiments/monotonicity/presets.js'
import * as concPresets from '../src/experiments/concavity/presets.js'
import * as lhpPresets from '../src/experiments/lhopital/presets.js'
import { theory as taylorTheory } from '../src/experiments/taylor/theory.js'
import { theory as mvtTheory } from '../src/experiments/mvt/theory.js'
import { theory as monoTheory } from '../src/experiments/monotonicity/theory.js'
import { theory as concTheory } from '../src/experiments/concavity/theory.js'
import { theory as lhpTheory } from '../src/experiments/lhopital/theory.js'
import { theory as dgTheory } from '../src/experiments/derivative-graph/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* A. 泰勒多项式                                                      */
/* ================================================================== */

test('泰勒-01 阶乘与多项式求值', () => {
  assert.equal(factorial(0), 1)
  assert.equal(factorial(5), 120)
  assert.equal(evalPolyAt([1, 1, 0.5], 2), 5)
  assert.deepEqual(truncate([1, 2, 3, 4], 1), [1, 2])
})

test('泰勒-02 sin 的奇偶阶：T₃ 与 T₄ 完全相同', () => {
  const p = taylorPresets.presetById('sin')
  const t3 = p.coefs(3)
  const t4 = p.coefs(4)
  assert.equal(t4[4], 0, 'sin 的 4 次项系数必须为 0')
  assert.equal(t3.length, 4)
  assert.equal(t4.length, 5)
  assert.deepEqual(t4.slice(0, 4), t3, '前 4 项应相同')
  near(evalPolyAt(t3, 1), 1 - 1 / 6, 1e-15)
})

test('泰勒-03 cos 的奇数阶系数全为 0', () => {
  const p = taylorPresets.presetById('cos')
  const c = p.coefs(9)
  for (const k of [1, 3, 5, 7, 9]) assert.equal(c[k], 0, `x^${k} 系数应为 0`)
  near(c[2], -0.5, 1e-15)
  near(c[4], 1 / 24, 1e-15)
})

test('泰勒-04 eˣ 的系数是 1/k!', () => {
  const p = taylorPresets.presetById('exp')
  const c = p.coefs(6)
  for (let k = 0; k <= 6; k += 1) near(c[k], 1 / factorial(k), 1e-15, `第 ${k} 项`)
})

test('泰勒-05 误差在展开点附近小、远处大（eˣ 在 x=3 处）', () => {
  const p = taylorPresets.presetById('exp')
  const c = p.coefs(4)
  const e0 = errorAt(Math.exp, c, 0.01, 0)
  const e3 = errorAt(Math.exp, c, 3, 0)
  assert.ok(e0.err < 1e-6, '近处误差应很小')
  assert.ok(e3.err > 2, 'x=3 处误差应明显（x⁵/5! 量级）')
})

test('泰勒-06 超越收敛半径后，加阶反而更差（ln(1+x) 在 x=1.5）', () => {
  const p = taylorPresets.presetById('log')
  const e5 = errorAt(p.f, p.coefs(5), 1.5, 0).err
  const e11 = errorAt(p.f, p.coefs(11), 1.5, 0).err
  assert.ok(Number.isFinite(e5) && Number.isFinite(e11))
  assert.ok(e11 > e5 * 1.05, `11 阶误差 ${e11} 应比 5 阶 ${e5} 更大`)
})

test('泰勒-07 1/(1−x) 的系数恒为 1，但收敛半径仍是 1', () => {
  const p = taylorPresets.presetById('geom')
  assert.deepEqual(p.coefs(4), [1, 1, 1, 1, 1])
  const e3 = errorAt(p.f, p.coefs(3), 1.2, 0).err
  const e9 = errorAt(p.f, p.coefs(9), 1.2, 0).err
  assert.ok(e9 > e3, 'x = 1.2 处加阶应变差')
  const e19 = errorAt(p.f, p.coefs(19), 0.5, 0).err
  assert.ok(e19 < 1e-5, `收敛区间内 19 阶应贴合到 1e-5 以内（实际 ${e19}）`)
})

test('泰勒-08 f 无定义时误差是「无定义」，不是 0', () => {
  const p = taylorPresets.presetById('log')
  const e = errorAt(p.f, p.coefs(3), -2, 0)
  assert.equal(e.err, null)
  const prof = errorProfile(p.f, p.coefs(3), { xmin: -2, xmax: 0, x0: 0, count: 21 })
  assert.ok(prof.errs.some((v) => v === null), '无定义区间应有 null')
  const nullAt = prof.xs.filter((x, i) => prof.errs[i] === null)
  assert.ok(nullAt.every((x) => x <= -1), '只有 x ≤ −1 的区域才是无定义')
  assert.ok(prof.errs.every((v, i) => v !== 0 || prof.xs[i] === 0), '有定义处不应凭空出现 0 误差')
})

test('泰勒-09 采样上界不会小于采样到的最大值', () => {
  const p = taylorPresets.presetById('exp')
  const b = sampledRemainderBound(Math.exp, { xmin: 0, xmax: 2 })
  near(b.maxAbs, Math.exp(2), 1e-3)
  const est = lagrangeEstimate(Math.exp, 2, 0, 3)
  near(est.bound, (Math.exp(2) * 16) / 24, 1e-2)
})

test('泰勒-10 符号泰勒：解析表达式给出正确系数', () => {
  const r = symbolicTaylor('e^x', 4, { x0: 0 })
  assert.equal(r.ok, true)
  for (let k = 0; k <= 4; k += 1) near(r.coefs[k], 1 / factorial(k), 1e-12, `第 ${k} 项`)
})

test('泰勒-11 符号泰勒：无定义 / 无法求导时如实报失败，不硬凑', () => {
  const r = symbolicTaylor('ln(x)', 2, { x0: 0 })
  assert.equal(r.ok, false, 'ln x 在 0 处不能算出系数序列')
  // 第 0 阶（函数值本身）应当被判为无定义；万一求导先失败，也必须是明确的失败原因
  assert.ok(['undefined-at-point', 'derivative'].includes(r.reason), `失败原因 ${r.reason}`)
  if (r.reason === 'undefined-at-point') assert.ok(r.badOrders.includes(0))
})

test('泰勒-12 符号泰勒：无法求导的表达式返回 parse / derivative 失败', () => {
  assert.equal(symbolicTaylor('', 3).ok, false)
  assert.equal(symbolicTaylor('sin(x', 3).reason, 'parse')
  const c = compileFn('x^2+1')
  near(c.f(3), 10, 1e-12)
})

/* ================================================================== */
/* B. 单调性与极值                                                    */
/* ================================================================== */

test('单调-01 x³：驻点不变号 ⇒ 不是极值', () => {
  const r = signSegments((x) => 3 * x * x, { a: -2, b: 2, count: 801 })
  assert.equal(r.critical.length, 0, 'f′ = 3x² 不变号，不应报告极值点')
  assert.equal(r.flatPoints.length, 1, '但 0 是驻点，应单独记为「不变号点」')
  const pos = r.segments.filter((s) => s.sign > 0)
  assert.equal(pos.length, 2, '0 两侧各一段 f′ > 0')
  assert.ok(pos.every((s) => s.width > 0.9))
})

test('单调-02 x³ − 3x：两个临界点，+/− 为极大、−/+ 为极小', () => {
  const r = signSegments((x) => 3 * x * x - 3, { a: -2.4, b: 2.4, count: 801 })
  assert.equal(r.critical.length, 2)
  const [c1, c2] = r.critical.sort((p, q) => p.x - q.x)
  near(c1.x, -1, 0.02, '第一个在 −1')
  near(c2.x, 1, 0.02, '第二个在 1')
  assert.equal(c1.kind, 'max')
  assert.equal(c2.kind, 'min')
})

test('单调-03 第二充分条件：f″ = 0 时必须返回「判不出」', () => {
  const quartic = classifyCriticalBySecondDerivative((x) => 12 * x * x, 0)
  assert.equal(quartic.kind, 'undecided')
  assert.match(quartic.reason, /失效/)
  const cubic = classifyCriticalBySecondDerivative((x) => 6 * x, 1)
  assert.equal(cubic.kind, 'min')
})

test('单调-04 不可导点也可能是极值（|x|(x−2) 在 0）', () => {
  const p = monoPresets.presetById('corner')
  const r = signSegments(p.df, { a: p.a, b: p.b, count: 801, breaks: p.breaks })
  const at0 = r.critical.find((c) => Math.abs(c.x) < 0.05)
  assert.ok(at0, '应在 0 附近报告临界点')
  assert.equal(at0.kind, 'max')
})

test('单调-05 周期函数：2 + sin x 的临界点数量与位置', () => {
  const p = monoPresets.presetById('periodic')
  const r = signSegments(p.df, { a: p.a, b: p.b, count: 1201, breaks: [] })
  assert.ok(r.critical.length >= 4, `应找到至少 4 个极值点，实际 ${r.critical.length}`)
  for (const c of r.critical) {
    // cos x = 0 的零点都是 π/2 的奇数倍
    const k = (c.x / (Math.PI / 2)) % 2
    near(Math.abs(k), 1, 0.02, `临界点 ${c.x} 应是 π/2 的奇数倍`)
  }
})

test('单调-06 导数恒正时不报告递减区间', () => {
  const m = monotonicity(Math.exp, Math.exp, { a: -2, b: 2 })
  assert.equal(m.inc.length, 1)
  assert.equal(m.dec.length, 0)
})

test('单调-07 振荡函数的单调性必须标记为不可靠', () => {
  const p = dgPresets.presetById('osc')
  const m = monotonicity(p.f, p.df, { a: p.a, b: p.b, monotonicSafe: false })
  assert.equal(m.reliable, false)
  assert.match(m.note, /不存在/)
})

/* ================================================================== */
/* C. 凹凸性与拐点                                                    */
/* ================================================================== */

test('凹凸-01 x²：处处凹，无拐点', () => {
  const r = concavitySegments(() => 2, { a: -2, b: 2, count: 201 })
  assert.equal(r.segments.length, 1)
  assert.equal(r.segments[0].concavity, 'up')
  assert.equal(r.inflection.length, 0)
})

test('凹凸-02 x³：0 处 f″ 变号 ⇒ 是拐点', () => {
  const r = concavitySegments((x) => 6 * x, { a: -2, b: 2, count: 801 })
  const acc = r.inflection.filter((i) => !i.rejected)
  assert.equal(acc.length, 1)
  near(acc[0].x, 0, 0.02)
  assert.equal(acc[0].from, 'down')
  assert.equal(acc[0].to, 'up')
})

test('凹凸-03 x⁴：f″ = 0 但两侧同号 ⇒ 不是拐点', () => {
  const r = concavitySegments((x) => 12 * x * x, { a: -1.6, b: 1.6, count: 801 })
  const acc = r.inflection.filter((i) => !i.rejected)
  assert.equal(acc.length, 0, 'x⁴ 没有拐点')
  assert.ok(r.inflection.some((i) => i.rejected), '应把 f″=0 的点列为被拒候选')
})

test('凹凸-04 凹区间与 f″>0 一一对应（x·e⁻ˣ）', () => {
  const p = concPresets.presetById('xexp')
  const r = concavitySegments(p.ddf, { a: p.a, b: p.b, count: 801 })
  for (const s of r.segments) {
    const probe = (s.from + s.to) / 2
    const v = p.ddf(probe)
    if (s.concavity === 'up') assert.ok(v > 0, `区间中点 ${probe} 的 f″ 应大于 0`)
    if (s.concavity === 'down') assert.ok(v < 0, `区间中点 ${probe} 的 f″ 应小于 0`)
  }
  const acc = r.inflection.filter((i) => !i.rejected)
  assert.equal(acc.length, 1)
  near(acc[0].x, 2, 0.05)
})

test('凹凸-05 拐点与极值点位置不同（x·e⁻ˣ：极值 1、拐点 2）', () => {
  const p = concPresets.presetById('xexp')
  near(p.df(1), 0, 1e-12, 'x=1 是驻点')
  near(p.ddf(2), 0, 1e-12, 'x=2 是 f″ 的零点')
  assert.ok(Math.abs(p.ddf(1)) > 0.1, '驻点处 f″ 不为 0')
})

test('凹凸-06 findInflections 对无零点的情况返回空', () => {
  const sign = signSegments(() => 2, { a: -1, b: 1, count: 201 })
  assert.equal(findInflections(() => 2, sign, {}).length, 0)
})

/* ================================================================== */
/* D. 中值定理                                                        */
/* ================================================================== */

test('中值-01 罗尔：−x²+4 在 [−2,2] 的 ξ = 0', () => {
  const p = mvtPresets.presetById('rolle-basic')
  const r = findRollePoints(p.f, p.df, { a: p.a, b: p.b })
  assert.equal(r.rolle, true)
  assert.equal(r.ok, true)
  near(r.points[0].x, 0, 1e-9)
  near(r.slope, 0, 1e-12)
})

test('中值-02 拉格朗日：x³−3x 在 [−2,2] 有两个 ξ = ±2/√3', () => {
  const p = mvtPresets.presetById('lagrange-cubic')
  const r = findLagrangePoints(p.f, p.df, { a: p.a, b: p.b, samples: 801 })
  assert.equal(r.points.length, 2)
  const xs = r.points.map((q) => q.x).sort((a, b) => a - b)
  near(xs[0], -2 / Math.sqrt(3), 1e-6)
  near(xs[1], 2 / Math.sqrt(3), 1e-6)
  // 手推校验：3x² − 3 = 0 ⇒ x = ±1 —— 那是 f′(x)=0，不是 f′(x)=k 的解
  near(p.df(2 / Math.sqrt(3)), 1, 1e-12, 'ξ 处 f′ 应等于割线斜率 1')
})

test('中值-03 数值 ξ 与预设手推的解析 ξ 一致（两条独立路径）', () => {
  const p = mvtPresets.presetById('lagrange-cubic')
  const r = findLagrangePoints(p.f, p.df, { a: p.a, b: p.b, samples: 801 })
  for (const analytic of p.analyticXi(p.a, p.b)) {
    assert.ok(r.points.some((q) => Math.abs(q.x - analytic) < 1e-6), `解析 ξ=${analytic} 未被数值找到`)
  }
})

test('中值-04 反例：sign(x) 有已知间断点，条件检查必须报不满足', () => {
  const p = mvtPresets.presetById('counter-discontinuous')
  const c = checkMvtConditions({ a: p.a, b: p.b, breaks: p.breaks })
  assert.equal(c.ok, false)
  assert.match(c.reasons.join(''), /间断/)
})

test('中值-05 反例：|x| 在 [−1,1] 找不到满足结论的 ξ', () => {
  const p = mvtPresets.presetById('counter-corner')
  const r = findLagrangePoints(p.f, p.df, { a: p.a, b: p.b, samples: 801 })
  assert.equal(r.ok, false)
  assert.equal(r.points.length, 0, '割线斜率为 0，但 f′ 只有 ±1')
  near(r.slope, 0, 1e-12)
})

test('中值-06 端点等高、且 f′ 真的有零点，才算罗尔可用', () => {
  const p = mvtPresets.presetById('lagrange-cubic')
  // x³ − 3x 在 [−2, 2] 上端点并不等高（f(−2) = −2、f(2) = 2），不能当罗尔特例
  const notRolle = findRollePoints(p.f, p.df, { a: p.a, b: p.b })
  assert.equal(notRolle.fa, -2)
  assert.equal(notRolle.fb, 2)
  assert.equal(notRolle.rolle, false, '端点不等高时不能说「罗尔能用」')
  // 端点等高 + f′ 在开区间内确有零点：换一个满足条件的函数
  const q = mvtPresets.presetById('rolle-basic')
  const r = findRollePoints(q.f, q.df, { a: q.a, b: q.b })
  assert.equal(r.rolle, true, '端点等高 + f′ 有零点 ⇒ 罗尔结论成立')
  assert.equal(r.points.length, 1)
  // 注意 [−2, 1] 上 f(−2) = f(1) = −2 恰好又等高，这个时候罗尔确实能用 —— 这是巧合，
  // 也正好说明「端点等高」必须逐个区间核对，不能凭印象。
  const r2 = findRollePoints(p.f, p.df, { a: -2, b: 1 })
  assert.equal(r2.rolle, true, 'f(−2) = f(1) = −2，这个区间上罗尔可用')
  const r3 = findRollePoints(p.f, p.df, { a: -2, b: 0 })
  assert.equal(r3.rolle, false, 'f(−2) = −2 而 f(0) = 0，端点不等高')
})

test('中值-07 端点无定义时明确报错，不返回数', () => {
  const p = mvtPresets.presetById('lagrange-sqrt')
  const r = findLagrangePoints(p.f, p.df, { a: -1, b: 4 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'endpoint-undefined')
  assert.equal(r.points.length, 0)
})

test('中值-08 bisectRoot：只有端点异号才给根', () => {
  const r = bisectRoot((x) => x * x - 2, 1, 2)
  near(r.x, Math.SQRT2, 1e-9)
  assert.equal(bisectRoot((x) => x * x + 1, -1, 1), null, '同号时不得给根')
})

test('中值-09 区间退化时给出明确状态', () => {
  const p = mvtPresets.presetById('rolle-basic')
  const r = findLagrangePoints(p.f, p.df, { a: 1, b: 1 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'invalid-interval')
})

/* ================================================================== */
/* E. 洛必达                                                          */
/* ================================================================== */

test('洛必达-01 3x/sin x 在 0 是 0/0 型', () => {
  const p = lhpPresets.presetById('lin-over-sin')
  const k = detectIndeterminate({ x0: 0, f: p.f, g: p.g })
  assert.equal(k.kind, '0/0')
})

test('洛必达-02 eˣ/x³ 在 +∞ 是 ∞/∞ 型', () => {
  const p = lhpPresets.presetById('exp-over-cubic')
  const k = detectIndeterminate({ x0: p.x0, f: p.f, g: p.g, side: 'right', atInfinity: p.atInfinity })
  assert.equal(k.kind, 'inf/inf')
  // 同样的函数在 x → 0⁺ 处并不都是 ∞/∞（分母趋于 0，分子趋于 1）
  const k0 = detectIndeterminate({ x0: 0, f: p.f, g: p.g, side: 'right' })
  assert.equal(k0.kind, null)
})

test('洛必达-02b 直接代值就得到数的，不算未定式', () => {
  const k = detectIndeterminate({ x0: 0, f: (x) => 3 + x, g: (x) => 2 - x }, { at: 0 })
  assert.equal(k.kind, null)
  assert.equal(k.reason, 'not-indeterminate')
})

test('洛必达-03 两个比值在正例上收敛到同一个数', () => {
  const p = lhpPresets.presetById('lin-over-sin')
  const tr = lhopitalTrace({ x0: 0, side: 'right', f: p.f, g: p.g, df: p.df, dg: p.dg }, { steps: 30, from: 1, to: 1e-6 })
  const tail = tr.rows.slice(-6)
  const a = tail[tail.length - 1].ratio
  const b = tail[tail.length - 1].ratioDeriv
  near(a, 3, 1e-4, '原比值')
  near(b, 3, 1e-6, '导数比值')
})

test('洛必达-04 反例一：原比值收敛而导数比值振荡', () => {
  const p = lhpPresets.presetById('oscillatory')
  const tr = lhopitalTrace({ x0: 0, side: 'right', f: p.f, g: p.g, df: p.df, dg: p.dg }, { steps: 26, from: 1, to: 1e-6 })
  const tail = tr.rows.slice(-8)
  assert.ok(
    tail.every((r) => Math.abs(r.ratio) < 1e-3),
    `原比值应趋于 0（末档 ${tail[tail.length - 1].ratio}）`
  )
  const ds = tail.map((r) => r.ratioDeriv).filter((v) => Number.isFinite(v))
  const spread = Math.max(...ds) - Math.min(...ds)
  assert.ok(spread > 0.5, `导数比值应在振荡（幅度 ${spread}）`)
})

test('洛必达-05 反例二：原比值 → 1，但 f′/g′ 无极限', () => {
  const p = lhpPresets.presetById('circular')
  const tr = lhopitalTrace({ x0: 0, side: 'right', f: p.f, g: p.g, df: p.df, dg: p.dg }, { steps: 40, from: 60, to: 1e-9 })
  // 只看「远距离」段：x 小时 sin x / x 本身也在收敛，看不出振荡
  const tail = tr.rows.filter((r) => r.t >= 4)
  for (const r of tail) {
    const x = r.x
    near(r.ratio, 1 + Math.sin(x) / x, 1e-9)
    assert.ok(Math.abs(1 + Math.cos(x) - r.ratioDeriv) < 1e-9)
  }
  const ds = tail.map((r) => r.ratioDeriv)
  assert.ok(tail.length >= 4, `尾部样本 ${tail.length} 太少`)
  assert.ok(Math.max(...ds) - Math.min(...ds) > 1, `导数比值应在 0~2 之间来回（实际跨度 ${Math.max(...ds) - Math.min(...ds)}）`)
})

test('洛必达-06 非未定式必须被识别出来', () => {
  const k = detectIndeterminate({ x0: 0, f: (x) => 3 + x, g: (x) => 2 - x })
  assert.equal(k.kind, null)
  assert.equal(k.reason, 'not-indeterminate')
})

test('洛必达-07 轨迹的步数与距离单调缩小', () => {
  const p = lhpPresets.presetById('lin-over-sin')
  const tr = lhopitalTrace({ x0: 0, side: 'right', f: p.f, g: p.g, df: p.df, dg: p.dg }, { steps: 12, from: 1, to: 1e-6 })
  assert.equal(tr.rows.length, 12)
  for (let i = 1; i < tr.rows.length; i += 1) {
    assert.ok(tr.rows[i].t < tr.rows[i - 1].t, 't 必须单调下降')
  }
})

/* ================================================================== */
/* F. 原函数与导函数联动                                              */
/* ================================================================== */

test('导数联动-01 解析斜率在不可导点返回 null，不回退到数值差商', () => {
  const p = dgPresets.presetById('abs')
  assert.equal(slopeAt(p.df, 0), null)
  near(slopeAt(p.df, 2), 1, 1e-15)
  near(slopeAt(p.df, -2), -1, 1e-15)
})

test('导数联动-02 每个预设的 y 采样长度与横轴一致', () => {
  const p = dgPresets.presetById('sin')
  const s = samplePair(p.f, p.df, -7, 7, 361)
  assert.equal(s.xs.length, 361)
  assert.equal(s.ys.length, 361)
  assert.equal(s.ds.length, 361)
})

test('导数联动-03 padRange 不退化', () => {
  const a = padRange(2, 2)
  assert.ok(a.max > a.min)
  assert.deepEqual(padRange(NaN, 1), { min: -1, max: 1 })
})

test('导数联动-04 robustRange 忽略离群极值', () => {
  const vals = [...new Array(100).fill(0.5), 0, 0, 0, 1e9]
  const r = robustRange(vals, 0.1, 0.9)
  assert.ok(r.max < 1e6, `离群点不应支配范围（实际 max=${r.max}）`)
  assert.ok(r.min <= 0.5)
})

test('导数联动-05 所有预设的 df 手推值与数值导数一致（可导点）', () => {
  for (const p of dgPresets.presets) {
    if (p.monotonicSafe === false) continue
    for (const x of [0.37, 0.71, 1.13]) {
      if (x < p.a || x > p.b) continue
      if ((p.breaks ?? []).some((b) => Math.abs(b - x) < 0.05)) continue
      const h = 1e-6
      const num = (p.f(x + h) - p.f(x - h)) / (2 * h)
      const ana = p.df(x)
      if (!Number.isFinite(ana)) continue
      const scale = Math.max(1, Math.abs(ana))
      assert.ok(Math.abs(num - ana) <= 1e-4 * scale * 100, `${p.id} 在 ${x}: 数值 ${num} vs 解析 ${ana}`)
    }
  }
})

/* ================================================================== */
/* G. 绘图层共享工具                                                  */
/* ================================================================== */

test('绘图-01 toPolylines 输出合法 path（以 M 开头）', () => {
  const sx = makeScale(0, 1, 0, 100)
  const sy = makeScale(0, 1, 100, 0)
  const d = toPolylines([0, 0.5, 1], [0, 0.5, 1], sx, sy, 0, 1)
  assert.equal(d.length, 1)
  assert.ok(d[0].startsWith('M'))
  assert.equal((d[0].match(/M/g) ?? []).length, 1)
})

test('绘图-02 NaN 处必须断开成多段', () => {
  const sx = makeScale(0, 4, 0, 400)
  const sy = makeScale(0, 1, 100, 0)
  const d = toPolylines([0, 1, 2, 3, 4], [0, 0, null, 0, 0], sx, sy, 0, 1)
  assert.equal(d.length, 2)
})

test('绘图-03 ticksOf 给出 1/2/5 × 10ⁿ 刻度', () => {
  const t = ticksOf(0, 10, 5)
  assert.deepEqual(t, [0, 2, 4, 6, 8, 10])
})

test('绘图-04 几何层的 padRange 与内核层一致', () => {
  assert.deepEqual(geomPad(0, 10, 0.1), { min: -1, max: 11 })
})

test('绘图-05 fmt 对无穷与 NaN 有明确文本', () => {
  assert.equal(fmt(NaN), '无定义')
  assert.equal(fmt(Infinity), '+∞')
  assert.equal(fmt(-Infinity), '−∞')
  assert.equal(dgFmt(NaN), '无定义')
})

/* ================================================================== */
/* H. 教学内容完整性                                                  */
/* ================================================================== */

const theories = { dgTheory, taylorTheory, mvtTheory, monoTheory, concTheory, lhpTheory }

test('文档-01 每个实验都有教学原理与思考题', () => {
  for (const [name, t] of Object.entries(theories)) {
    assert.ok(t.sections.length >= 2, `${name} 至少两节原理`)
    assert.ok(t.questions.length >= 2 && t.questions.length <= 3, `${name} 思考题应为 2~3 道（实际 ${t.questions.length}）`)
    for (const q of t.questions) {
      assert.ok(q.q && q.hint, `${name} 的思考题必须有题干与提示`)
    }
  }
})

test('文档-02 预设数量控制在 2~5 组', () => {
  const lists = {
    dg: dgPresets.presets,
    taylor: taylorPresets.presets,
    mvt: mvtPresets.presets,
    mono: monoPresets.presets,
    conc: concPresets.presets,
    lhp: lhpPresets.presets
  }
  for (const [name, list] of Object.entries(lists)) {
    assert.ok(list.length >= 2 && list.length <= 5, `${name} 预设数 ${list.length} 不在 2~5`)
    const ids = new Set(list.map((p) => p.id))
    assert.equal(ids.size, list.length, `${name} 的 id 必须唯一`)
  }
})

test('文档-03 中值定理与洛必达各有明确的「条件不满足」反例', () => {
  assert.ok(mvtPresets.presets.filter((p) => p.expectFail).length >= 2, '中值定理需要至少两个反例')
  assert.ok(lhpPresets.presets.filter((p) => /反例/.test(p.name)).length >= 2, '洛必达需要至少两个反例')
})

test('文档-04 凹凸性术语约定必须写明「f″>0 为凹」', () => {
  const text = JSON.stringify(concTheory)
  assert.match(text, /f″\s*>\s*0/)
  assert.match(text, /凹/)
})
