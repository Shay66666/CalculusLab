/**
 * 一维运动学内核单元测试（不依赖浏览器 / Vue / JSXGraph / DOM）
 * 运行：npm test
 *
 * 覆盖：三种建模路径、初值、v = s′ 与 a = v′、位移与路程、折返点、
 *       制动分段与不可导时刻、正负组合、正弦往复、数值积分与差分误差、
 *       时间边界与非法参数、路程单调性、参数修改、记录与 CSV、绘图几何。
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  classifyMotion,
  createKinematics,
  cumulativeIntegral,
  findZeros,
  integrateAdaptive,
  motionLabelAt,
  numericFirstDerivative,
  secondDerivative,
  stationaryKindAt
} from '../src/core/kinematics.js'
import {
  buildModel,
  defaultParams,
  presetById,
  presets
} from '../src/experiments/kinematics/presets.js'
import { buildRecordsCsv } from '../src/experiments/kinematics/csv.js'
import { theory } from '../src/experiments/kinematics/theory.js'
import {
  buildSimulationGeometry,
  buildTripleGeometry,
  niceStep
} from '../src/graphics/kinematicsPainter.js'

const near = (actual, expected, tol, msg = '') => {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${msg} 期望 ${expected}±${tol}，实际 ${actual}`
  )
}

function modelOf(id, params = {}) {
  const p = presetById(id)
  assert.ok(p, `必须存在预设 ${id}`)
  return buildModel(p, { ...defaultParams(p), ...params })
}

/* ================================================================== */
/* 一、匀速与匀加速                                                    */
/* ================================================================== */

test('运动-01 匀速 s = 5t：位置线性、速度恒定、加速度为 0', () => {
  const m = modelOf('uniform')
  const st = m.stateAt(3)
  near(st.s, 15, 1e-12)
  near(st.v, 5, 1e-12)
  near(st.a, 0, 1e-12)
  assert.equal(st.status, 'ok')
})

test('运动-02 匀加速 s = 2t + t²：v = 2 + 2t，a = 2', () => {
  const m = modelOf('uniform-accel')
  near(m.stateAt(0).v, 2, 1e-12)
  near(m.stateAt(3).s, 15, 1e-12)
  near(m.stateAt(3).v, 8, 1e-12)
  near(m.stateAt(3).a, 2, 1e-12)
})

test('运动-03 初值生效：s₀ 只平移位置，v₀ 只平移速度', () => {
  const base = modelOf('uniform-accel')
  const moved = modelOf('uniform-accel', { v0: 6 })
  near(moved.stateAt(0).s, 0, 1e-12, 's₀ 不变时位置起点不变')
  near(moved.stateAt(0).v, 6, 1e-12, 'v₀ 改变后初速度随之改变')
  near(moved.stateAt(2).s - base.stateAt(2).s, 4 * 2, 1e-9, 'v₀ 增加 4，t=2 时位置多 8')

  const rest = modelOf('rest', { pos: -4 })
  near(rest.stateAt(0).s, -4, 1e-12)
  near(rest.stateAt(7).s, -4, 1e-12)
})

/* ================================================================== */
/* 二、v = s′ 与 a = v′（解析 vs 独立数值）                            */
/* ================================================================== */

test('运动-04 v = s′：四组预设的解析速度与数值微分一致', () => {
  for (const id of ['uniform', 'uniform-accel', 'reverse', 'cubic']) {
    const m = modelOf(id)
    const t = (m.domain[0] + m.domain[1]) / 2
    const st = m.stateAt(t)
    const num = numericFirstDerivative((x) => m.stateAt(x).s, t)
    assert.equal(num.ok, true, `${id} 数值微分应成功`)
    near(num.value, st.v, Math.max(1e-6, Math.abs(st.v) * 1e-6), `${id} 在 t=${t}`)
  }
})

test('运动-05 a = v′：解析加速度与对速度做数值微分一致', () => {
  for (const id of ['uniform-accel', 'reverse', 'cubic', 'sine']) {
    const m = modelOf(id)
    const t = m.domain[0] + (m.domain[1] - m.domain[0]) * 0.37
    const st = m.stateAt(t)
    const num = numericFirstDerivative((x) => m.stateAt(x).v, t)
    assert.equal(num.ok, true, `${id} 数值微分应成功`)
    near(num.value, st.a, Math.max(1e-5, Math.abs(st.a) * 1e-5), `${id} 在 t=${t}`)
  }
})

test('运动-06 闭环验证的四行都成立，且两条路径互相独立', () => {
  const m = modelOf('reverse')
  const t = 3
  const v = m.verifyClosure(t)
  assert.equal(v.analytic, true)
  assert.equal(v.rows.length, 4)
  const ids = v.rows.map((r) => r.id)
  assert.deepEqual(ids, ['v=s′', 'a=v′', 'Δs=∫v', 'Δv=∫a'])
  for (const row of v.rows) {
    assert.ok(row.exact !== null, `${row.id} 必须有解析值`)
    assert.ok(row.numeric !== null, `${row.id} 必须有独立数值`)
    assert.ok(
      Math.abs(row.numeric - row.exact) <= 1e-6 * Math.max(1, Math.abs(row.exact)),
      `${row.id} 两条路径应一致：解析 ${row.exact}，数值 ${row.numeric}`
    )
  }
})

test('运动-07 数值模型没有独立的解析值，必须如实标注', () => {
  const m = createKinematics({
    kind: 'C',
    analytic: false,
    domain: [0, 10],
    s0: 0,
    v0: 8,
    source: () => -2
  })
  const v = m.verifyClosure(3)
  assert.equal(v.analytic, false)
  near(m.stateAt(3).v, 2, 1e-8)
  near(m.stateAt(3).s, 15, 1e-6)
  assert.equal(m.stateAt(3).status, 'uncertain')
})

/* ================================================================== */
/* 三、位移与累计路程                                                  */
/* ================================================================== */

test('运动-08 恒定负加速度：位移 0、路程 32（t = 8 回到起点）', () => {
  const m = modelOf('reverse')
  near(m.displacementTo(8), 0, 1e-9, '位移必须为 0')
  near(m.pathTo(8), 32, 1e-8, '路程必须是 32')
  near(m.integralVTo(8), 0, 1e-8, '∫v 也应回到 0')
  near(m.pathTo(4), 16, 1e-8)
  near(m.displacementTo(4), 16, 1e-9)
})

test('运动-09 路程非负且随时间单调不减', () => {
  for (const id of ['reverse', 'sine', 'braking', 'negative-both']) {
    const m = modelOf(id)
    let prev = 0
    for (let i = 0; i <= 40; i += 1) {
      const t = m.domain[0] + ((m.domain[1] - m.domain[0]) * i) / 40
      const p = m.pathTo(t)
      assert.ok(p >= -1e-12, `${id} 路程不得为负：t=${t} 得 ${p}`)
      assert.ok(p >= prev - 1e-9, `${id} 路程不得减小：t=${t} 从 ${prev} 变成 ${p}`)
      prev = p
    }
  }
})

test('运动-10 采样序列里的路程列同样非负且单调', () => {
  const m = modelOf('reverse')
  const s = m.sampleSeries(0, 10, 200)
  assert.equal(s.ok, true)
  for (let i = 0; i < s.path.length; i += 1) {
    assert.ok(s.path[i] >= -1e-12, `第 ${i} 个路程为负：${s.path[i]}`)
    if (i > 0) assert.ok(s.path[i] >= s.path[i - 1] - 1e-9, `第 ${i} 个路程变小了`)
  }
})

test('运动-11 匀速时位移与路程处处相等（速度不变号）', () => {
  const m = modelOf('uniform')
  for (const t of [1, 3, 7, 10]) {
    near(m.pathTo(t), m.displacementTo(t), 1e-9, `t=${t}`)
  }
})

/* ================================================================== */
/* 四、折返点与静止                                                    */
/* ================================================================== */

test('运动-12 折返点：t = 4，折返位置 16', () => {
  const m = modelOf('reverse')
  assert.equal(m.zeroTimes.length, 1)
  near(m.zeroTimes[0], 4, 1e-9)
  near(m.stateAt(4).s, 16, 1e-9)
  const k = stationaryKindAt(m, 4)
  assert.equal(k.kind, 'turning')
})

test('运动-13 正弦往复：每半个周期折返一次', () => {
  const m = modelOf('sine')
  assert.equal(m.zeroTimes.length, 4)
  near(m.zeroTimes[0], Math.PI / 2, 1e-6)
  near(m.zeroTimes[1], (3 * Math.PI) / 2, 1e-6)
  for (const z of m.zeroTimes) {
    assert.equal(stationaryKindAt(m, z).kind, 'turning')
  }
})

test('运动-14 持续静止与折返点必须分开：制动后与静止预设', () => {
  const brake = modelOf('braking')
  assert.equal(stationaryKindAt(brake, 6).kind, 'interval')
  assert.equal(stationaryKindAt(brake, 4).kind, 'stopping')

  const rest = modelOf('rest')
  assert.equal(stationaryKindAt(rest, 5).kind, 'interval')
  assert.equal(motionLabelAt(rest, 5).kind, 'interval')
})

test('运动-15 瞬时静止不折返：s = t³ 在 t = 0 起步', () => {
  const m = modelOf('cubic')
  const k = stationaryKindAt(m, 0)
  assert.equal(k.kind, 'starting')
  near(m.stateAt(0).v, 0, 1e-12)
  near(m.stateAt(0.5).v, 0.75, 1e-12)
})

/* ================================================================== */
/* 五、加速 / 减速判据                                                 */
/* ================================================================== */

test('运动-16 速度与加速度同号才是加速（负速度 + 负加速度）', () => {
  const m = modelOf('negative-both')
  const st = m.stateAt(2)
  near(st.v, -6, 1e-9)
  near(st.a, -2, 1e-9)
  const label = motionLabelAt(m, 2)
  assert.equal(label.kind, 'accelerating')
  assert.equal(label.label, '加速')
})

test('运动-17 加速度为负不代表减速：先减速、折返、再加速', () => {
  const m = modelOf('reverse')
  assert.equal(motionLabelAt(m, 2).kind, 'decelerating')
  assert.equal(motionLabelAt(m, 6).kind, 'accelerating')
})

test('运动-18 v = 0 时不直接判加速或减速', () => {
  const m = modelOf('reverse')
  const label = motionLabelAt(m, 4)
  assert.equal(label.kind, 'turning')
  assert.ok(!['accelerating', 'decelerating'].includes(label.kind))
  assert.equal(classifyMotion(0, -2, m.scales).kind, 'instant-rest')
})

/* ================================================================== */
/* 六、制动分段与不可导时刻                                            */
/* ================================================================== */

test('运动-19 制动模型：t* = 4 停下，位置停在 16，之后不再变化', () => {
  const m = modelOf('braking')
  near(m.stateAt(4).s, 16, 1e-9)
  near(m.stateAt(4).v, 0, 1e-9)
  near(m.stateAt(6).s, 16, 1e-9)
  near(m.stateAt(10).s, 16, 1e-9)
  near(m.pathTo(10), 16, 1e-8, '刹车距离 16 m')
})

test('运动-20 t = t* 处加速度不存在，而不是等于 0', () => {
  const m = modelOf('braking')
  const st = m.stateAt(4)
  assert.equal(Number.isFinite(st.a), false, 't=4 处加速度必须是 NaN / 非有限')
  assert.equal(st.status, 'singular')
  near(st.s, 16, 1e-9, '位置仍然有定义')
  near(st.v, 0, 1e-9, '速度仍然有定义')

  // 两侧的加速度各自存在且不同：左 −2，右 0
  near(m.stateAt(4 - 1e-6).a, -2, 1e-9)
  near(m.stateAt(4 + 1e-6).a, 0, 1e-12)
})

test('运动-21 制动参数改变后 t* 与 s* 同步变化（s* = v₀²/(2b)）', () => {
  const m = modelOf('braking', { v0: 16, decel: 2 })
  near(m.zeroTimes.length, 0, 0, '速度在 t* 之后恒为 0，不产生孤立零点')
  assert.equal(m.restIntervals.length, 1)
  near(m.restIntervals[0][0], 8, 1e-9, 't* = 16/2 = 8')
  near(m.stateAt(8).s, 64, 1e-8, 's* = 16²/(2·2) = 64')
})

/* ================================================================== */
/* 七、数值积分与差分                                                  */
/* ================================================================== */

test('运动-22 自适应积分：∫₀^π sin = 2，∫₀^1 x² = 1/3', () => {
  const a = integrateAdaptive(Math.sin, 0, Math.PI)
  assert.equal(a.ok, true)
  near(a.value, 2, 1e-10)

  const b = integrateAdaptive((x) => x * x, 0, 1)
  assert.equal(b.ok, true)
  near(b.value, 1 / 3, 1e-12)
})

test('运动-23 积分在区间内部间断时按 breakAt 分段，不会硬算', () => {
  // 阶梯函数：不加断点会被 Simpson 严重高估；加了断点就是精确值
  const step = (x) => (x < 1 ? 0 : 1)
  const naive = integrateAdaptive(step, 0, 2, { maxDepth: 6 })
  const split = integrateAdaptive(step, 0, 2, { breakAt: [1] })
  assert.equal(split.ok, true)
  // 断点本身的值仍会以 O(h) 的权重污染右侧区间，所以不要求机器精度；
  // 但比起不分段，误差要小好几个数量级。
  near(split.value, 1, 1e-5)
  if (naive.ok) {
    assert.ok(Math.abs(naive.value - 1) >= Math.abs(split.value - 1), '不分段的误差不应更小')
  }
})

test('运动-24 积分遇到无定义返回失败状态，不返回一个假数字', () => {
  const bad = integrateAdaptive((x) => (x > 0.5 ? NaN : x), 0, 1)
  assert.equal(bad.ok, false)
  assert.equal(bad.value, null)
  assert.ok(bad.note.length > 0)
})

test('运动-25 累计积分与逐点积分一致，且起点为 0', () => {
  const ts = [0, 0.5, 1, 1.5, 2]
  const r = cumulativeIntegral((x) => x, ts)
  assert.equal(r.ok, true)
  near(r.values[0], 0, 1e-15)
  for (let i = 0; i < ts.length; i += 1) {
    near(r.values[i], (ts[i] * ts[i]) / 2, 1e-10, `t=${ts[i]}`)
  }
})

test('运动-26 二阶差分的舍入误差下限随 h 缩小而放大（1/h² 而非 1/h）', () => {
  const m = modelOf('uniform-accel')
  const t = 2
  const sFn = (x) => m.stateAt(x).s

  // 固定步长下，舍入噪声下限：一阶按 8ε|f|/(2h) 放大，二阶按 4ε(4|f|)/h² 放大。
  // 两者都随 h 缩小而增大，但二阶的放大倍率更陡。这里直接查这个**结构性事实**，
  // 而不是去比较某一次自适应估计偶然得到的大小 —— 后者取决于插值外推是否恰好抵消，
  // 在二次函数上二阶差分本来就能精确到机器精度。
  const hs = [1e-3, 1e-4, 1e-5]
  const noise1 = []
  const noise2 = []
  for (const h of hs) {
    const d1 = numericFirstDerivative(sFn, t, { h })
    const d2 = secondDerivative(sFn, t, { h, fixed: true })
    assert.equal(d1.ok, true)
    assert.equal(d2.ok, true)
    assert.equal(d1.h, h, '一阶差分必须真的用给定的 h')
    assert.equal(d2.h, h, '二阶差分必须真的用给定的 h')
    noise1.push(d1.error)
    noise2.push(d2.error)
  }
  // h 缩小 10 倍，一阶噪声约放大 10 倍，二阶约放大 100 倍
  const r1 = noise1[2] / noise1[0]
  const r2 = noise2[2] / noise2[0]
  assert.ok(r1 > 50 && r1 < 200, `一阶噪声应约放大 100 倍（h 缩 100 倍），实际 ${r1.toFixed(1)}`)
  assert.ok(r2 > 5000 && r2 < 20000, `二阶噪声应约放大 10000 倍（h 缩 100 倍），实际 ${r2.toFixed(0)}`)
  assert.ok(r2 > r1 * 50, '二阶的舍入放大必须明显强于一阶')
})

test('运动-26b 二次函数上二阶差分本身就能精确，不能拿它当成"二阶更差"的证据', () => {
  const m = modelOf('uniform-accel')
  const st = m.stateAt(2)
  const sFn = (x) => m.stateAt(x).s
  const d2 = secondDerivative(sFn, 2)
  assert.equal(d2.ok, true)
  // s = 2t + t² 的二阶导恒为 2，中心二阶差分给出精确值（舍入误差被抵消）
  near(d2.value, st.a, 1e-10, '二次函数上二阶差分应当非常准')
})

test('运动-27 findZeros 区分孤立零点与恒零区间', () => {
  const iso = findZeros((x) => x - 1, 0, 3, { count: 200 })
  assert.equal(iso.points.length, 1)
  near(iso.points[0], 1, 1e-9)
  assert.equal(iso.intervals.length, 0)

  const flat = findZeros((x) => (x < 1 ? 0 : 1), 0, 3, { count: 200 })
  assert.equal(flat.points.length, 0)
  assert.equal(flat.intervals.length, 1)
})

/* ================================================================== */
/* 八、时间边界与非法参数                                              */
/* ================================================================== */

test('运动-28 时间越界与非法时间返回「无定义」，不抛错', () => {
  const m = modelOf('uniform')
  assert.equal(m.stateAt(NaN).status, 'undefined')
  assert.equal(m.stateAt(Infinity).status, 'undefined')
  assert.equal(m.stateAt('3').status, 'undefined')
})

test('运动-29 非法参数被拒绝，模型不崩溃', () => {
  assert.equal(integrateAdaptive(null, 0, 1).ok, false)
  assert.equal(integrateAdaptive((x) => x, NaN, 1).ok, false)
  assert.equal(secondDerivative(null, 0).ok, false)
  assert.equal(numericFirstDerivative((x) => x, NaN).ok, false)
  assert.equal(classifyMotion(NaN, 1).kind, 'unknown')
  assert.equal(classifyMotion(1, NaN).kind, 'unknown')
})

test('运动-30 时间区间退化为一点时积分为 0', () => {
  const r = integrateAdaptive((x) => x * x, 2, 2)
  assert.equal(r.ok, true)
  assert.equal(r.value, 0)
})

test('运动-31 反向积分取负号', () => {
  const fwd = integrateAdaptive((x) => x, 0, 2)
  const bwd = integrateAdaptive((x) => x, 2, 0)
  near(bwd.value, -fwd.value, 1e-12)
})

/* ================================================================== */
/* 九、参数修改同步                                                    */
/* ================================================================== */

test('运动-32 改参数后模型立刻反映新参数（不是缓存旧值）', () => {
  const a = modelOf('uniform', { speed: 5 })
  const b = modelOf('uniform', { speed: -4 })
  near(a.stateAt(2).s, 10, 1e-12)
  near(b.stateAt(2).s, -8, 1e-12)
  near(b.stateAt(2).v, -4, 1e-12)
})

test('运动-33 正弦的周期只由 ω 决定，振幅只影响峰值', () => {
  const base = modelOf('sine')
  const bigger = modelOf('sine', { A: 4 })
  const faster = modelOf('sine', { omega: 2 })
  near(base.stateAt(Math.PI / 2).s, 2, 1e-9)
  near(bigger.stateAt(Math.PI / 2).s, 4, 1e-9)
  near(faster.stateAt(Math.PI / 4).s, 2, 1e-9, 'ω 加倍后四分之一周期就到位移峰值')
  near(faster.stateAt(0).v, 4, 1e-9, '速度峰值按 ω 线性增长')
  near(faster.stateAt(Math.PI / 4).a, -8, 1e-9, '加速度峰值按 ω² 增长')
})

/* ================================================================== */
/* 十、八组预设的整体一致性                                            */
/* ================================================================== */

test('运动-34 八组预设都满足「解析 vs 数值」闭环（容差 1e-6）', () => {
  for (const p of presets) {
    const m = buildModel(p, defaultParams(p))
    const t = m.domain[0] + (m.domain[1] - m.domain[0]) * 0.4
    const v = m.verifyClosure(t)
    for (const row of v.rows) {
      if (row.exact === null || row.numeric === null) continue
      const scale = Math.max(1, Math.abs(row.exact))
      assert.ok(
        Math.abs(row.numeric - row.exact) <= 1e-5 * scale,
        `预设 ${p.id} 的 ${row.id} 不一致：解析 ${row.exact}，数值 ${row.numeric}`
      )
    }
  }
})

test('运动-35 预设声明的期望值全部成立', () => {
  for (const p of presets) {
    const m = buildModel(p, defaultParams(p))
    const e = p.expect ?? {}
    for (const [t, want] of Object.entries(e.at ?? {})) {
      const st = m.stateAt(Number(t))
      near(st.s, want.s, 1e-8, `${p.id} 在 t=${t} 的位置`)
      near(st.v, want.v, 1e-8, `${p.id} 在 t=${t} 的速度`)
      if (Number.isFinite(want.a)) near(st.a, want.a, 1e-8, `${p.id} 在 t=${t} 的加速度`)
    }
    for (const [t, want] of Object.entries(e.displacement ?? {})) {
      near(m.displacementTo(Number(t)), want, 1e-8, `${p.id} 位移 t=${t}`)
    }
    for (const [t, want] of Object.entries(e.path ?? {})) {
      near(m.pathTo(Number(t)), want, 1e-8, `${p.id} 路程 t=${t}`)
    }
    if (Array.isArray(e.zeroTimes)) {
      assert.equal(m.zeroTimes.length, e.zeroTimes.length, `${p.id} 孤立零点个数`)
      e.zeroTimes.forEach((z, i) => near(m.zeroTimes[i], z, 1e-6, `${p.id} 第 ${i} 个零点`))
    }
  }
})

test('运动-36 每组预设都写全了教学五要素与公式推导', () => {
  for (const p of presets) {
    assert.ok(p.background && p.background.length > 20, `${p.id} 缺物理背景`)
    assert.ok(Array.isArray(p.assumptions) && p.assumptions.length >= 2, `${p.id} 缺模型假设`)
    assert.ok(Array.isArray(p.derivation) && p.derivation.length >= 2, `${p.id} 缺公式推导`)
    assert.ok(Array.isArray(p.paramNotes) && p.paramNotes.length >= 1, `${p.id} 缺参数说明`)
    assert.ok(Array.isArray(p.tasks) && p.tasks.length >= 2, `${p.id} 缺探究任务`)
    assert.ok(
      p.derivation.some((b) => b.type === 'tex'),
      `${p.id} 的推导里至少要有一条公式`
    )
  }
})

/* ================================================================== */
/* 十一、记录与 CSV                                                    */
/* ================================================================== */

test('运动-37 CSV 表头带单位、模型、参数与数值状态', () => {
  const p = presetById('reverse')
  const csv = buildRecordsCsv({
    preset: p,
    params: defaultParams(p),
    records: [
      { t: 0, s: 0, v: 8, a: -2, path: 0, displacement: 0, motion: '减速', status: 'ok' },
      { t: 4, s: 16, v: 0, a: -2, path: 16, displacement: 16, motion: '折返点（瞬时静止）', status: 'ok' }
    ]
  })
  assert.ok(csv.startsWith('\ufeff'), '必须带 BOM，否则 Excel 打开中文会乱码')
  assert.ok(csv.includes('时间t(s)'), '列名必须带单位')
  assert.ok(csv.includes('加速度a(m/s^2)'))
  assert.ok(csv.includes('# 模型：A 型'))
  assert.ok(csv.includes('# 参数：'))
  assert.ok(csv.includes('数值状态'))
  assert.ok(csv.includes('ok（解析值）'))
  const rows = csv.trim().split('\n').filter((l) => !l.startsWith('#'))
  assert.equal(rows.length, 3, '表头 + 两行数据')
})

test('运动-38 CSV 里缺失的量留空，不写 NaN', () => {
  const p = presetById('braking')
  const csv = buildRecordsCsv({
    preset: p,
    params: defaultParams(p),
    records: [{ t: 4, s: 16, v: 0, a: NaN, path: 16, displacement: 16, motion: '停下并保持静止', status: 'singular' }]
  })
  assert.ok(!csv.includes('NaN'), 'CSV 里不应出现 NaN 字样')
  assert.ok(csv.includes('singular'))
  const line = csv.trim().split('\n').pop()
  assert.equal(line.split(',')[3], '', '加速度一列应为空')
})

/* ================================================================== */
/* 十二、绘图几何（纯函数）                                            */
/* ================================================================== */

test('运动-39 niceStep 只返回 1/2/5×10ⁿ', () => {
  for (const r of [0.03, 0.7, 3, 27, 800]) {
    const s = niceStep(r, 6)
    const mant = s / Math.pow(10, Math.floor(Math.log10(s)))
    assert.ok([1, 2, 5, 10].some((k) => Math.abs(mant - k) < 1e-9), `range=${r} 得到 ${s}`)
  }
})

test('运动-40 三图几何：三块面板、共享游标、正负面积分开着色', () => {
  const m = modelOf('reverse')
  const series = m.sampleSeries(0, 10, 240)
  const geo = buildTripleGeometry({
    series,
    t: 6,
    view: { tmin: 0, tmax: 10 },
    model: m,
    box: { width: 720, height: 540 },
    show: { tangent: true, area: true, cursor: true, labels: true }
  })
  assert.equal(geo.panels.length, 3)
  assert.deepEqual(geo.panels.map((p) => p.id), ['s', 'v', 'a'])
  assert.ok(geo.cursorX > geo.padL && geo.cursorX < 720)

  const vPanel = geo.panels.find((p) => p.id === 'v')
  // 0~6 之间速度先正后负，正负面积都要出现
  const signs = new Set(vPanel.areas.map((a) => a.sign))
  assert.ok(signs.has(1), '应有正面积')
  assert.ok(signs.has(-1), '应有负面积')

  // 位置图与速度图有切线，加速度图没有
  assert.ok(geo.panels.find((p) => p.id === 's').tangent)
  assert.ok(geo.panels.find((p) => p.id === 'v').tangent)
  assert.equal(geo.panels.find((p) => p.id === 'a').tangent, null)
})

test('运动-41 三图几何的切线斜率就是速度与加速度', () => {
  const m = modelOf('reverse')
  const series = m.sampleSeries(0, 10, 240)
  const t = 3
  const geo = buildTripleGeometry({
    series,
    t,
    view: { tmin: 0, tmax: 10 },
    model: m,
    box: { width: 720, height: 540 },
    show: { tangent: true, area: false, cursor: true, labels: false }
  })
  const st = m.stateAt(t)
  near(geo.panels[0].tangent.slope, st.v, 1e-9, '位置图切线斜率 = v')
  near(geo.panels[1].tangent.slope, st.a, 1e-9, '速度图切线斜率 = a')
})

test('运动-42 仿真几何：小车位置与箭头方向随状态变化', () => {
  const m = modelOf('reverse')
  const box = { width: 720, height: 220 }
  const g1 = buildSimulationGeometry({ state: m.stateAt(2), model: m, box })
  const g2 = buildSimulationGeometry({ state: m.stateAt(8), model: m, box })
  assert.ok(g1.car.x > g2.car.x, 't=2（s=12）应比 t=8（s=0）更靠右')
  assert.equal(g1.velocityArrow.dir, 1)
  assert.equal(g2.velocityArrow.dir, -1)
  assert.equal(g1.accelerationArrow.dir, -1)
})

test('运动-43 加速度不存在时不画加速度箭头', () => {
  const m = modelOf('braking')
  const g = buildSimulationGeometry({ state: m.stateAt(4), model: m, box: { width: 720, height: 220 } })
  assert.equal(g.accelerationArrow, null)
  assert.equal(g.accelerationLabel, '不存在')
})

/* ================================================================== */
/* 十三、v0.4.1 运动学专项修复回归                                     */
/* ================================================================== */

/** 像素 x → 时间（与几何层用同一组视角参数） */
function viewTimeAt(px, geo, m) {
  const W = geo.width
  const view = geo.view ?? { tmin: m.domain[0], tmax: m.domain[1] }
  return view.tmin + ((px - geo.padL) / (W - geo.padL - geo.padR)) * (view.tmax - view.tmin)
}

/** 取某个面板对应物理量在 t 处的真实值 */
function valueAt(id, m, t) {
  const st = m.stateAt(t)
  return id === 's' ? st.s : id === 'v' ? st.v : st.a
}

test('运动-44 三图曲线首点的像素坐标必须等于 sy.to(真实函数值)，不得被当作像素再映射一次', () => {
  // v0.4.0 的 bug：把 top-6 / top+panelH+6 这些**像素**当成函数值的裁剪范围传给
  // toPolylines，于是 sy.to() 收到「像素当数学值」的输入又映射一次。
  // 实测制动模型 a 面板首点偏了 22325 像素，整条曲线飞出画板。
  for (const id of ['braking', 'reverse', 'uniform', 'sine']) {
    const m = modelOf(id)
    const series = m.sampleSeries(0, m.domain[1], 180)
    const geo = buildTripleGeometry({
      series,
      t: 0,
      view: { tmin: 0, tmax: m.domain[1] },
      model: m,
      box: { width: 720, height: 540 },
      show: {}
    })
    for (const panel of geo.panels) {
      assert.ok(panel.lines.length > 0, `${id}/${panel.id} 应该有曲线`)
      const first = panel.lines[0].split(' ')[0].split(',').map(Number)
      const realFirst = panel.data[0]
      const expectY = panel.sy.to(realFirst)
      assert.ok(
        Math.abs(first[1] - expectY) < 0.02,
        `${id}/${panel.id} 首点 y=${first[1]}，sy.to(${realFirst})=${expectY}`
      )
      // 逐点检查（保留两位小数，容差 0.1px）。
      // 注意每段只含该段内的采样点，所以用时间反查真实值，不能直接用下标。
      for (const line of panel.lines) {
        for (const pt of line.split(' ')) {
          const [px, py] = pt.split(',').map(Number)
          const tAt = viewTimeAt(px, geo, m)
          const real = valueAt(panel.id, m, tAt)
          if (!Number.isFinite(real)) continue
          assert.ok(
            Math.abs(py - panel.sy.to(real)) < 0.1,
            `${id}/${panel.id} t≈${tAt.toFixed(3)} 的像素 ${py} 与真实值 ${real} 的映射不一致`
          )
        }
      }
      // 每个点都必须落在面板的 y 轴范围内（数学裁剪之后）
      for (const line of panel.lines) {
        for (const pt of line.split(' ')) {
          const y = Number(pt.split(',')[1])
          assert.ok(
            y >= panel.top - 0.5 && y <= panel.top + panel.height + 0.5,
            `${id}/${panel.id} 的点 y=${y} 超出面板 [${panel.top}, ${panel.top + panel.height}]`
          )
        }
      }
    }
  }
})

test('运动-45 制动模型 t=0 时 s=0 / v=8 / a=−2 分别落在三张图的正确位置', () => {
  const m = modelOf('braking')
  const series = m.sampleSeries(0, 10, 240)
  const geo = buildTripleGeometry({
    series,
    t: 0,
    view: { tmin: 0, tmax: 10 },
    model: m,
    box: { width: 720, height: 540 },
    show: { area: false, tangent: false, labels: false }
  })
  const st = m.stateAt(0)
  assert.equal(st.s, 0)
  assert.equal(st.v, 8)
  assert.equal(st.a, -2)

  const sP = geo.panels.find((p) => p.id === 's')
  const vP = geo.panels.find((p) => p.id === 'v')
  const aP = geo.panels.find((p) => p.id === 'a')

  // s = 0 应落在该面板的零线上
  const s0 = sP.lines[0].split(' ')[0].split(',').map(Number)
  near(s0[1], sP.zeroY, 0.02, '制动 s(0) = 0 应落在零线上')

  // v = 8 应在 y 轴范围内且不等于零线
  const v0 = vP.lines[0].split(' ')[0].split(',').map(Number)
  near(v0[1], vP.sy.to(8), 0.02, 'v(0) = 8 的位置')
  assert.ok(v0[1] < vP.zeroY - 5, 'v(0) = 8 > 0，应在零线上方')

  // a = −2 应在零线下方
  const a0 = aP.lines[0].split(' ')[0].split(',').map(Number)
  near(a0[1], aP.sy.to(-2), 0.02, 'a(0) = −2 的位置')
  assert.ok(a0[1] > aP.zeroY + 5, 'a(0) = −2 < 0，应在零线下方')
})

test('运动-46 分段点处加速度曲线真的断开：采样列在 t* 处是 NaN，且不跨段连线', () => {
  const m = modelOf('braking')
  const series = m.sampleSeries(0, 10, 240)
  const idx = series.ts.findIndex((x) => Math.abs(x - 4) < 1e-9)
  assert.ok(idx > 0, '分段点必须作为采样点出现')
  assert.ok(Number.isNaN(series.a[idx]), 't* 处的加速度必须是 NaN（不存在）')

  // 加速度面板必须分成两段：左边 −2 一段，右边 0 一段
  const geo = buildTripleGeometry({
    series,
    t: 0,
    view: { tmin: 0, tmax: 10 },
    model: m,
    box: { width: 720, height: 540 },
    show: {}
  })
  const aP = geo.panels.find((p) => p.id === 'a')
  assert.equal(aP.lines.length, 2, '加速度曲线应被 t* 切成两段，不能跨段连线')
  assert.ok(aP.gaps.length >= 1, '应有分段点标记')
  near(aP.gaps[0], aP.sy ? aP.gaps[0] : 0, 0.001, '分段点横坐标必须存在')
})

test('运动-47 分段点处加速度不存在，但 ∫a dt 仍然成立（t=4 与 t=6 都是 −8）', () => {
  const m = modelOf('braking')
  // t=4 是分段点本身，t=6 在分段之后
  near(m.integralATo(4), -8, 1e-9, '∫₀⁴ a dt 应为 −8')
  near(m.integralATo(6), -8, 1e-9, '∫₀⁶ a dt 应为 −8')
  near(m.integralATo(2), -4, 1e-9, '∫₀² a dt 应为 −4')
  // 但状态读数在 t=4 处必须仍然报「加速度不存在」
  assert.ok(Number.isNaN(m.stateAt(4).a))
  assert.equal(m.stateAt(4).status, 'singular')
})

test('运动-48 位置可导但速度不可导：t* 处 s′ 存在、v′ 不存在', () => {
  const m = modelOf('braking')
  const c = m.verifyClosure(4)
  assert.equal(c.positionDifferentiable, true, '位置在 t* 处可导')
  assert.equal(c.velocityDifferentiable, false, '速度在 t* 处不可导')

  const rowS = c.rows.find((r) => r.id === 'v=s′')
  assert.ok(rowS.numeric !== null, 'v = s′ 的数值一侧必须给得出来')
  near(rowS.exact, 0, 1e-12)
  near(rowS.numeric, 0, 1e-4, '分段点用不对称差商，s′ 应可靠地给出 0')

  const rowA = c.rows.find((r) => r.id === 'a=v′')
  assert.equal(rowA.exact, null, 'a(t*) 不存在')
  assert.equal(rowA.numeric, null, 'v′(t*) 不存在，不能给数值')

  const rowV = c.rows.find((r) => r.id === 'Δv=∫a')
  near(rowV.exact, -8, 1e-12)
  near(rowV.numeric, -8, 1e-9, '闭环里 ∫a 也必须给出 −8')
})

test('运动-49 numericFirstDerivative 尊重 opts.h；步长非法时返回无效状态而不是 NaN', () => {
  const m = modelOf('uniform-accel')
  const sFn = (x) => m.stateAt(x).s
  for (const h of [1e-2, 1e-3, 1e-4]) {
    const r = numericFirstDerivative(sFn, 2, { h })
    assert.equal(r.ok, true)
    assert.equal(r.h, h, `必须真的用给定的步长 ${h}`)
    assert.ok(Number.isFinite(r.value))
  }
  // 不同步长给出不同的读数 —— 这正是「固定步长差商不是导数」的证据
  const a = numericFirstDerivative(sFn, 2, { h: 1e-1 })
  const b = numericFirstDerivative(sFn, 2, { h: 1e-5 })
  assert.notEqual(a.value, b.value)

  for (const bad of [0, -0, NaN, Infinity, -Infinity]) {
    const r = numericFirstDerivative(sFn, 2, { h: bad })
    assert.equal(r.ok, false, `步长 ${bad} 必须被拒绝`)
    assert.equal(r.value, null)
    assert.ok(r.note.length > 0)
  }
  // 浮点分辨率：x ± h === x
  const r2 = numericFirstDerivative((x) => x, 1e16, { h: 1 })
  assert.equal(r2.ok, false)
  assert.equal(r2.value, null)
  assert.ok(/浮点分辨率/.test(r2.note))
})

test('运动-50 secondDerivative 尊重 opts.h，非法步长同样拒绝', () => {
  const m = modelOf('uniform-accel')
  const sFn = (x) => m.stateAt(x).s
  for (const h of [1e-2, 1e-3]) {
    const r = secondDerivative(sFn, 2, { h, fixed: true })
    assert.equal(r.ok, true)
    assert.equal(r.h, h)
  }
  for (const bad of [0, NaN, Infinity]) {
    const r = secondDerivative(sFn, 2, { h: bad })
    assert.equal(r.ok, false)
    assert.equal(r.value, null)
  }
  const r2 = secondDerivative((x) => x, 1e16, { h: 1 })
  assert.equal(r2.ok, false)
})

test('运动-51 cumulativeIntegral 失败后不得把剩余数组保留为 0', () => {
  // f 在 x ≥ 0.5 处无定义
  const r = cumulativeIntegral((x) => (x < 0.5 ? 1 : NaN), [0, 0.2, 0.4, 0.6, 0.8, 1], {})
  assert.equal(r.ok, false)
  near(r.values[1], 0.2, 1e-9)
  near(r.values[2], 0.4, 1e-9)
  for (let i = 3; i < r.values.length; i += 1) {
    assert.equal(r.values[i], null, `第 ${i} 个点应为 null 而不是 0`)
  }
  assert.ok(r.failIndex >= 3)
})

test('运动-52 禁止把无定义值静默替换为 0（采样列同理）', () => {
  // 构造一个有间断的模型：v 在 [4,10] 上恒为 0，分段点处 a 为 NaN
  const m = modelOf('braking')
  const series = m.sampleSeries(0, 10, 120)
  // 加速度列在分段点必须是 NaN，不能被 0 填上
  assert.ok(series.a.some((x) => Number.isNaN(x)), '加速度列必须保留 NaN，不能补 0')
  // 位置与速度列不允许出现 NaN（它们处处有定义）
  assert.ok(series.s.every((x) => Number.isFinite(x)))
  assert.ok(series.v.every((x) => Number.isFinite(x)))
})

test('运动-53 高频积分不得被混叠骗成 2：∫₀¹(1+cos 3200πt)dt = 1', () => {
  const r = integrateAdaptive((t) => 1 + Math.cos(3200 * Math.PI * t), 0, 1, { tol: 1e-10 })
  assert.equal(r.ok, true)
  near(r.value, 1, 1e-9, '正确值是 1，不是 2')
  // 纯高频项积分应为 0
  const r2 = integrateAdaptive((t) => Math.cos(3200 * Math.PI * t), 0, 1, { tol: 1e-10 })
  assert.ok(r2.value === null || Math.abs(r2.value) < 1e-9)
})

test('运动-54 深度或预算耗尽时不得报告正常成功', () => {
  // 无定义点让积分失败，状态必须明确
  const bad = integrateAdaptive((x) => (x === 0.5 ? NaN : 1 / (x - 0.5) ** 2), 0, 1, { tol: 1e-10 })
  assert.equal(bad.ok, false)
  assert.ok(['failed', 'exhausted', 'uncertain'].includes(bad.status))
  assert.equal(bad.value, null)

  // 奇点：1/x² 在 [−1,1]
  const sing = integrateAdaptive((x) => 1 / (x * x), -1, 1, { tol: 1e-10 })
  assert.equal(sing.ok, false)
  assert.equal(sing.value, null)
})

test('运动-55 时间超出模型定义域时必须返回明确状态，且不产生负的累计路程', () => {
  const m = modelOf('reverse')
  const st = m.stateAt(20)
  assert.equal(st.status, 'undefined')
  assert.equal(st.s, null)
  assert.equal(st.v, null)
  assert.ok(/超出模型定义域/.test(st.note))

  assert.equal(m.pathTo(20), null, '越界的路程必须返回 null，不能是负值')
  assert.equal(m.integralVTo(-1), null)
  assert.equal(m.integralATo(99), null)

  // 定义域内路程恒非负且单调
  let prev = 0
  for (let t = 0; t <= 10; t += 0.25) {
    const p = m.pathTo(t)
    assert.ok(p !== null && p >= prev - 1e-9, `t=${t} 的路程 ${p} 不能小于 ${prev}`)
    prev = p
  }
})

test('运动-56 位移 / 路程 / 速度增量都相对于物理初始时刻，不随视图缩放重新归零', () => {
  const m = modelOf('reverse')
  // 视图左端在 t = 5（不是 t0 = 0）
  const series = m.sampleSeries(5, 10, 60)
  const i5 = series.ts.findIndex((x) => Math.abs(x - 5) < 1e-9)
  assert.ok(i5 >= 0)
  // t = 5 处的位移应当是 s(5) − s(0) = 15，而不是「从视图左端算起的 0」
  near(series.displacement[i5], m.stateAt(5).s - m.stateAt(0).s, 1e-6, '位移必须从物理 t₀ 算起')
  near(series.path[i5], 17, 0.2, 't=5 时路程应为 17（先走到 16，再回退 1）')
  assert.notEqual(series.displacement[0], 0, '视图左端的位移不应被重新归零')
})

test('运动-57 加速度区域在变号处插入零点，不留填色缺口', () => {
  const m = modelOf('reverse')
  const series = m.sampleSeries(0, 10, 200)
  const geo = buildTripleGeometry({
    series,
    t: 6,
    view: { tmin: 0, tmax: 10 },
    model: m,
    box: { width: 720, height: 540 },
    show: { area: true, tangent: false, labels: false }
  })
  const vP = geo.panels.find((p) => p.id === 'v')
  // 速度在 t = 4 变号：正面积与负面积两块都要有，且相互衔接
  assert.ok(vP.areas.length >= 2)
  const signs = vP.areas.map((a) => a.sign)
  assert.ok(signs.includes(1) && signs.includes(-1))
  // 每一块路径都必须回到零线闭合
  for (const a of vP.areas) {
    assert.ok(a.path.startsWith('M '), '面积路径必须以 M 开头')
    assert.ok(a.path.endsWith('Z'), '面积路径必须闭合')
  }
})

test('运动-58 静止 / 制动结束 / 起步 / 瞬时静止必须区分，定义域端点也要判对', () => {
  const braking = modelOf('braking')
  assert.equal(stationaryKindAt(braking, 4).kind, 'stopping')
  assert.equal(stationaryKindAt(braking, 6).kind, 'interval')
  // 定义域终点附近：still 停下，不是折返
  const sk = stationaryKindAt(braking, 10)
  assert.ok(['interval', 'stopping'].includes(sk.kind), `t=tmax 处应为持续静止类，实际 ${sk.kind}`)

  const rest = modelOf('rest')
  assert.equal(stationaryKindAt(rest, 5).kind, 'interval')

  const cubic = modelOf('cubic')
  // t = 0 是定义域起点、速度恰为 0、随后开始运动 ⇒ 起步
  assert.equal(stationaryKindAt(cubic, 0).kind, 'starting')

  const reverse = modelOf('reverse')
  assert.equal(stationaryKindAt(reverse, 4).kind, 'turning')
})

test('运动-59 CSV 每行自带预设与参数快照，跨参数分组输出', () => {
  const p = presetById('uniform')
  const records = [
    { t: 1, s: 5, v: 5, a: 0, path: 5, displacement: 5, motion: '匀速', status: 'ok',
      presetId: 'uniform', presetName: '匀速直线运动', params: { speed: 5 } },
    { t: 2, s: 6, v: 3, a: 0, path: 6, displacement: 6, motion: '匀速', status: 'ok',
      presetId: 'uniform', presetName: '匀速直线运动', params: { speed: 3 } }
  ]
  const csv = buildRecordsCsv({ preset: p, params: { speed: 5 }, records })
  // 两组参数必须各有一段分组注释，且数值不同
  assert.ok(csv.includes('速度 v=5'), `第一组参数应写进 CSV，实际：\n${csv}`)
  assert.ok(csv.includes('速度 v=3'), '第二组参数')
  assert.ok(csv.includes('分组'), '跨参数时必须分组')
  assert.ok(csv.includes('不同的预设 / 参数'), '必须提示跨参数')
  // 分组注释必须出现在数据行之前
  const g1 = csv.indexOf('速度 v=5')
  const g2 = csv.indexOf('速度 v=3')
  assert.ok(g2 > g1, '第二组注释应在第一组之后')
})

test('运动-60 教学文字：路程与位移的关系分三种情形，且不再说匀加速是唯一闭式解', () => {
  const text = JSON.stringify(theory) + JSON.stringify(presets)
  assert.ok(text.includes('路程等于位移的绝对值'), '必须写明不变号（负速度）时路程 = |位移|')
  // 正确表述是「不是唯一」，错误表述是「是唯一」。"不是唯一" 里也含 "唯一"，
  // 所以用正则排除正向断言，而不是子串匹配（否则会误伤正确句子）。
  assert.ok(!/是唯一(?!的?情境|一个)/.test(text) || /不是唯一/.test(text), '不得正向断言「是唯一」')
  assert.ok(!/唯一一个「/.test(text), '不得出现「唯一一个『…全部有闭式』」这类断言')
  assert.ok(/不是[^。]{0,10}唯一/.test(text), '必须明确写出「匀加速不是唯一有闭式解的情形」')
  // 误差说明必须提到 1/4 与 1/3 次方，且不能断言二阶更小
  assert.ok(text.includes('1/4') || text.includes('¼') || text.includes('ε^(1/4)'), '应说明 ε 的 1/4 次方')
  assert.ok(!text.includes('最优步长比一阶差分更小'), '不得断言二阶最优步长必然更小')
})

test('运动-61 误差未下降不等于舍入误差占主导（文案不得这样断言）', () => {
  const text = JSON.stringify(theory) + JSON.stringify(presets)
  assert.ok(
    !text.includes('说明舍入误差已经开始主导'),
    '「误差没有下降 ⇒ 舍入误差主导」是错误推断，必须删除'
  )
})

test('运动-62 相对判零只用于数值估计，不得直接断言「物体静止」或「函数恒为零」', () => {
  // 极慢的运动：v 很小但不为 0
  const tiny = createKinematics({
    kind: 'A',
    analytic: true,
    domain: [0, 10],
    s: (t) => 1e-6 * t,
    v: () => 1e-6,
    a: () => 0
  })
  const st = tiny.stateAt(5)
  assert.ok(Math.abs(st.v) > 0, '速度确实不为 0')
  const cls = classifyMotion(st.v, st.a, tiny.scales)
  // 只有「可忽略」这一种说法，不能直接 label 成「静止」
  assert.notEqual(cls.label, '静止')
})
