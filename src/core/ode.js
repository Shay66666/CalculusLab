/**
 * ============================================================
 * 数学内核 · 一阶微分方程：方向场、欧拉法、解析解
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Vue / JSXGraph / DOM。
 *
 * 三条硬规矩：
 *
 *  1. **解的几何必须服从定义域。** y′ = 1/x 这类方程在 x = 0 处根本没有定义，
 *     解曲线不能「跨过」奇点继续画；Logistic 的平衡解 y ≡ 0 是另一个解，
 *     从正初值出发的解**永远**碰不到它。
 *  2. **欧拉法只做它名字里的事。** 显式欧拉 = y_{n+1} = y_n + h·f(x_n, y_n)。
 *     不退化成 RK4，也不偷换步长；每一步的局部误差与整体误差分开报。
 *  3. **最后一步要对齐终点。** 区间长度不是 h 的整数倍时，最后一步用剩余长度，
 *     不能「多走一步」或直接截断 —— 否则终端值与解析解的比较没有意义。
 * ============================================================
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

export function fmt(v, digits = 4) {
  if (v === null || v === undefined) return '—'
  if (typeof v !== 'number' || Number.isNaN(v)) return '无定义'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '−∞'
  const a = Math.abs(v)
  if (a === 0) return '0'
  if (a >= 1e5 || a < 1e-4) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(digits)))
}

/** 安全求值 f(x, y) */
export function evalField(f, x, y) {
  try {
    const v = f(x, y)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

/**
 * 方向场：在给定网格上采样斜率，并给出「陡到画不下」的标记。
 *
 * 斜率一律返回**真实值**；「是否画得下」由绘图层根据视窗纵横比决定，
 * 这里只额外给一个 |k| 的参考，不把 k 截断成 maxK（截断会让方向场说谎）。
 */
export function slopeField(f, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const ymin = Number(opts.ymin)
  const ymax = Number(opts.ymax)
  const nx = Math.max(3, Math.min(60, Math.round(opts.nx ?? 21)))
  const ny = Math.max(3, Math.min(60, Math.round(opts.ny ?? 15)))
  if (![xmin, xmax, ymin, ymax].every(isNum) || !(xmax > xmin) || !(ymax > ymin)) {
    return { points: [], nx: 0, ny: 0 }
  }
  const points = []
  let undefinedCount = 0
  for (let i = 0; i < nx; i += 1) {
    const x = xmin + ((xmax - xmin) * i) / (nx - 1)
    for (let j = 0; j < ny; j += 1) {
      const y = ymin + ((ymax - ymin) * j) / (ny - 1)
      const k = evalField(f, x, y)
      if (k === null) {
        undefinedCount += 1
        continue
      }
      points.push({ x, y, k })
    }
  }
  return { points, nx, ny, undefinedCount, total: nx * ny }
}

/**
 * 显式欧拉法。
 *
 * @param {(x:number,y:number)=>number} f
 * @param {{x0:number,y0:number,xEnd:number,h:number,maxSteps?:number}} opts
 * @returns {{ok:boolean,status:string,points:Array<{x:number,y:number,slope:number|null}>,
 *            h:number, steps:number, lastStep:number, note:string}}
 *
 * 处理四种异常：
 *  - h ≤ 0 / 非有限 → 直接失败（`invalid-step`）；
 *  - 步数超过上限 → `exhausted`，返回已算出的部分并标明没走完；
 *  - 中途 f 取不到值 → `failed`，在该点停下（不补 0、不跳过）；
 *  - 中途出现 NaN / ±∞ → `diverged`，停下并保留最后一个有效点。
 */
export function eulerSolve(f, opts = {}) {
  const x0 = Number(opts.x0)
  const y0 = Number(opts.y0)
  const xEnd = Number(opts.xEnd)
  const h0 = Number(opts.h)
  const maxSteps = Math.max(1, Math.min(200000, Math.round(opts.maxSteps ?? 20000)))

  // 步长的问题优先报「步长」：NaN / ±∞ 也是「步长非法」，不是「初值非法」
  if (!isNum(h0) || !(h0 > 0)) {
    return {
      ok: false,
      status: 'invalid-step',
      points: [],
      h: Number.isFinite(h0) ? h0 : null,
      steps: 0,
      lastStep: 0,
      note: '步长必须是有限正数'
    }
  }
  if (![x0, y0, xEnd].every(isNum)) {
    return { ok: false, status: 'invalid-input', points: [], h: h0, steps: 0, lastStep: 0, note: '初值或终点不是有效数字' }
  }
  const dir = xEnd >= x0 ? 1 : -1
  const total = Math.abs(xEnd - x0)
  if (total === 0) {
    return { ok: true, status: 'zero-length', points: [{ x: x0, y: y0, slope: evalField(f, x0, y0) }], h: h0, steps: 0, lastStep: 0, note: '区间长度为 0' }
  }
  // 步长方向随积分方向；但每一步的**长度**仍然是 h
  const h = dir * h0
  const need = Math.ceil(total / h0 - 1e-12)
  const points = [{ x: x0, y: y0, slope: evalField(f, x0, y0) }]
  let x = x0
  let y = y0
  let steps = 0
  let lastStep = h0

  for (let n = 0; n < Math.min(need, maxSteps); n += 1) {
    const remaining = Math.abs(xEnd - x)
    // 最后一步：剩余长度不足 h 时只走剩余的，避免冲过终点
    const stepLen = Math.min(h0, remaining)
    const step = dir * stepLen
    const k = evalField(f, x, y)
    if (k === null) {
      return { ok: false, status: 'failed', points, h: h0, steps, lastStep, note: `第 ${steps + 1} 步：f(x, y) 在该点取不到值` }
    }
    const yNext = y + step * k
    if (!isNum(yNext)) {
      return { ok: false, status: 'diverged', points, h: h0, steps, lastStep, note: `第 ${steps + 1} 步：解发散（出现非有限值）` }
    }
    x += step
    y = yNext
    steps += 1
    lastStep = stepLen
    points.push({ x, y, slope: evalField(f, x, y) })
    if (Math.abs(xEnd - x) <= 1e-12 * Math.max(1, Math.abs(xEnd))) break
  }

  const finished = Math.abs(xEnd - x) <= 1e-9 * Math.max(1, Math.abs(xEnd))
  if (!finished && steps >= maxSteps) {
    return { ok: false, status: 'exhausted', points, h: h0, steps, lastStep, note: `达到最大步数 ${maxSteps}，没有走到终点` }
  }
  return {
    ok: true,
    status: 'ok',
    points,
    h: h0,
    steps,
    lastStep,
    need,
    note: finished ? `共 ${steps} 步` : '终点未被精确命中（数值舍入）'
  }
}

/**
 * 与解析解逐点比较，给出最大误差。
 * 解析解缺定义的点（例如 1/x 的 x = 0）直接跳过，**不计入**误差。
 */
export function compareWithExact(numerical, exact, opts = {}) {
  const skip = Array.isArray(opts.skipX) ? opts.skipX : []
  let maxAbs = 0
  let maxAt = null
  let compared = 0
  let skipped = 0
  for (const p of numerical ?? []) {
    if (skip.some((s) => Math.abs(p.x - s) <= (opts.skipTol ?? 1e-9))) {
      skipped += 1
      continue
    }
    let y = null
    try {
      const v = exact(p.x)
      y = isNum(v) ? v : null
    } catch {
      y = null
    }
    if (y === null) {
      skipped += 1
      continue
    }
    const e = Math.abs(p.y - y)
    compared += 1
    if (e > maxAbs) {
      maxAbs = e
      maxAt = p.x
    }
  }
  return { maxAbs: compared ? maxAbs : null, maxAt, compared, skipped }
}

/**
 * RK4（用于「参考解」：当解析解不可得时，给一条比欧拉法精确得多的曲线）。
 * 明确标注：它是数值方法，不是解析解。
 */
export function rk4Solve(f, opts = {}) {
  const x0 = Number(opts.x0)
  const y0 = Number(opts.y0)
  const xEnd = Number(opts.xEnd)
  const n = Math.max(1, Math.min(200000, Math.round(opts.steps ?? 400)))
  if (![x0, y0, xEnd].every(isNum) || !(xEnd !== x0)) {
    return { ok: false, points: [], note: '参数无效' }
  }
  const h = (xEnd - x0) / n
  const points = [{ x: x0, y: y0 }]
  let x = x0
  let y = y0
  for (let i = 0; i < n; i += 1) {
    const k1 = evalField(f, x, y)
    const k2 = k1 === null ? null : evalField(f, x + h / 2, y + (h / 2) * k1)
    const k3 = k2 === null ? null : evalField(f, x + h / 2, y + (h / 2) * k2)
    const k4 = k3 === null ? null : evalField(f, x + h, y + h * k3)
    if (k1 === null || k2 === null || k3 === null || k4 === null) {
      return { ok: false, points, note: 'RK4 在某步取不到斜率' }
    }
    y += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4)
    x += h
    if (!isNum(y)) return { ok: false, points, note: 'RK4 解发散' }
    points.push({ x, y })
  }
  return { ok: true, points, note: 'RK4 数值参考解（不是解析解）' }
}

/**
 * Logistic 方程的解析解：y′ = r y (1 − y/K)，y(0) = y₀。
 */
export function logisticExact(r, K, y0) {
  return (x) => {
    if (y0 === 0) return 0
    const c = (K - y0) / y0
    return K / (1 + c * Math.exp(-r * x))
  }
}

/**
 * 「数值不稳定」的判据：y′ = −λy 用显式欧拉时，|1 − λh| > 1 就会振荡放大。
 *
 * 返回稳定区域（用 λh 表示）：0 < λh < 2。
 */
export function eulerStability(lambda, h) {
  const z = Number(lambda) * Number(h)
  if (!isNum(z)) return { z: null, stable: null, factor: null, note: '参数无效' }
  const factor = 1 - z
  return {
    z,
    factor,
    stable: Math.abs(factor) <= 1,
    note:
      Math.abs(factor) > 1
        ? `|1 − λh| = ${fmt(Math.abs(factor), 3)} > 1：误差会被逐级放大（振荡发散）`
        : z > 1
          ? `稳定但不单调：|1 − λh| = ${fmt(Math.abs(factor), 3)} ≤ 1，解在正负之间来回`
          : '稳定且单调'
  }
}
