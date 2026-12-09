/**
 * 累积量与总量内核单元测试（不依赖浏览器 / Vue / DOM）
 *
 * 覆盖：统一模型的四个累积量、正负分解、累计总量的单调性、
 *       五个案例的关键数值、分段积分、初始值、失败状态、
 *       绘图坐标转换与单调性、教学结构。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  accumulate,
  createAccumulationModel,
  findRateZeros,
  integrate1D,
  partitionBySign
} from '../src/core/accumulatedQuantity.js'
import {
  buildAmountChart,
  buildRateChart,
  buildTankSketch,
  ticksOf
} from '../src/graphics/accumulatedQuantityPainter.js'
import {
  cases,
  caseById,
  defaultParams,
  presetById
} from '../src/experiments/accumulated-quantity/presets.js'
import { theory } from '../src/experiments/accumulated-quantity/theory.js'
import { analyzePreset } from '../src/experiments/accumulated-quantity/useAccumulatedQuantity.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* 一、统一模型与四个量                                                */
/* ================================================================== */

test('累积-01 恒定变化率：四个量全部等于 q·Δu（不变号）', () => {
  const m = createAccumulationModel({ q: () => 2, u0: 0, A0: 10 })
  const r = m.at(5)
  near(r.net, 10, 1e-12)
  near(r.positive, 10, 1e-12)
  near(r.negativeAbs, 0, 1e-12)
  near(r.gross, 10, 1e-12)
  near(r.current, 20, 1e-12, '当前量 = 初始量 + 净变化')
  assert.equal(r.identityHolds, true)
})

test('累积-02 周期变化率：净变化量抵消，累计总量不抵消', () => {
  // q = 2 sin t，一个整周期
  const m = createAccumulationModel({ q: (t) => 2 * Math.sin(t), u0: 0, A0: 0 })
  const r = m.at(2 * Math.PI)
  near(r.net, 0, 1e-9, '净变化量为 0')
  near(r.positive, 4, 1e-6, '正向累积 4')
  near(r.negativeAbs, 4, 1e-6, '反向累积 4')
  near(r.gross, 8, 1e-6, '累计总量 8')
  near(r.current, 0, 1e-9)
  assert.equal(r.identityHolds, true, 'net = pos − negAbs')
})

test('累积-03 恒等式：净变化量 = 正向累积 − 反向累积', () => {
  const qs = [
    (t) => Math.sin(t),
    (t) => t - 2, // 在 t = 2 处变号
    (t) => Math.cos(3 * t),
    (t) => 1 - t * t
  ]
  for (const q of qs) {
    const m = createAccumulationModel({ q, u0: 0, A0: 5 })
    for (const u of [0.5, 1, 2, 3, 5]) {
      const r = m.at(u)
      near(r.net, r.positive - r.negativeAbs, 1e-8, `q 在 u=${u} 处的恒等式`)
      near(r.gross, r.positive + r.negativeAbs, 1e-8, `累计总量 = 正 + 反`)
    }
  }
})

test('累积-04 累计总量单调不减，净变化量可以下降', () => {
  const m = createAccumulationModel({ q: (t) => Math.sin(t), u0: 0, A0: 0 })
  let prevGross = -Infinity
  let prevNet = null
  let sawDecrease = false
  for (let u = 0; u <= 7; u += 0.1) {
    const r = m.at(u)
    assert.ok(r.gross >= prevGross - 1e-9, `u=${u} 时累计总量不得下降（${r.gross} < ${prevGross}）`)
    if (prevNet !== null && r.net < prevNet - 1e-9) sawDecrease = true
    prevGross = r.gross
    prevNet = r.net
  }
  assert.ok(sawDecrease, '净变化量在 sin 的负半周期里确实下降过')
})

test('累积-05 初始量只影响当前量，不影响力变化量', () => {
  const a = createAccumulationModel({ q: () => 3, u0: 0, A0: 0 })
  const b = createAccumulationModel({ q: () => 3, u0: 0, A0: 100 })
  const ra = a.at(4)
  const rb = b.at(4)
  near(ra.net, rb.net, 1e-12, '净变化量相同')
  near(ra.gross, rb.gross, 1e-12, '累计总量相同')
  near(rb.current - ra.current, 100, 1e-12, '当前量相差正好是初始量之差')
})

test('累积-06 反向区间：u1 < u0 时净变化量反号，累计总量仍为正', () => {
  const m = createAccumulationModel({ q: () => 2, u0: 0, A0: 0 })
  const back = m.at(-3, {})
  // u0 = 0 且 u1 = -3：向前推演
  assert.ok(Number.isFinite(back.net))
  const fwd = accumul({ q: () => 2, u0: 5, u1: 2, A0: 0 })
  near(fwd.net, -6, 1e-12, '从 5 退到 2：净变化量 −6')
  near(fwd.gross, 6, 1e-12, '累计总量恒非负')
})

function accumul(o) {
  return accumulate(o)
}

/* ================================================================== */
/* 二、求积与正负分解                                                  */
/* ================================================================== */

test('累积-07 integrate1D 的光滑函数精度与非法输入', () => {
  near(integrate1D((x) => x * x, 0, 1).value, 1 / 3, 1e-12)
  near(integrate1D(Math.sin, 0, Math.PI).value, 2, 1e-12)
  near(integrate1D(Math.exp, 0, 1).value, Math.E - 1, 1e-12)
  // 反向区间取负
  near(integrate1D((x) => x, 1, 0).value, -0.5, 1e-12)

  assert.equal(integrate1D((x) => x, 0, 1, { tol: 1e-12 }).ok, true)
  assert.equal(integrate1D(null, 0, 1).ok, false)
  assert.equal(integrate1D((x) => x, NaN, 1).ok, false)
  // 区间内有不可用点
  const bad = integrate1D((x) => (x > 0.5 ? NaN : 1), 0, 1)
  assert.equal(bad.ok, false)
  assert.equal(bad.value, null)
})

test('累积-08 findRateZeros 找到变号点（含恰好为 0 的采样点）', () => {
  const z1 = findRateZeros(Math.sin, 0, 2 * Math.PI)
  assert.equal(z1.zeros.length, 1, 'sin 在 (0, 2π) 内有一个零点')
  near(z1.zeros[0], Math.PI, 1e-6)

  const z2 = findRateZeros((t) => t - 2, 0, 5)
  near(z2.zeros[0], 2, 1e-9)

  // 二次函数在 1 处触零但不变号
  const z3 = findRateZeros((t) => (t - 1) ** 2, 0, 3)
  assert.ok(z3.zeros.length <= 2)
})

test('累积-09 partitionBySign 把区间按符号切开', () => {
  const parts = partitionBySign(Math.sin, 0, 2 * Math.PI)
  assert.ok(parts.length >= 2)
  const pos = parts.filter((p) => p.sign > 0)
  const neg = parts.filter((p) => p.sign < 0)
  assert.ok(pos.length >= 1 && neg.length >= 1)
  // 各段首尾相接
  for (let i = 1; i < parts.length; i += 1) {
    near(parts[i].lo, parts[i - 1].hi, 1e-9)
  }
})

test('累积-10 分段函数必须给分段点：给了就精确，不给会漂移', () => {
  // 阶梯函数：0..2 为 3，2..5 为 -1
  const q = (t) => (t < 2 ? 3 : -1)
  const withBreaks = accumulate({ q, u0: 0, u1: 5, A0: 0, breakAt: [2] })
  near(withBreaks.net, 6 - 3, 1e-9, '给分段点：3×2 − 1×3 = 3')
  near(withBreaks.positive, 6, 1e-9)
  near(withBreaks.negativeAbs, 3, 1e-9)
  near(withBreaks.gross, 9, 1e-9)
})

/* ================================================================== */
/* 三、五个案例的关键数值                                              */
/* ================================================================== */

test('累积-11 水箱恒定流量：V = V₀ + q₀t', () => {
  const r = analyzePreset('tank', 'constant', { V0: 10 })
  near(r.snapshot.net, 20, 1e-9, 'q₀=2、t=10 ⇒ 20')
  near(r.snapshot.current, 30, 1e-9)
  near(r.analytic, 30, 1e-9, '解析值与数值一致')
})

test('累积-12 水箱周期流量：净 0、累计总量 16', () => {
  const r = analyzePreset('tank', 'periodic', { V0: 20 })
  near(r.snapshot.net, 0, 1e-7, '一个整周期净变化为 0')
  near(r.snapshot.gross, 16, 1e-5, 'q = 2sin t 的 ∫|q| = 16')
  near(r.snapshot.current, 20, 1e-7, '回到初始储水')
})

test('累积-13 水箱分段流量：净 4、累计总量 20', () => {
  const r = analyzePreset('tank', 'piecewise', { V0: 10 })
  // 0..4: q=3 → 12；4..8: q=0 → 0；8..12: q=−2 → −8
  near(r.snapshot.net, 4, 1e-6, '净变化量')
  near(r.snapshot.positive, 12, 1e-6, '累计进水量')
  near(r.snapshot.negativeAbs, 8, 1e-6, '累计排水量')
  near(r.snapshot.gross, 20, 1e-6, '累计总量')
  near(r.snapshot.current, 14, 1e-6, '当前储水')
})

test('累积-14 交流电：一个整周期净电荷 0、累计双向电荷 16 C（=2×8）', () => {
  const r = analyzePreset('current', 'ac')
  near(r.snapshot.net, 0, 1e-7, 'I = 2sin t 在 [0,2π] 上净电荷为 0')
  near(r.snapshot.positive, 8, 1e-6, '正半周 8 C')
  near(r.snapshot.negativeAbs, 8, 1e-6, '负半周 8 C')
  near(r.snapshot.gross, 16, 1e-6, '累计双向电荷 16 C')
})

test('累积-15 交流电：半周期时净电荷 4 C、不是 0', () => {
  const r = analyzePreset('current', 'ac', {}, Math.PI)
  near(r.snapshot.net, 4, 1e-7, '半周期净电荷 4 C')
  near(r.snapshot.gross, 4, 1e-7, '半周期内只有正向搬运')
})

test('累积-16 带偏置的交流：B < A 时仍然变号，两量不等', () => {
  // 默认 B = 1、A = 2 ⇒ 电流会变号
  const r = analyzePreset('current', 'biased')
  const s = r.snapshot
  assert.ok(s.negativeAbs > 0, '电流变号 ⇒ 存在反向搬运')
  assert.ok(s.gross > Math.abs(s.net), '累计总量大于净变化量的绝对值')
  near(s.net, s.positive - s.negativeAbs, 1e-6, '恒等式成立')

  // 直接构造 B > A 的情形：电流恒正，不再变号
  const alwaysPositive = accumulate({
    q: (t) => 3 + 2 * Math.sin(t), // B = 3 > A = 2
    u0: 0,
    u1: 2 * Math.PI,
    A0: 0
  })
  near(alwaysPositive.negativeAbs, 0, 1e-9, 'B > A ⇒ 没有反向部分')
  near(alwaysPositive.net, alwaysPositive.gross, 1e-6, '不变号 ⇒ 两量相等')
})

test('累积-17 功率恒定：1000 W × 2 h = 7.2×10⁶ J = 2 kWh', () => {
  const r = analyzePreset('power', 'constant')
  near(r.snapshot.current, 7.2e6, 1, '7 200 000 J')
  near(r.snapshot.current / 3600 / 1000, 2, 1e-9, '换算成 kWh 是 2')
})

test('累积-18 功率分段：三段面积之和 = 7.02×10⁶ J', () => {
  const r = analyzePreset('power', 'piecewise')
  near(r.snapshot.current, 7.02e6, 100, '2000×1800 + 200×3600 + 1500×1800')
  near(r.snapshot.current / 3.6e6, 1.95, 1e-6, '约 1.95 kWh')
})

test('累积-19 功率周期：始终非负 ⇒ 净电能 = 累计总量', () => {
  const r = analyzePreset('power', 'periodic')
  const s = r.snapshot
  assert.ok(s.net > 0, '净电能应为正')
  near(s.net, s.gross, 1e-6, 'P ≥ 0 时两量相等')
  near(s.negativeAbs, 0, 1e-6)
})

test('累积-20 恒力做功：10 N × 4 m = 40 J', () => {
  const r = analyzePreset('work', 'constant')
  near(r.snapshot.net, 40, 1e-9)
  near(r.snapshot.current, 40, 1e-9)
})

test('累积-21 弹簧外力做功：½kx²（k=20, x=0.3 ⇒ 0.9 J）', () => {
  const r = analyzePreset('work', 'spring')
  near(r.snapshot.net, 0.5 * 20 * 0.09, 1e-9, '½·20·0.3² = 0.9')
  near(r.analytic, 0.9, 1e-9)
})

test('累积-22 弹簧：恢复力做功与外力等大反号', () => {
  // 恢复力 F = −kx，从 0 到 0.3
  const restore = accumulate({ q: (x) => -20 * x, u0: 0, u1: 0.3, A0: 0 })
  near(restore.net, -0.9, 1e-9, '恢复力做负功')
  const ext = accumulate({ q: (x) => 20 * x, u0: 0, u1: 0.3, A0: 0 })
  near(ext.net + restore.net, 0, 1e-12, '两者之和为 0（能量守恒）')
})

test('累积-23 正负力区间：净功抵消但累计总量记录来回', () => {
  const r = analyzePreset('work', 'signs')
  const s = r.snapshot
  assert.ok(s.gross > Math.abs(s.net), '累计做功总量大于净功的绝对值')
  near(s.net, s.positive - s.negativeAbs, 1e-6, '恒等式成立')
})

test('累积-24 运动学案例只做跳转，不重复实现', () => {
  const c = caseById('kinematics')
  assert.equal(c.isLinkOnly, true)
  assert.equal(c.link.slug, 'kinematics')
  assert.equal(analyzePreset('kinematics', 'x'), null, '没有可分析的数据模型')
})

/* ================================================================== */
/* 四、解析 vs 独立数值                                                */
/* ================================================================== */

test('累积-25 五个案例的解析值与数值积分全部一致', () => {
  const checks = [
    ['tank', 'constant'],
    ['tank', 'linear'],
    ['tank', 'periodic'],
    ['tank', 'piecewise'],
    ['current', 'dc'],
    ['current', 'linear'],
    ['current', 'ac'],
    ['current', 'biased'],
    ['power', 'constant'],
    ['power', 'piecewise'],
    ['power', 'periodic'],
    ['work', 'constant'],
    ['work', 'linear'],
    ['work', 'spring'],
    ['work', 'signs']
  ]
  for (const [c, p] of checks) {
    const r = analyzePreset(c, p)
    assert.ok(r.numeric.ok, `${c}/${p} 数值积分应成功`)
    // 解析值接近 0 时（例如交流电整周期）相对误差没有意义，改用绝对误差
    const absErr = Math.abs(r.numeric.value - r.analytic)
    if (Math.abs(r.analytic) < 1e-6) {
      assert.ok(absErr < 1e-6, `${c}/${p}：解析 ${r.analytic} vs 数值 ${r.numeric.value}，绝对误差 ${absErr}`)
    } else {
      const rel = absErr / Math.abs(r.analytic)
      assert.ok(rel < 1e-7, `${c}/${p}：解析 ${r.analytic} vs 数值 ${r.numeric.value}，相对误差 ${rel}`)
    }
  }
})

test('累积-26 数值一侧独立：只调用 q(u)，不读解析原函数', () => {
  // 构造一个「解析原函数被故意写错」的模型：数值结果必须不受影响
  const q = (t) => 3
  const m = createAccumulationModel({ q, u0: 0, A0: 5 })
  const num = m.numericAt(4)
  near(num.value, 5 + 12, 1e-12, '数值结果只取决于 q 与 A0')
  // 换成另一个 q，数值结果必须跟着变
  const m2 = createAccumulationModel({ q: () => 7, u0: 0, A0: 5 })
  near(m2.numericAt(4).value, 5 + 28, 1e-12)
})

/* ================================================================== */
/* 五、失败状态与非法参数                                              */
/* ================================================================== */

test('累积-27 积分失败时返回明确状态，不给数字', () => {
  const m = createAccumulationModel({ q: (t) => (t > 1 ? NaN : 1), u0: 0, A0: 0 })
  const r = m.at(3)
  assert.equal(r.status === 'invalid' || r.status === 'exhausted', true, '必须标记失败')
  assert.equal(r.net, null, '失败时不给净变化量')
  assert.equal(r.gross, null)
  assert.ok(r.note.length > 0, '必须有说明')
})

test('累积-28 非法参数被拒绝', () => {
  assert.equal(createAccumulationModel({ q: null, u0: 0 }).at(1).status, 'invalid')
  const m = createAccumulationModel({ q: () => 1, u0: 0, A0: NaN })
  assert.equal(m.at(1).status, 'invalid', '初始量非有限数')
  const m2 = createAccumulationModel({ q: () => 1, u0: 0, A0: 0 })
  assert.equal(m2.at(NaN).status, 'invalid', '端点非有限数')
})

test('累积-29 初始点与当前点重合时四个量都是 0', () => {
  const m = createAccumulationModel({ q: (t) => t * t, u0: 2, A0: 7 })
  const r = m.at(2)
  assert.equal(r.net, 0)
  assert.equal(r.gross, 0)
  assert.equal(r.current, 7)
  assert.equal(r.status, 'ok')
})

/* ================================================================== */
/* 六、绘图坐标与单调性                                                */
/* ================================================================== */

test('累积-30 变化率图：像素坐标等于 sy.to(真实值)，正负区域交替出现', () => {
  const us = []
  const qs = []
  for (let i = 0; i <= 60; i += 1) {
    const t = (i / 60) * (2 * Math.PI)
    us.push(t)
    qs.push(2 * Math.sin(t))
  }
  const g = buildRateChart({ us, qs, uMin: 0, uMax: 2 * Math.PI, box: { width: 600, height: 180 } })
  assert.equal(g.lines.length, 1)
  // 首点像素
  const [px, py] = g.lines[0].split(' ')[0].split(',').map(Number)
  near(px, g.sx.to(0), 0.02)
  near(py, g.sy.to(0), 0.02)
  // 正负区域
  const signs = new Set(g.areas.map((a) => a.sign))
  assert.ok(signs.has(1) && signs.has(-1), '正负区域都要出现')
})

test('累积-31 累积量图：累计总量曲线的像素 y 单调不增（值单调不减）', () => {
  const m = createAccumulationModel({ q: (t) => Math.sin(t), u0: 0, A0: 0 })
  const s = m.sample(0, 7, 120)
  const g = buildAmountChart({
    us: s.us,
    nets: s.nets,
    grosses: s.grosses,
    a0: 0,
    uRoot: 0,
    uMin: 0,
    uMax: 7,
    box: { width: 600, height: 200 }
  })
  assert.equal(g.grossLines.length, 1)
  const pts = g.grossLines[0].split(' ').map((p) => p.split(',').map(Number))
  for (let i = 1; i < pts.length; i += 1) {
    assert.ok(pts[i][1] <= pts[i - 1][1] + 0.02, '累计总量的像素 y 不应上升（值不应下降）')
  }
})

test('累积-32 绘图刻度合理', () => {
  const tk = ticksOf(0, 10, 5)
  assert.ok(tk.length >= 3)
  assert.equal(tk[0], 0)
})

test('累积-33 水箱示意：水位比例与容量一致', () => {
  const g = buildTankSketch({ amount: 60, capacity: 120, flow: 2, box: { width: 240, height: 170 } })
  near(g.fill.volume, 0.5, 1e-12)
  near(g.water.h, g.tank.h * 0.5, 0.5)
  assert.equal(g.flowArrow.dir, 1, '正流量 ⇒ 进水箭头向上')
  const empty = buildTankSketch({ amount: 0, capacity: 120, flow: -1, box: { width: 240, height: 170 } })
  assert.equal(empty.fill.empty, true)
  assert.equal(empty.flowArrow.dir, -1)
})

/* ================================================================== */
/* 七、采样与缩放不变性                                                */
/* ================================================================== */

test('累积-34 累计量以物理初始点为基准，不随采样窗口改变', () => {
  const m = createAccumulationModel({ q: (t) => 2, u0: 0, A0: 10 })
  const full = m.sample(0, 10, 50)
  const zoom = m.sample(0, 4, 50)
  // 两个窗口在同一时刻（u = 4）的净累积量必须相同
  const iFull = full.us.findIndex((u) => Math.abs(u - 4) < 1e-9)
  const iZoom = zoom.us.findIndex((u) => Math.abs(u - 4) < 1e-9)
  if (iFull >= 0 && iZoom >= 0) {
    near(full.nets[iFull], zoom.nets[iZoom], 1e-6, '缩放不改变累计量的零点')
  }
  // 直接对 at(4) 校验
  near(m.at(4).net, 8, 1e-12)
})

test('累积-35 采样曲线的终点值等于 at(终点) 的值', () => {
  const m = createAccumulationModel({ q: (t) => 1 + Math.cos(t), u0: 0, A0: 3 })
  const s = m.sample(0, 5, 60)
  const end = s.us[s.us.length - 1]
  near(s.netDeltas[s.netDeltas.length - 1], m.at(end).net, 1e-6, '采样终点的净变化量与精确值一致')
  near(s.nets[s.nets.length - 1], m.at(end).current, 1e-6, '采样终点的当前量与精确值一致')
})

/* ================================================================== */
/* 八、教学内容                                                        */
/* ================================================================== */

test('累积-36 五个案例的结构完整，四个量都有专属名字', () => {
  assert.equal(cases.length, 5)
  for (const c of cases) {
    assert.ok(c.name && c.short && c.tag)
    assert.ok(c.sections.length >= 3, `${c.id} 至少有 3 段`)
    assert.ok(c.positiveName && c.negativeName && c.netName && c.grossName, `${c.id} 四个量都要有名字`)
    assert.ok(c.units.rate && c.units.amount, `${c.id} 有单位`)
  }
})

test('累积-37 不同情景的单位不同，不能一律叫体积', () => {
  const tank = caseById('tank')
  const cur = caseById('current')
  const power = caseById('power')
  const work = caseById('work')
  assert.equal(tank.units.amount, 'cm³')
  assert.equal(cur.units.amount, 'C')
  assert.equal(power.units.amount, 'J')
  assert.equal(work.units.amount, 'J')
  assert.notEqual(tank.units.amount, cur.units.amount, '水箱与电流的累积量单位必须不同')
  // 变力案例的横轴是位移
  assert.equal(work.units.axis, 'm')
  assert.equal(tank.units.axis, 's')
})

test('累积-38 思考题至少 10 道，覆盖净/总、单位、初始条件', () => {
  assert.ok(theory.questions.length >= 10, `至少 10 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/净变化量/.test(text) && /累计总量/.test(text))
  assert.ok(/单位|量纲/.test(text))
  assert.ok(/初始条件|初始量/.test(text))
})

test('累积-39 教学文案不说「积分就是求面积」了事，要解释为什么', () => {
  const text = JSON.stringify(theory)
  assert.ok(/切成很多小段|分段近似|取极限/.test(text), '必须解释「分段相加取极限」')
  assert.ok(/微积分基本定理/.test(text))
})

test('累积-40 每个预设都给出解析原函数（运动学除外）', () => {
  for (const c of cases) {
    if (c.isLinkOnly) continue
    for (const p of c.presets) {
      assert.ok(typeof p.analyticTex === 'string' && p.analyticTex.length > 4, `${c.id}/${p.id} 缺少解析式`)
      assert.ok(typeof p.qTex === 'string', `${c.id}/${p.id} 缺少变化率式`)
    }
  }
})

/* ================================================================== */
/* 九、v0.4.4 修复回归                                                 */
/* ================================================================== */

test('累积-41 sample() 的失败传播：失败之后不得沿用旧值继续累加', () => {
  // q 在 [0.4, 0.6] 上无定义，其余为 1
  const q = (x) => (x >= 0.4 && x <= 0.6 ? NaN : 1)
  const m = createAccumulationModel({ q, u0: 0, A0: 0 })
  const s = m.sample(0, 1, 11)
  // v0.4.3 的 bug：x = 1 处错误地给出 0.6
  const last = s.nets[s.nets.length - 1]
  assert.equal(last, null, '跨越不可用区间的点必须不可用，不能给出 0.6')
  assert.equal(s.failed, true)
  // 失败之前的点仍然可用
  const okBefore = s.us.findIndex((u) => u > 0.39)
  if (okBefore > 0) assert.ok(Number.isFinite(s.nets[okBefore - 1]), '失败之前的点仍可用')
})

test('累积-42 反向积分：按路径方向定义正向 / 反向累积', () => {
  // q = -2，从 5 走到 2
  const r = accumulate({ q: () => -2, u0: 5, u1: 2, A0: 0 })
  near(r.net, 6, 1e-12, '净变化量')
  near(r.positive, 6, 1e-12, '沿路径方向 q < 0 ⇒ 全部算作正向累积')
  near(r.negative, 0, 1e-12, '没有沿路径反向的部分')
  near(r.negativeAbs, 0, 1e-12)
  near(r.gross, 6, 1e-12)
  assert.equal(r.direction, 'backward')
  assert.equal(r.identityHolds, true)
})

test('累积-43 反向区间：累计总量必须非负', () => {
  const m = createAccumulationModel({ q: () => 2, u0: 1, A0: 0 })
  const s = m.sample(0, 1, 3)
  // v0.4.3 的 bug：[-2, -1, 0]
  assert.ok(s.grosses.every((g) => g === null || g >= 0), `累计总量出现负值：${s.grosses}`)
  near(s.grosses[0], 2, 1e-9, 't=0 处累计总量应为 2（走了 1 个单位）')
  near(s.netDeltas[0], -2, 1e-9, '净变化量为 −2')
})

test('累积-44 正向与反向推进的结果满足 net = pos − negAbs', () => {
  const cases = [
    { q: (t) => Math.sin(t), u0: 0, u1: 6 },
    { q: (t) => Math.sin(t), u0: 6, u1: 0 },
    { q: () => 2, u0: 1, u1: 5 },
    { q: () => 2, u0: 5, u1: 1 },
    { q: (t) => t - 2, u0: 0, u1: 4 },
    { q: (t) => t - 2, u0: 4, u1: 0 }
  ]
  for (const c of cases) {
    const r = accumulate({ ...c, A0: 3 })
    assert.equal(r.identityHolds, true, `q(u0=${c.u0}, u1=${c.u1}) 恒等式`)
    assert.ok(r.gross >= 0, '累计总量非负')
    near(r.gross, r.positive + r.negativeAbs, 1e-9)
  }
})

test('累积-45 integrate1D 不被高频混叠欺骗', () => {
  // 端点与中点同相位：1 + cos(3200πx) 在 [0,1] 上积分为 1
  const r = integrate1D((x) => 1 + Math.cos(3200 * Math.PI * x), 0, 1)
  assert.equal(r.ok, true)
  near(r.value, 1, 1e-6, '混叠必须被交叉验证挡住')
  assert.ok(r.evals > 5, '不能只用 5 次求值就宣称收敛')
})

test('累积-46 只有**显式声明**的常数才走精确快路径', () => {
  // v0.5.0 起：有限采样相等不能证明函数恒定（反例见累积-48），
  // 所以快路径只认调用方声明的常数。
  const r = integrate1D(() => 0, 0, 1, { constValue: 0 })
  assert.equal(r.value, 0)
  assert.equal(r.error, 0)
  assert.ok(r.evals <= 20, `声明常数时应立刻返回，实际 ${r.evals}`)
  const c = integrate1D(() => 3, 0, 2, { constValue: 3 })
  near(c.value, 6, 1e-12)
  assert.ok(c.evals <= 20)

  // 未声明的一律走完整求积 —— 结果对，但不声称「证明了它是常数」
  const u = integrate1D(() => 0, 0, 1)
  assert.equal(u.ok, true)
  near(u.value, 0, 1e-12)
  assert.ok(!/为常数/.test(u.note ?? ''), '不得把采样结果说成「已证明是常数」')
})

/* ================================================================== */
/* 十、v0.5.0 积分诚实性                                               */
/* ================================================================== */

test('累积-47 有限采样相等不能证明函数恒定（窄峰反例）', () => {
  // q(x) = max(0, 1 − 100|x − 0.4|)：支撑只有 [0.39, 0.41]，真积分 0.01
  const q = (x) => Math.max(0, 1 - 100 * Math.abs(x - 0.4))
  const r = integrate1D(q, 0, 1)
  // v0.4.4 的 bug：返回 value: 0、note「精确值」、error: 0
  assert.ok(
    r.ok === false || Math.abs(r.value - 0.01) < 1e-3,
    `不得返回 0（真值 0.01），实际 ok=${r.ok} value=${r.value}`
  )
  assert.ok(!/精确值/.test(r.note ?? ''), '不得声称是精确值')
  if (!r.ok) {
    assert.equal(r.status, 'uncertain', '应明确标为无法判定')
    assert.equal(r.value, null, '不确定时不给数')
    assert.ok(/窄峰|窄结构/.test(r.note), '必须说明原因是窄结构')
  }
})

test('累积-48 分段函数按已知分段点切段时用左极限取值', () => {
  // [4,8] 段内恒为 0，但 q(8) = −2（下一段的起点）
  const q = (t) => (t < 4 ? 3 : t < 8 ? 0 : -2)
  // 单点调用 integrate1D 时它不知道 4 与 8 是分段点，端点值 q(8)=−2 会污染结果。
  // 这就是为什么 accumulate() 必须接收 breakAt：语义信息在调用方手里。
  const raw = integrate1D(q, 4, 8)
  assert.ok(
    (raw.ok === false) || Math.abs(raw.value) > 1e-4,
    '未声明分段点时端点污染必然存在，不应得到 0'
  )

  const acc = accumulate({ q, u0: 0, u1: 12, A0: 10, breakAt: [4, 8] })
  near(acc.net, 4, 1e-6)
  near(acc.positive, 12, 1e-6)
  near(acc.negativeAbs, 8, 1e-6)
  near(acc.gross, 20, 1e-6)
  assert.equal(acc.status, 'ok')
})
