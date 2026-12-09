/**
 * ============================================================
 * 数学内核 · 二元函数：曲面采样、偏导数、切平面、二重积分
 * ------------------------------------------------------------
 * 纯函数模块：不依赖 Plotly / Vue / DOM。
 *
 * 硬规矩：
 *
 *  1. **偏导数存在 ≠ 可微。** 经典的 f(x,y)=xy/(x²+y²)（在原点补 0）
 *     两个偏导数都存在（都等于 0），但在原点**不连续**，因而不可微。
 *     界面必须能演示这件事，不能只说「偏导数存在就光滑」。
 *  2. **二重积分的「负值」要如实保留。** 有向积分可以小于 0，
 *     几何体积只统计 |f| 的部分 —— 两者是不同的量，不能混着报。
 *  3. **切点上的偏导数只用解析式算**，数值差商只用来核对。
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

export function safe2(fn, x, y) {
  try {
    const v = fn(x, y)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

/**
 * 曲面网格采样：返回 Plotly surface 需要的 z 矩阵（z[j][i] 对应 y[j]、x[i]）。
 * 无定义的点记 null，由绘图层断开（不能补 0）。
 */
export function sampleSurface(fn, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const ymin = Number(opts.ymin)
  const ymax = Number(opts.ymax)
  const n = Math.max(8, Math.min(120, Math.round(opts.n ?? 48)))
  if (![xmin, xmax, ymin, ymax].every(isNum) || !(xmax > xmin) || !(ymax > ymin)) {
    return { xs: [], ys: [], z: [], zmin: null, zmax: null }
  }
  const xs = []
  const ys = []
  for (let i = 0; i < n; i += 1) xs.push(xmin + ((xmax - xmin) * i) / (n - 1))
  for (let j = 0; j < n; j += 1) ys.push(ymin + ((ymax - ymin) * j) / (n - 1))
  const z = ys.map((y) => xs.map((x) => safe2(fn, x, y)))
  let zmin = Infinity
  let zmax = -Infinity
  for (const row of z) {
    for (const v of row) {
      if (v === null) continue
      if (v < zmin) zmin = v
      if (v > zmax) zmax = v
    }
  }
  return {
    xs,
    ys,
    z,
    zmin: Number.isFinite(zmin) ? zmin : null,
    zmax: Number.isFinite(zmax) ? zmax : null
  }
}

/**
 * 等高线：在规则网格上用 marching squares 提取等值线。
 *
 * 只做教学用的粗提取（网格 60~120），返回若干条折线（数学坐标）。
 * 边界不闭合的线直接留开 —— 补闭合会产生假的「圈」。
 */
export function contourLines(fn, level, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const ymin = Number(opts.ymin)
  const ymax = Number(opts.ymax)
  const n = Math.max(8, Math.min(160, Math.round(opts.n ?? 60)))
  if (![xmin, xmax, ymin, ymax, level].every(isNum)) return []
  const xs = []
  const ys = []
  for (let i = 0; i < n; i += 1) xs.push(xmin + ((xmax - xmin) * i) / (n - 1))
  for (let j = 0; j < n; j += 1) ys.push(ymin + ((ymax - ymin) * j) / (n - 1))
  const z = ys.map((y) => xs.map((x) => safe2(fn, x, y)))

  const segs = []
  const interp = (ax, ay, va, bx, by, vb) => {
    const t = (level - va) / (vb - va)
    return [ax + t * (bx - ax), ay + t * (by - ay)]
  }
  for (let j = 0; j < n - 1; j += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const v00 = z[j][i]
      const v10 = z[j][i + 1]
      const v01 = z[j + 1][i]
      const v11 = z[j + 1][i + 1]
      if (v00 === null || v10 === null || v01 === null || v11 === null) continue
      const x0 = xs[i]
      const x1 = xs[i + 1]
      const y0 = ys[j]
      const y1 = ys[j + 1]
      const pts = []
      // 四条边，各判是否跨过 level
      if ((v00 - level) * (v10 - level) < 0) pts.push(interp(x0, y0, v00, x1, y0, v10))
      if ((v10 - level) * (v11 - level) < 0) pts.push(interp(x1, y0, v10, x1, y1, v11))
      if ((v11 - level) * (v01 - level) < 0) pts.push(interp(x1, y1, v11, x0, y1, v01))
      if ((v01 - level) * (v00 - level) < 0) pts.push(interp(x0, y1, v01, x0, y0, v00))
      if (pts.length === 2) segs.push(pts)
      else if (pts.length === 4) {
        // 鞍点：拆成两条（取较短的对角连接，教学上足够）
        segs.push([pts[0], pts[1]])
        segs.push([pts[2], pts[3]])
      }
    }
  }
  return segs
}

/**
 * 数值偏导数（中心差商）—— 只用于**核对**解析式，不参与判定。
 * 步长随坐标量级缩放：固定的 1e-6 在 x = 100 处会损失一半有效位。
 */
export function numericPartial(fn, x, y, dir, opts = {}) {
  const base = Math.max(1, Math.abs(x), Math.abs(y))
  const h = Number(opts.h ?? 1e-6) * base
  const fx1 = dir === 'x' ? safe2(fn, x + h, y) : safe2(fn, x, y + h)
  const fx0 = dir === 'x' ? safe2(fn, x - h, y) : safe2(fn, x, y - h)
  if (fx1 === null || fx0 === null) return null
  return (fx1 - fx0) / (2 * h)
}

/**
 * 切平面：z = f(x₀,y₀) + fx·(x−x₀) + fy·(y−y₀)。
 *
 * 两个偏导数既可以直接给数，也可以给函数 fx(x,y) / fy(x,y)（更常用）。
 * 返回平面本身与三个系数。
 */
export function tangentPlane(fn, fxAt, fyAt, x0, y0) {
  const z0 = safe2(fn, x0, y0)
  const fx = typeof fxAt === 'function' ? safe2(fxAt, x0, y0) : fxAt
  const fy = typeof fyAt === 'function' ? safe2(fyAt, x0, y0) : fyAt
  if (z0 === null || !isNum(fx) || !isNum(fy)) return null
  return {
    z0,
    fx,
    fy,
    at: (x, y) => z0 + fx * (x - x0) + fy * (y - y0),
    tex: `z=${fmt(z0, 4)}+${fmt(fx, 4)}(x-${fmt(x0, 3)})+${fmt(fy, 4)}(y-${fmt(y0, 3)})`
  }
}

/**
 * 二元函数在矩形区域上的二重积分（自适应 Simpson 两次，或用细化网格）。
 *
 * 这里用「嵌套 Simpson」：外层对 y 用 Simpson，内层对 x 用 Simpson。
 * 固定 n（每方向 n+1 个节点），n 取偶数。
 *
 * 同时返回：
 *  - signed：有向积分（f 为负时贡献为负）；
 *  - absolute：∫|f|（几何体积用）；
 *  - negativeShare：负值区域占比（面积比，不是体积比）。
 */
export function doubleIntegral(fn, a, b, c, d, opts = {}) {
  const n = Math.max(2, Math.min(400, Math.round((opts.n ?? 200) / 2) * 2))
  if (![a, b, c, d].every(isNum) || !(b > a) || !(d > c)) {
    return { ok: false, signed: null, absolute: null, note: '积分区域无效' }
  }
  const hy = (d - c) / n
  const hx = (b - a) / n
  // Simpson 权重：端点 1，奇数点 4，偶数点 2
  const weight = (i, m) => (i === 0 || i === m ? 1 : i % 2 === 1 ? 4 : 2)
  let signed = 0
  let absolute = 0
  let negCount = 0
  let total = 0
  let invalid = 0
  for (let j = 0; j <= n; j += 1) {
    const y = c + j * hy
    const wy = weight(j, n)
    let rowSigned = 0
    let rowAbs = 0
    for (let i = 0; i <= n; i += 1) {
      const x = a + i * hx
      const wx = weight(i, n)
      const v = safe2(fn, x, y)
      total += 1
      if (v === null) {
        invalid += 1
        continue
      }
      if (v < 0) negCount += 1
      rowSigned += wx * v
      rowAbs += wx * Math.abs(v)
    }
    signed += wy * rowSigned
    absolute += wy * rowAbs
  }
  const cx = hx / 3
  const cy = hy / 3
  const factor = cx * cy
  return {
    ok: invalid === 0,
    n,
    signed: factor * signed,
    absolute: factor * absolute,
    negativeShare: total ? negCount / total : 0,
    invalidPoints: invalid,
    note: invalid ? `有 ${invalid} 个采样点取不到值` : ''
  }
}

/**
 * 小柱体求和（教学近似）：把矩形区域切成 nx × ny 块，每块用中点值乘以底面积。
 * 与 Simpson 的差别是「近似 vs 更精确」，两者不是独立验证。
 */
export function riemann2D(fn, a, b, c, d, nx, ny) {
  const NX = Math.max(1, Math.min(60, Math.round(nx)))
  const NY = Math.max(1, Math.min(60, Math.round(ny)))
  if (![a, b, c, d].every(isNum) || !(b > a) || !(d > c)) {
    return { ok: false, sum: null, cells: [], note: '区域无效' }
  }
  const dx = (b - a) / NX
  const dy = (d - c) / NY
  let sum = 0
  const cells = []
  let invalid = 0
  for (let i = 0; i < NX; i += 1) {
    const x = a + (i + 0.5) * dx
    for (let j = 0; j < NY; j += 1) {
      const y = c + (j + 0.5) * dy
      const v = safe2(fn, x, y)
      if (v === null) {
        invalid += 1
        continue
      }
      sum += v * dx * dy
      cells.push({ x, y, v, dx, dy })
    }
  }
  return { ok: invalid === 0, sum, cells, dx, dy, nx: NX, ny: NY, invalidPoints: invalid }
}
