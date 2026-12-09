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
  symbolicDerivative
} from '../src/core/differentiation.js'
import { compileExpression, createEvaluator } from '../src/core/expression.js'
import { presets } from '../src/experiments/derivative/presets.js'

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

test('导数-45 没有解析参照值时，sweep 标注参照来源为 adaptive', () => {
  const { referenceSource, reference } = sweepQuotient(Math.sin, 0.7, [0.1])
  assert.equal(referenceSource, 'adaptive')
  near(reference, Math.cos(0.7), 1e-9)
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
