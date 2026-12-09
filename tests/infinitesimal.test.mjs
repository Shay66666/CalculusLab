/**
 * 无穷小的阶与等价替换 · 单元测试（不依赖浏览器）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ORDER_LABELS,
  classifyOrder,
  createPair,
  evalPair,
  infinitesimalPairs,
  pairById,
  productReplaceCheck,
  stable,
  subtractionCounterExample
} from '../src/core/infinitesimal.js'
import { analyzePair } from '../src/experiments/infinitesimal/useInfinitesimal.js'
import { theory } from '../src/experiments/infinitesimal/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* 一、阶的判定                                                        */
/* ================================================================== */

test('无穷小-01 x² 相对于 x 是高阶无穷小', () => {
  // 注意：预设里 f = x、g = x² 时 f/g = 1/x → ∞ ⇒ f 是**低阶**。
  // 「x² 相对于 x 是高阶」对应 f = x²、g = x。
  const p = createPair({ id: 'tmp', name: 'tmp', f: (x) => x * x, g: (x) => x, x0: 0 })
  const r = classifyOrder(p, { x0: 0, side: 'right' })
  assert.equal(r.status, 'higher', 'x²/x = x → 0 ⇒ x² 是高阶')
  assert.equal(r.proof, false, '数值判定不是证明')
})

test('无穷小-02 sin x / x → 1，两者等价', () => {
  const r = analyzePair('sin-vs-x')
  assert.equal(r.order.status, 'equivalent')
  near(r.order.constant, 1, 5e-3, '比值趋于 1')
  assert.equal(r.agree, true, '与手推结论一致')
})

test('无穷小-03 (1−cos x)/x² → 1/2，同阶但不等价', () => {
  // 预设里 g = x²/2，所以比值 → 1 ⇒ 等价
  const r = analyzePair('onecos-vs-x2')
  assert.equal(r.order.status, 'equivalent')

  // 若改用 g = x²，比值 → 1/2：同阶但不等价
  const p = createPair({
    id: 'tmp2',
    name: 'tmp2',
    f: (x) => stable.oneMinusCos(x),
    g: (x) => x * x,
    x0: 0
  })
  const r2 = classifyOrder(p, { x0: 0, side: 'right' })
  assert.equal(r2.status, 'same-order')
  near(r2.constant, 0.5, 5e-3, '常数是 1/2')
})

test('无穷小-04 2x 与 x 同阶但不等价', () => {
  const r = analyzePair('twox-vs-x')
  assert.equal(r.order.status, 'same-order')
  near(r.order.constant, 2, 1e-9, '比值恒为 2')
})

test('无穷小-05 x·sin(1/x) 与 x 的比值没有极限', () => {
  const r = analyzePair('xsin-vs-x')
  assert.equal(r.order.status, 'incomparable', '比值 sin(1/x) 振荡 ⇒ 无法比较')
  assert.equal(r.order.constant, null)
})

test('无穷小-06 全部预设的数值判定与手推结论一致', () => {
  for (const p of infinitesimalPairs) {
    const r = analyzePair(p.id)
    assert.equal(r.order.status, p.expected, `${p.id}：期望 ${p.expected}，实际 ${r.order.status}`)
  }
})

test('无穷小-07 高阶 / 低阶的方向不能弄反', () => {
  const x2 = pairById('x-vs-x2') // f = x, g = x² ⇒ 比值 = 1/x → ∞ ⇒ f 低阶
  const r = classifyOrder(x2, { x0: 0, side: 'right' })
  assert.equal(r.status, 'lower', 'x 相对于 x² 是低阶（比值 → ∞）')
  // 交换角色
  const swapped = createPair({ id: 'sw', name: 'sw', f: x2.g, g: x2.f, x0: 0 })
  const rs = classifyOrder(swapped, { x0: 0, side: 'right' })
  assert.equal(rs.status, 'higher', '交换后就变成高阶')
})

/* ================================================================== */
/* 二、等价替换的适用条件                                              */
/* ================================================================== */

test('无穷小-08 乘除结构中等价替换成立', () => {
  const rows = productReplaceCheck({
    original: (x) => (Math.sin(x) * Math.tan(x)) / (x * x),
    replaced: () => 1
  })
  const last = rows[rows.length - 1]
  near(last.ratio, 1, 1e-4, '换成 x·x/x² = 1 后，比值趋于 1')
})

test('无穷小-09 加减结构不能替换：(sin x − x)/x³ → −1/6', () => {
  const rows = subtractionCounterExample()
  const last = rows[rows.length - 1]
  near(last.ratio, -1 / 6, 1e-6, '正确结果是 −1/6')
  // 直接替换会得到 0
  assert.equal(last.replaced, 0, '朴素替换得到 0')
  assert.ok(Math.abs(last.exact) > 0, '(sin x − x) 本身不为 0')
})

/* ================================================================== */
/* 三、数值稳定性                                                      */
/* ================================================================== */

test('无穷小-10 稳定写法与原始写法在小 h 处不同（抵消误差）', () => {
  const h = 1e-9
  const stableVal = stable.oneMinusCos(h)
  const rawVal = 1 - Math.cos(h)
  near(stableVal, h * h / 2, 1e-20, '稳定写法给出 h²/2')
  // 原始写法要么是 0、要么明显偏大
  assert.ok(rawVal === 0 || Math.abs(rawVal - stableVal) / stableVal > 0.5, '原始写法被抵消误差污染')

  // expm1 / log1p
  near(stable.expMinusOne(1e-16), 1e-16, 1e-30)
  assert.equal(Math.exp(1e-16) - 1, 0, '朴素写法在 1e-16 处直接归零')
  near(stable.logOnePlus(1e-16), 1e-16, 1e-30)
  assert.equal(Math.log(1 + 1e-16), 0, '朴素写法在 1e-16 处也归零')
})

test('无穷小-11 浮点算出 0 不等于数学上为 0', () => {
  // q = 1 − cos x 在 x = 1e-9 处
  const x = 1e-9
  assert.notEqual(stable.oneMinusCos(x), 0, '稳定写法不为 0')
  // 面板会同时展示 raw 值，不能把 raw === 0 当成结论
  const p = pairById('onecos-vs-x2')
  const e = evalPair(p, 0, x, 'right')
  assert.equal(e.note.includes('抵消误差'), true, 'evalPair 必须标注抵消误差')
})

test('无穷小-12 比值在分母为零时返回 null 而不是编一个数', () => {
  const p = createPair({ id: 'z', name: 'z', f: (x) => x, g: () => 0, x0: 0 })
  const e = evalPair(p, 0, 0.1, 'right')
  assert.equal(e.g, 0)
  assert.equal(e.ratio, null, 'g = 0 时比值没有定义')
  assert.ok(/g\(x\) = 0/.test(e.note))
})

/* ================================================================== */
/* 四、非法参数与范围                                                  */
/* ================================================================== */

test('无穷小-13 只有右半轴定义的预设必须在右侧判定', () => {
  const p = pairById('x-vs-sqrtx')
  assert.equal(p.side, 'right')
  const r = classifyOrder(p, { x0: 0, side: 'right' })
  assert.equal(r.status, 'higher', 'x 比 √x 高阶（比值 √x → 0）')
})

test('无穷小-14 采样点太少时返回 unknown 而不是乱猜', () => {
  // 一个处处无定义的函数
  const p = createPair({ id: 'nan', name: 'nan', f: () => NaN, g: () => NaN, x0: 0 })
  const r = classifyOrder(p, { x0: 0 })
  assert.equal(r.status, 'unknown')
  assert.ok(/无法判定|可用/.test(r.note))
})

/* ================================================================== */
/* 五、教学                                                            */
/* ================================================================== */

test('无穷小-15 至少 11 条预设，覆盖题目要求的全部类型', () => {
  const ids = infinitesimalPairs.map((p) => p.id)
  for (const need of [
    'x-vs-x2',
    'x2-vs-x3',
    'x-vs-sqrtx',
    'sin-vs-x',
    'tan-vs-x',
    'onecos-vs-x2',
    'expm1-vs-x',
    'log1p-vs-x',
    'pow-vs-ax',
    'twox-vs-x',
    'xsin-vs-x'
  ]) {
    assert.ok(ids.includes(need), `缺少预设 ${need}`)
  }
})

test('无穷小-16 思考题不少于 8 道，覆盖比阶方向与替换条件', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/高阶/.test(text) && /低阶/.test(text))
  assert.ok(/等价/.test(text) && /同阶/.test(text))
  assert.ok(/加减/.test(text), '要讲加减结构不能替换')
  assert.ok(/抵消/.test(text), '要讲抵消误差')
})

test('无穷小-17 教学文案明确「无穷小不是一个小数」', () => {
  const text = JSON.stringify(theory)
  assert.ok(/不是一个很小的数|不是一个非常小的数|不是「一个很小的数」/.test(text))
})

test('无穷小-18 教学文案里不出现会被原样显示的 Markdown 强调标记', () => {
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

test('无穷小-19 ORDER_LABELS 覆盖全部状态', () => {
  for (const k of ['higher', 'lower', 'same-order', 'equivalent', 'incomparable', 'unknown']) {
    assert.ok(typeof ORDER_LABELS[k] === 'string' && ORDER_LABELS[k].length > 0, `缺少标签 ${k}`)
  }
})
