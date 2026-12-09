/**
 * 数列极限内核单元测试（不依赖浏览器）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  EPS_TIE_TOL,
  checkIndex,
  compareRates,
  createDivergent,
  createSequence,
  errorAt,
  errorLessThan,
  rateComparisonIds,
  sampleSequence,
  scanN,
  sequenceById,
  sequencePresets,
  verifyN,
  buildENGeometry
} from '../src/core/sequenceLimit.js'
import { analyzeSequence } from '../src/experiments/sequence-limit/useSequenceLimit.js'
import { theory } from '../src/experiments/sequence-limit/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* 一、严格 N 与边界语义                                               */
/* ================================================================== */

test('数列-01 1/n 的严格不等号边界：ε=0.1 时 N=10 满足，N=9 不满足', () => {
  const s = sequenceById('inv-n')
  const r = s.strictN(0.1)
  assert.equal(r.ok, true)
  assert.equal(r.N, 10, 'N = ⌈1/0.1⌉ − 1 + ... 由闭式给出 10')
  assert.equal(r.proof, true)

  // N = 10：n > 10 ⇒ n ≥ 11，1/11 < 0.1 ✓
  const v10 = verifyN(s.seq, 0, 0.1, 10, { count: 80 })
  assert.equal(v10.violations.length, 0, 'N = 10 不应有反例')
  assert.equal(v10.sufficient, true)
  assert.equal(v10.proof, false, '有限检查永远不是证明')

  // N = 9：n = 10 时 a₁₀ = 0.1，恰好等于 ε，不满足严格小于
  const v9 = verifyN(s.seq, 0, 0.1, 9, { count: 80 })
  assert.ok(v9.violations.length > 0, 'N = 9 必须被抓到反例')
  assert.equal(v9.violations[0].n, 10, '第一个反例应当是 n = 10')
  near(v9.violations[0].error, 0.1, 1e-15)
})

test('数列-02 相切不算满足：误差恰等于 ε 时必须判为不满足', () => {
  // 1/(n+1) 在 n = 9 时数学上等于 0.1，但浮点算出 0.09999999999999998
  assert.equal(errorLessThan(0.1, 0.1), false, '相等不算小于')
  assert.equal(errorLessThan(0.09999999999999998, 0.1), false, '浮点噪声不能让它通过')
  assert.equal(errorLessThan(0.0999, 0.1), true)
  // 显式验证 n/(n+1)
  const s = sequenceById('n-over-n1')
  const r = s.strictN(0.1)
  assert.equal(r.N, 9, '严格 N 应为 9')
  const v = verifyN(s.seq, 1, 0.1, 9, { count: 50 })
  assert.equal(v.violations.length, 0, 'N = 9 之后（n ≥ 10）才真正满足')
  const v8 = verifyN(s.seq, 1, 0.1, 8, { count: 50 })
  assert.ok(v8.violations.some((x) => x.n === 9), 'n = 9 必须被识别为反例')
})

test('数列-03 1/√n 的 N 与 ε 的关系：N 与 1/ε² 同阶', () => {
  const s = sequenceById('inv-sqrt')
  near(s.strictN(0.1).N, 100, 0, 'ε=0.1 ⇒ N=100')
  near(s.strictN(0.01).N, 10000, 0, 'ε=0.01 ⇒ N=10000')
  near(s.strictN(0.5).N, 4, 0, 'ε=0.5 ⇒ N=4')
  // 解析与扫描一致
  for (const eps of [0.5, 0.1, 0.01]) {
    assert.equal(s.candidateN(eps), s.strictN(eps).N, `ε=${eps} 解析与扫描一致`)
  }
})

test('数列-04 几何数列用对数求 N', () => {
  const s = sequenceById('geom') // q = 0.8
  const eps = 1e-3
  const theta = Math.log(eps) / Math.log(0.8)
  const expected = Math.max(1, Math.ceil(theta) - 1)
  const r = s.strictN(eps)
  assert.equal(r.N, expected, 'N 应由 lnε/lnq 推出')
  assert.equal(r.N, 30, '0.8ⁿ < 1e-3 的第一个 n 是 31，所以 N = 30')
  // 核对：n = 30 不满足，n = 31 满足
  assert.ok(Math.abs(Math.pow(0.8, 30)) > eps, 'n=30 时 0.8³⁰ > 1e-3')
  assert.ok(Math.abs(Math.pow(0.8, 31)) < eps, 'n=31 时 0.8³¹ < 1e-3')
})

test('数列-05 交错收敛数列 (−1)ⁿ/n：可以严格给出 N，且与 1/n 相同', () => {
  const s = sequenceById('alt-inv')
  const base = sequenceById('inv-n')

  // 【v0.5.1 修正】原来这条测试断言「交错 ⇒ 不能给严格 N」，那是错的。
  // 严格 N 需要的前提是**绝对误差单调**，不是「数列本身单调」：
  //   |aₙ − 0| = |(−1)ⁿ/n| = 1/n，随 n 单调递减。
  // 所以 (−1)ⁿ/n 与 1/n 的最小 N 完全一样。
  assert.equal(s.monotoneError, true, '绝对误差单调，应允许严格 N')
  for (const eps of [0.5, 0.1, 0.01, 0.001]) {
    const r = s.strictN(eps)
    assert.equal(r.ok, true, `ε=${eps} 应给出严格 N`)
    assert.equal(r.N, base.strictN(eps).N, `ε=${eps} 时与 1/n 的最小 N 相同`)
    assert.equal(r.N, s.candidateN(eps), `ε=${eps} 时解析与扫描一致`)
  }

  // 交错数列本身确实变号（但误差不变号）
  assert.ok(s.seq(1) < 0 && s.seq(2) > 0, '(−1)ⁿ/n 应交错')
  assert.ok(Math.abs(s.seq(1)) > Math.abs(s.seq(2)), '绝对误差递减')
})

test('数列-05b 交错几何 (−q)ⁿ：N 与 qⁿ 相同', () => {
  const s = sequenceById('alt-geom')
  const base = sequenceById('geom')
  assert.equal(s.monotoneError, true)
  for (const eps of [0.1, 0.01, 0.001]) {
    const r = s.strictN(eps)
    assert.equal(r.ok, true, `ε=${eps} 应给出严格 N`)
    assert.equal(r.N, base.strictN(eps).N, `ε=${eps} 时与 qⁿ 相同`)
  }
})

test('数列-06 有界发散数列 (−1)ⁿ：没有极限，也不给 N', () => {
  const s = sequenceById('alt-one')
  assert.equal(s.kind, 'oscillate')
  assert.equal(s.hasLimit, false)
  const r = s.strictN(0.5)
  assert.equal(r.ok, false)
  assert.equal(r.N, null)
  assert.ok(/振荡|不存在/.test(r.note))
  assert.equal(s.candidateN(0.5), null, '发散数列不给数值候选 N')
  // 有界性仍在：|aₙ| = 1
  assert.ok(s.seq(1) === -1 && s.seq(2) === 1)
})

test('数列-07 趋于无穷的数列 aₙ = n：不显示虚假的有限极限', () => {
  const s = sequenceById('n')
  assert.equal(s.kind, 'infinite')
  assert.equal(s.hasLimit, false)
  const r = s.strictN(0.5)
  assert.equal(r.ok, false)
  assert.ok(/无穷/.test(r.note))
  assert.equal(s.limit, null, '极限值必须是 null，不能是一个大数')
})

test('数列-08 常数数列：N 取最小合法值 1', () => {
  const s = sequenceById('constant')
  const r = s.strictN(0.1)
  assert.equal(r.ok, true)
  assert.equal(r.N, 1)
  // 误差恒为 0
  assert.equal(errorAt(s.seq, 1, 3), 0)
  assert.equal(errorAt(s.seq, 999, 3), 0)
})

/* ================================================================== */
/* 二、非法输入                                                        */
/* ================================================================== */

test('数列-09 非法 ε 与非法下标', () => {
  const s = sequenceById('inv-n')
  for (const bad of [0, -1, NaN, Infinity]) {
    const r = s.strictN(bad)
    assert.equal(r.ok, false, `ε=${String(bad)} 应被拒绝`)
    assert.equal(r.N, null)
  }
  assert.equal(checkIndex(0).ok, false, 'n = 0 不是正整数')
  assert.equal(checkIndex(-3).ok, false)
  assert.equal(checkIndex(2.5).ok, false, 'n 必须是整数')
  assert.equal(checkIndex(NaN).ok, false)
  assert.equal(checkIndex(7).ok, true)
})

/* ================================================================== */
/* 三、大 N 不造成绘图爆炸                                            */
/* ================================================================== */

test('数列-10 大 N 的抽样：点数受控，可见范围如实返回', () => {
  const s = sequenceById('inv-sqrt')
  const big = sampleSequence(s.seq, 1e6, { denseUpTo: 60, sparseCount: 120 })
  assert.ok(big.ns.length <= 60 + 120 + 2, `点数必须受控，实际 ${big.ns.length}`)
  assert.equal(big.visible[1], 1e6, '可见范围要高知')
  assert.equal(big.truncated, true, '必须标明「不是全部项」')
  // 下标严格递增、无重复
  for (let i = 1; i < big.ns.length; i += 1) {
    assert.ok(big.ns[i] > big.ns[i - 1], '下标必须严格递增')
  }
  // 首项必须是 n = 1
  assert.equal(big.ns[0], 1)
})

test('数列-11 小 N 时逐项绘制，不抽样', () => {
  const s = sequenceById('inv-n')
  const small = sampleSequence(s.seq, 40, { denseUpTo: 60 })
  assert.equal(small.ns.length, 40, '40 项应逐项绘制')
  assert.equal(small.truncated, false)
  assert.deepEqual(small.ns.slice(0, 3), [1, 2, 3])
})

/* ================================================================== */
/* 四、收敛速度对比                                                    */
/* ================================================================== */

test('数列-12 同一 ε 下，收敛速度顺序：qⁿ < 1/n² < 1/n < 1/√n', () => {
  const ids = rateComparisonIds
  const rows = compareRates(ids.map((id) => sequenceById(id)), 1e-3)
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
  assert.ok(byId.geom.N < byId['inv-sq'].N, 'qⁿ 比 1/n² 快')
  assert.ok(byId['inv-sq'].N < byId['inv-n'].N, '1/n² 比 1/n 快')
  assert.ok(byId['inv-n'].N < byId['inv-sqrt'].N, '1/n 比 1/√n 快')
  // 全部有解析依据
  assert.ok(rows.every((r) => r.proof), '四条都应给出解析 N')
})

/* ================================================================== */
/* 五、绘图坐标                                                        */
/* ================================================================== */

test('数列-13 ε-N 图的像素坐标与映射一致', () => {
  const s = sequenceById('inv-n')
  const smp = sampleSequence(s.seq, 30, { denseUpTo: 30 })
  const g = buildENGeometry({
    ns: smp.ns,
    as: smp.as,
    nMax: 30,
    eps: 0.1,
    L: 0,
    box: { width: 600, height: 260 }
  })
  // 每个点的像素 y 必须等于 sy.to(值)
  for (const p of g.points.filter((x) => x.py !== null)) {
    near(p.py, g.sy.to(p.a), 1e-9, `n=${p.n} 的像素坐标`)
  }
  // 误差带边界
  assert.ok(g.band)
  near(g.band.hi, 0.1, 1e-12)
  near(g.band.lo, -0.1, 1e-12)
  near(g.band.pyHi, g.sy.to(0.1), 1e-9)
  // 极限线
  near(g.limitY, g.sy.to(0), 1e-9)
})

test('数列-14 带内 / 带外判定与 ε 一致', () => {
  const s = sequenceById('inv-n')
  const smp = sampleSequence(s.seq, 20, { denseUpTo: 20 })
  const g = buildENGeometry({ ns: smp.ns, as: smp.as, nMax: 20, eps: 0.1, L: 0, box: { width: 500, height: 240 } })
  for (const p of g.points) {
    const expectIn = Math.abs(p.a) < 0.1
    assert.equal(p.inBand, expectIn, `n=${p.n}：|1/n| = ${p.a}，带内判定应为 ${expectIn}`)
  }
})

/* ================================================================== */
/* 六、控制器与教学                                                    */
/* ================================================================== */

test('数列-15 analyzeSequence 的解析与数值一致（六条收敛预设）', () => {
  const cases = [
    ['inv-n', 0.1],
    ['inv-sqrt', 0.01],
    ['n-over-n1', 0.1],
    ['geom', 0.001],
    ['constant', 0.1],
    ['inv-sq', 0.01]
  ]
  for (const [id, eps] of cases) {
    const r = analyzeSequence(id, eps)
    assert.equal(r.strict.ok, true, `${id} 应有严格 N`)
    assert.equal(r.candidate, r.strict.N, `${id} 解析与扫描应一致`)
    assert.equal(r.agreement, 'equal')
    assert.ok(r.check.sufficient, `${id} 的 N 检查应通过`)
  }
})

test('数列-16 analyzeSequence 对发散数列不给 N', () => {
  for (const id of ['alt-one', 'n']) {
    const r = analyzeSequence(id, 0.1)
    assert.equal(r.hasLimit, false)
    assert.equal(r.strict.ok, false)
    assert.equal(r.candidate, null)
    assert.equal(r.chosenN, null)
    assert.equal(r.check, null, '没有 N 就没有检查')
  }
})

test('数列-17 至少 9 条预设，覆盖题目要求的全部类型', () => {
  const ids = sequencePresets.map((s) => s.id)
  for (const need of ['inv-n', 'inv-sqrt', 'n-over-n1', 'alt-inv', 'geom', 'alt-geom', 'alt-one', 'n', 'constant']) {
    assert.ok(ids.includes(need), `缺少预设 ${need}`)
  }
})

test('数列-18 思考题不少于 8 道，覆盖量词顺序与两类反例', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/量词/.test(text), '要讲量词顺序')
  assert.ok(/振荡|不收敛/.test(text), '要有发散反例')
  assert.ok(/严格/.test(text) && /不等号/.test(text), '要讲严格不等号')
})

test('数列-19 教学文案不得把「有限检查」说成证明', () => {
  const text = JSON.stringify(theory)
  assert.ok(/不能证明|不构成证明|不等于证明/.test(text))
})

test('数列-20 教学文案里不出现会被原样显示的 Markdown 强调标记', () => {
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

test('数列-21 自定义数列：误差非单调时只给数值候选，不声称严格', () => {
  // 人为构造一条误差来回跳的数列
  const seq = (n) => (n % 3 === 0 ? 0.5 : n % 3 === 1 ? -0.4 : 0.2)
  const s = createSequence({ id: 'wobble', name: 'wobble', seq, limit: 0, kind: 'finite', monotoneError: false })
  const r = s.strictN(0.1)
  assert.equal(r.ok, false, '不单调 ⇒ 不给严格 N')
  assert.ok(/单调|无法/.test(r.note))
  // 数值扫描也找不到（误差永远 ≥ 0.2）
  assert.equal(s.candidateN(0.1), null, '确实不存在满足的 N')
})

test('数列-22 createDivergent 的 kind 会影响说明文字', () => {
  const inf = createDivergent({ id: 'x', name: 'x', seq: (n) => n, kind: 'infinite' })
  const osc = createDivergent({ id: 'y', name: 'y', seq: () => 0, kind: 'oscillate' })
  assert.ok(/无穷/.test(inf.strictN(0.1).note))
  assert.ok(/振荡/.test(osc.strictN(0.1).note))
})

test('数列-23 EPS_TIE_TOL 是正的且足够小（不影响正常比较）', () => {
  assert.ok(EPS_TIE_TOL > 0 && EPS_TIE_TOL < 1e-9)
  // 差一点点就要算满足
  assert.equal(errorLessThan(0.1 * (1 - 1e-6), 0.1), true)
})
