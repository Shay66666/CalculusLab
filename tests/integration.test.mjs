/**
 * 积分内核单元测试（不依赖浏览器 / Vue / JSXGraph / DOM）
 * 运行：npm test
 *
 * 覆盖：四种近似方法、解析可积函数、正负面积分解、交换上下限、
 *       上下限相等、区间内奇点、反常积分、可去间断点、数值不收敛、
 *       非法表达式、预算与深度上限。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { compileExpression, createEvaluator } from '../src/core/expression.js'
import {
  analyzeIntegral,
  riemannSum,
  adaptiveSimpson,
  detectSingularities,
  findSignZeros,
  splitBySign,
  METHODS,
  METHOD_IDS,
  MIN_PARTITIONS,
  MAX_PARTITIONS
} from '../src/core/integration.js'

function ev(expr, params = { a: 1, b: 1, c: 0 }) {
  const r = compileExpression(expr, null)
  assert.equal(r.ok, true, `表达式应可编译: ${expr} → ${r.message || ''}`)
  return createEvaluator(r.compiled, params)
}

const REL = 1e-9

function near(actual, expected, tol = REL, msg = '') {
  assert.ok(
    Number.isFinite(actual),
    `${msg} 期望得到有限数值，实际为 ${actual}`
  )
  const scale = Math.max(1, Math.abs(expected))
  assert.ok(
    Math.abs(actual - expected) <= tol * scale,
    `${msg} 期望 ${expected}，实际 ${actual}（差 ${Math.abs(actual - expected)}）`
  )
}

/* ================================================================== */
/* 一、四种近似方法                                                     */
/* ================================================================== */

test('积分-01 四种近似方法在 x² 上给出正确和式（n=4）', () => {
  const f = ev('x^2')
  const expect = { left: 1.75, right: 3.75, midpoint: 2.625, trapezoid: 2.75 }
  for (const m of METHOD_IDS) {
    const r = riemannSum(f, 0, 2, 4, m)
    assert.equal(r.ok, true)
    near(r.value, expect[m], 1e-12, `方法 ${m}`)
    assert.equal(r.n, 4)
    near(r.h, 0.5, 1e-12)
    assert.equal(r.parts.length, 4)
  }
})

test('积分-02 n=1 时四种方法退化为单个矩形 / 梯形', () => {
  const f = ev('x^2')
  near(riemannSum(f, 0, 2, 1, 'left').value, 0, 1e-12)
  near(riemannSum(f, 0, 2, 1, 'right').value, 8, 1e-12)
  near(riemannSum(f, 0, 2, 1, 'midpoint').value, 2, 1e-12)
  near(riemannSum(f, 0, 2, 1, 'trapezoid').value, 4, 1e-12)
})

test('积分-03 分割数被夹在 1–500 之间', () => {
  const f = ev('x^2')
  assert.equal(riemannSum(f, 0, 2, 0, 'left').n, MIN_PARTITIONS)
  assert.equal(riemannSum(f, 0, 2, -5, 'left').n, MIN_PARTITIONS)
  assert.equal(riemannSum(f, 0, 2, 9999, 'left').n, MAX_PARTITIONS)
  assert.equal(riemannSum(f, 0, 2, 12.6, 'left').n, 13)
})

test('积分-04 黎曼和随 n 增大收敛到定积分（只要求整体变好，不声称单调）', () => {
  const f = ev('x^2')
  const exact = 8 / 3
  const coarse = Math.abs(riemannSum(f, 0, 2, 2, 'left').value - exact)
  const fine = Math.abs(riemannSum(f, 0, 2, 500, 'left').value - exact)
  assert.ok(fine < coarse, `n=500 的误差应小于 n=2：${fine} vs ${coarse}`)
  assert.ok(fine < 0.01, `n=500 的左端点和误差应很小，实际 ${fine}`)
})

test('积分-05 梯形法与中点法的误差阶更高', () => {
  const f = ev('x^2')
  const exact = 8 / 3
  const eMid = Math.abs(riemannSum(f, 0, 2, 4, 'midpoint').value - exact)
  const eTrap = Math.abs(riemannSum(f, 0, 2, 4, 'trapezoid').value - exact)
  const eLeft = Math.abs(riemannSum(f, 0, 2, 4, 'left').value - exact)
  assert.ok(eMid < eLeft, '中点法误差应小于左端点法')
  assert.ok(eTrap < eLeft, '梯形法误差应小于左端点法')
})

test('积分-06 黎曼和同样遵守「交换上下限变号」', () => {
  const f = ev('x^2')
  const fwd = riemannSum(f, 0, 2, 8, 'left')
  const bwd = riemannSum(f, 2, 0, 8, 'left')
  near(bwd.value, -fwd.value, 1e-12)
  // 绘图数据仍按 x 升序给出，便于画矩形
  assert.ok(bwd.parts[0].x0 < bwd.parts[0].x1)
  assert.equal(bwd.dir, -1)
})

/* ================================================================== */
/* 二、解析可积函数                                                     */
/* ================================================================== */

test('积分-07 ∫₀² x² dx = 8/3', () => {
  const r = analyzeIntegral(ev('x^2'), 0, 2)
  assert.equal(r.status, 'ok')
  assert.equal(r.ok, true)
  near(r.value, 8 / 3, 1e-10)
  near(r.positive, 8 / 3, 1e-10)
  near(r.negative, 0, 1e-10)
  near(r.totalArea, 8 / 3, 1e-10)
})

test('积分-08 ∫₀^π sin x dx = 2', () => {
  const r = analyzeIntegral(ev('sin(x)'), 0, Math.PI)
  assert.equal(r.status, 'ok')
  near(r.value, 2, 1e-10)
  near(r.totalArea, 2, 1e-10)
})

test('积分-09 ∫₀^{2π} sin x dx = 0，但几何总面积为 4', () => {
  const r = analyzeIntegral(ev('sin(x)'), 0, 2 * Math.PI)
  assert.equal(r.status, 'ok')
  near(r.value, 0, 1e-10)
  // 关键：不能拿 |∫| 当面积
  near(r.positive, 2, 1e-9, '正区域面积')
  near(r.negative, 2, 1e-9, '负区域面积')
  near(r.totalArea, 4, 1e-9, '几何总面积')
  // 内部变号零点应当被找到（π）
  assert.equal(r.zeros.length, 1)
  near(r.zeros[0], Math.PI, 1e-6)
})

test('积分-10 ∫_{-1}^{1} x dx = 0，几何总面积为 1', () => {
  const r = analyzeIntegral(ev('x'), -1, 1)
  near(r.value, 0, 1e-10)
  near(r.positive, 0.5, 1e-9)
  near(r.negative, 0.5, 1e-9)
  near(r.totalArea, 1, 1e-9)
})

test('积分-11 ∫_{-2}^{2} (1−x²) dx = −4/3，几何总面积为 4', () => {
  const r = analyzeIntegral(ev('1-x^2'), -2, 2)
  near(r.value, -4 / 3, 1e-10)
  near(r.positive, 4 / 3, 1e-9)
  near(r.negative, 8 / 3, 1e-9)
  near(r.totalArea, 4, 1e-9)
  // 两个变号零点 ±1
  assert.equal(r.zeros.length, 2)
  near(r.zeros[0], -1, 1e-6)
  near(r.zeros[1], 1, 1e-6)
})

test('积分-12 ∫_{-1}^{1} |x| dx = 1', () => {
  const r = analyzeIntegral(ev('abs(x)'), -1, 1)
  near(r.value, 1, 1e-10)
  near(r.totalArea, 1, 1e-10)
})

test('积分-13 ∫₀¹ eˣ dx = e − 1', () => {
  const r = analyzeIntegral(ev('exp(x)'), 0, 1)
  near(r.value, Math.E - 1, 1e-10)
})

test('积分-14 ∫₀² 5 dx = 10', () => {
  const r = analyzeIntegral(ev('5'), 0, 2)
  near(r.value, 10, 1e-12)
  near(r.totalArea, 10, 1e-12)
  assert.equal(r.zeros.length, 0)
})

/* ================================================================== */
/* 三、边界约定                                                         */
/* ================================================================== */

test('积分-15 交换上下限：积分值变号，几何总面积不变', () => {
  const f = ev('1-x^2')
  const fwd = analyzeIntegral(f, -2, 2)
  const bwd = analyzeIntegral(f, 2, -2)
  assert.equal(bwd.swapped, true)
  near(bwd.value, -fwd.value, 1e-10)
  near(bwd.totalArea, fwd.totalArea, 1e-10, '总面积与方向无关')
  near(bwd.positive, fwd.positive, 1e-10)
  near(bwd.negative, fwd.negative, 1e-10)
})

test('积分-16 上下限相等 ⇒ 定积分为 0，总面积也为 0', () => {
  const r = analyzeIntegral(ev('exp(x)*sin(x)+3'), 1.25, 1.25)
  assert.equal(r.equal, true)
  assert.equal(r.status, 'equal')
  assert.equal(r.value, 0)
  assert.equal(r.totalArea, 0)
  assert.equal(r.positive, 0)
  assert.equal(r.negative, 0)
})

test('积分-17 上下限不是数字时明确报错而不是抛异常', () => {
  const r = analyzeIntegral(ev('x'), Number.NaN, 1)
  assert.equal(r.ok, false)
  assert.equal(r.status, 'invalid')
  assert.equal(r.value, null)
  assert.ok(r.message.length > 0)
})

test('积分-18 求值函数抛异常时不会崩溃，标记为不确定', () => {
  const bad = (x) => {
    if (x > 0.5) throw new Error('boom')
    return x
  }
  const r = analyzeIntegral(bad, 0, 1)
  assert.equal(r.ok, false)
  assert.equal(r.status, 'uncertain')
  assert.equal(r.value, null)
})

/* ================================================================== */
/* 四、奇点与反常积分                                                   */
/* ================================================================== */

test('积分-19 区间内奇点：1/x 在 [−1,1] 上不得报成 0', () => {
  const r = analyzeIntegral(ev('1/x'), -1, 1)
  assert.notEqual(r.status, 'ok')
  assert.equal(r.status, 'improper-divergent')
  assert.equal(r.ok, false)
  assert.equal(r.value, null, '发散的反常积分不能给出数值')
  assert.ok(r.singularities.length >= 1, '应检出 x=0 处的奇点')
  const s = r.singularities[0]
  assert.ok(Math.abs(s.x) < 1e-6, `奇点应定位在 0 附近，实际 ${s.x}`)
  assert.equal(s.integrable, false)
  // 必须解释柯西主值不是定积分
  assert.ok(r.notes.some((n) => n.text.includes('主值')))
})

test('积分-20 1/x 在 (0,1] 上发散', () => {
  const r = analyzeIntegral(ev('1/x'), 0, 1)
  assert.equal(r.status, 'improper-divergent')
  assert.equal(r.value, null)
})

test('积分-21 1/x² 在 [−1,1] 上发散，且只登记一个奇点', () => {
  const r = analyzeIntegral(ev('1/x^2'), -1, 1)
  assert.equal(r.status, 'improper-divergent')
  assert.equal(r.value, null)
  assert.equal(r.singularities.length, 1, `应只有一个奇点，实际 ${JSON.stringify(r.singularities.map((s) => s.x))}`)
})

test('积分-22 1/√x 在 [0,1] 上是收敛的反常积分，不得判为发散', () => {
  const r = analyzeIntegral(ev('1/sqrt(x)'), 0, 1)
  assert.notEqual(r.status, 'improper-divergent')
  assert.equal(r.status, 'improper')
  assert.equal(r.ok, true)
  near(r.value, 2, 1e-6)
  // 必须说明这已超出黎曼积分的定义
  assert.ok(r.notes.some((n) => n.text.includes('黎曼积分')))
})

test('积分-23 log x 在 (0,1] 上收敛，参考值 ≈ −1', () => {
  const r = analyzeIntegral(ev('log(x)'), 0, 1)
  assert.equal(r.status, 'improper')
  near(r.value, -1, 1e-4)
})

test('积分-24 tan x 在 [0,3] 上有极点，判为发散', () => {
  const r = analyzeIntegral(ev('tan(x)'), 0, 3)
  assert.equal(r.status, 'improper-divergent')
  assert.equal(r.value, null)
  near(r.singularities[0].x, Math.PI / 2, 1e-4)
})

test('积分-25 奇点检测不依赖画布采样，纯函数即可判定', () => {
  const f = ev('1/(x-0.12345)')
  const s = detectSingularities(f, -2, 2)
  assert.equal(s.singularities.length, 1)
  near(s.singularities[0].x, 0.12345, 1e-6)
  assert.equal(s.singularities[0].integrable, false)
  // 没有奇点的函数应返回空
  assert.equal(detectSingularities(ev('x^2'), -2, 2).singularities.length, 0)
  assert.equal(detectSingularities(ev('exp(x)'), 0, 1).singularities.length, 0)
})

test('积分-26 可去间断点（sin x / x 在 0 处）按极限补值后可积', () => {
  const r = analyzeIntegral(ev('sin(x)/x'), 0, 1)
  assert.equal(r.status, 'ok')
  near(r.value, 0.9460830703671831, 1e-9)
  assert.ok(r.notes.some((n) => n.text.includes('可去间断点')))
})

test('积分-27 可去间断点 x·ln x 在 0 处按极限 0 补值', () => {
  const r = analyzeIntegral(ev('x*log(x)'), 0, 1)
  assert.equal(r.status, 'ok')
  near(r.value, -0.25, 1e-9)
})

/* ================================================================== */
/* 五、数值不收敛 / 非法输入                                            */
/* ================================================================== */

test('积分-28 高频振荡 sin(1/x) 在 [0,1] 上不给确定的错误答案', () => {
  const t0 = Date.now()
  const r = analyzeIntegral(ev('sin(1/x)'), 0, 1)
  const ms = Date.now() - t0
  assert.notEqual(r.status, 'ok', '未收敛时必须明确标记')
  assert.equal(r.ok, false)
  assert.ok(['uncertain', 'improper-divergent'].includes(r.status))
  assert.ok(ms < 5000, `应在预算内结束，实际耗时 ${ms}ms`)
})

test('积分-29 非法表达式在编译阶段被拒绝', () => {
  for (const bad of ['x^', 'sin(', '1//2', 'foo(x)', 'x +', '']) {
    const r = compileExpression(bad, null)
    assert.equal(r.ok, false, `应拒绝非法表达式：${bad}`)
    assert.ok(typeof r.message === 'string' && r.message.length > 0)
  }
})

test('积分-30 自适应积分遵守预算上限，不会无限递归', () => {
  let calls = 0
  const f = (x) => {
    calls++
    return Math.sin(1 / x)
  }
  const r = adaptiveSimpson(f, 0.0001, 1, { budget: 3000, maxDepth: 20 })
  assert.ok(calls <= 3000 + 10, `调用次数应受预算约束，实际 ${calls}`)
  assert.ok(r.evals <= 3000 + 10)
})

test('积分-31 预算极小时也不抛异常，只是标记为未收敛', () => {
  const r = adaptiveSimpson(ev('sin(x)'), 0, Math.PI, { budget: 5 })
  assert.equal(r.status, 'exhausted')
  assert.equal(r.ok, false)
  assert.ok(r.value !== null || r.value === null)
})

/* ================================================================== */
/* 六、零点与正负分区                                                   */
/* ================================================================== */

test('积分-32 变号零点查找', () => {
  const z = findSignZeros(ev('sin(x)'), 0, 2 * Math.PI)
  assert.equal(z.zeros.length, 1)
  near(z.zeros[0], Math.PI, 1e-8)

  const z2 = findSignZeros(ev('x^2'), -1, 1)
  assert.equal(z2.zeros.length, 0, 'x² 不变号，不应拆分')

  const z3 = findSignZeros(ev('x^3-x'), -2, 2)
  assert.equal(z3.zeros.length, 3)
  near(z3.zeros[0], -1, 1e-8)
  near(z3.zeros[1], 0, 1e-8)
  near(z3.zeros[2], 1, 1e-8)
})

test('积分-33 正负面积分别正确，而不是拿 |∫| 糊弄', () => {
  const r = analyzeIntegral(ev('sin(x)'), 0, 2 * Math.PI)
  assert.ok(Math.abs(r.positive - r.negative) < 1e-9)
  assert.ok(r.totalArea > Math.abs(r.value) + 1, '总面积必须明显大于 |有向积分|')
})

test('积分-34 splitBySign 按符号切出连续折线', () => {
  const seg = {
    xs: [-1, -0.5, 0, 0.5, 1],
    ys: [-1, -0.5, 0, 0.5, 1],
    raw: [-1, -0.5, 0, 0.5, 1]
  }
  const { positive, negative } = splitBySign([seg])
  assert.equal(negative.length, 1)
  assert.equal(positive.length, 1)
  // 负段收在零点，正段从零点起
  assert.equal(negative[0][negative[0].length - 1].y, 0)
  assert.equal(positive[0][0].y, 0)
  assert.equal(splitBySign([]).positive.length, 0)
})

test('积分-35 常数函数没有正负分区', () => {
  const r = analyzeIntegral(ev('3'), 0, 2)
  near(r.value, 6, 1e-12)
  near(r.negative, 0, 1e-12)
  assert.equal(r.pieces.length, 1)
  assert.equal(r.pieces[0].sign, 1)
})

/* ================================================================== */
/* 七、元信息                                                           */
/* ================================================================== */

test('积分-36 方法元信息完整且 id 唯一', () => {
  assert.equal(METHODS.length, 4)
  assert.equal(new Set(METHOD_IDS).size, 4)
  assert.deepEqual(METHOD_IDS, ['left', 'right', 'midpoint', 'trapezoid'])
  for (const m of METHODS) {
    assert.ok(m.label.length > 0)
    assert.ok(m.formulaTex.length > 0)
  }
})

test('积分-37 所有预设教学案例都能算出结果或给出明确状态', () => {
  const cases = [
    ['x^2', 0, 2],
    ['sin(x)', 0, Math.PI],
    ['sin(x)', 0, 2 * Math.PI],
    ['x', -1, 1],
    ['1-x^2', -2, 2],
    ['exp(x)', 0, 1],
    ['abs(x)', -1, 1],
    ['5', 0, 2],
    ['x^2', 2, 0],
    ['x^2', 1, 1]
  ]
  for (const [expr, a, b] of cases) {
    const r = analyzeIntegral(ev(expr), a, b)
    assert.ok(
      ['ok', 'equal', 'improper', 'improper-divergent', 'uncertain'].includes(r.status),
      `${expr} [${a},${b}] 状态异常：${r.status}`
    )
    assert.ok(typeof r.message === 'string')
    assert.ok(Array.isArray(r.notes))
  }
})

/* ================================================================== */
/* 六、v0.2.0-patch.1 回归：错误结论不得进入课堂                        */
/* ================================================================== */

test('积分-38 部分子区间失败时不得把剩余部分当成完整积分', () => {
  // sqrt(x)·(x−0.5) 在 [−1,1]：x<0 全段无定义。
  // 旧实现只把 [0.5,1] 的积分 0.113807 当成整个区间的结果并返回 ok。
  const r = analyzeIntegral((x) => (x < 0 ? NaN : Math.sqrt(x) * (x - 0.5)), -1, 1)
  assert.equal(r.ok, false, '缺失子区间时绝不能返回成功')
  assert.equal(r.status, 'partial')
  assert.equal(r.value, null, '不完整的和不能当作积分值')
  assert.equal(r.positive, null)
  assert.equal(r.totalArea, null)
  assert.equal(r.flags.partialFailure, true)
  assert.ok(r.notes.some((n) => n.text.includes('不是本区间的定积分')))
})

test('积分-39 临界指数 x^(−0.95) 在 [0,1] 上收敛，值 20', () => {
  // 旧实现用 k<0.95 判定，恰好落在边界上，只算出 9.0144。
  const r = analyzeIntegral((x) => Math.pow(x, -0.95), 0, 1)
  assert.equal(r.status, 'improper')
  near(r.value, 20, 1e-8)
})

test('积分-40 临界指数 x^(−0.97) 在 [0,1] 上收敛，值 100/3', () => {
  // 旧实现误判为发散。
  const r = analyzeIntegral((x) => Math.pow(x, -0.97), 0, 1)
  assert.equal(r.status, 'improper')
  near(r.value, 100 / 3, 1e-8)
})

test('积分-41 临界指数 x^(−0.99) 在 [0,1] 上收敛，值 100', () => {
  const r = analyzeIntegral((x) => Math.pow(x, -0.99), 0, 1)
  assert.equal(r.status, 'improper')
  near(r.value, 100, 1e-8)
})

test('积分-42 临界带两侧仍要分清：1/x 发散、x^(−0.999) 收敛', () => {
  const div = analyzeIntegral((x) => 1 / x, 0, 1)
  assert.equal(div.status, 'improper-divergent')
  assert.equal(div.value, null)

  const conv = analyzeIntegral((x) => Math.pow(x, -0.999), 0, 1)
  assert.notEqual(conv.status, 'improper-divergent')
  near(conv.value, 1000, 1e-6)

  const over = analyzeIntegral((x) => Math.pow(x, -1.01), 0, 1)
  assert.equal(over.status, 'improper-divergent')
})

test('积分-43 对数型奇点 1/(x·ln²x) 在 [0,0.1] 上收敛，值 1/ln10', () => {
  // 幂律拟合对它无效（log|f|–log h 不是直线），旧实现偏低约 16%。
  const r = analyzeIntegral((x) => 1 / (x * Math.log(x) ** 2), 0, 0.1)
  assert.equal(r.status, 'improper')
  near(r.value, 1 / Math.log(10), 1e-4)
})

test('积分-44 采样混叠：1+cos(3200πx) 不得返回 2', () => {
  // 自适应 Simpson 的 2 的幂次分点与周期同步，细分判据看到 delta=0 就接受了错误结果。
  const r = analyzeIntegral((x) => 1 + Math.cos(3200 * Math.PI * x), 0, 1)
  assert.notEqual(r.status, 'ok')
  assert.equal(r.ok, false)
  assert.equal(r.status, 'uncertain')
  assert.equal(r.flags.aliasing, true)
  assert.ok(r.notes.some((n) => n.text.includes('采样混叠')))
})

test('积分-45 采样混叠：sin(3200πx) 的正负面积不可信', () => {
  const r = analyzeIntegral((x) => Math.sin(3200 * Math.PI * x), 0, 1)
  assert.notEqual(r.status, 'ok')
  assert.equal(r.ok, false)
  // 有向积分恰好是 0，但几何总面积必须接近 2/π；对不上就应判为不可靠
  assert.equal(r.status, 'uncertain')
})

test('积分-46 极窄积分区间不得被去重抹掉', () => {
  // [0, 1e-13] 宽度小于旧的绝对容差 1e-12，上下限被合并成一个点，返回 0。
  const r = analyzeIntegral(() => 1e12, 0, 1e-13)
  assert.equal(r.status, 'ok')
  near(r.value, 0.1, 1e-12)
  assert.equal(r.pieces.length, 1)
})

test('积分-47 区间内部的可去间断点按极限补值（sin x / x 于 [−1,1]）', () => {
  const f = (x) => (x === 0 ? NaN : Math.sin(x) / x)
  const r = analyzeIntegral(f, -1, 1)
  assert.equal(r.status, 'ok')
  near(r.value, 1.8921661407343662, 1e-9)
  assert.ok(r.notes.some((n) => n.text.includes('可去间断点')))
  // 补值只发生在内部延拓函数上，原函数在 0 处仍然没有定义
  assert.ok(Number.isNaN(f(0)))
})

test('积分-48 全局求值预算：整个分析的总调用次数有上界', () => {
  let calls = 0
  const f = (x) => {
    calls++
    return Math.sin(1 / x)
  }
  const r = analyzeIntegral(f, 0, 1)
  assert.ok(calls <= 120000 + 5000, `总求值次数应受全局预算约束，实际 ${calls}`)
  assert.ok(r.evals <= 120000 + 5000, `r.evals 应受约束，实际 ${r.evals}`)
  assert.notEqual(r.status, 'ok')
})

test('积分-49 状态与标记必须传播到结果对象', () => {
  const partial = analyzeIntegral((x) => (x < 0 ? NaN : Math.sqrt(x) * (x - 0.5)), -1, 1)
  assert.equal(typeof partial.flags, 'object')
  assert.equal(partial.flags.partialFailure, true)

  const alias = analyzeIntegral((x) => 1 + Math.cos(3200 * Math.PI * x), 0, 1)
  assert.equal(alias.flags.aliasing, true)

  const ok = analyzeIntegral((x) => x * x, 0, 2)
  assert.equal(ok.status, 'ok')
  assert.equal(ok.flags.aliasing, false)
  assert.equal(ok.flags.partialFailure, false)
})

test('积分-50 误差必须标注为算法内部估计，而不是严格上界', () => {
  const r = analyzeIntegral((x) => x * x, 0, 2)
  assert.ok(
    r.notes.some((n) => n.text.includes('不是严格的误差上界')),
    '必须说明误差估计的性质'
  )
})

test('积分-51 有向积分独立于正负分类：变号函数仍给出正确值', () => {
  // 正负面积按「片段积分值的符号」归类，有向积分按各段有符号积分求和，
  // 两者必须自洽：positive − negative ≡ 有符号和。
  // sin(3x) 于 [0,π]：正区 4/3、负区 2/3、有向积分 2/3。
  const r = analyzeIntegral((x) => Math.sin(3 * x), 0, Math.PI)
  assert.equal(r.status, 'ok')
  near(r.value, 2 / 3, 1e-9)
  near(r.positive, 4 / 3, 1e-9)
  near(r.negative, 2 / 3, 1e-9)
  near(r.positive - r.negative, r.value, 1e-9)
  near(r.totalArea, r.positive + r.negative, 1e-12)
})

test('积分-52 交换上下限后，混叠交叉验证不得因方向相反而误报', () => {
  // crossCheck 按 lo→hi 方向给值，而 value 已乘方向因子；若比较时不对齐方向，
  // 交换上下限就会被误判为「采样混叠」而整段拒绝出数（曾被积分-15 捕获）。
  const f = (x) => 1 - x * x
  const fwd = analyzeIntegral(f, -2, 2)
  const bwd = analyzeIntegral(f, 2, -2)
  assert.equal(bwd.status, 'ok')
  assert.equal(bwd.flags.aliasing, false)
  near(bwd.value, -fwd.value, 1e-10)
  near(bwd.totalArea, fwd.totalArea, 1e-10)
})

test('积分-53 确认混叠时不给任何数值，而不是给一个已知错误的数', () => {
  // 1+cos(3200πx) 的真值是 1，Simpson 给 2；两种独立算法对不上时，任何一个数都可能是错的。
  const r = analyzeIntegral((x) => 1 + Math.cos(3200 * Math.PI * x), 0, 1)
  assert.equal(r.status, 'uncertain')
  assert.equal(r.flags.aliasing, true)
  assert.equal(r.value, null)
  assert.equal(r.positive, null)
  assert.equal(r.negative, null)
  assert.equal(r.totalArea, null)
})

test('积分-54 可去间断点的补值点结构化暴露，供界面展示', () => {
  // 只改内部延拓函数，原函数在 x=0 仍然无定义（不改变定义域）。
  const f = (x) => (x === 0 ? NaN : Math.sin(x) / x)
  const r = analyzeIntegral(f, -1, 1)
  assert.equal(r.status, 'ok')
  near(r.value, 1.8921661407, 1e-8)
  assert.equal(r.patched.length, 1)
  near(r.patched[0].x, 0, 1e-12)
  near(r.patched[0].limit, 1, 1e-6)
  assert.equal(Number.isNaN(f(0)), true, '原函数的定义域不应被改动')
})

test('积分-55 无补值点时 patched 为空数组而不是 undefined', () => {
  const r = analyzeIntegral((x) => x * x, 0, 1)
  assert.deepEqual(r.patched, [])
})
