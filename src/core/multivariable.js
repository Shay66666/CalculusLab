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
  /**
   * 边的求交：**必须把「端点正好取到 level」算进去**。
   *
   * 早期用 (va−level)*(vb−level) < 0 判「跨过」，等值线恰好落在网格线上时
   * 乘积为 0，一条线段都出不来 —— 例如 f(x,y)=x、level=0、网格对称，
   * x = 0 正好是网格线，整条等高线消失。
   *
   * 现在改成：只要 min(va,vb) ≤ level ≤ max(va,vb) 就算该边与等值线相交；
   * 若两端都在 level 上，取中点（退化的重合边）。
   */
  const EPS = 1e-12
  const crosses = (va, vb) => Math.min(va, vb) - EPS <= level && level <= Math.max(va, vb) + EPS
  const interp = (ax, ay, va, bx, by, vb) => {
    const d = vb - va
    if (Math.abs(d) < EPS) return [(ax + bx) / 2, (ay + by) / 2]
    const t = (level - va) / d
    const tc = Math.min(1, Math.max(0, t))
    return [ax + tc * (bx - ax), ay + tc * (by - ay)]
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
      /**
       * 四条边，各判是否与 level 相交（含端点相切）。
       *
       * 注意退化情形：**等值线正好压在某条网格边上**（f(x,y)=x 时就是如此），
       * 这时另外两条边各贡献一个「顶点」交点，两个顶点连起来才是这条线段。
       * 所以「水平/竖直边完全贴在 level 上」不再单独算交点 —— 否则会多画出一条
       * 与网格边重合的假线段，并在顶点处产生 4 个点的歧义。
       */
      const onH0 = Math.abs(v00 - level) < EPS && Math.abs(v10 - level) < EPS
      const onH1 = Math.abs(v01 - level) < EPS && Math.abs(v11 - level) < EPS
      const onV0 = Math.abs(v00 - level) < EPS && Math.abs(v01 - level) < EPS
      const onV1 = Math.abs(v10 - level) < EPS && Math.abs(v11 - level) < EPS

      if (!onH0 && crosses(v00, v10)) pts.push(interp(x0, y0, v00, x1, y0, v10))
      if (!onV1 && crosses(v10, v11)) pts.push(interp(x1, y0, v10, x1, y1, v11))
      if (!onH1 && crosses(v11, v01)) pts.push(interp(x1, y1, v11, x0, y1, v01))
      if (!onV0 && crosses(v01, v00)) pts.push(interp(x0, y1, v01, x0, y0, v00))

      // 完全贴着 level 的水平边或竖直边：整条边就是一段等高线
      if (onH0) segs.push([
        [x0, y0],
        [x1, y0]
      ])
      if (onV0) segs.push([
        [x0, y0],
        [x0, y1]
      ])
      // 去重：顶点相切时两条边会给出同一个交点
      const uniq = []
      for (const p of pts) {
        if (!uniq.some((q) => Math.abs(q[0] - p[0]) < 1e-9 && Math.abs(q[1] - p[1]) < 1e-9)) uniq.push(p)
      }
      if (uniq.length === 2) segs.push(uniq)
      else if (uniq.length === 4) {
        // 鞍点：拆成两条（取较短的对角连接，教学上足够）
        segs.push([uniq[0], uniq[1]])
        segs.push([uniq[2], uniq[3]])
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
  if (!isNum(x) || !isNum(y)) return null
  if (dir !== 'x' && dir !== 'y') return null
  const rel = opts.h ?? 1e-6
  // 步长必须是有限正数：NaN / 0 / 负数 / Infinity 都拒绝，不去「猜一个」
  if (!isNum(rel) || rel <= 0) return null
  const base = Math.max(1, Math.abs(x), Math.abs(y))
  const h = rel * base
  if (!isNum(h) || h <= 0) return null
  // 步长小到 x±h 已经分辨不出，差商只会算出 0/0
  if (x + h === x - h && dir === 'x') return null
  if (y + h === y - h && dir === 'y') return null
  const fx1 = dir === 'x' ? safe2(fn, x + h, y) : safe2(fn, x, y + h)
  const fx0 = dir === 'x' ? safe2(fn, x - h, y) : safe2(fn, x, y - h)
  if (fx1 === null || fx0 === null) return null
  const raw = (fx1 - fx0) / (2 * h)
  // ±∞ 或 NaN 不是「偏导数」，只是数值失效
  return isNum(raw) ? raw : null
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
  const rawN = opts.n ?? 200
  // n 必须是有限的非负整数：NaN / Infinity / 负数 / 小数都要明确拒绝
  const nOk = typeof rawN === 'number' && Number.isFinite(rawN) && rawN >= 2
  const n = nOk ? Math.min(400, Math.max(2, Math.round(rawN / 2) * 2)) : 0
  if (![a, b, c, d].every(isNum) || !(b > a) || !(d > c)) {
    return { ok: false, signed: null, absolute: null, n: null, note: '积分区域无效' }
  }
  if (!nOk) {
    return { ok: false, signed: null, absolute: null, n: null, note: '分割数 n 必须是 ≥ 2 的有限数' }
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
  // 有采样点取不到值 ⇒ 只覆盖了部分区域，**不给数**（不能把跳过区域的残值当积分）
  const ok = invalid === 0 && Number.isFinite(signed) && Number.isFinite(absolute)
  return {
    ok,
    n,
    signed: ok ? factor * signed : null,
    absolute: ok ? factor * absolute : null,
    negativeShare: total ? negCount / total : 0,
    invalidPoints: invalid,
    note: invalid ? `有 ${invalid} 个采样点取不到值，结果只覆盖了部分区域，不能当作积分值` : ''
  }
}

/**
 * 小柱体求和（教学近似）：把矩形区域切成 nx × ny 块，每块用中点值乘以底面积。
 * 与 Simpson 的差别是「近似 vs 更精确」，两者不是独立验证。
 */
export function riemann2D(fn, a, b, c, d, nx, ny) {
  const nxOk = typeof nx === 'number' && Number.isFinite(nx) && nx >= 1
  const nyOk = typeof ny === 'number' && Number.isFinite(ny) && ny >= 1
  if (!nxOk || !nyOk) {
    return { ok: false, sum: null, cells: [], nx: null, ny: null, note: '分割数必须是 ≥ 1 的有限数' }
  }
  const NX = Math.max(1, Math.min(60, Math.round(nx)))
  const NY = Math.max(1, Math.min(60, Math.round(ny)))
  if (![a, b, c, d].every(isNum) || !(b > a) || !(d > c)) {
    return { ok: false, sum: null, cells: [], nx: NX, ny: NY, note: '区域无效' }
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
  // 有格子取不到值 ⇒ 只覆盖了部分区域，sum 不能当成近似积分
  return {
    ok: invalid === 0 && Number.isFinite(sum),
    sum,
    cells,
    dx,
    dy,
    nx: NX,
    ny: NY,
    invalidPoints: invalid,
    note: invalid ? `有 ${invalid} 个格子取不到值，求和只覆盖了部分区域` : ''
  }
}
