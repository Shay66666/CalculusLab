/**
 * 函数极限内核单元测试（不依赖浏览器）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  approachSamples,
  buildApproachGeometry,
  buildLimitGeometry,
  combineSides,
  estimateOneSided,
  findCounterexamples,
  functionLimitById,
  functionLimitPresets
} from '../src/core/functionLimit.js'
import { analyzeLimit } from '../src/experiments/one-sided-limit/useFunctionLimit.js'
import { theory } from '../src/experiments/one-sided-limit/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

const oneSided = (id, side) => {
  const p = functionLimitById(id)
  return estimateOneSided(approachSamples(p.f, p.x0, side, { hStart: 0.5 }))
}

/* ================================================================== */
/* 一、预设的解析结论                                                  */
/* ================================================================== */

test('极限-01 x² 在 1 处的极限为 1', () => {
  const p = functionLimitById('x2')
  assert.equal(p.status, 'finite')
  assert.equal(p.value, 1)
  assert.equal(p.left, 1)
  assert.equal(p.right, 1)
  // 数值侧独立验证
  near(oneSided('x2', 'left').value, 1, 1e-5)
  near(oneSided('x2', 'right').value, 1, 1e-5)
})

test('极限-02 x² 在 1 处：δ = √(1+ε) − 1 严格满足邻域条件', () => {
  const p = functionLimitById('x2')
  for (const eps of [0.5, 0.1, 0.01, 0.001]) {
    const d = p.deltaFor(eps)
    assert.equal(d.ok, true)
    // 解析 δ 略小于精确阈值 √(1+ε)−1 —— 因为那个阈值恰好卡在边界上，
    // 而定义要求严格小于，所以必须留一点余量才真的能用。
    const exact = Math.sqrt(1 + eps) - 1
    assert.ok(d.delta > 0 && d.delta < exact, `ε=${eps}：δ 必须在 (0, ${exact}) 内`)
    assert.ok(d.delta >= exact * 0.95, '但也不能太保守（应接近阈值）')
    assert.equal(d.proof, true, '这个 δ 由不等式推出')

    // 严格验证：对所有 0 < |x−1| < δ 都有 |x²−1| < ε
    // 由于 |x²−1| 在 |x−1| 上单调，只需在右端点检验
    const delta = d.delta
    // δ = √(1+ε) − 1 是**恰好**能用的那一档：右端点处 |x²−1| 正好等于 ε。
    // 因为条件是严格小于，这个 δ 本身处在边界上；实际实现只要不超出即可。
    const worst = Math.abs((1 + delta) ** 2 - 1)
    assert.ok(worst <= eps * (1 + 1e-12), `ε=${eps}：右端点处 |x²−1| = ${worst} 应 ≤ ε`)
    // 再抽查一批点
    const ce = findCounterexamples(p.f, 1, delta, eps, 1, { samples: 800 })
    assert.equal(ce.counterexamples.length, 0, `ε=${eps}：不应发现反例`)
  }
})

test('极限-03 sin x / x 在 0 处极限为 1，但原函数在 0 处无定义', () => {
  const p = functionLimitById('sinc')
  assert.equal(p.status, 'finite')
  assert.equal(p.value, 1)
  assert.ok(Number.isNaN(p.at), 'f(0) 必须无定义')
  assert.equal(p.definedAtX0, false)
  // 数值侧
  near(oneSided('sinc', 'left').value, 1, 1e-4)
  near(oneSided('sinc', 'right').value, 1, 1e-4)
  // 0 处取值确实是 NaN
  assert.ok(Number.isNaN(p.f(0)))
})

test('极限-04 (x²−1)/(x−1) 在 1 处极限为 2', () => {
  const p = functionLimitById('hole')
  assert.equal(p.value, 2)
  assert.ok(Number.isNaN(p.at), '可去间断点处无定义')
  near(oneSided('hole', 'left').value, 2, 1e-5)
  near(oneSided('hole', 'right').value, 2, 1e-5)
  // 在邻近点确实等于 x+1
  near(p.f(1.5), 2.5, 1e-12)
})

test('极限-05 补定义：f(1) = 5 但极限仍是 2', () => {
  const p = functionLimitById('redefined')
  assert.equal(p.at, 5, 'f(1) 被定义为 5')
  assert.equal(p.value, 2, '极限仍是 2')
  assert.equal(p.definedAtX0, true, '这一点是有定义的')
  // 关键：数值逼近给出的也必须是 2（证明补定义不影响极限）
  near(oneSided('redefined', 'left').value, 2, 1e-5)
  near(oneSided('redefined', 'right').value, 2, 1e-5)
  // 但 f(1) 本身是 5
  assert.equal(p.f(1), 5)
})

test('极限-06 sign(x)：左右极限不一致，双侧极限不存在', () => {
  const l = oneSided('sign', 'left')
  const r = oneSided('sign', 'right')
  assert.equal(l.status, 'finite')
  assert.equal(r.status, 'finite')
  near(l.value, -1, 1e-12)
  near(r.value, 1, 1e-12)
  const both = combineSides(l, r)
  // 左右不同：不给双侧值
  assert.equal(both.value, null, '左右不等时不得给出双侧极限')
  assert.equal(both.bothSides, false)
  assert.ok(/不同值|不存在/.test(both.note))
})

test('极限-07 1/x 与 1/x² 的无穷方向不同', () => {
  const p1 = functionLimitById('recip')
  const p2 = functionLimitById('recip2')

  const l1 = oneSided('recip', 'left')
  const r1 = oneSided('recip', 'right')
  assert.equal(l1.status, 'infinite')
  assert.equal(r1.status, 'infinite')
  assert.equal(l1.value, -Infinity, '1/x 左侧趋于 −∞')
  assert.equal(r1.value, Infinity, '1/x 右侧趋于 +∞')
  const b1 = combineSides(l1, r1)
  assert.equal(b1.value, null, '方向相反 ⇒ 没有双侧无穷极限')

  const l2 = oneSided('recip2', 'left')
  const r2 = oneSided('recip2', 'right')
  assert.equal(l2.value, Infinity)
  assert.equal(r2.value, Infinity)
  const b2 = combineSides(l2, r2)
  assert.equal(b2.value, Infinity, '1/x² 两侧都是 +∞ ⇒ 有双侧无穷极限')

  // 预设里的声明也要一致
  assert.equal(p1.left, -Infinity)
  assert.equal(p1.right, Infinity)
  assert.equal(p1.value, null)
  assert.equal(p2.value, Infinity)
})

test('极限-08 sin(1/x) 不得返回虚假的确定性有限极限', () => {
  const p = functionLimitById('sin1x')
  assert.equal(p.status, 'oscillate')
  assert.equal(p.value, null)
  const l = oneSided('sin1x', 'left')
  const r = oneSided('sin1x', 'right')
  assert.equal(l.status, 'oscillate', '左侧应判为振荡')
  assert.equal(r.status, 'oscillate', '右侧应判为振荡')
  assert.equal(l.value, null)
  const both = combineSides(l, r)
  assert.equal(both.status, 'oscillate')
  assert.equal(both.value, null, '绝不能给出一个有限值')
})

test('极限-09 √x 在定义域端点：只有右极限', () => {
  const p = functionLimitById('sqrt')
  assert.equal(p.value, 0)
  assert.equal(p.left, null, '左极限不存在')
  assert.equal(p.right, 0)
  const l = oneSided('sqrt', 'left')
  const r = oneSided('sqrt', 'right')
  assert.equal(l.status, 'undefined', '左侧大部分点无定义')
  assert.equal(r.status, 'finite')
  near(r.value, 0, 1e-6)
  const both = combineSides(l, r)
  assert.equal(both.status, 'one-sided', '必须标成单侧极限，不是「无极限」也不是「无穷」')
  assert.equal(both.side, 'right')
})

/* ================================================================== */
/* 二、去心邻域与反例检索                                              */
/* ================================================================== */

test('极限-10 findCounterexamples 排除 x = x₀ 本身（去心）', () => {
  // 在 x = 0 处故意放一个大值：若采样含 x₀，就会误判成反例
  const f = (x) => (x === 0 ? 1000 : x * x)
  const p = functionLimitById('x2') // 借用 x2 的 L 与 ε 语义
  const ce = findCounterexamples(f, 0, 0.5, 0.01, 0, { samples: 401 })
  assert.ok(
    !ce.counterexamples.some((c) => c.x === 0),
    'x = 0 不在去心邻域里，不能被算作反例'
  )
})

test('极限-11 反例检索是严格的：真有不满足的点就必须抓到', () => {
  // 构造一个在 (0, 0.5) 内某处跳出去的函数
  const f = (x) => (Math.abs(x - 0.2) < 0.001 ? 5 : 0)
  const ce = findCounterexamples(f, 0, 0.5, 0.1, 0, { samples: 2000 })
  assert.ok(ce.counterexamples.length > 0, '存在不满足的点时必须被发现')
  assert.equal(ce.clean, false)
})

test('极限-12 没发现反例不等于证明（接口里必须写着 proof: false / 措辞谨慎）', () => {
  const p = functionLimitById('linear') // f = 2x+1，x₀ = 2，L = 5
  // 取 δ = ε/2 的**一半**，留出余量：δ = 0.1 时 |x−2| 可到 0.1，
  // 此时 |f−5| = 2·0.1 = 0.2 > ε = 0.1 —— 恰好是边界，会抓到反例。
  const ce = findCounterexamples(p.f, p.x0, 0.04, 0.1, 5, { samples: 300 })
  assert.equal(ce.clean, true, `δ=0.04 时 |f−5| ≤ 0.08 < 0.1，不该有反例`)
  // 对照：δ 超过 ε/2 时确实能抓到反例
  const bad = findCounterexamples(p.f, p.x0, 0.1, 0.1, 5, { samples: 300 })
  assert.equal(bad.clean, false, 'δ = ε/2 处在边界上，会抓到反例')
  // 接口不提供 proof 字段，只给 clean / checked —— 语义上就是「没发现」
  assert.ok(!('proof' in ce), '不得给这个检索结果贴「已证明」')
})

/* ================================================================== */
/* 三、解析 vs 数值的独立性                                            */
/* ================================================================== */

test('极限-13 解析结论与数值估计相互独立，且全部一致', () => {
  const ids = ['x2', 'linear', 'sinc', 'hole', 'redefined', 'sign', 'recip', 'recip2', 'sin1x', 'sqrt']
  for (const id of ids) {
    const r = analyzeLimit(id)
    assert.equal(r.agree.status, true, `${id} 的状态应一致`)
    if (Number.isFinite(r.analytic.value) && Number.isFinite(r.numeric.both.value)) {
      near(r.numeric.both.value, r.analytic.value, 1e-3, `${id} 的双侧极限数值估计`)
    }
  }
})

test('极限-14 数值侧只依赖 f，不读预设里的极限值', () => {
  // 故意篡改预设声明的 value，数值侧必须不变
  const p = functionLimitById('x2')
  const genuine = estimateOneSided(approachSamples(p.f, p.x0, 'right', { hStart: 0.5 }))
  const fake = { ...p, value: 999, left: 999, right: 999 }
  const tampered = estimateOneSided(approachSamples(fake.f, fake.x0, 'right', { hStart: 0.5 }))
  near(tampered.value, genuine.value, 1e-12, '数值结果与声明的 value 无关')
  assert.ok(Math.abs(tampered.value - 999) > 1)
})

/* ================================================================== */
/* 四、绘图几何                                                        */
/* ================================================================== */

test('极限-15 几何：ε 带与 δ 带的像素位置正确', () => {
  const p = functionLimitById('x2')
  const g = buildLimitGeometry({
    f: p.f,
    x0: 1,
    view: [0, 2],
    eps: 0.2,
    delta: 0.1,
    L: 1,
    box: { width: 600, height: 320 }
  })
  assert.ok(g.epsBand)
  near(g.epsBand.pyHi, g.sy.to(1.2), 1e-9)
  near(g.epsBand.pyLo, g.sy.to(0.8), 1e-9)
  assert.ok(g.deltaBand)
  near(g.deltaBand.pxLo, g.sx.to(0.9), 1e-9)
  near(g.deltaBand.pxHi, g.sx.to(1.1), 1e-9)
  near(g.deltaBand.px0, g.sx.to(1), 1e-9)
})

test('极限-16 曲线在渐近线处断开，不画成一条竖直实线', () => {
  const p = functionLimitById('recip')
  const g = buildLimitGeometry({
    f: p.f,
    x0: 0,
    view: [-1, 1],
    eps: 0.5,
    delta: 0.2,
    L: null,
    box: { width: 500, height: 300 }
  })
  // 1/x 在 0 两侧应被切成至少 2 段
  assert.ok(g.polylines.length >= 2, `1/x 应被切成多段，实际 ${g.polylines.length}`)
  // 每段内部不应有跨过 y 范围的竖直跳变
  for (const pl of g.polylines) {
    for (let i = 1; i < pl.points.length; i += 1) {
      const dy = Math.abs(pl.points[i].py - pl.points[i - 1].py)
      assert.ok(dy < g.plotH * 0.6, '段内不应出现跨越整个画板高度的跳变')
    }
  }
})

test('极限-17 逼近点的像素坐标与映射一致', () => {
  const p = functionLimitById('hole')
  const g = buildLimitGeometry({
    f: p.f,
    x0: 1,
    view: [0.4, 1.6],
    eps: 0.2,
    delta: null,
    L: 2,
    box: { width: 600, height: 320 }
  })
  const ag = buildApproachGeometry({ f: p.f, x0: 1, leftH: 0.3, rightH: 0.3, geo: g })
  const want = 9 // 默认 count
  assert.equal(ag.left.length, want)
  assert.equal(ag.right.length, want)
  for (const pt of [...ag.left, ...ag.right]) {
    near(pt.px, g.sx.to(pt.x), 1e-9)
    near(pt.py, g.sy.to(pt.v), 1e-9)
  }
  // 左点必须都在 x₀ 左边，右点都在右边
  assert.ok(ag.left.every((pt) => pt.x < 1))
  assert.ok(ag.right.every((pt) => pt.x > 1))
})

/* ================================================================== */
/* 五、状态语义                                                        */
/* ================================================================== */

test('极限-18 三种「不存在」用不同状态区分', () => {
  const sig = combineSides(oneSided('sign', 'left'), oneSided('sign', 'right'))
  const inf = combineSides(oneSided('recip', 'left'), oneSided('recip', 'right'))
  const osc = combineSides(oneSided('sin1x', 'left'), oneSided('sin1x', 'right'))
  // 三者都「没有有限极限」，但状态不同
  assert.equal(inf.status, 'infinite')
  assert.equal(osc.status, 'oscillate')
  // sign 两侧都是有限值但不等
  assert.equal(sig.status, 'finite')
  assert.equal(sig.value, null)
  const set = new Set([inf.status, osc.status, sig.status === 'finite' && sig.value === null ? 'mismatch' : sig.status])
  assert.ok(set.size >= 3, '三种情形必须能区分开')
})

test('极限-19 有限极限、无穷极限、振荡、单侧用四个不同状态', () => {
  const finite = combineSides(oneSided('x2', 'left'), oneSided('x2', 'right'))
  const inf = combineSides(oneSided('recip2', 'left'), oneSided('recip2', 'right'))
  const osc = combineSides(oneSided('sin1x', 'left'), oneSided('sin1x', 'right'))
  const oneSide = combineSides(oneSided('sqrt', 'left'), oneSided('sqrt', 'right'))
  assert.equal(finite.status, 'finite')
  assert.equal(inf.status, 'infinite')
  assert.equal(osc.status, 'oscillate')
  assert.equal(oneSide.status, 'one-sided')
})

test('极限-20 函数值大不等于无穷极限', () => {
  // f 在 0 附近取到 1e9，但是有界的
  const f = (x) => (x === 0 ? 0 : 1e9 * Math.exp(-1 / (x * x)))
  const est = estimateOneSided(
    approachSamples(f, 0, 'right', { hStart: 0.5, levels: 12 }),
    {}
  )
  assert.notEqual(est.status, 'infinite', '有界但取值很大的函数不能判成无穷极限')
})

/* ================================================================== */
/* 六、教学与预设                                                      */
/* ================================================================== */

test('极限-21 至少 10 条预设，覆盖题目要求的全部情形', () => {
  const ids = functionLimitPresets.map((p) => p.id)
  for (const need of ['x2', 'linear', 'sinc', 'hole', 'redefined', 'sign', 'recip', 'recip2', 'sin1x', 'sqrt']) {
    assert.ok(ids.includes(need), `缺少预设 ${need}`)
  }
})

test('极限-22 思考题不少于 8 道，覆盖去心邻域与无穷', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/去心邻域|0 < \|x/.test(text))
  assert.ok(/无穷/.test(text))
  assert.ok(/振荡/.test(text))
})

test('极限-23 教学文案不把「无定义」说成「极限不存在」', () => {
  const text = JSON.stringify(theory)
  assert.ok(/无定义.*极限|极限.*无定义/.test(text), '要专门讲这两者的区别')
  // 不能出现「因为没有定义所以极限不存在」这种直接因果
  assert.ok(!/没有定义[^。]{0,10}所以极限不存在/.test(text))
})

test('极限-24 教学文案里不出现会被原样显示的 Markdown 强调标记', () => {
  const walk = (v, hits) => {
    if (typeof v === 'string') {
      if (/\*\*[^*]+\*\*/.test(v)) hits.push(v.slice(0, 40))
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, hits))
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, hits))
  }
  const hits = []
  walk(theory, hits)
  assert.equal(hits.length, 0, `文案里残留 ** 标记：${hits.join(' | ')}`)
})

test('极限-25 每条预设都写明 goal 与作用域说明', () => {
  for (const p of functionLimitPresets) {
    assert.ok(typeof p.goal === 'string' && p.goal.length > 8, `${p.id} 缺少 goal`)
    assert.ok(['finite', 'infinite', 'oscillate', 'undefined'].includes(p.status), `${p.id} 的 status 非法`)
  }
})
