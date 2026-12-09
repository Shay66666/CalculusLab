/**
 * 导数与微分内核单元测试（不依赖浏览器 / Vue / JSXGraph / DOM）
 * 运行：npm test
 *
 * 覆盖：差商三种方向、Δx = 0 的拒绝、自适应导数、左右导数、
 *       尖角 / 垂直切线 / 跳跃 / 振荡 / 定义域边界、导函数采样与断开、
 *       线性近似、h 扫描、符号求导的独立验证、12 组预设。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  adaptiveDerivative,
  checkDerivativeContinuity,
  classifyPoint,
  differenceQuotient,
  hSchedule,
  inspectContinuity,
  linearApproximation,
  oneSidedDerivative,
  probe,
  richardsonDerivative,
  sampleDerivative,
  sampleValues,
  secantQuotient,
  sweepQuotient,
  symbolicDerivative,
  withPatch
} from '../src/core/differentiation.js'
import { compileExpression, createEvaluator } from '../src/core/expression.js'
import { presets } from '../src/experiments/derivative/presets.js'
import { theory } from '../src/experiments/derivative/theory.js'

const REL = 1e-9

function near(actual, expected, tol = REL, msg = '') {
  assert.ok(Number.isFinite(actual), `${msg} 期望得到有限数值，实际为 ${actual}`)
  const scale = Math.max(1, Math.abs(expected))
  assert.ok(
    Math.abs(actual - expected) <= tol * scale,
    `${msg} 期望 ${expected}，实际 ${actual}（差 ${Math.abs(actual - expected)}）`
  )
}

const ev = (raw, params = { a: 1, b: 1, c: 0 }) => {
  const r = compileExpression(raw, null)
  assert.equal(r.ok, true, `表达式应能编译：${raw}`)
  return createEvaluator(r.compiled, params)
}

/* ================================================================== */
/* 一、差商                                                           */
/* ================================================================== */

test('导数-01 前向差商：x² 于 x=2、Δx=0.1 得 4.1', () => {
  const r = differenceQuotient((x) => x * x, 2, 0.1, { side: 'right' })
  assert.equal(r.ok, true)
  near(r.quotient, 4.1, 1e-12)
  near(r.dy, 0.41, 1e-12)
})

test('导数-02 后向差商：x² 于 x=2、Δx=0.1 得 3.9', () => {
  const r = differenceQuotient((x) => x * x, 2, 0.1, { side: 'left' })
  assert.equal(r.ok, true)
  near(r.quotient, 3.9, 1e-12)
})

test('导数-03 中心差商：x² 于 x=2、Δx=0.1 恰好得 4', () => {
  const r = differenceQuotient((x) => x * x, 2, 0.1, { side: 'central' })
  assert.equal(r.ok, true)
  near(r.quotient, 4, 1e-12)
})

test('导数-04 Δx = 0 必须被拒绝，绝不进入除法', () => {
  const r = differenceQuotient((x) => x * x, 2, 0, { side: 'right' })
  assert.equal(r.ok, false)
  assert.equal(r.quotient, null)
  assert.match(r.reason, /Δx = 0/)
})

test('导数-05 函数在基准点无定义时差商失败', () => {
  const r = differenceQuotient((x) => Math.sqrt(x), -1, 0.1, { side: 'right' })
  assert.equal(r.ok, false)
  assert.equal(r.quotient, null)
})

test('导数-06 割线斜率支持负 Δx（Q 在 P 左侧）', () => {
  const r = secantQuotient((x) => x * x, 2, -0.1)
  assert.equal(r.ok, true)
  near(r.slope, 3.9, 1e-12)
  assert.ok(r.x1 < r.x0)
})

test('导数-07 割线在 Δx = 0 时没有定义', () => {
  const r = secantQuotient((x) => x * x, 2, 0)
  assert.equal(r.ok, false)
  assert.equal(r.slope, null)
})

/* ================================================================== */
/* 二、自适应导数                                                     */
/* ================================================================== */

test('导数-08 x² 于 2 的导数为 4（外推精度）', () => {
  const r = adaptiveDerivative((x) => x * x, 2)
  assert.equal(r.ok, true)
  near(r.value, 4, 1e-12)
  assert.ok(r.error < 1e-10)
})

test('导数-09 sin 于 0.7 的导数为 cos(0.7)', () => {
  const r = adaptiveDerivative(Math.sin, 0.7)
  near(r.value, Math.cos(0.7), 1e-12)
})

test('导数-10 eˣ 于 0 的导数为 1', () => {
  const r = adaptiveDerivative(Math.exp, 0)
  near(r.value, 1, 1e-12)
})

test('导数-11 ln x 于 2 的导数为 1/2', () => {
  const r = adaptiveDerivative(Math.log, 2)
  near(r.value, 0.5, 1e-12)
})

test('导数-12 ∛x 于 8 的导数为 1/12', () => {
  const r = adaptiveDerivative(Math.cbrt, 8)
  near(r.value, 1 / 12, 1e-12)
})

test('导数-13 1/x 于 1 的导数为 −1', () => {
  const r = adaptiveDerivative((x) => 1 / x, 1)
  near(r.value, -1, 1e-12)
})

test('导数-14 常数函数的导数精确为 0', () => {
  const r = adaptiveDerivative(() => 2, 1.3)
  assert.equal(r.ok, true)
  assert.ok(Math.abs(r.value) < 1e-15)
})

test('导数-15 x³ 于 1.3 的导数为 3·1.3²', () => {
  const r = adaptiveDerivative((x) => x * x * x, 1.3)
  near(r.value, 3 * 1.3 * 1.3, 1e-12)
})

test('导数-16 外推失败时如实返回 ok=false，不编造数值', () => {
  const r = richardsonDerivative((x) => (x > 0 ? NaN : 1), 0, { h0: 0.1 })
  assert.equal(r.ok, false)
  assert.equal(r.value, null)
})

/* ================================================================== */
/* 三、左右导数与不可导点                                             */
/* ================================================================== */

test('导数-17 |x| 于 0：左导数 −1、右导数 +1', () => {
  const left = oneSidedDerivative(Math.abs, 0, 'left')
  const right = oneSidedDerivative(Math.abs, 0, 'right')
  assert.equal(left.status, 'ok')
  assert.equal(right.status, 'ok')
  near(left.value, -1, 1e-9)
  near(right.value, 1, 1e-9)
})

test('导数-18 |x| 于 0 判为尖角，不可导', () => {
  const c = classifyPoint(Math.abs, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'corner')
  assert.equal(c.derivative, null)
})

test('导数-19 中心差分在 |x| 的 0 处给出 0，但不能当作导数', () => {
  const r = differenceQuotient(Math.abs, 0, 1e-3, { side: 'central' })
  near(r.quotient, 0, 1e-12)
  const c = classifyPoint(Math.abs, 0)
  assert.notEqual(c.status, 'differentiable')
})

test('导数-20 |x| 在 x = −2 处可导，导数为 −1', () => {
  const c = classifyPoint(Math.abs, -2)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, -1, 1e-8)
})

test('导数-21 ∛x 于 0：左右差商都无界，判垂直切线', () => {
  const c = classifyPoint(Math.cbrt, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'vertical-tangent')
  assert.equal(c.derivative, null)
})

test('导数-22 ∛x 于 0 的差商随 h 减小而增大', () => {
  const d1 = differenceQuotient(Math.cbrt, 0, 1e-2, { side: 'right' })
  const d2 = differenceQuotient(Math.cbrt, 0, 1e-4, { side: 'right' })
  assert.ok(d2.quotient > d1.quotient)
})

test('导数-23 sign x 于 0：跳跃间断，不可导', () => {
  const c = classifyPoint(Math.sign, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'discontinuous')
})

test('导数-24 sign x 于 0.5：连续且可导，导数为 0', () => {
  const c = classifyPoint(Math.sign, 0.5)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 0, 1e-12)
})

test('导数-25 floor x 于 1：跳跃间断，不可导', () => {
  const c = classifyPoint(Math.floor, 1)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'discontinuous')
})

test('导数-26 floor x 于 0.5：平台内部可导，导数为 0', () => {
  const c = classifyPoint(Math.floor, 0.5)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 0, 1e-12)
})

test('导数-27 √x 于 0：只有右导数且无界，判垂直切线', () => {
  const c = classifyPoint(Math.sqrt, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'vertical-tangent')
  assert.equal(c.leftKind, 'undefined')
  assert.equal(c.rightKind, 'infinite')
})

test('导数-28 √x 于 4：可导，导数为 1/4', () => {
  const c = classifyPoint(Math.sqrt, 4)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 0.25, 1e-9)
})

test('导数-29 √x 于 −1：无定义，不能报成「不可导」', () => {
  const c = classifyPoint(Math.sqrt, -1)
  assert.equal(c.status, 'undefined')
  assert.equal(c.reason, 'undefined')
  assert.equal(c.derivative, null)
})

test('导数-30 ln x 于 0：无定义（定义域边界）', () => {
  const c = classifyPoint(Math.log, 0)
  assert.equal(c.status, 'undefined')
  assert.equal(c.reason, 'domain-boundary')
})

test('导数-31 1/x 于 0：无穷间断，不可导', () => {
  const c = classifyPoint((x) => 1 / x, 0)
  assert.equal(c.status, 'undefined')
  assert.equal(c.reason, 'infinite-discontinuity')
})

test('导数-32 x·sin(1/x) 补定义后仍不可导（差商振荡）', () => {
  const f = (x) => (x === 0 ? 0 : x * Math.sin(1 / x))
  const c = classifyPoint(f, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'oscillatory')
})

test('导数-33 x²·sin(1/x) 补定义后在 0 处可导，f′(0) = 0', () => {
  const f = (x) => (x === 0 ? 0 : x * x * Math.sin(1 / x))
  const c = classifyPoint(f, 0)
  assert.equal(c.status, 'differentiable')
  assert.ok(Math.abs(c.derivative) < 0.02, `f′(0) 应接近 0，实际 ${c.derivative}`)
})

test('导数-34 x²·sin(1/x) 的导函数在 0 处不连续', () => {
  const f = (x) => (x === 0 ? 0 : x * x * Math.sin(1 / x))
  const c = classifyPoint(f, 0)
  assert.equal(c.derivativeContinuous, false)
  assert.ok(c.notes.some((n) => n.includes('导函数')))
})

test('导数-35 平滑函数的导函数判为连续', () => {
  const d = checkDerivativeContinuity(Math.exp, 0, 1)
  assert.equal(d.continuous, true)
})

test('导数-36 连续性判据区分「跳跃」与「很陡但连续」', () => {
  assert.equal(inspectContinuity(Math.sign, 0).kind, 'jump')
  assert.equal(inspectContinuity((x) => Math.tanh(1e4 * x), 0).kind, 'continuous')
})

/* ================================================================== */
/* 四、线性近似                                                       */
/* ================================================================== */

test('导数-37 x² 于 1、Δx=0.1：Δy=0.21、dy=0.2、误差 0.01', () => {
  const r = linearApproximation((x) => x * x, 1, 0.1, 2)
  assert.equal(r.ok, true)
  near(r.dy, 0.21, 1e-12)
  near(r.dyLinear, 0.2, 1e-12)
  near(r.error, 0.01, 1e-12)
})

test('导数-38 eˣ 于 0、Δx=0.01：误差约 5.02e-5', () => {
  const r = linearApproximation(Math.exp, 0, 0.01, 1)
  near(r.dy, Math.exp(0.01) - 1, 1e-12)
  near(r.error, Math.exp(0.01) - 1 - 0.01, 1e-12)
})

test('导数-39 线性近似的误差随 Δx 减小按平方下降', () => {
  const a = linearApproximation((x) => x * x, 1, 0.1, 2)
  const b = linearApproximation((x) => x * x, 1, 0.05, 2)
  near(a.error / b.error, 4, 1e-9)
})

test('导数-40 Δx = 0 时 Δy 与 dy 都是 0，误差为 0', () => {
  const r = linearApproximation((x) => x * x, 1, 0, 2)
  assert.equal(r.dy, 0)
  assert.equal(r.dyLinear, 0)
  assert.equal(r.error, 0)
})

test('导数-41 函数在 x+Δx 处无定义时不给 Δy', () => {
  const r = linearApproximation(Math.sqrt, 0.01, -0.1, 2.5)
  assert.equal(r.dy, null)
  assert.equal(r.ok, false)
})

/* ================================================================== */
/* 五、h 扫描                                                         */
/* ================================================================== */

test('导数-42 hSchedule 生成 13 档、从大到小', () => {
  const hs = hSchedule(1, 1e-10, 13)
  assert.equal(hs.length, 13)
  near(hs[0], 1, 1e-12)
  near(hs[12], 1e-10, 1e-12)
  for (let i = 1; i < hs.length; i++) assert.ok(hs[i] < hs[i - 1])
})

test('导数-43 中心差商的误差先降后升（浮点相消）', () => {
  const hs = hSchedule(1, 1e-12, 13)
  const { rows } = sweepQuotient((x) => x * x, 1.6, hs, { reference: 3.2 })
  const errs = rows.map((r) => r.errorCentral).filter((v) => v !== null)
  const min = Math.min(...errs)
  const last = errs[errs.length - 1]
  assert.ok(min < 1e-9, `最小误差应很小，实际 ${min}`)
  assert.ok(last > min * 10, `最后一行应明显回升：last=${last}, min=${min}`)
})

test('导数-44 前向差商误差大致按 O(h) 下降', () => {
  const hs = [0.1, 0.01]
  const { rows } = sweepQuotient((x) => x * x, 1.6, hs, { reference: 3.2 })
  near(rows[0].errorForward / rows[1].errorForward, 10, 1e-6)
})

test('导数-45 没有解析参照值、也没确认可导时，sweep 不编造参照值', () => {
  // 契约在 v0.3.1 收紧：参照值只能来自「预设提供的解析导数」，
  // 或者调用方**明确告知该点可导**之后的数值结果。
  // 旧实现无条件用自适应差分当参照值，于是 |x| 在 0 处会得到
  // 「真实导数 = 0」这种根本不存在的结论，并画出一条假误差曲线。
  const r = sweepQuotient(Math.sin, 0.7, [0.1])
  assert.equal(r.referenceSource, 'none')
  assert.equal(r.reference, null)
  assert.equal(r.hasReference, false)
  assert.ok(r.reason.length > 0, '必须说明「为什么没有参照值」')
  // 差商本身照常给出，只是不给误差列
  near(r.rows[0].central, Math.cos(0.7), 1e-2)
  assert.equal(r.rows[0].errorCentral, null)
  assert.equal(r.rows[0].errorForward, null)
})

/* ================================================================== */
/* 六、导函数采样                                                     */
/* ================================================================== */

test('导数-46 x² 的导函数是一条连续直线，不能被误切断', () => {
  const r = sampleDerivative((x) => x * x, { xmin: -2, xmax: 2, count: 81 })
  assert.equal(r.ok, true)
  assert.equal(r.segments.length, 1)
  for (const x of [-1.5, -0.5, 0.5, 1.5]) {
    const i = r.xs.findIndex((v) => Math.abs(v - x) < 1e-9)
    near(r.ys[i], 2 * x, 1e-6, `f′(${x})`)
  }
})

test('导数-47 |x| 的导函数在 0 处断开，分成两段', () => {
  const r = sampleDerivative(Math.abs, { xmin: -2, xmax: 2, count: 81, breakAt: [0] })
  assert.ok(r.segments.length >= 2)
  const idx = r.xs.findIndex((v) => Math.abs(v) < 1e-12)
  assert.equal(r.ys[idx], null)
})

test('导数-48 sign x 的导函数在 0 处断开', () => {
  const r = sampleDerivative(Math.sign, { xmin: -2, xmax: 2, count: 81, breakAt: [0] })
  assert.ok(r.segments.length >= 2)
  const idx = r.xs.findIndex((v) => Math.abs(v) < 1e-12)
  assert.equal(r.ys[idx], null)
})

test('导数-49 1/x 的导函数在 0 处断开，不得跨过奇点连线', () => {
  const r = sampleDerivative((x) => 1 / x, { xmin: -2, xmax: 2, count: 81 })
  assert.ok(r.segments.length >= 2)
  assert.ok(r.breaks.length >= 1)
})

test('导数-50 √x 在负半轴没有导数值', () => {
  const r = sampleDerivative(Math.sqrt, { xmin: -1, xmax: 4, count: 101, breakAt: [0] })
  for (let i = 0; i < r.xs.length; i++) {
    if (r.xs[i] < -1e-9) assert.equal(r.ys[i], null, `x=${r.xs[i]} 处不应有值`)
  }
  assert.ok(r.segments.some((s) => s.xs[0] > 0))
})

test('导数-51 常数函数的导函数处处为 0，且只有一段', () => {
  const r = sampleDerivative(() => 2, { xmin: -2, xmax: 2, count: 41 })
  assert.equal(r.segments.length, 1)
  for (const y of r.segments[0].ys) assert.ok(Math.abs(y) < 1e-12)
})

/* ================================================================== */
/* 七、符号求导                                                       */
/* ================================================================== */

test('导数-52 符号求导 x² → 2x', () => {
  const s = symbolicDerivative('x^2', { evaluate: (x) => x * x })
  assert.equal(s.ok, true)
  near(s.evaluate(3), 6, 1e-12)
})

test('导数-53 符号求导 sin x → cos x', () => {
  const s = symbolicDerivative('sin(x)', { evaluate: Math.sin })
  assert.equal(s.ok, true)
  near(s.evaluate(0.3), Math.cos(0.3), 1e-12)
})

test('导数-54 符号求导 eˣ → eˣ', () => {
  const s = symbolicDerivative('exp(x)', { evaluate: Math.exp })
  assert.equal(s.ok, true)
  near(s.evaluate(1.2), Math.exp(1.2), 1e-12)
})

test('导数-55 符号求导失败时明确返回 ok=false', () => {
  const s = symbolicDerivative('sign(x)', { evaluate: Math.sign })
  assert.equal(s.ok, false)
  assert.equal(s.evaluate, null)
})

test('导数-56 非法表达式不会抛异常', () => {
  const s = symbolicDerivative('x+', { evaluate: (x) => x })
  assert.equal(s.ok, false)
})

test('导数-57 符号求导结果必须通过数值验证才被接受', () => {
  // abs 的符号导数是 x/|x|，在 ±1 处与数值差分一致
  const s = symbolicDerivative('abs(x)', { evaluate: Math.abs })
  assert.equal(s.ok, true)
  near(s.evaluate(1), 1, 1e-12)
  near(s.evaluate(-1), -1, 1e-12)
})

/* ================================================================== */
/* 八、预设                                                           */
/* ================================================================== */

test('导数-58 12 组预设齐全，id 唯一', () => {
  assert.equal(presets.length, 12)
  const ids = new Set(presets.map((p) => p.id))
  assert.equal(ids.size, 12)
})

test('导数-59 每组预设都有必需字段', () => {
  for (const p of presets) {
    assert.ok(p.id && p.name && p.expr, `${p.id} 缺少 id/name/expr`)
    assert.ok(Number.isFinite(p.x0), `${p.id} 的 x0 无效`)
    assert.ok(Number.isFinite(p.h) && p.h !== 0, `${p.id} 的 h 无效`)
    assert.ok(p.view && p.viewDf, `${p.id} 缺少视窗`)
    assert.ok(Array.isArray(p.questions) && p.questions.length >= 3, `${p.id} 的思考题不足 3 条`)
    assert.ok(typeof p.goal === 'string' && p.goal.length > 0, `${p.id} 缺少教学目标`)
  }
})

test('导数-60 每组预设的基准点都能给出明确判定', () => {
  for (const p of presets) {
    const r = compileExpression(p.expr, null)
    assert.equal(r.ok, true, `${p.id} 的表达式应可编译`)
    const f = p.fn ?? createEvaluator(r.compiled, p.params)
    const c = classifyPoint(f, p.x0)
    assert.ok(
      ['differentiable', 'differentiable-one-sided', 'not-differentiable', 'undefined', 'uncertain'].includes(c.status),
      `${p.id} 返回了未知状态 ${c.status}`
    )
  }
})

test('导数-61 平滑预设的解析导数与数值导数一致', () => {
  for (const id of ['parabola', 'cubic', 'sine', 'exponential', 'logarithm', 'constant']) {
    const p = presets.find((q) => q.id === id)
    const r = compileExpression(p.expr, null)
    const f = createEvaluator(r.compiled, p.params)
    const x = p.x0 === 0 ? 0.7 : p.x0
    const d = adaptiveDerivative(f, x)
    assert.equal(d.ok, true)
    near(d.value, p.exactDf(x), 1e-8, `${id} 的解析导数`)
  }
})

test('导数-62 预设的 f 曲线完整落在视窗内', () => {
  for (const p of presets) {
    const r = compileExpression(p.expr, null)
    const f = p.fn ?? createEvaluator(r.compiled, p.params)
    const { xmin, xmax, ymin, ymax } = p.view
    for (let i = 0; i <= 40; i++) {
      const x = xmin + ((xmax - xmin) * i) / 40
      const y = probe(f, x)
      if (y === null) continue
      assert.ok(
        y >= ymin - 1e-9 && y <= ymax + 1e-9,
        `${p.id} 在 x=${x} 处 f=${y} 超出视窗 [${ymin}, ${ymax}]`
      )
    }
  }
})

/* ==================================================================
 * 九、直接求值采样（画符号导数曲线用）
 * ================================================================== */

test('导数-63 直接求值采样不做差分：分段常值函数保持原值', () => {
  // |x| 的符号导数是 |x|/x，在 ±1 之间跳。若误用数值差分，会得到恒 0。
  const g = (x) => (x < 0 ? -1 : x > 0 ? 1 : Number.NaN)
  const s = sampleValues(g, { xmin: -2, xmax: 2, count: 41, breakAt: [0] })
  assert.equal(s.ok, true)
  const left = s.ys.filter((v) => v !== null && v < 0)
  const right = s.ys.filter((v) => v !== null && v > 0)
  assert.ok(left.length > 5 && right.length > 5, '两侧都应采到点')
  for (const v of left) assert.equal(v, -1)
  for (const v of right) assert.equal(v, 1)
})

test('导数-64 直接求值采样在指定断点处断开，不跨过 0 连线', () => {
  const g = (x) => (x < 0 ? -1 : x > 0 ? 1 : Number.NaN)
  const s = sampleValues(g, { xmin: -2, xmax: 2, count: 41, breakAt: [0] })
  assert.equal(s.segments.length, 2, '应分成左右两段')
  const [a, b] = s.segments
  assert.ok(Math.max(...a.xs) < 0, '左段必须全部在 x < 0')
  assert.ok(Math.min(...b.xs) > 0, '右段必须全部在 x > 0')
  assert.ok(s.breaks.length >= 1)
})

test('导数-65 直接求值采样在无定义处留空，不补值', () => {
  const g = (x) => (x === 0 ? Number.NaN : 1 / x)
  const s = sampleValues(g, { xmin: -1, xmax: 1, count: 21 })
  const at0 = s.xs.findIndex((x) => Math.abs(x) < 1e-12)
  assert.ok(at0 >= 0, '采样点应包含 0')
  assert.equal(s.ys[at0], null)
})

test('导数-66 平滑函数的符号导数曲线与其解析式逐点一致', () => {
  const sym = symbolicDerivative('x^3', { evaluate: (x) => x ** 3 })
  assert.equal(sym.ok, true)
  const s = sampleValues(sym.evaluate, { xmin: -2, xmax: 2, count: 41 })
  assert.equal(s.segments.length, 1, '3x² 应是一条连续曲线')
  for (let i = 0; i < s.xs.length; i++) {
    if (s.ys[i] === null) continue
    near(s.ys[i], 3 * s.xs[i] ** 2, 1e-9, `x=${s.xs[i]} 处的符号导数`)
  }
})

test('导数-67 画符号导数曲线必须直接求值，不能再差分一次', () => {
  // |x| 的符号导数是 g(x) = |x|/x，分段常值。
  // 若拿 sampleDerivative 去画 g（即对 g 再做一次差分），结果恒为 0，
  // 画出来是一条假的水平线；sampleValues 直接求值才得到真正的 ±1。
  const g = (x) => (x < 0 ? -1 : x > 0 ? 1 : Number.NaN)
  const wrong = sampleDerivative(g, { xmin: -2, xmax: 2, count: 41, breakAt: [0] })
  const right = sampleValues(g, { xmin: -2, xmax: 2, count: 41, breakAt: [0] })
  const wrongBig = wrong.ys.filter((v) => v !== null && Math.abs(v) > 0.5).length
  const rightBig = right.ys.filter((v) => v !== null && Math.abs(v) > 0.5).length
  assert.equal(wrongBig, 0, '对分段常值再差分会得到 0（这正是当初画错的原因）')
  assert.ok(rightBig > 10, '直接求值应给出 ±1')
})

/* ================================================================== */
/* 八、v0.3.1 回归：绝对大小阈值                                      */
/* ================================================================== */

test('导数-68 常数函数 1e9 在 0 处连续，且导数为 0', () => {
  const f = () => 1e9
  const c = inspectContinuity(f, 0)
  assert.equal(c.kind, 'continuous', '1e9 的常数函数当然是连续的')
  const p = classifyPoint(f, 0)
  assert.equal(p.status, 'differentiable')
  assert.equal(p.derivative, 0)
})

test('导数-69 1e9 + x 在 0 处导数为 1（不能被 |f| 的大小干扰）', () => {
  const f = (x) => 1e9 + x
  assert.equal(inspectContinuity(f, 0).kind, 'continuous')
  const c = classifyPoint(f, 0)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 1, 1e-6)
})

test('导数-70 1e11·x 在 0 处导数为 1e11（大导数不是「无界」）', () => {
  const c = classifyPoint((x) => 1e11 * x, 0)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 1e11, 1e-9)
  assert.equal(c.leftKind, 'ok')
  assert.equal(c.rightKind, 'ok')
})

test('导数-71 exp(x) 在 x = 21 处连续且导数为 e²¹', () => {
  const f = Math.exp
  assert.equal(inspectContinuity(f, 21).kind, 'continuous', 'f ≈ 1.3e9 不代表无穷间断')
  const c = classifyPoint(f, 21)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, Math.exp(21), 1e-8)
})

test('导数-72 无界判定只看跨尺度趋势：常值大函数不得判无穷间断', () => {
  const c = inspectContinuity(() => 1e9, 0)
  assert.equal(c.kind, 'continuous')
  assert.notEqual(c.kind, 'infinite')
  // 真正的无穷间断仍然要判出来
  assert.equal(inspectContinuity((x) => 1 / (x * x), 0).kind, 'infinite')
})

/* ================================================================== */
/* 九、v0.3.1 回归：小幅度不可导函数                                  */
/* ================================================================== */

test('导数-73 1e-5·|x| 在 0 处不可导', () => {
  const c = classifyPoint((x) => 1e-5 * Math.abs(x), 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'corner')
})

test('导数-74 1e-8·|x| 在 0 处不可导', () => {
  const c = classifyPoint((x) => 1e-8 * Math.abs(x), 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'corner')
})

test('导数-75 |x| 的非零缩放不改变可导性', () => {
  for (const k of [1e-8, 1e-6, 1e-3, 1, 1e3, 1e6]) {
    const c = classifyPoint((x) => k * Math.abs(x), 0)
    assert.equal(c.status, 'not-differentiable', `缩放 ${k} 后仍应在 0 处不可导`)
    assert.equal(c.reason, 'corner', `缩放 ${k} 后应判为尖角`)
    // 左右导数必须是 ±k
    near(c.left, -k, 1e-6, `缩放 ${k} 的左导数`)
    near(c.right, k, 1e-6, `缩放 ${k} 的右导数`)
  }
})

/* ================================================================== */
/* 十、v0.3.1 回归：高频正弦与中心/单侧一致性                          */
/* ================================================================== */

test('导数-76 sin(1000x) 在 0 处导数为 1000（曾经给出 273）', () => {
  const c = classifyPoint((x) => Math.sin(1000 * x), 0)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 1000, 1e-6)
  near(c.left, 1000, 1e-6)
  near(c.right, 1000, 1e-6)
})

test('导数-77 不同频率的 sin(kx) 在 0 处导数都等于 k', () => {
  for (const k of [1, 10, 100, 500, 1000, 5000]) {
    const c = classifyPoint((x) => Math.sin(k * x), 0)
    assert.equal(c.status, 'differentiable', `k=${k} 应可导`)
    near(c.derivative, k, 1e-6, `k=${k}`)
  }
})

test('导数-78 自适应导数不得只因外推得到有限值就宣称收敛', () => {
  const a = adaptiveDerivative((x) => Math.sin(1000 * x), 0)
  assert.equal(a.ok, true)
  near(a.value, 1000, 1e-6)
  // 收敛结果必须附一个可解释的误差估计
  assert.ok(Number.isFinite(a.error))
})

/* ================================================================== */
/* 十一、v0.3.1 回归：定义域边界附近的点                               */
/* ================================================================== */

test('导数-79 log(x) 在 x = 1e-5 处可导，导数为 1e5', () => {
  const c = classifyPoint(Math.log, 1e-5)
  assert.equal(c.status, 'differentiable', '初始窗口跨过边界不等于该点就是端点')
  near(c.derivative, 1e5, 1e-5)
})

test('导数-80 sqrt(x) 在 x = 1e-8 处可导，导数为 5000', () => {
  const c = classifyPoint(Math.sqrt, 1e-8)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 5000, 1e-5)
})

test('导数-81 sqrt(x) 在 0 处仍然是定义域端点，不因窗口收缩而改变', () => {
  const c = inspectContinuity(Math.sqrt, 0)
  assert.equal(c.kind, 'boundary')
  assert.equal(c.definedSide, 'right')
})

test('导数-82 log(x) 在 0 处仍然是定义域边界，不是「垂直切线」', () => {
  const c = classifyPoint(Math.log, 0)
  assert.equal(c.status, 'undefined')
  assert.equal(c.reason, 'domain-boundary')
})

/* ================================================================== */
/* 十二、v0.3.1 回归：陡峭但连续的函数                                 */
/* ================================================================== */

test('导数-83 tanh(1e6·x) 在 0 处不得被判成跳跃间断', () => {
  const f = (x) => Math.tanh(1e6 * x)
  const c = inspectContinuity(f, 0)
  assert.notEqual(c.kind, 'jump', '极陡的连续过渡不是跳跃间断')
  assert.equal(c.kind, 'continuous')
})

test('导数-84 tanh(1e6·x) 在 0 处可导，导数为 1e6（或明确判为不确定）', () => {
  const f = (x) => Math.tanh(1e6 * x)
  const c = classifyPoint(f, 0)
  // 允许「不确定」，但绝不允许给出错误的确定性结论
  assert.notEqual(c.reason, 'discontinuous')
  if (c.status === 'differentiable') {
    near(c.derivative, 1e6, 1e-4)
  } else {
    assert.equal(c.status, 'uncertain')
  }
})

/* ================================================================== */
/* 十三、v0.3.1 回归：浮点边界                                         */
/* ================================================================== */

test('导数-85 x + Δx === x 时差商必须失败，不得返回斜率 0', () => {
  const x = 1e17
  const f = (t) => t * t
  for (const side of ['left', 'right', 'central']) {
    const r = differenceQuotient(f, x, 1, { side })
    assert.equal(r.ok, false, `${side} 方向不得成功`)
    assert.equal(r.quotient, null)
    assert.ok(/浮点分辨率/.test(r.reason), `原因应说明浮点分辨率，实际：${r.reason}`)
  }
})

test('导数-86 函数值溢出成 Infinity 时差商返回明确异常', () => {
  const r = differenceQuotient((x) => (x === 0 ? Number.POSITIVE_INFINITY : x), 0, 1e-3, {
    side: 'central'
  })
  assert.equal(r.ok, false)
  assert.equal(r.quotient, null)
  assert.ok(r.reason.length > 0)
})

test('导数-87 adaptiveDerivative 在函数无定义的点不得返回正常导数', () => {
  for (const [name, f, x] of [
    ['1/x 于 0', (t) => 1 / t, 0],
    ['x² 于 0（可去洞）', (t) => (t === 0 ? Number.NaN : t * t), 0],
    ['sqrt 于 −1', Math.sqrt, -1]
  ]) {
    const a = adaptiveDerivative(f, x)
    assert.equal(a.ok, false, `${name} 不得给出导数`)
    assert.equal(a.value, null, `${name} 不得给出数值`)
  }
})

test('导数-88 linearApproximation 在 x + Δx === x 时明确失败', () => {
  const x = 1e17
  const r = linearApproximation((t) => t * t, x, 1, 2 * x)
  assert.equal(r.ok, false)
  assert.equal(r.dy, null)
  assert.equal(r.error, null)
  assert.ok(/浮点分辨率/.test(r.reason), `原因应说明浮点分辨率，实际：${r.reason}`)
})

test('导数-89 linearApproximation 在 Δy 被舍入成 0 时标注 degraded', () => {
  // f 的量级是 1e16，ulp 约 2；Δx = 1e-9 时真实增量只有 1e-18，
  // 在双精度下完全被吃掉，f(x+Δx) 与 f(x) 逐位相同 ⇒ Δy = 0。
  // 而线性主部 f′(x)·Δx = 1e6·1e-9 = 1e-3 明显不为 0。
  // 这时 Δy 的绝对值已经没有意义，必须标注出来，不能当成「误差 = −1e-3」。
  const f = (t) => 1e16 + t * t
  const r = linearApproximation(f, 0, 1e-9, 1e6)
  assert.equal(r.ok, true)
  assert.equal(r.dy, 0, '增量在双精度下被舍入成 0')
  assert.notEqual(r.dyLinear, 0)
  assert.equal(r.degraded, true, 'Δy 被舍入成 0 时必须标注')
  assert.ok(/舍入|相消/.test(r.reason), `原因应说明相消，实际：${r.reason}`)
})

/* ================================================================== */
/* 十四、v0.3.1 回归：振荡预设与补定义                                */
/* ================================================================== */

const oscSquare = (x) => (x === 0 ? 0 : x * x * Math.sin(1 / x))
const oscLinear = (x) => (x === 0 ? 0 : x * Math.sin(1 / x))

test('导数-90 x²·sin(1/x) 补定义后 f′(0) = 0（不再满足于「小于 0.02」）', () => {
  const c = classifyPoint(oscSquare, 0)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 0, 1e-6, 'f′(0) 必须真的接近 0')
  assert.equal(c.leftKind, 'ok')
  assert.equal(c.rightKind, 'ok')
})

test('导数-91 x²·sin(1/x) 的导函数在 0 处不连续', () => {
  const c = classifyPoint(oscSquare, 0)
  assert.equal(c.derivativeContinuous, false)
})

test('导数-92 x·sin(1/x) 补定义后差商振荡，仍然不可导', () => {
  const c = classifyPoint(oscLinear, 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'oscillatory')
})

test('导数-93 振荡预设的严格结论字段必须齐全且自洽', () => {
  const p = presets.find((v) => v.id === 'osc-square')
  assert.ok(p, '必须存在 osc-square 预设')
  assert.ok(p.known, '必须提供手推的严格结论')
  assert.equal(p.known.derivativeAtPatch, 0)
  assert.equal(p.known.derivativeContinuous, false)
  assert.equal(p.known.patchOnlyAtPoint, true)
  assert.ok(p.known.derivativeAtPatchTex.includes('\\lim'), '严格结论应给出极限过程')
  assert.ok(p.known.facts.length >= 3, '至少列出三条结论')
  assert.ok(
    p.known.facts.some((f) => f.includes('只作用于')),
    '必须说明补定义只作用于指定点'
  )
})

test('导数-94 补定义只作用于指定点，邻点函数值不变', () => {
  const p = presets.find((v) => v.id === 'osc-square')
  assert.ok(p.fn)
  // 原始函数在 0 处无定义
  assert.ok(Number.isNaN(p.fn(0)))
  // 补定义点本身有值
  assert.equal(p.patch.x, 0)
  assert.equal(p.patch.y, 0)
  // 邻点值与解析式一致（补定义不能把一整段区间都改成 0）
  for (const x of [1e-3, 1e-6, -1e-4]) {
    near(p.fn(x), x * x * Math.sin(1 / x), 1e-12, `x=${x}`)
    assert.notEqual(p.fn(x), 0, `x=${x} 不应被补定义抹平`)
  }
})

/* ================================================================== */
/* 十五、v0.3.1 回归：误差分析不得造假                                */
/* ================================================================== */

test('导数-95 |x| 预设的 exactDf 在 0 处必须是 NaN，不能是 0', () => {
  const p = presets.find((v) => v.id === 'absolute')
  assert.ok(p)
  assert.ok(Number.isNaN(p.exactDf(0)), '0 处不可导，解析导数必须是 NaN')
  assert.equal(p.exactDf(-2), -1)
  assert.equal(p.exactDf(2), 1)
})

test('导数-96 不可导点的 sweep 不提供参照值、不生成误差列', () => {
  const r = sweepQuotient(Math.abs, 0, hSchedule(1, 1e-8, 6), { differentiable: false })
  assert.equal(r.reference, null)
  assert.equal(r.referenceSource, 'none')
  assert.equal(r.hasReference, false)
  assert.ok(r.reason.includes('不可导'))
  for (const row of r.rows) {
    assert.equal(row.errorForward, null)
    assert.equal(row.errorBackward, null)
    assert.equal(row.errorCentral, null)
  }
  // 差商本身仍可展示：中心差商恒为 0，前向 +1、后向 −1
  for (const row of r.rows) {
    assert.equal(row.central, 0)
    assert.equal(row.forward, 1)
    assert.equal(row.backward, -1)
  }
})

test('导数-97 确认可导时才用数值结果作参照值，并标注来源', () => {
  const r = sweepQuotient(Math.sin, 0.7, [0.1], { differentiable: true })
  assert.equal(r.referenceSource, 'adaptive')
  assert.equal(r.hasReference, true)
  near(r.reference, Math.cos(0.7), 1e-6)
  assert.ok(Number.isFinite(r.rows[0].errorCentral))
})

test('导数-98 解析参照值优先于数值参照值', () => {
  const r = sweepQuotient(Math.sin, 0.7, [0.1], { reference: Math.cos(0.7), differentiable: true })
  assert.equal(r.referenceSource, 'exact')
  assert.equal(r.reference, Math.cos(0.7))
})

/* ================================================================== */
/* 十六、v0.3.1 回归：导函数绘图                                      */
/* ================================================================== */

test('导数-99 sin(20x) 的导函数不得被切成碎段', () => {
  const r = sampleDerivative((x) => Math.sin(20 * x), { xmin: -3, xmax: 3, count: 401 })
  assert.equal(r.segments.length, 1, `应是一整段，实际被切成 ${r.segments.length} 段`)
  assert.equal(r.ys.filter((v) => v === null).length, 0)
})

test('导数-100 |x| 的导函数在 0 处必须断开成两段', () => {
  const r = sampleDerivative(Math.abs, { xmin: -2, xmax: 2, count: 81 })
  assert.equal(r.segments.length, 2)
  assert.ok(r.breaks.some((b) => Math.abs(b.x) < 1e-9), '断点应落在 0 附近')
})

test('导数-101 小幅度 1e-6·|x| 的导函数同样在 0 处断开', () => {
  const r = sampleDerivative((x) => 1e-6 * Math.abs(x), { xmin: -2, xmax: 2, count: 81 })
  assert.equal(r.segments.length, 2, '幅度小不代表没有尖角')
  assert.ok(r.breaks.some((b) => Math.abs(b.x) < 1e-9))
})

test('导数-102 数值很大但连续的导函数不得被切断', () => {
  const r = sampleValues((x) => 1e6 * Math.cos(x), { xmin: -3, xmax: 3, count: 201 })
  assert.equal(r.segments.length, 1, '1e6·cos x 连续，不能被当成跳变')
})

test('导数-103 sampleValues 在真实跳变处断开', () => {
  const r = sampleValues((x) => Math.sign(x), { xmin: -2, xmax: 2, count: 81 })
  assert.equal(r.segments.length, 2)
  assert.ok(r.breaks.some((b) => Math.abs(b.x) < 1e-9))
})

test('导数-104 采样结果始终暴露 isolated 数组，不静默丢弃孤立值', () => {
  for (const r of [
    sampleDerivative(Math.abs, { xmin: -2, xmax: 2, count: 81 }),
    sampleValues((x) => Math.sign(x), { xmin: -2, xmax: 2, count: 81 })
  ]) {
    assert.ok(Array.isArray(r.isolated), '必须提供 isolated 数组')
  }
})

/* ================================================================== */
/* 十七、v0.3.1 回归：教学内容与预设自洽性                            */
/* ================================================================== */

test('导数-105 eˣ 预设说明 f′ = f 的通解是 C·eˣ', () => {
  const p = presets.find((v) => v.id === 'exponential')
  assert.ok(p.goal.includes('C'), '必须提到任意常数 C')
  assert.ok(p.goal.includes('通解'), '必须说明这是通解')
  assert.ok(!/相差常数意义下/.test(p.goal), '不能再说「相差常数」')
})

test('导数-106 sign x 预设说明左右差商同号趋向 +∞', () => {
  const p = presets.find((v) => v.id === 'sign')
  assert.ok(p.goal.includes('同号'), '必须指出左右差商同号')
  // 用数值核实这句话：sign 0 = 0，两侧差商都是 1/h → +∞
  for (const h of [1e-2, 1e-4]) {
    const l = oneSidedDerivative(Math.sign, 0, 'left', { h0: h })
    const r = oneSidedDerivative(Math.sign, 0, 'right', { h0: h })
    assert.equal(l.status, 'infinite')
    assert.equal(r.status, 'infinite')
    assert.ok(l.sign > 0, '左差商应为正')
    assert.ok(r.sign > 0, '右差商应为正')
  }
})

test('导数-107 每个预设的 exactDf 在其基准点处要么有限、要么明确为 NaN', () => {
  for (const p of presets) {
    if (typeof p.exactDf !== 'function') continue
    const v = p.exactDf(p.x0)
    assert.ok(
      Number.isFinite(v) || Number.isNaN(v),
      `预设 ${p.id} 在 x₀ = ${p.x0} 处的解析导数必须是有限数或 NaN，实际 ${v}`
    )
  }
})

test('导数-108 预设的 breaks 必须真的落在不可导或未定义的点上', () => {
  for (const p of presets) {
    if (!Array.isArray(p.breaks)) continue
    for (const b of p.breaks) {
      const f = p.fn ?? ((x) => p.exactDf(x))
      // 断点处要么函数无定义，要么不可导
      const c = classifyPoint(p.fn ?? f, b)
      const ok =
        c.status === 'undefined' ||
        c.status === 'not-differentiable' ||
        c.status === 'differentiable-one-sided' ||
        c.status === 'uncertain'
      assert.ok(ok, `预设 ${p.id} 的断点 ${b} 被判为 ${c.status}/${c.reason}`)
    }
  }
})

/* ================================================================== */
/* 十一、v0.4.0 开发前的六条小范围修复（#109–#120）                    */
/* ================================================================== */

test('导数-109 补定义只作用于 x === patch.x 这一个点，邻点保持原函数的取值', () => {
  // (1) 原函数在邻点有值：补定义不得把这些点改成补定义值
  const raw = (x) => (x === 0 ? NaN : x * x * Math.sin(1 / x))
  const g = withPatch(raw, { x: 0, y: 0 })
  assert.equal(g(0), 0, '补定义点上必须取补定义值')
  for (const dx of [5e-13, -5e-13, 1e-12, -1e-12, 1e-9, 1e-6]) {
    const v = g(dx)
    assert.equal(
      v,
      raw(dx),
      `x = ${dx} 必须保持原函数取值（补定义不是给一段区间赋值），实际得到 ${v}`
    )
  }

  // (2) 原函数在邻点无定义：补定义之后这些点仍然必须无定义
  const logRaw = (x) => (x > 0 ? Math.log(x) : NaN)
  const h = withPatch(logRaw, { x: 0, y: 0 })
  assert.equal(h(0), 0)
  for (const dx of [-5e-13, -1e-12, -1e-9]) {
    assert.ok(Number.isNaN(h(dx)), `x = ${dx} 不在 ln x 的定义域内，补定义不得把它变成有值`)
  }
})

test('导数-110 补定义在 |x| 很大时也精确命中该点，不会被 ulp 吃掉', () => {
  // x = 1e6 时 ulp ≈ 1.16e-10，比旧实现的 1e-12 容差大两个数量级：
  // 用 |x − patch.x| < 1e-12 永远命中不了，而 x === patch.x 一定命中。
  const raw = (x) => x
  const g = withPatch(raw, { x: 1e6, y: -1 })
  assert.equal(g(1e6), -1)
  assert.equal(g(1e6 + 1e-9), 1e6 + 1e-9)
  assert.equal(g(1e6 - 1e-9), 1e6 - 1e-9)
})

test('导数-111 无效的补定义参数不改变原函数', () => {
  const raw = (x) => x * x
  assert.equal(withPatch(raw, null)(3), 9)
  assert.equal(withPatch(raw, { x: NaN, y: 0 })(3), 9)
  assert.equal(withPatch(raw, { x: 0, y: Infinity })(3), 9)
  assert.equal(withPatch(null, { x: 0, y: 0 }), null)
})

test('导数-112 补定义包装后的函数在 0 处仍可导，且 f′(0) = 0', () => {
  const raw = (x) => (x === 0 ? NaN : x * x * Math.sin(1 / x))
  const g = withPatch(raw, { x: 0, y: 0 })
  const c = classifyPoint(g, 0)
  assert.equal(c.status, 'differentiable')
  near(c.derivative, 0, 1e-6)
})

test('导数-113 1e9 + x 的导函数恒为 1 且连续（旧实现误判为不连续）', () => {
  const f = (x) => 1e9 + x
  const r = checkDerivativeContinuity(f, 0, 1)
  assert.notEqual(r.continuous, false, `不得判为不连续，实际 deviation=${r.deviation}`)
  assert.equal(r.continuous, true)
})

test('导数-114 tanh(1e6·x) 的导函数连续（旧实现误判为不连续）', () => {
  const f = (x) => Math.tanh(1e6 * x)
  const r = checkDerivativeContinuity(f, 0, 1e6)
  assert.notEqual(r.continuous, false)
  assert.equal(r.continuous, true)
})

test('导数-115 x²·sin(1/x) 的导函数在 0 处判为不连续', () => {
  const f = (x) => (x === 0 ? 0 : x * x * Math.sin(1 / x))
  const r = checkDerivativeContinuity(f, 0, 0)
  assert.equal(r.continuous, false)
})

test('导数-116 无法可靠判断时返回 null，不得直接判为不连续', () => {
  // 分辨率不足：x ± d 在双精度下等于 x
  const r1 = checkDerivativeContinuity((x) => 1e16 + x, 0, 1)
  assert.equal(r1.continuous, null)
  assert.ok(typeof r1.note === 'string' && r1.note.length > 0)

  // 参数无效
  assert.equal(checkDerivativeContinuity((x) => x, NaN, 1).continuous, null)
  assert.equal(checkDerivativeContinuity((x) => x, 0, NaN).continuous, null)

  // 定义域受限：函数在邻域里根本取不到值
  const r2 = checkDerivativeContinuity((x) => (x > 0 ? Math.log(x) : NaN), 0.5, 2)
  assert.ok(r2.continuous === null || r2.continuous === true, `实际 ${r2.continuous}`)
})

test('导数-117 1 + 1e-6·|x| 在 0 处是尖角，不能被函数值量级抬宽容差', () => {
  const c = classifyPoint((x) => 1 + 1e-6 * Math.abs(x), 0)
  assert.equal(c.status, 'not-differentiable')
  assert.equal(c.reason, 'corner')
  assert.equal(c.derivative, null)
  near(c.left, -1e-6, 1e-11)
  near(c.right, 1e-6, 1e-11)
})

test('导数-118 f(x) = x 在 1e16 处是「浮点分辨率不足」，不是孤立点', () => {
  const c = classifyPoint((x) => x, 1e16)
  assert.equal(c.status, 'uncertain')
  assert.equal(c.reason, 'resolution-limited')
  assert.equal(c.derivative, null)
  assert.ok(c.notes.some((n) => n.includes('分辨率')))
  assert.ok(c.notes.some((n) => n.includes('不是数学上的孤立点')))
})

test('导数-119 log(x) 的解析导数只在 x > 0 时给出，不越界外推', () => {
  const p = presets.find((v) => v.id === 'logarithm')
  assert.ok(p, '必须存在 logarithm 预设')
  assert.equal(p.exactDf(2), 0.5)
  for (const x of [0, -1, -3]) {
    assert.ok(
      !Number.isFinite(p.exactDf(x)),
      `x = ${x} 不在 ln x 的定义域内，不得返回解析导数，实际 ${p.exactDf(x)}`
    )
  }
  assert.ok(p.exactDfTex.includes('x>0'), '解析导数公式必须标明定义域 x > 0')
})

test('导数-120 二阶误差「缩小 100 倍」的表述必须带上成立条件', () => {
  const flat = JSON.stringify(theory)
  assert.ok(flat.includes('f″(x₀) ≠ 0') || flat.includes('f″(x₀) = 0'), '必须说明二阶项是否为 0 的影响')
  assert.ok(flat.includes('渐近'), '必须说明「已进入渐近范围」这一前提')
  // 不允许出现不带条件的断言
  assert.ok(
    !flat.includes('误差应大约缩小 100 倍'),
    '不得保留「误差应大约缩小 100 倍」这种无条件断言'
  )
})
