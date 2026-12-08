/**
 * 数学内核单元测试（不依赖浏览器 / Vue / JSXGraph）
 * 运行：npm test
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { compileExpression, createEvaluator, normalize } from '../src/core/expression.js'
import { buildCurve, analyzeCurve, estimateLimit, sampleCurve } from '../src/core/analysis.js'
import { expressionToTex, formatNumber } from '../src/core/latex.js'

const VIEW = { xmin: -12, xmax: 12, yMin: -8, yMax: 8, count: 1201 }

function ev(expr, params = { a: 1, b: 1, c: 0 }) {
  const r = compileExpression(expr, null)
  assert.equal(r.ok, true, `表达式应可编译: ${expr} → ${r.message || ''}`)
  return createEvaluator(r.compiled, params)
}

// ---------------------------------------------------------------- 解析
test('解析：多项式与隐式乘法', () => {
  const r = compileExpression('x^2-3x+2')
  assert.equal(r.ok, true)
  const f = createEvaluator(r.compiled, { a: 1, b: 1, c: 0 })
  assert.equal(f(0), 2)
  assert.equal(f(1), 0)
  assert.equal(f(2), 0)
})

test('解析：常用别名被规范化', () => {
  assert.equal(normalize('ln(x)').text, 'log(x)')
  assert.equal(normalize('lg(x)').text, 'log10(x)')
  assert.equal(normalize('tg(x)').text, 'tan(x)')
  assert.equal(normalize('x²').text, 'x^2')
  assert.equal(normalize('y = 2*x').text, '2*x')
})

test('解析：错误输入被拦截', () => {
  assert.equal(compileExpression('').ok, false)
  assert.equal(compileExpression('x^').code, 'SYNTAX')
  assert.equal(compileExpression('sin x').code, 'FUNC_NO_CALL')
  assert.equal(compileExpression('f(x)=x^2').code, 'ASSIGNMENT')
  assert.equal(compileExpression('x=1').code, 'ASSIGNMENT')
  assert.equal(compileExpression('t^2').code, 'UNKNOWN_SYMBOL')
  assert.equal(compileExpression('foo(x)').code, 'UNKNOWN_FUNCTION')
  assert.equal(compileExpression('x>1').code, 'UNSUPPORTED_NODE')
})

test('解析：参数 a/b/c 被识别', () => {
  const r = compileExpression('a*sin(b*x+c)')
  assert.equal(r.ok, true)
  assert.deepEqual([...r.usedParams].sort(), ['a', 'b', 'c'])
  const f = createEvaluator(r.compiled, { a: 2, b: 1, c: 0 })
  assert.ok(Math.abs(f(Math.PI / 2) - 2) < 1e-12)
})

test('解析：函数名白名单与常量', () => {
  assert.equal(compileExpression('sqrt(x)+exp(x)+abs(x)').ok, true)
  assert.equal(compileExpression('2*pi*x').ok, true)
  assert.equal(compileExpression('e^x').ok, true)
})

// ---------------------------------------------------------------- 采样与分段
test('采样：连续函数只有一段', () => {
  const f = ev('x^2')
  const { segments } = sampleCurve(f, VIEW)
  assert.equal(segments.length, 1)
  assert.ok(segments[0].xs.length > 1000)
})

test('采样：1/x 被切成两段，且识别出无穷间断点', () => {
  const f = ev('1/x')
  const curve = buildCurve(f, VIEW)
  assert.equal(curve.segments.length, 2)
  assert.equal(curve.discontinuities.length, 1)
  assert.equal(curve.discontinuities[0].type, 'infinite')
  assert.ok(Math.abs(curve.discontinuities[0].x) < 1e-6)
})

test('采样：tan(x) 在 π/2 附近识别为无穷间断点', () => {
  const f = ev('tan(x)')
  const curve = buildCurve(f, VIEW)
  const near = curve.discontinuities.filter((d) => Math.abs(d.x - Math.PI / 2) < 0.05)
  assert.equal(near.length, 1, '应找到 x=π/2 处的间断点')
  assert.equal(near[0].type, 'infinite')
})

test('采样：sin(x)/x 在 0 处是可去间断点，极限为 1', () => {
  const f = ev('sin(x)/x')
  const curve = buildCurve(f, VIEW)
  const d = curve.discontinuities.find((item) => Math.abs(item.x) < 1e-6)
  assert.ok(d, '应识别出 x=0 处的间断点')
  assert.equal(d.type, 'removable')
  assert.ok(Math.abs(d.right.value - 1) < 1e-3)
  assert.equal(d.defined, false)
})

test('采样：abs(x)/x 在 0 处是跳跃间断点', () => {
  const f = ev('abs(x)/x')
  const curve = buildCurve(f, VIEW)
  const d = curve.discontinuities.find((item) => Math.abs(item.x) < 1e-6)
  assert.ok(d, '应识别出 x=0 处的间断点')
  assert.equal(d.type, 'jump')
  assert.ok(d.left.value < 0 && d.right.value > 0)
})

test('采样：1/(x^2-1) 有两个无穷间断点', () => {
  const f = ev('1/(x^2-1)')
  const curve = buildCurve(f, VIEW)
  const xs = curve.discontinuities.map((d) => d.x).sort((a, b) => a - b)
  assert.equal(xs.length, 2)
  assert.ok(Math.abs(xs[0] + 1) < 0.02)
  assert.ok(Math.abs(xs[1] - 1) < 0.02)
})

test('采样：连续函数不会被误判为间断', () => {
  for (const expr of ['x^3', 'sin(x)', 'exp(x)', 'x^5/1000', 'x*sin(x)']) {
    const curve = buildCurve(ev(expr), VIEW)
    assert.equal(curve.discontinuities.length, 0, `${expr} 不应有间断点`)
  }
})

test('定义域：ln(x) 在 x<=0 处无定义', () => {
  const f = ev('log(x)')
  const curve = buildCurve(f, VIEW)
  assert.equal(curve.segments.length, 1)
  assert.ok(curve.segments[0].xs[0] > 0)
  assert.ok(curve.undefinedRatio > 0.45 && curve.undefinedRatio < 0.55)
})

test('定义域：1/x 的区间端点被吸附到 0', () => {
  const curve = buildCurve(ev('1/x'), VIEW)
  assert.equal(curve.domain.length, 2)
  assert.ok(Math.abs(curve.domain[0].b) < 1e-6)
  assert.ok(Math.abs(curve.domain[1].a) < 1e-6)
})

test('定义域：采样点没有正好落在奇点上时也不能并成一段', () => {
  // count 为偶数时 x=0 不会被采到，这里专门回归这个坑
  const evenView = { ...VIEW, count: 784 }
  const curve = buildCurve(ev('1/x'), evenView)
  assert.equal(curve.segments.length, 2, '1/x 应被切成两段')
  assert.equal(curve.domain.length, 2, '1/x 的定义域应是两个区间')
  assert.ok(curve.discontinuities.some((d) => Math.abs(d.x) < 0.03))
})

test('采样：偶数采样点下 tan(x) 仍然识别出无穷间断点', () => {
  const curve = buildCurve(ev('tan(x)'), { ...VIEW, count: 784 })
  const near = curve.discontinuities.filter((d) => Math.abs(d.x - Math.PI / 2) < 0.05)
  assert.equal(near.length, 1)
  assert.equal(near[0].type, 'infinite')
})

// ---------------------------------------------------------------- 零点与极值
test('分析：x^2-4 的零点为 ±2', () => {
  const f = ev('x^2-4')
  const curve = buildCurve(f, VIEW)
  const { roots } = analyzeCurve(f, curve.segments, VIEW)
  assert.equal(roots.length, 2)
  assert.ok(Math.abs(roots[0].x + 2) < 1e-6)
  assert.ok(Math.abs(roots[1].x - 2) < 1e-6)
})

test('分析：x^2 在 0 处取极小值', () => {
  const f = ev('x^2')
  const curve = buildCurve(f, VIEW)
  const { extrema } = analyzeCurve(f, curve.segments, VIEW)
  const min = extrema.find((e) => e.kind === 'min')
  assert.ok(min, '应找到极小值')
  assert.ok(Math.abs(min.x) < 1e-4)
  assert.ok(Math.abs(min.y) < 1e-8)
})

test('分析：sin(x) 在视窗内有多个极值', () => {
  const f = ev('sin(x)')
  const curve = buildCurve(f, VIEW)
  const { extrema } = analyzeCurve(f, curve.segments, VIEW)
  assert.ok(extrema.length >= 3, `极值点数量应 ≥3，实际 ${extrema.length}`)
  const max = extrema.find((e) => e.kind === 'max' && Math.abs(e.x - Math.PI / 2) < 0.01)
  assert.ok(max, '应在 π/2 处找到极大值')
})

// ---------------------------------------------------------------- 极限
test('极限：1/x 在 0+ 处为 +∞，0- 处为 -∞', () => {
  const f = ev('1/x')
  assert.equal(estimateLimit(f, 0, 1, 0.05).kind, 'infinite')
  assert.ok(estimateLimit(f, 0, 1, 0.05).sign > 0)
  assert.ok(estimateLimit(f, 0, -1, 0.05).sign < 0)
})

test('极限：sin(x)/x 在 0 处为 1', () => {
  const f = ev('sin(x)/x')
  const lim = estimateLimit(f, 0, 1, 0.05)
  assert.equal(lim.kind, 'finite')
  assert.ok(Math.abs(lim.value - 1) < 1e-6)
})

// ---------------------------------------------------------------- 分母求根
/**
 * 完整走一遍控制器的流程：编译表达式 → 抽出分母 → 编译分母 → buildCurve。
 * 采样点很难刚好落在单点奇点上，所以这条链路必须单独覆盖。
 */
function build(expr, params = { a: 1, b: 1, c: 0 }, view = VIEW) {
  const r = compileExpression(expr, null)
  assert.equal(r.ok, true, `表达式应可编译: ${expr} → ${r.message || ''}`)
  const f = createEvaluator(r.compiled, params)
  const denominators = (r.denominators ?? []).map((node) =>
    createEvaluator(node.compile(), params)
  )
  return { f, curve: buildCurve(f, { ...view, denominators }) }
}

test('分母：sin(x)/x 在 x=0 是 1 阶可去间断点', () => {
  // 偶数采样点曾经刚好跳过 x=0，导致漏判；这里固定复现这个坑
  for (const count of [500, 784, 1201]) {
    const { curve } = build('sin(x)/x', undefined, { ...VIEW, count })
    assert.equal(curve.discontinuities.length, 1, `count=${count} 应只有 1 个间断点`)
    const d = curve.discontinuities[0]
    assert.equal(d.type, 'removable', `count=${count} 应判为可去间断点`)
    assert.ok(Math.abs(d.x) < 1e-6, `count=${count} 断点应在 0，实际 ${d.x}`)
    assert.equal(d.defined, false, '函数在 x=0 本身无定义')
    assert.ok(Math.abs(d.left.value - 1) < 1e-6, '左极限应为 1')
    assert.ok(Math.abs(d.right.value - 1) < 1e-6, '右极限应为 1')
  }
})

test('分母：sin(x)/x 的定义域在 0 处被切开', () => {
  const { curve } = build('sin(x)/x')
  assert.equal(curve.domain.length, 2, `定义域应为 2 段，实际 ${curve.domain.length}`)
  assert.ok(Math.abs(curve.domain[0].b) < 1e-9, '左段右端应收在 0')
  assert.ok(Math.abs(curve.domain[1].a) < 1e-9, '右段左端应从 0 开始')
})

test('分母：(x^2-1)/(x-1) 在 x=1 是 1 阶可去间断点，极限为 2', () => {
  const { curve } = build('(x^2-1)/(x-1)', undefined, { ...VIEW, count: 784 })
  assert.equal(curve.discontinuities.length, 1)
  const d = curve.discontinuities[0]
  assert.equal(d.type, 'removable')
  assert.ok(Math.abs(d.x - 1) < 1e-6, `断点应在 1，实际 ${d.x}`)
  assert.ok(Math.abs(d.left.value - 2) < 1e-6)
  assert.ok(Math.abs(d.right.value - 2) < 1e-6)
})

test('分母：1/(x^2-1) 有两个无穷间断点', () => {
  const { curve } = build('1/(x^2-1)')
  assert.equal(curve.discontinuities.length, 2)
  assert.deepEqual(
    curve.discontinuities.map((d) => d.type),
    ['infinite', 'infinite']
  )
  assert.ok(Math.abs(curve.discontinuities[0].x + 1) < 1e-6)
  assert.ok(Math.abs(curve.discontinuities[1].x - 1) < 1e-6)
  assert.equal(curve.domain.length, 3, '定义域应被切成 3 段')
})

test('分母：连续函数不会被误判', () => {
  for (const expr of ['x^2-4', 'sin(x)', 'exp(x)', 'sqrt(x)', 'x^3-3*x']) {
    const { curve } = build(expr)
    assert.equal(curve.discontinuities.length, 0, `${expr} 不应有间断点`)
    assert.equal(curve.domain.length, 1, `${expr} 的定义域应为单段`)
  }
})

test('分母：tan(x) 在偶数采样点下仍识别为无穷间断', () => {
  for (const count of [784, 1201]) {
    const { curve } = build('tan(x)', undefined, { ...VIEW, count })
    const near = curve.discontinuities.find(
      (d) => Math.abs(d.x - Math.PI / 2) < 0.01
    )
    assert.ok(near, `count=${count} 应在 π/2 附近找到间断点`)
    assert.equal(near.type, 'infinite')
  }
})

// ---------------------------------------------------------------- LaTeX
test('LaTeX：表达式可转为 TeX', () => {
  const tex = expressionToTex('x^2-3x+2')
  assert.ok(tex.includes('x'))
  assert.ok(tex.includes('2'))
  assert.ok(!tex.includes('mathrm{ln}'))
  assert.ok(expressionToTex('ln(x)').includes('\\ln'))
  assert.ok(expressionToTex('sqrt(x)').includes('\\sqrt'))
  assert.ok(expressionToTex('1/x').includes('\\frac'))
})

test('格式化：数值读数', () => {
  assert.equal(formatNumber(1.5), '1.5')
  assert.equal(formatNumber(2), '2')
  assert.equal(formatNumber(NaN), '无定义')
  assert.equal(formatNumber(Infinity), '+∞')
  assert.equal(formatNumber(-Infinity), '-∞')
})

// ================================================================
// v0.1.1 数学内核重构的回归测试
// 覆盖：偶重根、无穷/跳跃/可去间断点、端点零点、缩放稳定性、
//       振荡提示、定义域边界开闭、浮点下溢
// ================================================================

/** 编译 + 采样 + 分析，走完整链路 */
function analyze(expr, view = VIEW) {
  const r = compileExpression(expr, null)
  assert.equal(r.ok, true, `表达式应可编译: ${expr} → ${r.message || ''}`)
  const f = createEvaluator(r.compiled, { a: 1, b: 1, c: 0 })
  const denominators = (r.denominators ?? []).map((node) =>
    createEvaluator(node.compile(), { a: 1, b: 1, c: 0 })
  )
  const curve = buildCurve(f, { ...view, denominators })
  const res = analyzeCurve(f, curve.segments, {
    ...view,
    dx: curve.dx,
    discontinuities: curve.discontinuities
  })
  return { f, curve, res }
}

const NARROW = { xmin: -2, xmax: 2, yMin: -3, yMax: 3, count: 1201 }

test('回归：偶重根 (x-0.12345)^2 的零点', () => {
  const { res } = analyze('(x-0.12345)^2', NARROW)
  assert.equal(res.roots.length, 1, `应只有 1 个零点，实际 ${res.roots.length}`)
  assert.ok(Math.abs(res.roots[0].x - 0.12345) < 1e-9, `零点应为 0.12345，实际 ${res.roots[0].x}`)
  // 偶重根同时也是极小值
  const min = res.extrema.find((e) => e.kind === 'min')
  assert.ok(min && Math.abs(min.x - 0.12345) < 1e-6, '应在同一处取极小值')
})

test('回归：1/(x-0.12345)^2 只报一处无穷间断点', () => {
  const { curve } = analyze('1/(x-0.12345)^2', NARROW)
  assert.equal(
    curve.discontinuities.length,
    1,
    `极点只应上报一次，实际 ${curve.discontinuities.length} 次：${curve.discontinuities
      .map((d) => d.x.toFixed(4))
      .join(', ')}`
  )
  const d = curve.discontinuities[0]
  assert.equal(d.type, 'infinite')
  assert.ok(Math.abs(d.x - 0.12345) < 1e-4, `断点应在 0.12345，实际 ${d.x}`)
})

test('回归：sign(x-0.12345) 是跳跃间断点且不被当成零点', () => {
  const { curve, res } = analyze('sign(x-0.12345)', NARROW)
  const d = curve.discontinuities.find((x) => x.type === 'jump')
  assert.ok(d, '应识别出跳跃间断点')
  assert.ok(Math.abs(d.x - 0.12345) < 1e-3, `断点应在 0.12345 附近，实际 ${d.x}`)
  assert.ok(d.left.value < 0 && d.right.value > 0, '左极限应为 -1、右极限应为 +1')
  assert.equal(res.roots.length, 0, '跳跃间断点不能被报告为零点')
})

test('回归：sin(x)/x 在 0 处无定义、极限为 1，且原点不算极值', () => {
  for (const view of [NARROW, { ...VIEW, count: 784 }]) {
    const { curve, res, f } = analyze('sin(x)/x', view)
    assert.ok(!Number.isFinite(f(0)), 'f(0) 应无定义')

    const d = curve.discontinuities.find((x) => Math.abs(x.x) < 1e-6)
    assert.ok(d, '应在 0 处找到间断点')
    assert.equal(d.type, 'removable')
    assert.equal(d.defined, false, '函数在该点本身无定义')
    assert.ok(Math.abs(d.left.value - 1) < 1e-6 && Math.abs(d.right.value - 1) < 1e-6)

    const maxAtZero = res.extrema.some((e) => Math.abs(e.x) < 1e-3)
    assert.equal(maxAtZero, false, '原点不是极值点（上确界 1 取不到）')
  }
})

test('回归：(x^2-1)/(x-1) 在 x=1 是可去间断点', () => {
  const { curve } = analyze('(x^2-1)/(x-1)', NARROW)
  const d = curve.discontinuities.find((x) => Math.abs(x.x - 1) < 1e-6)
  assert.ok(d, '应在 x=1 找到间断点')
  assert.equal(d.type, 'removable')
  assert.ok(Math.abs(d.left.value - 2) < 1e-6)
  assert.ok(Math.abs(d.right.value - 2) < 1e-6)
})

test('回归：x-2 在视窗 [-2,2] 内识别右端点零点', () => {
  const { res } = analyze('x-2', NARROW)
  assert.equal(res.roots.length, 1, `应只有 1 个零点，实际 ${res.roots.length}`)
  assert.ok(Math.abs(res.roots[0].x - 2) < 1e-9, `零点应在右端点 2，实际 ${res.roots[0].x}`)
})

test('回归：1/(x-0.12345) 在任何纵轴缩放下都不报虚假零点', () => {
  const scales = [
    [-1, 1],
    [-0.001, 0.001],
    [-1000, 1000],
    [-1e6, 1e6]
  ]
  for (const [yMin, yMax] of scales) {
    for (const count of [600, 1201]) {
      const { res, curve } = analyze('1/(x-0.12345)', {
        xmin: -2,
        xmax: 2,
        yMin,
        yMax,
        count
      })
      assert.equal(
        res.roots.length,
        0,
        `y∈[${yMin},${yMax}] count=${count} 不应有零点，实际 ${res.roots
          .map((r) => r.x.toFixed(4))
          .join(',')}`
      )
      const d = curve.discontinuities[0]
      assert.ok(d && d.type === 'infinite', `y∈[${yMin},${yMax}] 应判为无穷间断点`)
    }
  }
})

test('回归：abs(x) 在 0 处连续且取极小值', () => {
  for (const count of [65, 300, 1201]) {
    const { curve, res } = analyze('abs(x)', { ...NARROW, count })
    assert.equal(curve.discontinuities.length, 0, `count=${count} 不应有间断点`)
    const min = res.extrema.find((e) => e.kind === 'min')
    assert.ok(min, `count=${count} 应找到极小值`)
    assert.ok(Math.abs(min.x) < 1e-6, `count=${count} 极小值应在 0，实际 ${min.x}`)
    assert.ok(Math.abs(min.y) < 1e-12)
  }
})

test('回归：sin(1/x) 的高频振荡被标记为不可靠', () => {
  const { res, curve } = analyze('sin(1/x)', { xmin: -1, xmax: 1, yMin: -2, yMax: 2, count: 1201 })
  assert.equal(res.unstable, true, '应标记为数值结果不可靠')
  assert.ok(
    curve.uncertainCount > 0,
    '应至少有一处"无法可靠判断"的间断点'
  )
  // 不确定的间断点必须带 low 置信度，不能强行归类成跳跃
  const lowConfidence = curve.discontinuities.filter((d) => d.confidence === 'low')
  assert.ok(lowConfidence.length > 0)
  for (const d of lowConfidence) {
    assert.ok(
      d.type === 'unknown' || d.type === 'oscillatory',
      `低置信度的点不应被强行归类，实际 ${d.type}`
    )
  }
})

test('回归：sqrt(x) 定义域左端为闭、log(x) 为开', () => {
  const sqrtRes = analyze('sqrt(x)', NARROW)
  const sd = sqrtRes.curve.domain[0]
  assert.ok(Math.abs(sd.a) < 1e-6, `sqrt 定义域应从 0 开始，实际 ${sd.a}`)
  assert.equal(sd.closedA, true, 'sqrt(x) 在 0 处有定义，端点应为闭')

  const logRes = analyze('log(x)', NARROW)
  const ld = logRes.curve.domain[0]
  assert.ok(Math.abs(ld.a) < 1e-6, `log 定义域应从 0 开始，实际 ${ld.a}`)
  assert.equal(ld.closedA, false, 'log(x) 在 0 处无定义，端点应为开')
})

test('回归：exp 下溢不产生成片虚假零点', () => {
  for (const count of [600, 1201]) {
    const { res } = analyze('exp(-100000000*(x-0.12345)^2)', { ...NARROW, count })
    // 函数恒正，任何"零点"都是浮点下溢造成的假象
    assert.equal(
      res.roots.length,
      0,
      `count=${count} 不应有零点（函数恒正），实际 ${res.roots
        .map((r) => r.x.toFixed(5))
        .join(',')}`
    )
  }

  // 峰宽约 1e-4，count=1201 时 dx≈3.3e-3 仍能扫到峰值附近；
  // 采样更稀时这个尖峰本来就分辨不出来，这是有限采样的固有限制。
  const { res } = analyze('exp(-100000000*(x-0.12345)^2)', NARROW)
  const max = res.extrema.find((e) => e.kind === 'max')
  assert.ok(max, '应能找到极大值')
  assert.ok(Math.abs(max.x - 0.12345) < 1e-3, `极大值应在 0.12345 附近，实际 ${max.x}`)
})

test('回归：间断点会真正切开折线（不只是改定义域）', () => {
  // sin(x)/x 在偶数采样下 x=0 不会被采到，靠分母求根补上
  for (const count of [784, 1201]) {
    const { curve } = analyze('sin(x)/x', { ...NARROW, count })
    assert.equal(curve.segments.length, 2, `count=${count} 曲线应被切成两段`)
    const left = curve.segments[0]
    const right = curve.segments[1]
    assert.ok(Math.abs(left.xs[left.xs.length - 1]) < 1e-9, '左段应延伸到 0')
    assert.ok(Math.abs(right.xs[0]) < 1e-9, '右段应从 0 开始')
  }
})

test('回归：不同采样数与视窗下结论一致', () => {
  const cases = [
    { expr: '(x-0.12345)^2', expectRoots: 1 },
    { expr: 'abs(x)', expectRoots: 1 },
    { expr: '1/(x-0.12345)^2', expectRoots: 0 }
  ]
  for (const { expr, expectRoots } of cases) {
    for (const count of [301, 600, 1201, 1600]) {
      for (const half of [1, 2, 5]) {
        const { res } = analyze(expr, {
          xmin: -half,
          xmax: half,
          yMin: -3,
          yMax: 3,
          count
        })
        assert.equal(
          res.roots.length,
          expectRoots,
          `${expr} count=${count} 视窗±${half} 零点数应为 ${expectRoots}，实际 ${res.roots.length}`
        )
      }
    }
  }
})

// ---------------------------------------------------------------- v0.1.1 追加

test('回归：无穷间断点处定义域端点必须为开', () => {
  // tan 的极点靠采样定位，求出的 x 只精确到浮点分辨率。
  // 若直接拿这个"几乎等于 π/2"的数去求值，会得到有限值而被误判成闭端点。
  const { curve } = analyze('tan(x)', { xmin: -7, xmax: 7, yMin: -4, yMax: 4, count: 1201 })
  const poles = curve.discontinuities.filter((d) => d.type === 'infinite')
  assert.ok(poles.length >= 3, `tan(x) 应识别出多条渐近线，实际 ${poles.length}`)

  for (const d of poles) {
    assert.equal(d.defined, false, `x≈${d.x} 处 tan 无定义`)
    for (const iv of curve.domain) {
      if (Math.abs(iv.b - d.x) < 1e-6) {
        assert.equal(iv.closedB, false, `x≈${d.x} 应是右开端点`)
      }
      if (Math.abs(iv.a - d.x) < 1e-6) {
        assert.equal(iv.closedA, false, `x≈${d.x} 应是左开端点`)
      }
    }
  }
})

test('回归：高频振荡不会把定义域切碎', () => {
  // 折线为了不画出假竖线会在陡峭处断开，但函数在那里是有定义的。
  // 定义域必须按"是否取得到值"来算，而不是按折线分段端点来算。
  for (const count of [600, 805, 900, 1201, 1600]) {
    const { curve } = analyze('sin(1/x)', {
      xmin: -1,
      xmax: 1,
      yMin: -0.55,
      yMax: 0.55,
      count
    })
    assert.ok(
      curve.domain.length <= 2,
      `count=${count} 定义域不应被切成 ${curve.domain.length} 段`
    )
    // 0 不在定义域内：两侧都必须开
    for (const iv of curve.domain) {
      if (Math.abs(iv.b) < 1e-6) assert.equal(iv.closedB, false, `count=${count} 0 处应为开`)
      if (Math.abs(iv.a) < 1e-6) assert.equal(iv.closedA, false, `count=${count} 0 处应为开`)
    }
  }
})

test('回归：低频振荡函数的定义域不受影响', () => {
  for (const expr of ['sin(x)', 'sin(10x)', 'cos(3x)+1']) {
    const { curve } = analyze(expr, { xmin: -6, xmax: 6, yMin: -3, yMax: 3, count: 900 })
    assert.equal(curve.domain.length, 1, `${expr} 定义域应是整段`)
    assert.equal(curve.discontinuities.length, 0, `${expr} 不应有间断点`)
  }
})
