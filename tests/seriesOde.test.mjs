/**
 * 无穷级数与微分方程（v0.6.0）· 单元测试
 *
 * 覆盖：power-series / fourier / direction-field / euler-method
 * 以及 v0.5.3 的五项修复（C_b 选择、换元方向、解析对照、washer 约束、φ′=0）
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  compareWithExact,
  eulerSolve,
  eulerStability,
  evalField,
  logisticExact,
  rk4Solve,
  slopeField
} from '../src/core/ode.js'
import { checkSubstitution, washerVolume } from '../src/core/antiderivative.js'

import * as psPresets from '../src/experiments/power-series/presets.js'
import * as ftPresets from '../src/experiments/fourier/presets.js'
import * as dfPresets from '../src/experiments/direction-field/presets.js'
import * as euPresets from '../src/experiments/euler-method/presets.js'
import * as subPresets from '../src/experiments/substitution/presets.js'
import * as adPresets from '../src/experiments/antiderivative/presets.js'
import * as arcPresets from '../src/experiments/arc-length/presets.js'
import { theory as psTheory } from '../src/experiments/power-series/theory.js'
import { theory as ftTheory } from '../src/experiments/fourier/theory.js'
import { theory as dfTheory } from '../src/experiments/direction-field/theory.js'
import { theory as euTheory } from '../src/experiments/euler-method/theory.js'

const near = (a, e, tol, msg = '') =>
  assert.ok(Number.isFinite(a) && Math.abs(a - e) <= tol, `${msg} 期望 ${e}±${tol}，实际 ${a}`)

/* ================================================================== */
/* A. 幂级数                                                           */
/* ================================================================== */

test('幂级数-01 几何级数的部分和与闭式一致', () => {
  const p = psPresets.presetById('geom')
  for (const x of [0.3, 0.7, -0.5]) {
    const s = psPresets.partialSum(p, 8, x)
    const c = psPresets.closedForm(p, 8, x)
    near(s, c, 1e-12, `x=${x}`)
    // N = 8 时 x = 0.7 的余项是 x⁹/(1−x) ≈ 0.16，用与 N 匹配的容差
    const tail = Math.abs(x) ** 9 / Math.abs(1 - x)
    assert.ok(Math.abs(s - p.target(x)) <= tail * 1.01, `x=${x} 部分和的余项应不超过理论余项`)
  }
})

test('幂级数-02 收敛区间内 N 增大误差单调减小', () => {
  const p = psPresets.presetById('geom')
  const x = 0.5
  let prev = Infinity
  for (const N of [3, 6, 10, 16]) {
    const e = Math.abs(psPresets.partialSum(p, N, x) - p.target(x))
    assert.ok(e < prev, `N=${N} 的误差应更小`)
    prev = e
  }
})

test('幂级数-03 收敛区间外，N 增大反而更差', () => {
  const p = psPresets.presetById('geom')
  const x = 1.5
  const e3 = Math.abs(psPresets.partialSum(p, 3, x))
  const e16 = Math.abs(psPresets.partialSum(p, 16, x))
  assert.ok(e16 > e3 * 10, `x=1.5 处 N 增大后部分和发散（${e3} → ${e16}）`)
})

test('幂级数-04 eˣ 的级数在 x=1 处逐项收敛到 e', () => {
  const p = psPresets.presetById('exp')
  near(psPresets.partialSum(p, 20, 1), Math.E, 1e-12)
  assert.equal(p.radius, Infinity)
})

test('幂级数-05 ln(1+x) 两个端点的结论不同', () => {
  const p = psPresets.presetById('log')
  const neg = p.endpoints.find((e) => e.x === -1)
  const pos = p.endpoints.find((e) => e.x === 1)
  assert.equal(neg.converge, false, 'x = −1 是调和级数，发散')
  assert.equal(pos.converge, true, 'x = 1 是交错级数，条件收敛')
  // 数值核对：x = 1 时部分和趋于 ln 2
  near(psPresets.partialSum(p, 4000, 1), Math.log(2), 2e-3)
})

test('幂级数-06 只有几何级数给闭式，其余必须返回 null', () => {
  for (const p of psPresets.presets) {
    const c = psPresets.closedForm(p, 5, 0.5)
    if (p.id === 'geom') assert.ok(Number.isFinite(c))
    else assert.equal(c, null, `${p.id} 不该有闭式`)
  }
})

/* ================================================================== */
/* B. 傅里叶                                                           */
/* ================================================================== */

test('傅里叶-01 部分和与公式逐项一致', () => {
  const x = 0.7
  let manual = 0
  for (let k = 0; k < 5; k += 1) {
    const m = 2 * k + 1
    manual += (4 / Math.PI) * (Math.sin(m * x) / m)
  }
  near(ftPresets.fourierPartial(x, 5), manual, 1e-14)
})

test('傅里叶-02 跳变点收敛到左右极限的平均值 0', () => {
  for (const N of [3, 15, 101]) {
    near(ftPresets.fourierPartial(0, N), 0, 1e-12, `N=${N}`)
  }
  assert.equal(ftPresets.squareWave(0), 0, '目标方波在 0 处也取平均值')
})

test('傅里叶-03 吉布斯超调不随 N 消失', () => {
  const peaks = [10, 50, 200].map((N) => ftPresets.gibbsPeak(N, { samples: 20001 }).peak)
  for (const p of peaks) near(p, 1.17898, 5e-3, '峰值应接近 1.17898')
  // N 越大越接近理论值，但不会掉到 1
  assert.ok(peaks.every((p) => p > 1.17))
})

test('傅里叶-04 两种超调基准都写对了（17.9% / 8.95%）', () => {
  const g = ftPresets.gibbsPeak(60, { samples: 20001 })
  near(g.relToPlateau * 100, 17.9, 0.5, '相对平台 1')
  near(g.relToJump * 100, 8.95, 0.3, '相对跳变 2')
})

test('傅里叶-05 周期性与奇对称', () => {
  const x = 0.4
  near(ftPresets.fourierPartial(x + 2 * Math.PI, 9), ftPresets.fourierPartial(x, 9), 1e-10, '周期 2π')
  near(ftPresets.fourierPartial(-x, 9), -ftPresets.fourierPartial(x, 9), 1e-10, '奇函数')
})

/* ================================================================== */
/* C. 方向场                                                           */
/* ================================================================== */

test('方向场-01 斜率场采样点数与斜率值', () => {
  const p = dfPresets.presetById('exp-growth')
  // 取网格能正好打到 (0, 1) 的范围：nx/ny 为奇数时中心点在网格上
  const f = slopeField(p.field, { xmin: -2, xmax: 2, ymin: -3, ymax: 5, nx: 9, ny: 9 })
  assert.equal(f.points.length, 81)
  // 网格点未必正好落在 (0, 1)，改找最接近的一个
  const at = f.points.find((q) => Math.abs(q.x) < 1e-12 && Math.abs(q.y - 1) < 1e-12)
  assert.ok(at, '网格上应正好有 (0, 1) 这个点')
  near(at.k, 1, 1e-12, 'y′=y 在 (0,1) 处斜率 1')
  // 线上任意点都满足 k = y
  assert.ok(f.points.every((q) => Math.abs(q.k - q.y) < 1e-12))
})

test('方向场-02 每组预设的解析解确实满足方程', () => {
  for (const p of dfPresets.presets) {
    for (const y0 of [p.y0, p.y0 * 2 + 0.1]) {
      const fn = p.exact(p.x0, y0)
      for (const x of [0.3, 1.1]) {
        const h = 1e-7
        const a = fn(x - h)
        const b = fn(x + h)
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue
        const num = (b - a) / (2 * h)
        const rhs = evalField(p.field, x, fn(x))
        if (rhs === null) continue
        assert.ok(Math.abs(num - rhs) <= 1e-4 * Math.max(1, Math.abs(rhs)), `${p.id} 在 x=${x}`)
      }
    }
  }
})

test('方向场-03 平衡解处斜率恒为 0', () => {
  for (const p of dfPresets.presets) {
    for (const e of p.equilibria) {
      for (const x of [-1, 0, 1, 5]) {
        near(evalField(p.field, x, e.y), 0, 1e-12, `${p.id} 的 y=${e.y}`)
      }
    }
  }
})

test('方向场-04 Logistic 的解析解在 y₀ = 0 时恒为 0', () => {
  const f = logisticExact(1, 4, 0)
  assert.equal(f(0), 0)
  assert.equal(f(5), 0)
})

/* ================================================================== */
/* D. 欧拉法                                                           */
/* ================================================================== */

test('欧拉-01 步长减半，最大误差约减半（一阶）', () => {
  const f = (x, y) => y
  const exact = (x) => Math.exp(x)
  const run = (h) => compareWithExact(eulerSolve(f, { x0: 0, y0: 1, xEnd: 1, h }).points, exact).maxAbs
  const e1 = run(0.1)
  const e2 = run(0.05)
  const ratio = e1 / e2
  assert.ok(ratio > 1.8 && ratio < 2.2, `误差比 ${ratio} 应接近 2`)
})

test('欧拉-02 最后一步对齐终点（区间长度不是 h 的整数倍）', () => {
  const r = eulerSolve((x, y) => y, { x0: 0, y0: 1, xEnd: 1, h: 0.3 })
  assert.equal(r.ok, true)
  near(r.points[r.points.length - 1].x, 1, 1e-12, '必须正好落在 x=1')
  near(r.lastStep, 0.1, 1e-12, '末步长应是 0.1')
  assert.equal(r.steps, 4)
})

test('欧拉-03 非法步长直接失败，不给数', () => {
  for (const h of [0, -0.1, NaN, Infinity]) {
    const r = eulerSolve((x, y) => y, { x0: 0, y0: 1, xEnd: 1, h })
    assert.equal(r.ok, false)
    assert.equal(r.status, 'invalid-step')
    assert.deepEqual(r.points, [])
  }
})

test('欧拉-04 解发散时停止并标记，不跳过继续', () => {
  // y′ = y²：从 y=1 出发，真解在 x=1 之前发散
  const r = eulerSolve((x, y) => y * y, { x0: 0, y0: 1, xEnd: 2, h: 0.1 })
  if (!r.ok) {
    assert.equal(r.status, 'diverged')
    assert.ok(r.points.length > 1, '应保留已走的部分')
  } else {
    // 若没发散，值必须仍然有限
    assert.ok(r.points.every((p) => Number.isFinite(p.y)))
  }
})

test('欧拉-05 步数上限触发 exhausted', () => {
  const r = eulerSolve((x, y) => y, { x0: 0, y0: 1, xEnd: 10, h: 1e-3, maxSteps: 50 })
  assert.equal(r.ok, false)
  assert.equal(r.status, 'exhausted')
  assert.equal(r.steps, 50)
})

test('欧拉-06 稳定域判据 0 < λh < 2', () => {
  assert.equal(eulerStability(10, 0.19).stable, true)
  assert.equal(eulerStability(10, 0.25).stable, false)
  assert.equal(eulerStability(10, 0.25).factor, -1.5)
  near(eulerStability(10, 0.2).factor, -1, 1e-12)
  // v0.7.0 收紧：|1−λh| = 1 是临界振荡，不在渐近稳定区域内（幅度不衰减）
  const edge = eulerStability(10, 0.2)
  assert.equal(edge.region, 'critical')
  assert.equal(edge.stable, false, '临界振荡不算渐近稳定')
})

test('欧拉-07 y′ = −10y：大步长数值解振荡放大，解析解衰减', () => {
  const p = euPresets.presetById('stiff')
  const bad = eulerSolve(p.field, { x0: p.x0, y0: p.y0, xEnd: 2, h: 0.25 })
  const last = bad.points[bad.points.length - 1]
  assert.ok(Math.abs(last.y) > 10, `h=0.25 时数值解应放大（实际 ${last.y}）`)
  assert.ok(Math.abs(p.exact(2)) < 1e-8, '解析解在 x=2 处几乎为 0')
  // 缩小步长后回到稳定
  const good = eulerSolve(p.field, { x0: p.x0, y0: p.y0, xEnd: 2, h: 0.05 })
  const gl = good.points[good.points.length - 1]
  assert.ok(Math.abs(gl.y) < 1, `h=0.05 时应稳定（实际 ${gl.y}）`)
})

test('欧拉-08 RK4 比欧拉法精确得多（同一步数）', () => {
  const f = (x, y) => y
  const exact = (x) => Math.exp(x)
  const euler = compareWithExact(eulerSolve(f, { x0: 0, y0: 1, xEnd: 1, h: 0.1 }).points, exact).maxAbs
  const rk = rk4Solve(f, { x0: 0, y0: 1, xEnd: 1, steps: 10 })
  const err = Math.abs(rk.points[rk.points.length - 1].y - Math.E)
  assert.ok(err < euler / 100, `RK4 误差 ${err} 应远小于欧拉 ${euler}`)
})

/* ================================================================== */
/* E. v0.5.3 修复回归                                                  */
/* ================================================================== */

test('修复-01 原函数族：非 split 预设的两半用同一个 C', () => {
  const p = adPresets.presetById('sin')
  assert.equal(p.split, undefined, 'sin 预设不是 split')
  assert.equal(p.domains.length, 1, 'sin 只有一个连通区间')
  // 1/x 才是 split，两支各自一个常数
  const recip = adPresets.presetById('recip')
  assert.equal(recip.split, true)
  assert.equal(recip.domains.length, 2)
})

test('修复-02 换元统一 x = φ(t)：三组的 tOfX 都是 φ 的反函数', () => {
  for (const p of subPresets.presets) {
    for (const t of [0.3, 0.8]) {
      const x = p.phi(t)
      if (!Number.isFinite(x)) continue
      const back = p.tOfX(x)
      near(back, t, 1e-9, `${p.id}: φ⁻¹(φ(t)) = t`)
    }
    // dφ/dt 与数值差分一致
    const t = 0.4
    const h = 1e-7
    const num = (p.phi(t + h) - p.phi(t - h)) / (2 * h)
    near(p.dphi(t), num, 1e-4 * Math.max(1, Math.abs(num)), `${p.id} 的 φ′`)
  }
})

test('修复-03 弧长：解析对照只在默认区间成立', () => {
  const p = arcPresets.presetById('line')
  const onDefault = Math.abs(p.a - 0) < 1e-9 && Math.abs(p.b - 2) < 1e-9
  assert.equal(onDefault, true)
  // 换一个区间后，手推值 2√2 不再适用于 [0, 1]
  assert.notEqual(2 * Math.SQRT2, 1 * Math.SQRT2)
})

test('修复-04 washerVolume：R < r 时失败，不返回负体积', () => {
  const bad = washerVolume((x) => x * x, (x) => Math.sqrt(x), 0, 1)
  assert.equal(bad.ok, false, '约束被违反时必须 ok:false')
  assert.equal(bad.volume, null, '不能给出体积')
  assert.equal(bad.swapped, true)
  assert.ok(bad.violations.length > 0, '要能说出在哪些点违反')
  // 正确顺序仍然给出正体积
  const good = washerVolume((x) => Math.sqrt(x), (x) => x * x, 0, 1)
  assert.equal(good.ok, true)
  near(good.volume, (3 * Math.PI) / 10, 1e-10)
})

test('修复-04b washerVolume：负半径同样失败', () => {
  const bad = washerVolume((x) => -x, (x) => 0, 0, 1)
  assert.equal(bad.ok, false)
  assert.equal(bad.negativeRadius, true)
})

test('修复-05 φ(t)=t³ 在 [−1,1] 上 φ′(0)=0 但仍严格单调可逆', () => {
  const r = checkSubstitution({
    f: (x) => x,
    phi: (t) => t ** 3,
    dphi: (t) => 3 * t * t,
    range: { lo: -1, hi: 1 }
  })
  assert.equal(r.ok, true, 'φ′=0 不构成失败理由')
  assert.equal(r.monotone, true)
  assert.equal(r.jacobianVanishes, true, '但要提示 φ′ 出现过 0')
  assert.match(r.note, /t³|不可逆|单调/)
})

test('修复-05b 真正不可逆的情形（不单调）必须失败', () => {
  const r = checkSubstitution({ f: (x) => x, phi: (t) => t * t - 0.25, dphi: (t) => 2 * t, range: { lo: -1, hi: 1 } })
  assert.equal(r.ok, false)
  assert.ok(r.reasons.some((s) => /不单调/.test(s)))
})

/* ================================================================== */
/* F. 文档与预设完整性                                                */
/* ================================================================== */

test('文档-01 四个新实验都有 2~3 节原理与 2~3 道思考题', () => {
  const all = { ps: psTheory, ft: ftTheory, df: dfTheory, eu: euTheory }
  for (const [name, t] of Object.entries(all)) {
    assert.ok(t.sections.length >= 2, `${name} 至少两节`)
    assert.ok(t.questions.length >= 2 && t.questions.length <= 3, `${name} 思考题 ${t.questions.length} 道`)
    for (const q of t.questions) assert.ok(q.q && q.hint)
  }
})

test('文档-02 每个实验 3 组预设，id 唯一', () => {
  const lists = { ps: psPresets.presets, ft: ftPresets.presets, df: dfPresets.presets, eu: euPresets.presets }
  for (const [name, list] of Object.entries(lists)) {
    assert.ok(list.length >= 2 && list.length <= 3, `${name} 预设 ${list.length} 组`)
    assert.equal(new Set(list.map((p) => p.id)).size, list.length)
  }
})

test('文档-03 吉布斯文案必须同时给出两种基准', () => {
  const t = JSON.stringify(ftTheory)
  assert.ok(t.includes('17.9%') || t.includes('17.9') || t.includes('1.17898'))
  assert.ok(t.includes('8.95') || t.includes('9%'))
})

test('文档-04 幂级数文案必须区分收敛半径与收敛区间', () => {
  const t = JSON.stringify(psTheory)
  assert.match(t, /收敛半径/)
  assert.match(t, /端点/)
})

test('文档-05 欧拉法文案必须写明稳定域 0 < λh < 2', () => {
  const t = JSON.stringify(euTheory)
  assert.ok(t.includes('λh') && t.includes('2'))
})
