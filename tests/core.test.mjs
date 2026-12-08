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
  assert.ok(Math.abs(curve.domain[0][1]) < 1e-6)
  assert.ok(Math.abs(curve.domain[1][0]) < 1e-6)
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
  assert.ok(Math.abs(curve.domain[0][1]) < 1e-9, '左段右端应收在 0')
  assert.ok(Math.abs(curve.domain[1][0]) < 1e-9, '右段左端应从 0 开始')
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
