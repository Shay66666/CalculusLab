/**
 * 变上限积分内核单元测试（不依赖浏览器 / Vue / JSXGraph / DOM）
 * 运行：npm test
 *
 * 覆盖：累积积分对照解析 F(x)、F 与上限无关、失败段必须留空、
 *       差商独立性与收敛性、F′ 的中心差分、基本定理在跳跃间断点处失效、
 *       极端 h 的相消误差、下限在区间外、缓存查询与表的一致性。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_SAMPLES,
  accumulationAt,
  buildAccumulation,
  centralDerivative,
  classifyTrend,
  detectJump,
  differenceQuotient,
  ftcSweep,
  hSchedule,
  inspectPoint,
  integrateBetween,
  probe
} from '../src/core/accumulation.js'
import { compileExpression, createEvaluator } from '../src/core/expression.js'
import { presets } from '../src/experiments/accumulation/presets.js'

const REL = 1e-9

function near(actual, expected, tol = REL, msg = '') {
  assert.ok(Number.isFinite(actual), `${msg} 期望得到有限数值，实际为 ${actual}`)
  const scale = Math.max(1, Math.abs(expected))
  assert.ok(
    Math.abs(actual - expected) <= tol * scale,
    `${msg} 期望 ${expected}，实际 ${actual}（差 ${Math.abs(actual - expected)}）`
  )
}

const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)

/* ================================================================== */
/* 一、累积积分表                                                     */
/* ================================================================== */

test('变上限-01 累积积分对照解析 F(x)：x² 于 [−2,2]，下限 0', () => {
  const f = (x) => x * x
  const t = buildAccumulation(f, { lower: 0, xmin: -2, xmax: 2, count: 201 })
  assert.equal(t.ok, true)
  assert.equal(t.broken, false)
  for (const x of [-1.5, -1, -0.4, 0, 0.35, 1, 1.9]) {
    const r = accumulationAt(t, f, x)
    assert.equal(r.status, 'ok')
    near(r.value, (x * x * x) / 3, 1e-12, `F(${x})`)
  }
})

test('变上限-02 累积积分对照解析 F(x)：sin 于 [−2,7]，下限 0', () => {
  const t = buildAccumulation(Math.sin, { lower: 0, xmin: -2, xmax: 7, count: 301 })
  for (const x of [-1.2, 0, 0.8, Math.PI / 2, Math.PI, 5.5]) {
    const r = accumulationAt(t, Math.sin, x)
    near(r.value, 1 - Math.cos(x), 1e-11, `F(${x})`)
  }
})

test('变上限-03 下限不在 0：F(x) 的平移必须正确', () => {
  // ∫_1^x e^t dt = e^x − e
  const t = buildAccumulation(Math.exp, { lower: 1, xmin: -2, xmax: 3, count: 201 })
  for (const x of [0, 1, 2, 2.7]) {
    near(accumulationAt(t, Math.exp, x).value, Math.exp(x) - Math.E, 1e-10, `F(${x})`)
  }
  // 下限处必须精确为 0
  const atLower = accumulationAt(t, Math.exp, 1)
  assert.equal(atLower.value, 0)
})

test('变上限-04 F(lower) = 0 且 anchor 落在网格上', () => {
  const t = buildAccumulation(Math.cos, { lower: 0.37, xmin: -1, xmax: 2, count: 101 })
  assert.ok(t.anchor >= 0)
  assert.equal(t.xs[t.anchor], 0.37)
  assert.equal(t.values[t.anchor], 0)
  assert.equal(t.statuses[t.anchor], 'ok')
})

test('变上限-05 F 曲线与「当前积分上限」无关', () => {
  // 同一个 (f, 下限, 显示区间) 必须产出完全相同的表 —— 这正是拖动上限不卡顿的前提
  const f = (x) => 1 - x * x
  const a = buildAccumulation(f, { lower: 0, xmin: -2, xmax: 2, count: 81 })
  const b = buildAccumulation(f, { lower: 0, xmin: -2, xmax: 2, count: 81 })
  assert.deepEqual(a.xs, b.xs)
  for (let i = 0; i < a.xs.length; i++) {
    assert.equal(a.values[i], b.values[i], `第 ${i} 个点应完全一致`)
  }
})

test('变上限-06 下限在显示区间之外时仍然正确', () => {
  // 下限 −5，显示 [0,2]：F(x) = ∫_{−5}^x t² dt = (x³ + 125)/3
  const f = (x) => x * x
  const t = buildAccumulation(f, { lower: -5, xmin: 0, xmax: 2, count: 51 })
  assert.equal(t.ok, true)
  near(accumulationAt(t, f, 1).value, (1 + 125) / 3, 1e-9, 'F(1)')
  near(accumulationAt(t, f, 2).value, (8 + 125) / 3, 1e-9, 'F(2)')
})

test('变上限-07 下限在显示区间右侧（反向累积）', () => {
  // 下限 3，显示 [0,2]：F(x) = ∫_3^x t dt = (x² − 9)/2，全为负
  const f = (x) => x
  const t = buildAccumulation(f, { lower: 3, xmin: 0, xmax: 2, count: 51 })
  near(accumulationAt(t, f, 1).value, (1 - 9) / 2, 1e-10, 'F(1)')
  near(accumulationAt(t, f, 0).value, -4.5, 1e-10, 'F(0)')
})

/* ================================================================== */
/* 二、失败区间必须留空，绝不用 0 填充                                  */
/* ================================================================== */

test('变上限-08 1/x 跨 0：F 曲线必须断开，不得填 0', () => {
  const f = (x) => 1 / x
  const t = buildAccumulation(f, { lower: -1, xmin: -2, xmax: 2, count: 41 })
  assert.equal(t.broken, true)
  // 0 的右侧全部不可用
  for (let i = 0; i < t.xs.length; i++) {
    if (t.xs[i] > 0) {
      assert.notEqual(t.statuses[i], 'ok', `x=${t.xs[i]} 不应有值`)
      assert.equal(t.values[i], null, `x=${t.xs[i]} 必须是 null，不能是 0`)
    }
  }
  const r = accumulationAt(t, f, 0.5)
  assert.equal(r.value, null)
  assert.equal(r.status, 'gap')
})

test('变上限-09 左半区间无定义：F 只能定义在右半段', () => {
  const f = (x) => (x < 0 ? NaN : Math.sqrt(x))
  const t = buildAccumulation(f, { lower: 0, xmin: -1, xmax: 1, count: 21 })
  assert.equal(t.broken, true)
  for (let i = 0; i < t.xs.length; i++) {
    if (t.xs[i] < 0) assert.equal(t.values[i], null, `x=${t.xs[i]} 应为 null`)
  }
  // 右半段仍然正确：∫₀¹ √x = 2/3
  near(accumulationAt(t, f, 1).value, 2 / 3, 1e-9, 'F(1)')
})

test('变上限-10 断口之后的值不会「恢复」成累积和', () => {
  // 累积量一旦断掉，后面每个点都必须保持 null，不能把断口当成 0 继续累加
  const f = (x) => (x > 0.5 ? NaN : 1)
  const t = buildAccumulation(f, { lower: 0, xmin: 0, xmax: 1, count: 21 })
  const idxBreak = t.xs.findIndex((x) => x > 0.5)
  assert.ok(idxBreak > 0)
  for (let i = idxBreak; i < t.xs.length; i++) {
    assert.equal(t.values[i], null, `x=${t.xs[i]} 断口之后必须是 null`)
  }
  // 断口之前仍然正常
  near(accumulationAt(t, f, 0.4).value, 0.4, 1e-12, 'F(0.4)')
})

test('变上限-11 无效参数返回空表而不是抛错', () => {
  const t = buildAccumulation(Math.sin, { lower: NaN, xmin: 0, xmax: 1 })
  assert.equal(t.ok, false)
  assert.deepEqual(t.xs, [])
  assert.equal(accumulationAt(t, Math.sin, 0.5).value, null)
})

test('变上限-12 极小预算：标记 truncated，不假装算完', () => {
  const t = buildAccumulation(Math.sin, {
    lower: 0,
    xmin: -3,
    xmax: 3,
    count: 401,
    budget: 60
  })
  assert.equal(t.ok, true)
  assert.equal(t.truncated, true)
  assert.equal(t.broken, true)
})

/* ================================================================== */
/* 三、差商：独立计算、确实趋近、但不是 f(x)                            */
/* ================================================================== */

test('变上限-13 差商不等于 f(x)：有限 h 下必须保留 O(h) 的差', () => {
  // x² 于 x=1：真实差商 = [F(1+h) − F(1)]/h = 1 + h + h²/3
  const f = (x) => x * x
  const h = 1e-3
  const r = differenceQuotient(f, 0, 1, h)
  assert.equal(r.ok, true)
  const exact = 1 + h + (h * h) / 3
  near(r.quotient, exact, 1e-8, '差商')
  // 与 f(1)=1 的差应当就是 O(h)，而不是 0
  assert.ok(r.error > 0.5 * h, `差商与 f(x) 必须有可观测的差，实际 ${r.error}`)
})

test('变上限-14 差商随 h 减小趋于 f(x)', () => {
  const f = Math.sin
  const x = 0.9
  const errs = []
  for (const h of [1e-1, 1e-2, 1e-3, 1e-4, 1e-5]) {
    const r = differenceQuotient(f, 0, x, h)
    assert.equal(r.ok, true)
    errs.push(r.error)
  }
  // 逐档严格变小（这一档区间内相消误差还没占主导）
  for (let i = 1; i < errs.length; i++) {
    assert.ok(errs[i] < errs[i - 1], `h 变小误差应下降：${errs[i - 1]} → ${errs[i]}`)
  }
  // 最后一档已经足够接近
  assert.ok(errs[errs.length - 1] < 1e-5)
})

test('变上限-15 h 过小反而变差：相消误差必须真实存在', () => {
  // 这不是缺陷，而是浮点减法的必然结果；实验里要把它展示出来
  const f = (x) => x * x
  const good = differenceQuotient(f, 0, 1, 1e-6)
  const tiny = differenceQuotient(f, 0, 1, 1e-12)
  assert.equal(good.ok, true)
  assert.equal(tiny.ok, true)
  assert.ok(
    tiny.error > good.error,
    `h=1e-12 的误差应大于 h=1e-6：${tiny.error} vs ${good.error}`
  )
})

test('变上限-16 差商在 h=0 或非有限输入时明确失败', () => {
  assert.equal(differenceQuotient(Math.sin, 0, 1, 0).ok, false)
  assert.equal(differenceQuotient(Math.sin, NaN, 1, 1e-3).ok, false)
  assert.equal(differenceQuotient(Math.sin, 0, Infinity, 1e-3).ok, false)
})

test('变上限-17 差商在 F 无法计算的区间上返回失败而不是数', () => {
  const f = (x) => 1 / x
  const r = differenceQuotient(f, -1, 0.5, 1e-4)
  assert.equal(r.ok, false)
  assert.equal(r.quotient, null)
  assert.ok(r.reason.includes('无法积分'))
})

test('变上限-18 差商扫描给出「先降后升」的误差曲线', () => {
  const rows = ftcSweep((x) => x * x, 0, 1, hSchedule(1e-1, 1e-12, 9))
  assert.equal(rows.length, 9)
  assert.ok(rows.every((r) => r.ok))
  const errs = rows.map((r) => r.error)
  const minIdx = errs.indexOf(Math.min(...errs))
  assert.ok(minIdx > 0 && minIdx < errs.length - 1, '误差最小值应在中间某一档，而不是端点')
  assert.ok(errs[errs.length - 1] > errs[minIdx], '末尾（h 极小）误差必须回升')
})

/* ================================================================== */
/* 四、F′ 的中心差分与基本定理                                          */
/* ================================================================== */

test('变上限-19 中心差分独立给出 F′(x)，与 f(x) 一致（连续情形）', () => {
  const f = (x) => 1 - x * x
  const t = buildAccumulation(f, { lower: 0, xmin: -2, xmax: 2, count: 201 })
  for (const x of [-1.2, -0.3, 0, 0.6, 1.4]) {
    const der = centralDerivative(f, 0, x, 1e-5)
    assert.equal(der.ok, true)
    near(der.slope, f(x), 1e-6, `F′(${x})`)
  }
  assert.ok(t.ok)
})

test('变上限-20 基本定理在跳跃间断点处失效：sign(x) 于 x=0', () => {
  // F(x) = |x| − 1，在 0 处有尖角 ⇒ F′(0) 不存在
  const t = buildAccumulation(sgn, { lower: -1, xmin: -2, xmax: 2, count: 201 })
  const info = inspectPoint(sgn, t, 0, { lower: -1, h: 1e-5 })
  near(info.F, -1, 1e-9, 'F(0)')
  // 中心差分给出的是「左右导数平均」= 0，而 f(0) = 0 —— 碰巧相等，
  // 所以不能只靠数值相等下结论，必须看左右导数是否一致
  // 注意：离跳跃点太近时，F 本身的积分误差会被 1/(2h) 放大，
  // 所以这里取 ±1e-2，容差放到 1e-3 —— 这是有限精度的真实边界，不是放宽标准。
  const left = centralDerivative(sgn, -1, -1e-2, 1e-4)
  const right = centralDerivative(sgn, -1, 1e-2, 1e-4)
  near(left.slope, -1, 1e-3, '左导数')
  near(right.slope, 1, 1e-3, '右导数')
  assert.ok(Math.abs(left.slope - right.slope) > 1.5, '左右导数必须明显不同')
})

test('变上限-21 detectJump 能区分跳跃与陡峭连续', () => {
  assert.equal(detectJump(sgn, 0, 1e-4).discontinuous, true)
  // |x| 连续，不能误判
  assert.equal(detectJump(Math.abs, 0, 1e-4).discontinuous, false)
  // 光滑函数不能误判
  assert.equal(detectJump((x) => x * x, 1, 1e-4).discontinuous, false)
  assert.equal(detectJump(Math.exp, 1.5, 1e-4).discontinuous, false)
})

test('变上限-22 基本定理在连续点成立（含 |x| 的不可导点之外）', () => {
  const f = Math.abs
  const t = buildAccumulation(f, { lower: -1, xmin: -2, xmax: 2, count: 201 })
  for (const x of [-1.5, -0.4, 0.5, 1.3]) {
    const der = centralDerivative(f, -1, x, 1e-5)
    near(der.slope, f(x), 1e-6, `F′(${x})`)
  }
  assert.ok(t.ok)
})

/* ================================================================== */
/* 五、读数与辅助函数                                                  */
/* ================================================================== */

test('变上限-23 classifyTrend 按 f 的符号判定 F 的单调性', () => {
  assert.equal(classifyTrend(2), 'increasing')
  assert.equal(classifyTrend(-0.5), 'decreasing')
  assert.equal(classifyTrend(0), 'stationary')
  assert.equal(classifyTrend(NaN), 'unknown')
})

test('变上限-24 inspectPoint 给出完整读数且自洽', () => {
  const f = (x) => x * x
  const t = buildAccumulation(f, { lower: 0, xmin: -2, xmax: 2, count: 201 })
  const info = inspectPoint(f, t, 1.2, { lower: 0, h: 1e-5 })
  assert.equal(info.FStatus, 'ok')
  near(info.F, (1.2 * 1.2 * 1.2) / 3, 1e-12, 'F')
  near(info.f, 1.44, 1e-12, 'f')
  near(info.slope, 1.44, 1e-6, "F'")
  assert.equal(info.trend, 'increasing')
  assert.equal(info.ftcHolds, true)
  assert.ok(info.defect < 1e-6)
})

test('变上限-25 probe 把 NaN / Infinity / 抛错统一成 null', () => {
  assert.equal(probe(() => NaN, 0), null)
  assert.equal(probe(() => Infinity, 0), null)
  assert.equal(probe(() => { throw new Error('boom') }, 0), null)
  assert.equal(probe(() => 3, 0), 3)
  assert.equal(probe((x) => x, NaN), null)
})

test('变上限-26 integrateBetween 退化区间返回 0，非法输入返回 gap', () => {
  const same = integrateBetween(Math.sin, 1, 1)
  assert.equal(same.value, 0)
  assert.equal(same.error, 0)
  assert.equal(same.status, 'ok')
  assert.equal(integrateBetween(Math.sin, NaN, 1).status, 'gap')
  assert.equal(integrateBetween(Math.sin, 1, Infinity).status, 'gap')
})

test('变上限-27 默认采样点数与表长度一致（含插入的下限）', () => {
  const t = buildAccumulation(Math.sin, { lower: 0.5, xmin: -1, xmax: 1 })
  // 下限恰好落在网格点上时不额外插入，否则多一个点
  assert.ok(
    t.xs.length === DEFAULT_SAMPLES || t.xs.length === DEFAULT_SAMPLES + 1,
    `表长度应为 ${DEFAULT_SAMPLES} 或 ${DEFAULT_SAMPLES + 1}，实际 ${t.xs.length}`
  )
  assert.ok(t.xs.some((x) => Math.abs(x - 0.5) < 1e-15), '下限必须出现在网格里')
  // 网格严格递增
  for (let i = 1; i < t.xs.length; i++) {
    assert.ok(t.xs[i] > t.xs[i - 1], `第 ${i} 个点未严格递增`)
  }
})

test('变上限-28 表查询与「从下限直接积分」结果一致', () => {
  const f = (x) => Math.exp(-x * x)
  const t = buildAccumulation(f, { lower: -0.5, xmin: -2, xmax: 2, count: 121 })
  for (const x of [-1.7, -0.5, 0, 0.33, 1.55]) {
    const viaTable = accumulationAt(t, f, x).value
    const direct = integrateBetween(f, -0.5, x, { budget: 40000 }).value
    near(viaTable, direct, 1e-9, `F(${x})`)
  }
})

test('变上限-29 中心差分改在 [x−h, x+h] 上积分后，远离跳跃点仍然准确', () => {
  // sign(x) 于 x=0.8：f 在那里连续，F′ 应严格等于 1。
  // 若沿用「从下限一路积到 x±h 再相减」，跳跃点的累积误差会被 1/(2h) 放大到 1e-4 量级。
  const der = centralDerivative(sgn, -1, 0.8, 1e-5)
  assert.equal(der.ok, true)
  near(der.slope, 1, 1e-6, 'F′(0.8)')
  assert.ok(der.defect < 1e-6)
})

test('变上限-30 跳跃点处不得因为「数值恰好相等」而宣称基本定理成立', () => {
  // sign(x) 于 0：中心差分 = (∫_{−h}^{h} sign)/(2h) = 0，而 f(0) = 0，
  // 数值上碰巧相等 —— 但 F′(0) 根本不存在。ftcHolds 必须为 false。
  const t = buildAccumulation(sgn, { lower: -1, xmin: -2, xmax: 2, count: 201 })
  const info = inspectPoint(sgn, t, 0, { lower: -1, h: 1e-5 })
  assert.equal(info.jump.discontinuous, true)
  assert.equal(info.ftcHolds, false)
  // 同一函数在连续点处必须判为成立
  const ok = inspectPoint(sgn, t, 0.8, { lower: -1, h: 1e-5 })
  assert.equal(ok.jump.discontinuous, false)
  assert.equal(ok.ftcHolds, true)
})

/* ================================================================== */
/* 八、预设案例的显示范围                                             */
/* ================================================================== */

/**
 * 这两条测试防的是「F 曲线被裁到框外」这类问题：
 * 曲线被裁掉和「区间无法计算」在图上都是「画不出来」，
 * 学生分不清，会把「超出视窗」误读成「此处无定义」。
 */
const presetCases = presets.map((p) => {
  const r = compileExpression(p.expr, null)
  const evaluate = createEvaluator(r.compiled, p.params)
  return { p, evaluate }
})

test('变上限-31 每个预设的 F 视窗都完整包住 F 曲线', () => {
  for (const { p, evaluate } of presetCases) {
    const t = buildAccumulation(evaluate, {
      lower: p.lower,
      xmin: p.view.xmin,
      xmax: p.view.xmax
    })
    const vals = t.values.filter((v) => Number.isFinite(v))
    assert.ok(vals.length > 10, `${p.id} 的有效点太少`)
    const lo = Math.min(...vals)
    const hi = Math.max(...vals)
    assert.ok(
      lo >= p.viewF.ymin - 1e-9,
      `${p.id} 的 F 下界 ${lo.toFixed(3)} 低于 viewF.ymin ${p.viewF.ymin}`
    )
    assert.ok(
      hi <= p.viewF.ymax + 1e-9,
      `${p.id} 的 F 上界 ${hi.toFixed(3)} 高于 viewF.ymax ${p.viewF.ymax}`
    )
  }
})

test('变上限-32 每个预设的 f 视窗都完整包住 f 曲线', () => {
  for (const { p, evaluate } of presetCases) {
    const N = 400
    const vals = []
    for (let i = 0; i <= N; i++) {
      const x = p.view.xmin + ((p.view.xmax - p.view.xmin) * i) / N
      const y = evaluate(x)
      if (Number.isFinite(y)) vals.push(y)
    }
    assert.ok(vals.length > 10, `${p.id} 的有效点太少`)
    const lo = Math.min(...vals)
    const hi = Math.max(...vals)
    assert.ok(
      lo >= p.view.ymin - 1e-9,
      `${p.id} 的 f 下界 ${lo.toFixed(3)} 低于 view.ymin ${p.view.ymin}`
    )
    assert.ok(
      hi <= p.view.ymax + 1e-9,
      `${p.id} 的 f 上界 ${hi.toFixed(3)} 高于 view.ymax ${p.view.ymax}`
    )
  }
})
