/**
 * 连续性与间断点分类 · 单元测试
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DISCONTINUITY_CLASS,
  analyzeContinuity,
  classifyDiscontinuity,
  continuityCases,
  continuityById,
  extremeValueDemo,
  intermediateValueDemo,
  redefinedAt,
  scanDiscontinuities,
  verifySinglePointChange
} from '../src/core/continuity.js'
import { analyzeCase } from '../src/experiments/continuity/useContinuity.js'
import { theory } from '../src/experiments/continuity/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* 一、连续性的三个条件                                                */
/* ================================================================== */

test('连续-01 三个条件必须逐条给出，普通连续点全部通过', () => {
  const r = analyzeContinuity({ f: (x) => x * x, x0: 1 })
  assert.equal(r.status, 'continuous')
  assert.equal(r.condition1, true, '① f(x₀) 有定义')
  assert.equal(r.condition2, true, '② 双侧极限存在且有限')
  assert.equal(r.condition3, true, '③ 极限 = 函数值')
  near(r.limitValue, 1, 1e-4)
})

test('连续-02 |x| 在 0 处连续（但后面会看到它不可导）', () => {
  const r = analyzeContinuity({ f: Math.abs, x0: 0 })
  assert.equal(r.status, 'continuous')
  assert.equal(r.condition1 && r.condition2 && r.condition3, true)
})

test('连续-03 条件①单独失败：可去间断且 f(x₀) 无定义', () => {
  const f = (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1))
  const r = analyzeContinuity({ f, x0: 1 })
  assert.equal(r.condition1, false, 'f(1) 无定义')
  assert.equal(r.condition2, true, '但极限存在')
  assert.equal(r.condition3, false)
  assert.equal(r.status, 'not-continuous')
})

test('连续-04 条件③单独失败：极限存在但 f(x₀) 不同', () => {
  const f = (x) => (x === 1 ? 5 : (x * x - 1) / (x - 1))
  const r = analyzeContinuity({ f, x0: 1 })
  assert.equal(r.condition1, true)
  assert.equal(r.condition2, true)
  assert.equal(r.condition3, false, '5 ≠ 2')
  near(r.limitValue, 2, 1e-4)
})

test('连续-05 条件②单独失败：跳跃（两侧极限不等）', () => {
  const f = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)
  const r = analyzeContinuity({ f, x0: 0 })
  assert.equal(r.condition1, true)
  assert.equal(r.condition2, false, '双侧极限不存在')
})

/* ================================================================== */
/* 二、间端点的相对连续性                                              */
/* ================================================================== */

test('连续-06 √x 在 0 处右连续（定义域端点）', () => {
  const f = (x) => (x < 0 ? NaN : Math.sqrt(x))
  const r = analyzeContinuity({ f, x0: 0 })
  assert.equal(r.domainEndpoint, 'left', '左侧无定义 ⇒ 是左端点')
  assert.equal(r.status, 'right-continuous')
  assert.equal(r.condition2, true, '右极限存在')
  assert.equal(r.condition3, true, '右极限 = f(0)')
  assert.ok(/右连续/.test(r.note))
})

test('连续-07 端点处函数值也没有定义时，不能说「连续」', () => {
  const f = (x) => (x <= 0 ? NaN : Math.sqrt(x))
  const r = analyzeContinuity({ f, x0: 0 })
  assert.notEqual(r.status, 'right-continuous')
  assert.equal(r.condition1, false)
})

/* ================================================================== */
/* 三、间断点四分类                                                    */
/* ================================================================== */

test('连续-08 可去间断点：极限存在但不等于函数值', () => {
  const d = classifyDiscontinuity({ f: (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1)), x0: 1 })
  assert.equal(d.kind, 'removable')
  assert.equal(d.label, '可去间断点')
  assert.equal(d.class, '第一类')
  assert.equal(d.fixableByRedefinition, true)
})

test('连续-09 跳跃间断点：左右极限都存在但不等', () => {
  const d = classifyDiscontinuity({ f: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0), x0: 0 })
  assert.equal(d.kind, 'jump')
  assert.equal(d.class, '第一类')
  assert.equal(d.fixableByRedefinition, false, '跳跃不能靠改单点修复')
  near(d.left.value, -1, 1e-9)
  near(d.right.value, 1, 1e-9)
})

test('连续-10 无穷间断点：1/x 与 1/x² 的区别', () => {
  const a = classifyDiscontinuity({ f: (x) => (x === 0 ? NaN : 1 / x), x0: 0 })
  assert.equal(a.kind, 'infinite')
  assert.equal(a.class, '第二类')
  assert.equal(a.left.value, -Infinity, '1/x 左侧 −∞')
  assert.equal(a.right.value, Infinity, '1/x 右侧 +∞')

  const b = classifyDiscontinuity({ f: (x) => (x === 0 ? NaN : 1 / (x * x)), x0: 0 })
  assert.equal(b.kind, 'infinite')
  assert.equal(b.left.value, Infinity)
  assert.equal(b.right.value, Infinity)
})

test('连续-11 振荡间断点：sin(1/x)', () => {
  const d = classifyDiscontinuity({ f: (x) => (x === 0 ? NaN : Math.sin(1 / x)), x0: 0 })
  assert.equal(d.kind, 'oscillatory')
  assert.equal(d.class, '第二类')
  assert.equal(d.fixableByRedefinition, false)
})

test('连续-12 十一个预设的判定与手推结论全部一致', () => {
  for (const c of continuityCases) {
    const r = analyzeCase(c.id)
    assert.equal(r.continuity.status, c.expectStatus, `${c.id} 的连续性状态`)
    const kind = r.discontinuity ? r.discontinuity.kind : null
    assert.equal(kind, c.expectKind, `${c.id} 的间断类型`)
    assert.equal(r.agree, true, `${c.id} 应完全一致`)
  }
})

test('连续-13 连续点不返回间断分类', () => {
  for (const id of ['abs', 'x2']) {
    const r = analyzeCase(id)
    assert.equal(r.discontinuity, null, `${id} 是连续点，不该有间断类型`)
  }
  // √x 是端点连续（非间断点），同样返回 null
  assert.equal(analyzeCase('sqrt').discontinuity, null)
})

/* ================================================================== */
/* 四、补定义                                                          */
/* ================================================================== */

test('连续-14 可去间断点补成极限值后变连续', () => {
  const orig = (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1))
  const before = analyzeContinuity({ f: orig, x0: 1 })
  assert.equal(before.status, 'not-continuous')

  const patched = redefinedAt(orig, 1, 2)
  const after = analyzeContinuity({ f: patched, x0: 1 })
  assert.equal(after.status, 'continuous', '补成 2 后连续')
})

test('连续-15 补成别的值仍然不连续', () => {
  const orig = (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1))
  const patched = redefinedAt(orig, 1, 5)
  const after = analyzeContinuity({ f: patched, x0: 1 })
  assert.equal(after.status, 'not-continuous', '补成 5 不连续')
  assert.equal(after.condition3, false)
})

test('连续-16 跳跃间断点无论补什么值都修不好', () => {
  const orig = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)
  for (const v of [-1, 0, 1, 0.5, 100]) {
    const patched = redefinedAt(orig, 0, v)
    const r = analyzeContinuity({ f: patched, x0: 0 })
    assert.equal(r.status, 'not-continuous', `补成 ${v} 仍不连续`)
    assert.equal(r.condition2, false, '双侧极限仍不存在')
  }
})

test('连续-17 补定义只改一个点（其余点的值不变）', () => {
  const orig = (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1))
  const patched = redefinedAt(orig, 1, 2)
  const check = verifySinglePointChange(orig, patched, 1, { radius: 1e-3 })
  assert.equal(check.singlePointOnly, true, '邻域内其它点都没变')
  assert.ok(check.checked >= 10)

  // 反例：如果把一整段都改掉，就不是「单点补定义」
  const bad = (x) => (Math.abs(x - 1) < 1e-4 ? 2 : orig(x))
  const check2 = verifySinglePointChange(orig, bad, 1, { radius: 1e-3 })
  assert.equal(check2.singlePointOnly, false, '整段替换必须被识别出来')
})

test('连续-18 补成「无定义」就是把它挖掉', () => {
  const orig = (x) => x * x
  const holed = redefinedAt(orig, 1, null)
  assert.ok(Number.isNaN(holed(1)))
  assert.equal(holed(1.0001), orig(1.0001), '其它点不受影响')
})

/* ================================================================== */
/* 五、间断点扫描（只给候选）                                          */
/* ================================================================== */

test('连续-19 扫描只报候选，且明确不是「全部间断点」', () => {
  const f = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)
  const r = scanDiscontinuities(f, -1, 1, { samples: 400 })
  assert.equal(r.complete, false, '不得声称扫描完整')
  assert.ok(/候选/.test(r.note))
  assert.ok(r.items.some((it) => it.kind === 'jump'), '至少要找到那个跳跃点')
})

/* ================================================================== */
/* 六、两个定理                                                        */
/* ================================================================== */

test('连续-20 介值定理：连续函数必取到值域内的值', () => {
  const r = intermediateValueDemo((x) => x * x * x - x - 1, 1, 2, 0)
  assert.equal(r.ok, true)
  assert.ok(r.roots.length >= 1)
  // 零点处函数值确实接近 0
  near((r.roots[0] ** 3) - r.roots[0] - 1, 0, 1e-6)
})

test('连续-21 介值定理不要求单调：非单调函数也可能有多个解', () => {
  // x³ − 3x + 1 在 [0,2] 上先增后减，取 c = 0 有两个零点
  const r = intermediateValueDemo((x) => x * x * x - 3 * x + 1, 0, 2, 0)
  assert.equal(r.ok, true)
  assert.ok(r.rootCount >= 2, `应有至少两个解，实际 ${r.rootCount}`)
})

test('连续-22 不连续时介值定理可能失效', () => {
  // sign(x) 在 [−1,1] 上不连续，值域内只有 {−1, 0, 1}，c = 0.5 取不到
  const f = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)
  const r = intermediateValueDemo(f, -1, 1, 0.5)
  assert.equal(r.ok, false, 'c = 0.5 取不到（函数只取 −1、0、1）')
})

test('连续-23 最值定理：闭区间上的连续函数取到最大最小值', () => {
  const r = extremeValueDemo((x) => x * x, -1, 2)
  assert.ok(r.max && r.min)
  near(r.max.y, 4, 1e-6, '最大值 4 在 x = 2')
  near(r.min.y, 0, 1e-9, '最小值 0 在 x = 0')
})

test('连续-24 连续与闭区间两个条件都不能省', () => {
  // 去连续：1/x 在 [−1,1] 上无界
  const a = extremeValueDemo((x) => (x === 0 ? NaN : 1 / x), -1, 1)
  // 端点处函数值极大，采样内会取到很大的值 —— 但真实上无界
  assert.ok(a.max && Math.abs(a.max.y) > 10, '1/x 在 0 附近会取到很大的值（真正的最大值不存在）')
})

/* ================================================================== */
/* 七、教学                                                            */
/* ================================================================== */

test('连续-25 十一个预设，覆盖题目要求的全部情形', () => {
  const ids = continuityCases.map((c) => c.id)
  for (const need of ['hole', 'sinc', 'redefine', 'sign', 'step', 'recip', 'recip2', 'sin1x', 'sqrt', 'abs']) {
    assert.ok(ids.includes(need), `缺少预设 ${need}`)
  }
})

test('连续-26 思考题不少于 8 道，覆盖三条件与四分类', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/三个条件/.test(text))
  assert.ok(/可去/.test(text) && /跳跃/.test(text) && /无穷/.test(text) && /振荡/.test(text))
  assert.ok(/介值定理/.test(text) && /最值定理/.test(text))
})

test('连续-27 教学文案讲清「定义域端点」与「不连续」的区别', () => {
  const text = JSON.stringify(theory)
  assert.ok(/定义域端点/.test(text))
  assert.ok(/右连续/.test(text))
})

test('连续-28 教学文案里不出现会被原样显示的 Markdown 强调标记', () => {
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

test('连续-29 DISCONTINUITY_CLASS 的四分类归属正确', () => {
  assert.equal(DISCONTINUITY_CLASS.removable, '第一类')
  assert.equal(DISCONTINUITY_CLASS.jump, '第一类')
  assert.equal(DISCONTINUITY_CLASS.infinite, '第二类')
  assert.equal(DISCONTINUITY_CLASS.oscillatory, '第二类')
})
