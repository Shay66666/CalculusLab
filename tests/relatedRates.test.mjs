/**
 * 相关变化率内核单元测试（不依赖浏览器 / Vue / DOM）
 * 运行：node --test tests/relatedRates.test.mjs
 *
 * 覆盖：四个案例的解析变化率、奇点与边界、解析 vs 独立数值差分、
 *       时间行进与倍速无关、绘图坐标转换、CSV 记录与参数快照、教学内容。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createConicalTank,
  createCylinderTank,
  createDilution,
  createModel,
  createShadow,
  numericRate,
  rateRows
} from '../src/core/relatedRates.js'
import {
  buildConeSketch,
  buildCurveGeometry,
  buildCylinderSketch,
  buildDilutionSketch,
  buildShadowSketch,
  niceStep,
  ticksOf
} from '../src/graphics/relatedRatesPainter.js'
import { buildRecordsCsv } from '../src/experiments/related-rates/csv.js'
import { cases, caseById, defaultParams } from '../src/experiments/related-rates/presets.js'
import { theory } from '../src/experiments/related-rates/theory.js'

const near = (actual, expected, tol, msg = '') => {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${msg} 期望 ${expected}±${tol}，实际 ${actual}`
  )
}

/* ================================================================== */
/* 一、圆柱水箱                                                        */
/* ================================================================== */

test('变化率-01 圆柱 R=2、Q=4π 时 dh/dt = 1', () => {
  const m = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 4 * Math.PI })
  near(m.dhdt, 1, 1e-12, 'dh/dt = Q/(πR²) = 4π/(4π)')
  near(m.stateAt(2).h, 2, 1e-12, 't = 2 时水位 2 cm')
  near(m.stateAt(2).dhdt, 1, 1e-12)
  assert.equal(m.stateAt(2).status, 'ok')
})

test('变化率-02 圆柱：dh/dt 与水位无关（等截面）', () => {
  const m = createCylinderTank({ R: 1.5, H: 20, h0: 2, Q: 3 })
  const a = m.stateAt(0.5).dhdt
  const b = m.stateAt(5).dhdt
  const c = m.stateAt(9).dhdt
  near(a, b, 1e-12, '不同时刻的 dh/dt 必须相同')
  near(b, c, 1e-12)
  near(a, 3 / (Math.PI * 2.25), 1e-12)
})

test('变化率-03 圆柱：半径翻倍 → dh/dt 变四分之一', () => {
  const small = createCylinderTank({ R: 2, H: 20, h0: 0, Q: 10 })
  const big = createCylinderTank({ R: 4, H: 20, h0: 0, Q: 10 })
  near(small.dhdt / big.dhdt, 4, 1e-9, '底面积按 R² 增长')
})

test('变化率-04 圆柱：注满后停在边界并明确标注', () => {
  const m = createCylinderTank({ R: 1, H: 5, h0: 0, Q: Math.PI })
  near(m.fillTime, 5, 1e-12, '容量 πH，流量 π，故 5 s 注满')
  const before = m.stateAt(4.9)
  assert.equal(before.status, 'ok')
  near(before.h, 4.9, 1e-9)

  const after = m.stateAt(8)
  assert.equal(after.status, 'capped', '注满之后必须标记 capped')
  near(after.h, 5, 1e-12, '水位钉在 H')
  assert.equal(after.dhdt, 0, '注满后不再上升（这是边界处理，不是公式结论）')
  assert.ok(/注满/.test(after.note), '必须说明原因')
})

test('变化率-05 圆柱：负流量抽水，水位下降且 dh/dt 为负', () => {
  const m = createCylinderTank({ R: 2, H: 10, h0: 8, Q: -4 * Math.PI })
  const st = m.stateAt(1)
  near(st.h, 7, 1e-9)
  assert.ok(st.dhdt < 0, '抽水时应为负')
  near(st.dhdt, -1, 1e-12)
  const empty = m.stateAt(20)
  assert.equal(empty.status, 'capped', '抽空之后到边界')
  near(empty.h, 0, 1e-12)
})

test('变化率-06 圆柱：非法参数被拒绝', () => {
  for (const bad of [
    { R: 0, H: 10, h0: 0, Q: 1 },
    { R: -1, H: 10, h0: 0, Q: 1 },
    { R: 2, H: 0, h0: 0, Q: 1 },
    { R: 2, H: 10, h0: 12, Q: 1 },
    { R: 2, H: 10, h0: -1, Q: 1 },
    { R: 2, H: 10, h0: 0, Q: NaN }
  ]) {
    const m = createCylinderTank(bad)
    assert.equal(m.ok, false, `参数 ${JSON.stringify(bad)} 应被拒绝`)
    assert.equal(m.stateAt(1).status, 'undefined')
  }
})

test('变化率-07 圆柱：t < 0 时超出适用范围', () => {
  const m = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 1 })
  const st = m.stateAt(-1)
  assert.equal(st.status, 'out-of-range')
  assert.equal(st.h, null)
})

/* ================================================================== */
/* 二、圆锥水箱                                                        */
/* ================================================================== */

test('变化率-08 圆锥 R=2、H=4、h=2、Q=π 时 dh/dt = 1', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: Math.PI })
  // 让水位恰好到 2：V = πR²h³/(3H²) = π·4·8/(3·16) = 2π/3
  const V = (Math.PI * 4 * 8) / (3 * 16)
  const t = V / Math.PI // Q = π
  const st = m.stateAt(t)
  near(st.h, 2, 1e-9, '水位应为 2')
  near(st.dhdt, 1, 1e-9, 'dh/dt = QH²/(πR²h²) = π·16/(π·4·4) = 1')
})

test('变化率-09 圆锥：体积与 h 是三次关系', () => {
  const m = createConicalTank({ R: 3, H: 6, h0: 0, Q: 1 })
  for (const h of [0.5, 1, 2, 4, 6]) {
    near(m.volumeOf(h), (Math.PI * 9 * h ** 3) / (3 * 36), 1e-12, `V(${h})`)
  }
  near(m.capacity, m.volumeOf(6), 1e-12)
})

test('变化率-10 圆锥：水位越高，上升越慢（固定流量下 dh/dt 单调下降）', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const rates = []
  for (const hTarget of [0.5, 1, 2, 3, 3.9]) {
    const V = m.volumeOf(hTarget)
    const st = m.stateAt(V / 1)
    rates.push(st.dhdt)
  }
  for (let i = 1; i < rates.length; i += 1) {
    assert.ok(rates[i] < rates[i - 1], `h 增大时 dh/dt 必须减小（第 ${i} 个：${rates[i]} vs ${rates[i - 1]}）`)
  }
  // 严格按 1/h² 下降
  const r1 = rates[1] // h = 1
  const r2 = rates[2] // h = 2
  near(r1 / r2, 4, 1e-9, 'h 翻倍 ⇒ dh/dt 变四分之一')
})

test('变化率-11 圆锥：空箱 h=0 处变化率无界，不得显示为 0', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const st = m.stateAt(0)
  assert.equal(st.status, 'singular', '空箱必须标记 singular')
  assert.equal(st.h, 0)
  assert.equal(st.dhdt, Infinity, '解析值是无界（+∞），既不是 0 也不是有限数')
  assert.ok(/无界/.test(st.note), '必须说明「无界」')
  assert.ok(!/等于 0/.test(st.note), '不得暗示它是 0')
})

test('变化率-12 圆锥：注入后水位严格上升（t^⅓ 形状），不因奇点而卡在 0', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const h1 = m.stateAt(0.01).h
  const h2 = m.stateAt(0.1).h
  const h3 = m.stateAt(1).h
  assert.ok(h1 > 0, 't = 0.01 时已经有水位')
  assert.ok(h2 > h1 && h3 > h2, '水位单调上升')
  // h ∝ t^(1/3)：t 变 10 倍，h 变为 10^(1/3) ≈ 2.154 倍
  near(h2 / h1, Math.cbrt(10), 1e-6, 'h ∝ t^(1/3)')
  near(h3 / h2, Math.cbrt(10), 1e-6)
})

test('变化率-13 圆锥：注满后到边界；R 与 H 同比例放大时 dh/dt 按 1/(比例) 变化', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const st = m.stateAt(m.fillTime + 1)
  assert.equal(st.status, 'capped')
  near(st.h, 4, 1e-12)

  // 几何整体放大 k 倍（R、H、h 都乘 k）时：
  //   dh/dt = QH²/(πR²h²) → k²/(k²·k²) = 1/k²
  // 所以 k = 2 时 dh/dt 变成原来的 1/4。
  const a = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const b = createConicalTank({ R: 4, H: 8, h0: 0, Q: 1 })
  const va = a.volumeOf(2)
  const vb = b.volumeOf(4) // 同样的相对水位 h/H
  const ra = a.stateAt(va).dhdt
  const rb = b.stateAt(vb).dhdt
  near(ra / rb, 4, 1e-9, '几何放大 2 倍 ⇒ dh/dt 变为 1/4')
  // 这是量纲分析的必然结论：dh/dt 的量纲是 长度/时间，几何放大 k 倍后
  // 同样的流量（体积/时间）要填 k³ 倍的体积，所以水位变化率慢 k² 倍。
})

/* ================================================================== */
/* 三、路灯影子                                                        */
/* ================================================================== */

test('变化率-14 影子 H=6、h=2、x=3、dx/dt=1 → y=1.5、dy/dt=0.5、末端速度 1.5', () => {
  const m = createShadow({ H: 6, h: 2, x0: 0, vx: 1 })
  const st = m.stateAt(3)
  near(st.x, 3, 1e-12)
  near(st.y, 1.5, 1e-12, 'y = hx/(H−h) = 2·3/4')
  near(st.dydt, 0.5, 1e-12, 'dy/dt = h/(H−h)·dx/dt')
  near(st.tip, 4.5, 1e-12, '末端位置 x + y')
  near(st.dtipdt, 1.5, 1e-12, 'd(x+y)/dt = H/(H−h)·dx/dt')
})

test('变化率-15 影子：末端速度 = 影长变化率 + 行人速度', () => {
  for (const spec of [
    { H: 6, h: 2, x0: 0, vx: 1 },
    { H: 5, h: 1.5, x0: 2, vx: 0.7 },
    { H: 10, h: 1.8, x0: 5, vx: 2.5 }
  ]) {
    const m = createShadow(spec)
    const st = m.stateAt(1.234)
    near(st.dtipdt - st.dydt, st.dxdt, 1e-12, '末端速度 − 影长变化率 = 行人速度')
    near(st.dydt, m.ratio * spec.vx, 1e-12)
  }
})

test('变化率-16 影子：H 与 h 越接近，影子越长、末端越快', () => {
  const far = createShadow({ H: 10, h: 1, x0: 0, vx: 1 })
  const nearH = createShadow({ H: 10, h: 9, x0: 0, vx: 1 })
  assert.ok(nearH.ratio > far.ratio, 'h 越接近 H，比例 κ 越大')
  const t = 2
  assert.ok(nearH.stateAt(t).y > far.stateAt(t).y)
  assert.ok(nearH.stateAt(t).dtipdt > far.stateAt(t).dtipdt)
})

test('变化率-17 影子：h ≥ H 或非法参数被拒绝', () => {
  for (const bad of [
    { H: 6, h: 6, x0: 0, vx: 1 },
    { H: 6, h: 7, x0: 0, vx: 1 },
    { H: 0, h: 1, x0: 0, vx: 1 },
    { H: 6, h: -1, x0: 0, vx: 1 },
    { H: 6, h: 2, x0: -1, vx: 1 }
  ]) {
    const m = createShadow(bad)
    assert.equal(m.ok, false, `参数 ${JSON.stringify(bad)} 应被拒绝`)
  }
})

test('变化率-18 影子：x < 0（越过灯柱）超出适用范围，不给沿用的读数', () => {
  const m = createShadow({ H: 6, h: 2, x0: 1, vx: -1 })
  const st = m.stateAt(3) // x = 1 - 3 = -2
  assert.equal(st.status, 'out-of-range')
  assert.equal(st.y, null, '不得继续给出影子长度')
  assert.ok(/另一侧|不适用/.test(st.note))
})

/* ================================================================== */
/* 四、溶液稀释                                                        */
/* ================================================================== */

test('变化率-19 稀释 V₀=10、M₀=20、Q=2、t=5 → C=1、dC/dt=−0.1', () => {
  const m = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 100 })
  const st = m.stateAt(5)
  near(st.V, 20, 1e-12, 'V = 10 + 2·5')
  near(st.M, 20, 1e-12, '质量守恒')
  near(st.C, 1, 1e-12, 'C = 20/20')
  near(st.dCdt, -0.1, 1e-12, 'dC/dt = −M₀Q/V² = −40/400')
})

test('变化率-20 稀释：浓度单调下降且恒为正，变化率恒为负', () => {
  const m = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 1e9 })
  let prevC = Infinity
  let prevRate = -Infinity
  for (const t of [0, 1, 5, 20, 100, 1000]) {
    const st = m.stateAt(t)
    assert.ok(st.C > 0, `t=${t} 时浓度必须为正`)
    assert.ok(st.C < prevC, `t=${t} 时浓度应小于上一时刻`)
    assert.ok(st.dCdt < 0, `t=${t} 时变化率必须为负`)
    assert.ok(st.dCdt > prevRate, '变化率（负值）的绝对值在减小 ⇒ 数值在增大')
    prevC = st.C
    prevRate = st.dCdt
  }
})

test('变化率-21 稀释：变化率趋于 0 但浓度不趋于 0', () => {
  const m = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 1e12 })
  const early = m.stateAt(1)
  const late = m.stateAt(1e6)
  assert.ok(Math.abs(late.dCdt) < Math.abs(early.dCdt) * 1e-6, 'dC/dt 趋于 0')
  assert.ok(late.C > 0, '浓度仍然为正 —— 1/t 衰减，永远不到 0')
  near(late.C, 20 / (10 + 2 * 1e6), 1e-15)
})

test('变化率-22 稀释：容量上限之外模型失效', () => {
  const m = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 30 })
  near(m.capTime, 10, 1e-12)
  const capped = m.stateAt(20)
  assert.equal(capped.status, 'capped')
  near(capped.V, 30, 1e-12, '体积钉在容量上限')
  assert.equal(capped.dCdt, 0, '满了之后浓度不再变化（边界处理）')
  assert.ok(/已满/.test(capped.note))
})

test('变化率-23 稀释：非法参数被拒绝', () => {
  for (const bad of [
    { V0: 0, M0: 20, Q: 2, Vmax: 100 },
    { V0: 10, M0: -1, Q: 2, Vmax: 100 },
    { V0: 10, M0: 20, Q: -1, Vmax: 100 },
    { V0: 10, M0: 20, Q: 2, Vmax: 5 }
  ]) {
    const m = createDilution(bad)
    assert.equal(m.ok, false, `参数 ${JSON.stringify(bad)} 应被拒绝`)
  }
})

/* ================================================================== */
/* 五、解析 vs 独立数值差分                                            */
/* ================================================================== */

test('变化率-24 数值差分与解析值一致（四个案例，远离边界处）', () => {
  const checks = [
    ['cylinder', createCylinderTank({ R: 2, H: 12, h0: 0, Q: 3 }), 2, 'dhdt'],
    ['cone', createConicalTank({ R: 2, H: 8, h0: 3, Q: 2 }), 0.4, 'dhdt'],
    ['shadow', createShadow({ H: 6, h: 2, x0: 0, vx: 1 }), 2, 'dydt'],
    ['dilution', createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 200 }), 4, 'dCdt']
  ]
  for (const [name, m, t, key] of checks) {
    const exact = m.analytic(t)[key]
    const num = m.numericRateAt(t)
    assert.equal(num.ok, true, `${name} 的数值差分应成功`)
    const rel = Math.abs(num.value - exact) / Math.max(Math.abs(exact), 1e-12)
    assert.ok(rel < 1e-4, `${name}：解析 ${exact} vs 数值 ${num.value}，相对偏差 ${rel}`)
  }
})

test('变化率-25 数值差分是独立路径：只依赖状态函数，不读解析公式', () => {
  // 构造一个「状态函数被篡改」的模型：若数值差分偷用了公式，就会与篡改后的状态不符
  const m = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 4 * Math.PI })
  const rate = numericRate((t) => m.stateAt(t).h, 1)
  assert.equal(rate.ok, true)
  near(rate.value, m.dhdt, 1e-6)

  // 直接对一条「不同斜率」的线性函数做差分，结果必须跟着变（说明它真的在算差分）
  const other = numericRate((t) => 7 * t, 1)
  near(other.value, 7, 1e-9)
})

test('变化率-26 数值差分：固定步长生效，非法步长返回无效', () => {
  const m = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 1 })
  const g = (t) => m.stateAt(t).h
  const r = numericRate(g, 1, { h: 1e-4 })
  assert.equal(r.ok, true)
  assert.equal(r.h, 1e-4)
  near(r.value, m.dhdt, 1e-6)

  for (const bad of [0, NaN, Infinity]) {
    const b = numericRate(g, 1, { h: bad })
    assert.equal(b.ok, false, `步长 ${bad} 应被拒绝`)
    assert.equal(b.value, null)
  }
})

test('变化率-27 数值差分自带误差估计，但不宣称是严格误差界', () => {
  const m = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 1000 })
  const r = m.numericRateAt(3, { h: 1e-4 })
  assert.equal(r.ok, true)
  assert.ok(typeof r.method === 'string' && r.method.length > 0, '必须说明用了什么方法')
  // 界面文案里必须写「误差估计」而不是「严格误差界」
  const text = JSON.stringify(theory) + JSON.stringify(cases)
  assert.ok(/误差估计/.test(text), '文案必须说明这是误差估计')
  assert.ok(!/严格误差界/.test(text) || /不是严格误差界/.test(text))
})

/* ================================================================== */
/* 六、物理时间与倍速独立                                              */
/* ================================================================== */

test('变化率-28 同一物理时刻的读数与「怎么走到那里」无关', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: Math.PI })
  // 无论一次跳到 t = 1.5，还是分 150 步走到，读数必须一致
  const direct = m.stateAt(1.5)
  let acc = 0
  const step = 0.01
  for (let i = 0; i < 150; i += 1) acc += step
  const walked = m.stateAt(acc)
  near(direct.h, walked.h, 1e-12, '水位只由 t 决定，与步进方式无关')
  near(direct.dhdt, walked.dhdt, 1e-12)
})

test('变化率-29 倍速只改变观看速度：物理时间推进量与倍速成正比', () => {
  // 模拟控制器的推进逻辑：dt_physical = dt_real × speed
  const advance = (realSeconds, speed) => realSeconds * speed
  near(advance(0.5, 1), 0.5, 1e-12)
  near(advance(0.5, 4), 2, 1e-12)
  // 同一物理时刻的状态与倍速无关
  const m = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 3 })
  const tPhys = advance(0.5, 4)
  near(m.stateAt(tPhys).h, m.stateAt(2).h, 1e-12)
})

/* ================================================================== */
/* 七、绘图坐标转换                                                    */
/* ================================================================== */

test('变化率-30 niceStep 与 ticksOf 只返回整刻度', () => {
  for (const r of [0.03, 0.7, 3, 27, 800]) {
    const s = niceStep(r, 6)
    const mant = s / Math.pow(10, Math.floor(Math.log10(s)))
    assert.ok([1, 2, 5, 10].some((k) => Math.abs(mant - k) < 1e-9), `range=${r} 得到 ${s}`)
  }
  const tk = ticksOf(0, 10, 5)
  assert.ok(tk.length >= 3)
  assert.equal(tk[0], 0)
  for (const v of tk) assert.ok(Math.abs(v * 2 - Math.round(v * 2)) < 1e-9, '刻度应对齐到步长')
})

test('变化率-31 曲线像素坐标严格等于 sy.to(真实值)', () => {
  const m = createCylinderTank({ R: 2, H: 12, h0: 0, Q: 4 })
  const pts = []
  for (let i = 0; i <= 40; i += 1) {
    const t = (i / 40) * 6
    pts.push({ x: t, y: m.stateAt(t).h })
  }
  const g = buildCurveGeometry({ points: pts, xMin: 0, xMax: 6, box: { width: 520, height: 200 }, cursorX: 3 })
  assert.equal(g.lines.length, 1)
  for (const p of pts) {
    const px = g.sx.to(p.x)
    const py = g.sy.to(p.y)
    // 在路径里找这个 x 对应的点
    const hit = g.lines[0]
      .split(' ')
      .map((s) => s.split(',').map(Number))
      .find(([a]) => Math.abs(a - px) < 0.02)
    if (hit) assert.ok(Math.abs(hit[1] - py) < 0.6, `x=${p.x} 的像素 ${hit[1]} 与期望 ${py} 不符`)
  }
  // 游标位置正确
  assert.ok(g.cursor)
  near(g.sx.from(g.cursor.x), 3, 0.02)
})

test('变化率-32 空箱奇点处的曲线：Infinity 不画出来，而是断开', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const pts = []
  for (let i = 0; i <= 20; i += 1) {
    const t = (i / 20) * 2
    const st = m.stateAt(t)
    pts.push({ x: t, y: Number.isFinite(st.dhdt) ? st.dhdt : NaN })
  }
  const g = buildCurveGeometry({ points: pts, xMin: 0, xMax: 2, box: { width: 480, height: 180 } })
  // 第一个点（t = 0）是 Infinity → NaN，曲线从第二个点开始
  assert.ok(g.lines.length >= 1)
  for (const line of g.lines) {
    for (const s of line.split(' ')) {
      const y = Number(s.split(',')[1])
      assert.ok(Number.isFinite(y), '曲线里不应出现非有限的像素坐标')
    }
  }
})

test('变化率-33 场景示意：几何量与参数一致', () => {
  const cyl = buildCylinderSketch({ R: 2, H: 12, h: 6, box: { width: 260, height: 200 } })
  near(cyl.halfW, cyl.tankH * (2 / 12) * 1, 1e-9, '半宽按 R/H 比例')
  near(cyl.water.height, cyl.tankH / 2, 1e-9, '水位一半 ⇒ 水柱高度一半')

  const cone = buildConeSketch({ R: 2, H: 4, h: 2, box: { width: 260, height: 200 } })
  assert.ok(cone.surface, '有水位时应有水面线段')
  near((cone.surface.x2 - cone.surface.x1) / (2 * cone.halfW), 0.5, 1e-9, 'h/H = 1/2 ⇒ 水面半径是一半')

  const shadow = buildShadowSketch({ H: 6, h: 2, x: 3, y: 1.5, box: { width: 340, height: 200 } })
  const xPx = shadow.dims.x.x2 - shadow.dims.x.x1
  const yPx = shadow.dims.y.x2 - shadow.dims.y.x1
  near(yPx / xPx, 1.5 / 3, 1e-9, '影长与距离的像素比例 = y/x')

  const dil = buildDilutionSketch({ V: 30, Vmax: 60, M: 20, M0: 20, box: { width: 300, height: 180 } })
  near(dil.fills.volume, 0.5, 1e-12, '体积过半')
  near(dil.fills.mass, 1, 1e-12, '质量守恒 ⇒ 满格')
})

/* ================================================================== */
/* 八、CSV 记录                                                        */
/* ================================================================== */

test('变化率-34 CSV 带单位、约束、参数与数值状态', () => {
  const c = caseById('cylinder')
  const csv = buildRecordsCsv({
    caseDef: c,
    params: defaultParams(c),
    records: [{ t: 1, caseId: 'cylinder', params: defaultParams(c), primary: 1, rate: 1, status: 'ok' }]
  })
  assert.ok(csv.startsWith('\ufeff'), '带 BOM')
  assert.ok(csv.includes('圆柱水箱'))
  assert.ok(csv.includes('dh/dt'))
  assert.ok(csv.includes('cm'))
  assert.ok(csv.includes('ok'))
  const rows = csv.trim().split('\n').filter((l) => !l.startsWith('#') && !l.startsWith('\ufeff#'))
  assert.ok(rows.length >= 2, '表头 + 数据行')
})

test('变化率-35 CSV 跨参数时按组输出，旧行不被新参数解释', () => {
  const c = caseById('cone')
  const records = [
    { t: 1, caseId: 'cone', caseName: c.name, params: { R: 2, H: 4, h0: 0, Q: 1 }, primary: 0.5, rate: 4, status: 'ok' },
    { t: 2, caseId: 'cone', caseName: c.name, params: { R: 4, H: 8, h0: 0, Q: 2 }, primary: 1.5, rate: 3, status: 'ok' }
  ]
  const csv = buildRecordsCsv({ caseDef: c, params: { R: 2, H: 4, h0: 0, Q: 1 }, records })
  assert.ok(csv.includes('分组'), '跨参数必须分组')
  assert.ok(csv.includes('半径 R=2'), '第一组参数')
  assert.ok(csv.includes('半径 R=4'), '第二组参数')
})

test('变化率-36 CSV 里无界值写成 Infinity 而不是空', () => {
  const c = caseById('cone')
  const csv = buildRecordsCsv({
    caseDef: c,
    params: defaultParams(c),
    records: [{ t: 0, caseId: 'cone', params: defaultParams(c), primary: 0, rate: Infinity, status: 'singular' }]
  })
  assert.ok(csv.includes('Infinity'), '无界要如实写出来')
  assert.ok(csv.includes('singular'))
})

/* ================================================================== */
/* 九、教学与预设                                                      */
/* ================================================================== */

test('变化率-37 四个案例都有完整的十段结构', () => {
  assert.equal(cases.length, 4, '四个教学案例')
  for (const c of cases) {
    assert.ok(c.sections.length >= 8, `${c.id} 至少 8 段，实际 ${c.sections.length}`)
    const ids = c.sections.map((s) => s.id)
    for (const need of ['problem', 'assumptions', 'variables', 'constraint', 'derivation']) {
      assert.ok(ids.includes(need), `${c.id} 缺少 ${need}`)
    }
    assert.ok(c.goal.length > 10, `${c.id} 有一句话目标`)
    assert.ok(c.paramSchema.length >= 3, `${c.id} 至少 3 个可调参数`)
  }
})

test('变化率-38 思考题至少 8 道，且覆盖链式法则、隐函数、商法则', () => {
  assert.ok(theory.questions.length >= 8, `至少 8 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/链式/.test(text), '涉及链式法则')
  assert.ok(/隐函数/.test(text), '涉及隐函数求导')
  assert.ok(/商的法则|商的求导/.test(text), '涉及商的法则')
})

test('变化率-39 案例预设里的期望值与内核计算结果一致', () => {
  const cyl = createCylinderTank({ R: 2, H: 10, h0: 0, Q: 4 * Math.PI })
  near(cyl.dhdt, caseById('cylinder').expect.case1.dhdt, 1e-12)

  const cone = createConicalTank({ R: 2, H: 4, h0: 0, Q: Math.PI })
  const vh2 = cone.volumeOf(2)
  near(cone.stateAt(vh2 / Math.PI).dhdt, caseById('cone').expect.case2.dhdt, 1e-9)

  const sh = createShadow({ H: 6, h: 2, x0: 0, vx: 1 })
  const sst = sh.stateAt(3)
  const e3 = caseById('shadow').expect.case3
  near(sst.y, e3.y, 1e-12)
  near(sst.dydt, e3.dydt, 1e-12)
  near(sst.dtipdt, e3.tipRate, 1e-12)

  const dil = createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 100 })
  const dst = dil.stateAt(5)
  near(dst.C, caseById('dilution').expect.case4.C, 1e-12)
  near(dst.dCdt, caseById('dilution').expect.case4.dCdt, 1e-12)
})

test('变化率-40 createModel 按 kind 建立正确的模型', () => {
  for (const id of ['cylinder', 'cone', 'shadow', 'dilution']) {
    const c = caseById(id)
    const m = createModel(id, defaultParams(c))
    assert.ok(m && m.ok, `${id} 应能建立`)
    const st = m.stateAt(1)
    assert.ok(st, `${id} 在 t = 1 有状态`)
    assert.ok(['ok', 'capped', 'singular'].includes(st.status), `${id} 的状态必须在已知集合内`)
  }
  assert.equal(createModel('nope', {}), null, '未知 kind 返回 null')
})

test('变化率-41 rateRows 把无界值标成 infinite 而不是数字', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const rows = rateRows(m.stateAt(0), { length: 'cm', volume: 'cm³', time: 's' })
  const dh = rows.find((r) => r.key === 'dhdt')
  assert.ok(dh, '应有 dh/dt 这一行')
  assert.equal(dh.infinite, true)
  assert.equal(dh.value, null, '无界时 value 不应是一个数字')
})

/* ================================================================== */
/* 十、v0.4.3 边界修复回归                                             */
/* ================================================================== */

test('变化率-42 圆柱注满后 analytic 必须与 state 一致（R=1、H=2、Q=π）', () => {
  const m = createCylinderTank({ R: 1, H: 2, h0: 0, Q: Math.PI })
  near(m.fillTime, 2, 1e-12, '注满时刻 t = 2')

  // t < 2：dh/dt = 1
  for (const t of [0, 1, 1.9]) {
    near(m.stateAt(t).dhdt, 1, 1e-12)
    near(m.analytic(t).dhdt, 1, 1e-12)
    assert.equal(m.stateAt(t).status, 'ok')
  }

  // t = 2：边界点，左导数 1、右导数 0 ⇒ 该点无导数（kink）
  const at = m.stateAt(2)
  assert.equal(at.status, 'kink', '边界点必须标记 kink，而不是假装连续可导')
  assert.ok(at.oneSided, '必须给出左右单侧值')
  near(at.oneSided.leftDhdt, 1, 1e-12, '左导数 = 1')
  near(at.oneSided.rightDhdt, 0, 1e-12, '右导数 = 0')
  assert.equal(m.analytic(2).dhdt, null, '边界点的解析主值必须是 null（没有导数）')
  assert.equal(m.analytic(2).status, 'kink')

  // t > 2：截断延拓模型 ⇒ dh/dt = 0，analytic 必须跟上
  for (const t of [2.1, 3, 10]) {
    assert.equal(m.stateAt(t).dhdt, 0, '注满后水位不再变化')
    assert.equal(m.analytic(t).dhdt, 0, 'analytic 必须遵循同一条截断声明')
    assert.equal(m.analytic(t).status, 'capped')
  }
})

test('变化率-43 圆柱抽空后同样走截断延拓，且边界点为 kink', () => {
  const m = createCylinderTank({ R: 1, H: 5, h0: 3, Q: -Math.PI })
  near(m.emptyTime, 3, 1e-12, '容量 π·3，流量 −π ⇒ 3 s 抽空')
  near(m.analytic(1).dhdt, -1, 1e-12)
  assert.equal(m.stateAt(3).status, 'kink')
  near(m.stateAt(3).oneSided.leftDhdt, -1, 1e-12)
  assert.equal(m.analytic(4).dhdt, 0, '抽空之后水位保持 0')
  assert.equal(m.analytic(4).status, 'capped')
})

test('变化率-44 圆锥注满后 analytic 与 state 一致；边界点为 kink', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: Math.PI })
  const after = m.stateAt(m.fillTime + 1)
  assert.equal(after.status, 'capped')
  assert.equal(after.dhdt, 0)
  const an = m.analytic(m.fillTime + 1)
  assert.equal(an.dhdt, 0, '注满后解析变化率必须为 0')
  assert.equal(an.dVdt, 0)

  const atFill = m.stateAt(m.fillTime)
  if (atFill.status === 'kink') {
    assert.ok(atFill.oneSided, '边界点给出左右单侧值')
    assert.equal(atFill.oneSided.rightDhdt, 0)
  }
})

test('变化率-45 圆锥空箱：dh/dt 无界，但 dV/dt 必须等于 Q（不是 0）', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 0, Q: 1 })
  const st = m.stateAt(0)
  assert.equal(st.status, 'singular')
  assert.equal(st.h, 0)
  assert.equal(st.dhdt, Infinity, '水位变化率无界（+∞）')
  // v0.4.2 的错误：dVdt 被一并写成 0
  near(st.dVdt, 1, 1e-12, '体积变化率就是流量 Q，与水位是否奇异无关')
  assert.equal(st.dhdtStatus, 'singular', '两个量的状态要分开标')
  assert.equal(st.dVdtStatus, 'ok')
  assert.equal(m.analytic(0).dVdt, 1, '解析侧同样必须给 Q')
})

test('变化率-46 圆锥负流量排水到空：水位左侧变化率为 −∞，不是 +∞', () => {
  const m = createConicalTank({ R: 2, H: 4, h0: 2, Q: -1 })
  assert.ok(Number.isFinite(m.emptyTime), '应能算出排空时刻')
  const st = m.stateAt(m.emptyTime)
  assert.equal(st.status, 'singular')
  assert.equal(st.dhdt, -Infinity, '排水到空 ⇒ 水位变化率为 −∞')
  assert.equal(st.dVdt, -1, '体积变化率是负流量')
  // 若内核不支持负流量就该拒绝；这里支持，所以必须给对符号
  assert.ok(st.dhdt < 0)
})

test('变化率-47 禁止把边界两侧的中心差商当作实际导数', () => {
  const m = createCylinderTank({ R: 1, H: 2, h0: 0, Q: Math.PI })
  // 边界处跨界的中心差分会给出约 0.5 的假值
  const crossed = numericRate((t) => m.stateAt(t).h, 2, { h: 0.05 })
  assert.equal(crossed.ok, true)
  near(crossed.value, 0.5, 0.02, '跨界中心差分确实给出 0.5（左右平均）')
  // 但它既不是左导数 1，也不是右导数 0 —— 所以不能当导数用
  const an = m.analytic(2)
  assert.equal(an.dhdt, null, '解析侧必须拒绝给出单一导数')
  assert.ok(Math.abs(crossed.value - an.oneSided.leftDhdt) > 0.3, '跨界值不等于左导数')
  assert.ok(Math.abs(crossed.value - an.oneSided.rightDhdt) > 0.3, '跨界值不等于右导数')
})

test('变化率-48 影子：t<0 但 x≥0 仍然有效；x<0 才越界', () => {
  const m = createShadow({ H: 6, h: 2, x0: 5, vx: 1 })
  // t = -1 → x = 4 ≥ 0，几何关系仍然成立
  const before = m.stateAt(-1)
  assert.equal(before.status, 'ok', 't<0 但 x≥0 时模型仍有效')
  near(before.x, 4, 1e-12)
  near(before.y, 2, 1e-12, 'y = hx/(H−h) = 2·4/4')

  // x0 = 0、vx = 1 → t = -1 时 x = -1 < 0，越界
  const bad = createShadow({ H: 6, h: 2, x0: 0, vx: 1 })
  assert.equal(bad.stateAt(-1).status, 'out-of-range')

  // 行人正好走到灯柱 x = 0：影子长度 0，但模型仍有效
  const arrive = createShadow({ H: 6, h: 2, x0: 3, vx: -1 })
  const at = arrive.stateAt(3)
  assert.equal(at.status, 'ok')
  near(at.x, 0, 1e-12)
  near(at.y, 0, 1e-12)
  near(at.dydt, -0.5, 1e-12, '此时影长变化率仍为 κ·dx/dt = 0.5·(−1)')
  // 越过灯柱
  assert.equal(arrive.stateAt(4).status, 'out-of-range')
})

test('变化率-49 参数约束：h₀ ≤ H、V₀ < Vmax、h < H 在建立模型时被拒绝', () => {
  assert.equal(createCylinderTank({ R: 1, H: 2, h0: 3, Q: 1 }).ok, false, 'h₀ > H')
  assert.equal(createConicalTank({ R: 2, H: 4, h0: 5, Q: 1 }).ok, false, 'h₀ > H')
  assert.equal(createDilution({ V0: 50, M0: 20, Q: 2, Vmax: 30 }).ok, false, 'V₀ ≥ Vmax')
  assert.equal(createShadow({ H: 6, h: 6, x0: 0, vx: 1 }).ok, false, 'h ≥ H')
  // 边界合法值应被接受
  assert.equal(createCylinderTank({ R: 1, H: 2, h0: 2, Q: 1 }).ok, true, 'h₀ = H 合法')
  assert.equal(createDilution({ V0: 10, M0: 20, Q: 2, Vmax: 10 }).ok, false, 'V₀ = Vmax 不合法')
})

/* ================================================================== */
/* 十一、v0.4.4 时间域一致性                                           */
/* ================================================================== */

test('变化率-50 影子的声明时间域与 stateAt 完全一致', () => {
  const cases = [
    { H: 6, h: 2, x0: 5, vx: 1 },
    { H: 6, h: 2, x0: 3, vx: -1 },
    { H: 5, h: 1, x0: 0, vx: 2 },
    { H: 6, h: 2, x0: 0, vx: 0 }
  ]
  for (const spec of cases) {
    const m = createShadow(spec)
    for (let t = -12; t <= 12; t += 0.37) {
      const inState = m.stateAt(t).status === 'ok'
      const inDomain = m.inDomain(t)
      assert.equal(inState, inDomain, `params=${JSON.stringify(spec)} t=${t.toFixed(2)} 处两者不一致`)
    }
    // 声明域的两端也要与 stateAt 对齐
    const d = m.limits.domain
    if (Number.isFinite(d[0])) {
      assert.equal(m.inDomain(d[0] - 1e-6), false, '声明域左端之外应不可用')
      assert.equal(m.inDomain(d[0] + 1e-6), true, '声明域左端之内应可用')
    }
  }
})

test('变化率-51 影子：x0 > 0 且 vx > 0 时允许负时间（行人仍在灯柱同侧）', () => {
  const m = createShadow({ H: 6, h: 2, x0: 5, vx: 1 })
  assert.ok(m.limits.domain[0] < 0, '声明域左端应为负（−x₀/v = −5）')
  near(m.limits.domain[0], -5, 1e-12)
  assert.equal(m.stateAt(-4).status, 'ok')
  assert.equal(m.stateAt(-6).status, 'out-of-range')
})
