/**
 * 二维抛体运动内核单元测试（不依赖浏览器 / Vue / DOM）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createProjectile,
  numericOptimalAngle,
  optimalAngle,
  projectileSolution,
  rangeAtAngle,
  slopeAt,
  trajectoryY
} from '../src/core/projectile.js'
import {
  buildRangeChart,
  buildSeriesChart,
  buildTrajectoryScene
} from '../src/graphics/projectilePainter.js'
import { presets, presetById } from '../src/experiments/projectile/presets.js'
import { theory } from '../src/experiments/projectile/theory.js'
import { analyzeProjectile } from '../src/experiments/projectile/useProjectile.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

const STD = { v0: 20, angleDeg: 45, h0: 0, g: 9.8 }

/* ================================================================== */
/* 一、标准斜抛                                                        */
/* ================================================================== */

test('抛体-01 标准 45° 斜抛：飞行时间、最高高度、射程', () => {
  const s = projectileSolution(STD)
  assert.equal(s.ok, true)
  // T = 2 v0 sin45 / g
  near(s.flightTime, (2 * 20 * Math.SQRT1_2) / 9.8, 1e-9, '飞行时间')
  // H = v0² sin²45 / (2g)
  near(s.apexHeight, (400 * 0.5) / (2 * 9.8), 1e-9, '最大高度')
  // R = v0² sin90 / g
  near(s.range, 400 / 9.8, 1e-9, '射程')
  near(s.apexTime, s.flightTime / 2, 1e-9, '最高点在飞行时间的一半处')
})

test('抛体-02 水平速度恒定、竖直速度线性变化', () => {
  const m = createProjectile(STD)
  const a = m.stateAt(0.5)
  const b = m.stateAt(1.5)
  near(a.vx, b.vx, 1e-12, '水平速度不随时间变')
  near(a.vx, 20 * Math.SQRT1_2, 1e-9)
  // vy 每秒减小 g
  near(a.vy - b.vy, 9.8, 1e-9, '竖直速度每秒减小 g')
  // 加速度恒定
  near(a.ay, -9.8, 1e-12)
  assert.equal(a.ax, 0)
})

test('抛体-03 最高点：竖直速度为 0，水平速度不为 0', () => {
  const m = createProjectile(STD)
  const s = m.solution
  const at = m.stateAt(s.apexTime)
  near(at.vy, 0, 1e-9, '最高点竖直速度为 0')
  near(at.vx, 20 * Math.SQRT1_2, 1e-9, '水平速度不变')
  near(at.speed, 20 * Math.SQRT1_2, 1e-9, '速率等于水平速度')
  near(at.y, s.apexHeight, 1e-9)
})

test('抛体-04 位置与速度必须满足 v = ds/dt 与 a = dv/dt', () => {
  const m = createProjectile(STD)
  const h = 1e-6
  for (const t of [0.3, 1, 2]) {
    const before = m.stateAt(t - h)
    const after = m.stateAt(t + h)
    const mid = m.stateAt(t)
    near((after.x - before.x) / (2 * h), mid.vx, 1e-6, `t=${t} 时 dx/dt = vx`)
    near((after.y - before.y) / (2 * h), mid.vy, 1e-6, `t=${t} 时 dy/dt = vy`)
    const vb = m.stateAt(t - h)
    const va = m.stateAt(t + h)
    near((va.vy - vb.vy) / (2 * h), -9.8, 1e-5, `t=${t} 时 dvy/dt = -g`)
  }
})

/* ================================================================== */
/* 二、退化与特殊情形                                                  */
/* ================================================================== */

test('抛体-05 平抛：竖直方向就是自由落体', () => {
  const s = projectileSolution({ v0: 12, angleDeg: 0, h0: 20, g: 9.8 })
  near(s.vy0, 0, 1e-12, '竖直初速度为 0')
  near(s.flightTime, Math.sqrt((2 * 20) / 9.8), 1e-9, 'T = √(2h/g)')
  near(s.apexHeight, 20, 1e-12, '最高点就是出发点')
  assert.equal(s.apexTime, null, '没有「上升段」，最高点时刻不适用')
  near(s.range, 12 * s.flightTime, 1e-9)
})

test('抛体-06 平抛与自由落体落地时间相同', () => {
  const a = projectileSolution({ v0: 12, angleDeg: 0, h0: 20, g: 9.8 })
  const b = projectileSolution({ v0: 0, angleDeg: 0, h0: 20, g: 9.8 })
  near(a.flightTime, b.flightTime, 1e-12, '落地时间只由高度决定')
})

test('抛体-07 竖直上抛：水平速度精确为 0，射程为 0（不得有浮点残差）', () => {
  const s = projectileSolution({ v0: 15, angleDeg: 90, h0: 0, g: 9.8 })
  assert.equal(s.vx, 0, 'cos(90°) 的浮点残差必须被归零')
  assert.equal(s.range, 0, '竖直运动没有水平射程')
  assert.equal(s.vertical, true)
  near(s.apexHeight, (15 * 15) / (2 * 9.8), 1e-9)
  near(s.flightTime, (2 * 15) / 9.8, 1e-9)
  // 落地速度与抛出速度等大反向
  near(s.landingSpeed, 15, 1e-9)
  near(s.landingVy, -15, 1e-9)
})

test('抛体-08 自由落体：v0 = 0', () => {
  const s = projectileSolution({ v0: 0, angleDeg: 0, h0: 25, g: 9.8 })
  assert.equal(s.vx, 0)
  assert.equal(s.range, 0)
  near(s.flightTime, Math.sqrt((2 * 25) / 9.8), 1e-9)
  near(s.landingSpeed, Math.sqrt(2 * 9.8 * 25), 1e-9)
})

test('抛体-09 初始静止在地面：飞行时间为 0', () => {
  const s = projectileSolution({ v0: 0, angleDeg: 0, h0: 0, g: 9.8 })
  assert.equal(s.ok, true)
  assert.equal(s.flightTime, 0)
  assert.equal(s.range, 0)
  assert.equal(s.degenerate, true)
  const m = createProjectile({ v0: 0, angleDeg: 0, h0: 0, g: 9.8 })
  const st = m.stateAt(0)
  assert.equal(st.x, 0)
  assert.equal(st.y, 0)
})

test('抛体-10 非法参数被拒绝', () => {
  const bad = [
    { v0: -1, angleDeg: 45, h0: 0, g: 9.8 },
    { v0: 20, angleDeg: -5, h0: 0, g: 9.8 },
    { v0: 20, angleDeg: 95, h0: 0, g: 9.8 },
    { v0: 20, angleDeg: 45, h0: -1, g: 9.8 },
    { v0: 20, angleDeg: 45, h0: 0, g: 0 },
    { v0: 20, angleDeg: 45, h0: 0, g: -9.8 },
    { v0: NaN, angleDeg: 45, h0: 0, g: 9.8 }
  ]
  for (const spec of bad) {
    const s = projectileSolution(spec)
    assert.equal(s.ok, false, `${JSON.stringify(spec)} 应被拒绝`)
    assert.ok(s.note.length > 0)
    const m = createProjectile(spec)
    assert.equal(m.ok, false)
    assert.equal(m.stateAt(1).status, 'undefined')
  }
})

/* ================================================================== */
/* 三、落地边界                                                        */
/* ================================================================== */

test('抛体-11 落地之后模型结束，不得穿透地面', () => {
  const m = createProjectile(STD)
  const T = m.solution.flightTime
  const after = m.stateAt(T + 1)
  assert.equal(after.status, 'landed')
  assert.equal(after.y, 0, '落地后位置钉在地面')
  near(after.x, m.solution.range, 1e-9, '不会越过落地点')
  assert.equal(after.speed, 0, '落地后速度归零')
  assert.ok(/落地/.test(after.note))
})

test('抛体-12 落地时刻 y = 0（浮点误差被清理）', () => {
  const m = createProjectile(STD)
  const T = m.solution.flightTime
  const at = m.stateAt(T)
  near(at.y, 0, 1e-9, '落地时刻 y 应精确为 0')
  assert.ok(at.y >= 0, '不得出现极小负高度')
})

test('抛体-13 t < 0 超出模型范围', () => {
  const m = createProjectile(STD)
  assert.equal(m.stateAt(-0.1).status, 'out-of-range')
  assert.equal(m.stateAt(-0.1).x, null)
})

test('抛体-14 全程位置不低于地面（采样检查）', () => {
  const m = createProjectile({ v0: 18, angleDeg: 25, h0: 5, g: 9.8 })
  const tr = m.sampleTrajectory(200)
  assert.ok(tr.ys.every((y) => Number.isFinite(y) && y >= -1e-9), '全程 y 不得为负')
})

/* ================================================================== */
/* 四、轨迹方程                                                        */
/* ================================================================== */

test('抛体-15 参数方程与轨迹方程一致', () => {
  const s = projectileSolution({ v0: 20, angleDeg: 35, h0: 8, g: 9.8 })
  const m = createProjectile({ v0: 20, angleDeg: 35, h0: 8, g: 9.8 })
  for (const t of [0.2, 0.5, 1, 1.5]) {
    const st = m.stateAt(t)
    const tr = trajectoryY(s, st.x)
    assert.equal(tr.ok, true)
    near(tr.y, st.y, 1e-9, `t=${t} 处轨迹方程与参数方程应一致`)
  }
})

test('抛体-16 竖直运动时轨迹方程不适用', () => {
  const s = projectileSolution({ v0: 15, angleDeg: 90, h0: 0, g: 9.8 })
  const r = trajectoryY(s, 0)
  assert.equal(r.kind, 'vertical', '竖直运动的轨迹是竖直线')
  const bad = trajectoryY(s, 3)
  assert.equal(bad.ok, false, 'x ≠ 0 时轨迹上没有这个点')
  assert.ok(/竖直线/.test(bad.note))
})

test('抛体-17 切线斜率：三种情形分开处理', () => {
  const s = projectileSolution(STD)
  // 正常：斜率有限
  const a = slopeAt(s, 0)
  assert.equal(a.kind, 'finite')
  near(a.slope, Math.tan(Math.PI / 4), 1e-9)
  // 最高点：斜率为 0
  const b = slopeAt(s, s.apexTime)
  near(b.slope, 0, 1e-9, '最高点切线水平')

  // 竖直上抛：垂直切线，斜率不存在（不是无穷大）
  const v = projectileSolution({ v0: 15, angleDeg: 90, h0: 0, g: 9.8 })
  const c = slopeAt(v, 0.3)
  assert.equal(c.kind, 'vertical')
  assert.equal(c.slope, null, '不得给出有限斜率')
  assert.ok(/垂直/.test(c.note))

  // 速度为零：无法定义
  const z = projectileSolution({ v0: 0, angleDeg: 0, h0: 5, g: 9.8 })
  const d = slopeAt(z, 0)
  assert.equal(d.kind, 'degenerate')
  assert.equal(d.slope, null)
})

/* ================================================================== */
/* 五、射程、位移、路程                                                */
/* ================================================================== */

test('抛体-18 累计路程非负、单调不减，且不小于位移的模', () => {
  const m = createProjectile(STD)
  const T = m.solution.flightTime
  let prev = -Infinity
  for (let i = 0; i <= 20; i += 1) {
    const t = (T * i) / 20
    const L = m.pathLength(t).value
    assert.ok(L >= 0, `t=${t} 路程非负`)
    assert.ok(L >= prev - 1e-9, `t=${t} 路程不得下降`)
    prev = L
    const st = m.stateAt(t)
    assert.ok(L >= st.displacement - 1e-6, `t=${t} 路程应不小于位移的模`)
  }
})

test('抛体-19 落地时路程大于射程（直线最短）', () => {
  const m = createProjectile(STD)
  const T = m.solution.flightTime
  const L = m.pathLength(T).value
  assert.ok(L > m.solution.range, '沿抛物线的长度大于水平射程')
  near(L / m.solution.range, 1.148, 0.01, '45° 抛物线的弧长约为射程的 1.15 倍')
})

test('抛体-20 h0 = 0 时落地点位移的模 = 射程；h0 > 0 时不等', () => {
  const a = createProjectile(STD)
  near(a.stateAt(a.solution.flightTime).displacement, a.solution.range, 1e-9, 'h0=0 时两者相等（巧合）')

  const b = createProjectile({ v0: 20, angleDeg: 45, h0: 10, g: 9.8 })
  const land = b.stateAt(b.solution.flightTime)
  assert.ok(Math.abs(land.displacement - b.solution.range) > 1, 'h0>0 时两者不相等')
  near(land.displacement, Math.hypot(land.x, 10), 1e-9, '位移的模应从抛出点算起')
})

/* ================================================================== */
/* 六、最优抛射角                                                      */
/* ================================================================== */

test('抛体-21 等高抛射：最优角恰为 45°', () => {
  const o = optimalAngle(20, 0, 9.8)
  near(o.angleDeg, 45, 1e-12)
  assert.equal(o.at45, true)
  near(o.range, 400 / 9.8, 1e-9, 'Rmax = v0²/g')
  // 45° 的射程确实大于 30° 与 60°
  assert.ok(rangeAtAngle(20, 45, 0, 9.8) >= rangeAtAngle(20, 30, 0, 9.8) - 1e-9)
  assert.ok(rangeAtAngle(20, 45, 0, 9.8) >= rangeAtAngle(20, 60, 0, 9.8) - 1e-9)
  // 30° 与 60° 射程相同
  near(rangeAtAngle(20, 30, 0, 9.8), rangeAtAngle(20, 60, 0, 9.8), 1e-9)
})

test('抛体-22 高处抛射：最优角 < 45°，且公式与数值一致', () => {
  const o = optimalAngle(20, 15, 9.8)
  assert.equal(o.ok, true)
  assert.ok(o.angleDeg < 45, 'h₀ > 0 时最优角小于 45°')
  near(o.angleDeg, (Math.atan(20 / Math.sqrt(400 + 2 * 9.8 * 15)) * 180) / Math.PI, 1e-12)
  near(o.range, (20 / 9.8) * Math.sqrt(400 + 2 * 9.8 * 15), 1e-9, 'Rmax 公式')

  const n = numericOptimalAngle(20, 15, 9.8)
  near(n.angleDeg, o.angleDeg, 1e-4, '独立数值最优角应一致')
  near(n.range, o.range, 1e-4, '最优射程应一致')
})

test('抛体-23 h0 越大，最优角越小（单调下降）', () => {
  let prev = 90
  for (const h0 of [0, 1, 5, 10, 20, 50]) {
    const o = optimalAngle(20, h0, 9.8)
    assert.ok(o.angleDeg < prev + 1e-9, `h₀=${h0} 时最优角应不大于上一档`)
    prev = o.angleDeg
  }
})

test('抛体-24 最优角与 g 无关（h0 = 0 时）', () => {
  for (const g of [1.62, 9.8, 24.8]) {
    near(optimalAngle(20, 0, g).angleDeg, 45, 1e-9, `g=${g} 时最优角仍是 45°`)
  }
})

test('抛体-25 v0 = 0 时最优角没有意义（射程恒为 0）', () => {
  const o = optimalAngle(0, 10, 9.8)
  assert.equal(o.ok, true)
  assert.equal(o.range, 0)
  assert.equal(o.degenerate, true)
})

/* ================================================================== */
/* 七、绘图坐标转换                                                    */
/* ================================================================== */

test('抛体-26 二维场景必须等比例（横纵 1 m 对应同样像素）', () => {
  const m = createProjectile(STD)
  const tr = m.sampleTrajectory(120)
  const g = buildTrajectoryScene({
    trajectory: tr,
    solution: m.solution,
    box: { width: 700, height: 400 },
    current: m.stateAt(1)
  })
  assert.equal(g.equalAspect, true)
  near(g.pxPerMeter.x, g.pxPerMeter.y, 1e-9, '横纵比例必须一致')
})

test('抛体-27 轨迹像素坐标与几何映射一致', () => {
  const m = createProjectile(STD)
  const tr = m.sampleTrajectory(60)
  const g = buildTrajectoryScene({ trajectory: tr, solution: m.solution, box: { width: 600, height: 360 } })
  const pts = g.path.split(' ').map((s) => s.split(',').map(Number))
  assert.ok(pts.length > 10)
  // 第一个点应是抛出点（x=0, y=h0=0）
  near(pts[0][0], g.sx.to(0), 0.02)
  near(pts[0][1], g.sy.to(0), 0.02)
  // 最高点的像素应与 sy.to(apexHeight) 一致
  const apex = g.landmarks.find((l) => l.kind === 'apex')
  near(apex.py, g.sy.to(m.solution.apexHeight), 0.5)
})

test('抛体-28 时间序列图的像素坐标正确', () => {
  const m = createProjectile(STD)
  const vel = m.sampleVelocity(60)
  const g = buildSeriesChart({
    ts: vel.ts,
    ys: vel.vxs,
    yLabel: 'vx',
    tMin: 0,
    tMax: m.solution.flightTime,
    box: { width: 500, height: 200 },
    cursor: 1
  })
  // vx 恒定 ⇒ 曲线是水平的
  const pts = g.main.split(' ').map((s) => s.split(',').map(Number))
  const y0 = pts[0][1]
  assert.ok(pts.every((p) => Math.abs(p[1] - y0) < 0.02), 'vx-t 应是一条水平线')
})

test('抛体-29 R(θ) 图在 45° 处取最高（h0 = 0）', () => {
  const g = buildRangeChart({
    rangeFn: (a) => rangeAtAngle(20, a, 0, 9.8),
    currentAngle: 45,
    optimalAngle: 45,
    box: { width: 400, height: 220 }
  })
  assert.ok(g.optimal)
  near(g.optimal.deg, 45, 1e-12)
  // 45° 的 y 像素应最小（值最大）
  const vals = g.poly.split(' ').map((s) => Number(s.split(',')[1]))
  assert.ok(Math.min(...vals) <= g.optimal.py + 0.5, '最高点在曲线上')
})

/* ================================================================== */
/* 八、倍速与状态                                                      */
/* ================================================================== */

test('抛体-30 同一时刻的读数与「怎么走到那里」无关', () => {
  const m = createProjectile(STD)
  const direct = m.stateAt(1.234)
  let acc = 0
  for (let i = 0; i < 1234; i += 1) acc += 0.001
  const walked = m.stateAt(acc)
  near(direct.x, walked.x, 1e-9)
  near(direct.y, walked.y, 1e-9)
  near(direct.speed, walked.speed, 1e-9)
})

/* ================================================================== */
/* 九、教学与预设                                                      */
/* ================================================================== */

test('抛体-31 至少 8 组预设，覆盖题目要求的七类', () => {
  assert.ok(presets.length >= 8, `至少 8 组，实际 ${presets.length}`)
  const ids = presets.map((p) => p.id)
  for (const need of ['standard45', 'horizontal', 'verticalUp', 'freeFall', 'angles', 'highLaunch', 'moon', 'compare']) {
    assert.ok(ids.includes(need), `缺少预设 ${need}`)
  }
})

test('抛体-32 思考题至少 10 道，覆盖分解/最高点/最优角/路程', () => {
  assert.ok(theory.questions.length >= 10, `至少 10 道，实际 ${theory.questions.length}`)
  const text = JSON.stringify(theory)
  assert.ok(/分解/.test(text))
  assert.ok(/最高点/.test(text))
  assert.ok(/45°/.test(text))
  assert.ok(/路程/.test(text))
})

test('抛体-33 教学文案不把「最高点速度」说成 0 速度', () => {
  const text = JSON.stringify(theory)
  assert.ok(/最高点[^。]{0,20}竖直速度为 0/.test(text) || /vy = 0/.test(text))
  assert.ok(/水平速度/.test(text))
})

test('抛体-34 analyzeProjectile 的纯函数入口可用', () => {
  const r = analyzeProjectile(STD)
  assert.equal(r.ok, true)
  near(r.solution.range, 400 / 9.8, 1e-9)
  assert.ok(Number.isFinite(r.pathLength(r.solution.flightTime).value))
  const bad = analyzeProjectile({ v0: -1, angleDeg: 45, h0: 0, g: 9.8 })
  assert.equal(bad.ok, false)
})

test('抛体-35 预设参数合法且能建立模型', () => {
  for (const p of presets) {
    const m = createProjectile({ v0: p.v0, angleDeg: p.angleDeg, h0: p.h0, g: p.g })
    assert.equal(m.ok, true, `${p.id} 应能建立模型`)
    assert.ok(m.solution.flightTime >= 0)
    assert.ok(m.solution.range >= 0)
    assert.ok(m.solution.apexHeight >= p.h0 - 1e-9, `${p.id} 最高点不应低于抛出点`)
  }
})

/* ================================================================== */
/* 十、v0.5.0 边界语义修复                                             */
/* ================================================================== */

test('抛体-36 slopeAt 的时间域与 stateAt 一致', () => {
  const sol = projectileSolution(STD)
  // v0.4.4 的 bug：负时间仍返回正常斜率
  const before = slopeAt(sol, -1)
  assert.equal(before.ok, false)
  assert.equal(before.kind, 'out-of-range')
  assert.equal(before.slope, null)
  // 与 stateAt 的判定保持一致
  const m = createProjectile(STD)
  assert.equal(m.stateAt(-1).status, 'out-of-range')
})

test('抛体-37 落地后斜率不存在；恰好落地时才给「落地前」斜率', () => {
  const sol = projectileSolution(STD)
  const T = sol.flightTime
  // v0.4.4 的 bug：T + 0.5 仍返回落地前斜率
  const after = slopeAt(sol, T + 0.5)
  assert.equal(after.ok, false)
  assert.equal(after.kind, 'landed')
  assert.equal(after.slope, null)

  // 恰好落地：可以给落地前瞬时斜率，但必须标成 landing
  const at = slopeAt(sol, T)
  assert.equal(at.ok, true)
  assert.equal(at.kind, 'landing', '必须与飞行中的 finite 区分')
  near(at.slope, -1, 1e-6, '45° 落地斜率为 −1')
})

test('抛体-38 pathLength 非法采样数必须拒绝，不得返回虚假成功', () => {
  const m = createProjectile(STD)
  for (const bad of [NaN, -1, 0, 1, Infinity, 'abc']) {
    const r = m.pathLength(1, { count: bad })
    assert.equal(r.ok, false, `count=${String(bad)} 应被拒绝`)
    assert.equal(r.value, null)
    assert.ok(r.note.length > 0)
  }
  // 合法值照常工作
  const ok = m.pathLength(1, { count: 500 })
  assert.equal(ok.ok, true)
  assert.ok(ok.value > 0)
  // t 本身非法同样拒绝
  assert.equal(m.pathLength(NaN).ok, false)
  assert.equal(m.pathLength(-1).ok, false)
})

test('抛体-39 v0 = 0 时不存在唯一最优角（解析与数值都必须说清楚）', () => {
  const a = optimalAngle(0, 10, 9.8)
  assert.equal(a.angleDeg, null, '解析侧不得给出角度')
  assert.equal(a.degenerate, true)
  assert.ok(/不存在唯一最优角/.test(a.note))

  const n = numericOptimalAngle(0, 10, 9.8)
  // v0.4.4 的 bug：返回 3.5e-11°
  assert.equal(n.angleDeg, null, '数值侧也不得给出一个具体角度')
  assert.equal(n.range, 0)
  assert.equal(n.degenerate, true)
})

test('抛体-40 竖直上抛最高点：速度为零 ⇒ 切线斜率不可用，但轨迹仍在竖直线上', () => {
  const sol = projectileSolution({ v0: 15, angleDeg: 90, h0: 0, g: 9.8 })
  const s = slopeAt(sol, sol.apexTime)
  assert.equal(s.ok, false)
  assert.equal(s.kind, 'degenerate', '速度向量为零 ⇒ 切线斜率无定义')
  assert.equal(s.slope, null)

  // 但几何轨迹是一条竖直线 —— 这两件事不能混为一谈
  const tr = trajectoryY(sol, 0)
  assert.equal(tr.kind, 'vertical')
  // 轨迹上除 x = 0 之外没有点
  assert.equal(trajectoryY(sol, 2).ok, false)
})
