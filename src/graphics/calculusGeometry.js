/**
 * ============================================================
 * 绘图层 · 导数应用共享几何（纯计算，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 供 derivative-graph / taylor / mvt / monotonicity / concavity 五个实验共用。
 *
 * 硬规矩（与 optimizationPainter / kinematicsPainter 一致）：
 *  坐标只有一个所有权 —— 数学值 → 像素只经过一次映射，
 *  裁剪交给 SVG clipPath，不在这里把像素值当数学值回流。
 * ============================================================
 */

/** 线性映射：数据区间 → 像素区间 */
export function makeScale(d0, d1, p0, p1) {
  const span = d1 - d0
  const safe = Math.abs(span) > 0 ? span : 1
  return {
    to: (v) => p0 + ((v - d0) / safe) * (p1 - p0),
    from: (px) => d0 + ((px - p0) / (p1 - p0)) * safe,
    span: safe
  }
}

/** 1/2/5 × 10ⁿ 的刻度步长 */
export function niceStep(range, target = 6) {
  const raw = Math.abs(range) / Math.max(1, target)
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
}

export function ticksOf(lo, hi, target = 5) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return []
  const step = niceStep(hi - lo, target)
  const out = []
  const start = Math.ceil(lo / step) * step
  for (let v = start; v <= hi + step * 1e-6; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)))
  }
  return out
}

export function fmtTick(v) {
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(4)))
}

/**
 * 采样成折线（NaN 处断开）。yLo / yHi 是**数学坐标**的裁剪范围。
 *
 * 注意：钳位只用于「把图画出画板外」的观感，真正「不画到面板外」靠 clipPath。
 * 钳位后的值绝不回流到任何数学计算。
 */
export function toPolylines(xs, ys, sx, sy, yLo, yHi) {
  const segs = []
  let cur = []
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i]
    const y = ys[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (cur.length) segs.push(cur)
      cur = []
      continue
    }
    const yc = Math.min(yHi, Math.max(yLo, y))
    cur.push(`${sx.to(x).toFixed(2)},${sy.to(yc).toFixed(2)}`)
  }
  if (cur.length) segs.push(cur)
  return segs.filter((s) => s.length >= 2).map((s) => `M${s.join(' L')}`)
}

/**
 * 在 [xmin, xmax] 上采样一条或多条曲线。
 * @param {Array<{fn:Function, breaks?:number[]}>} curves
 */
export function sampleCurves(curves, opts = {}) {
  const xmin = Number(opts.xmin)
  const xmax = Number(opts.xmax)
  const count = Math.max(9, Math.min(3001, Math.round(opts.count ?? 481)))
  if (!Number.isFinite(xmin) || !Number.isFinite(xmax) || !(xmax > xmin)) {
    return { xs: [], series: [] }
  }
  const xs = []
  for (let i = 0; i < count; i += 1) xs.push(xmin + ((xmax - xmin) * i) / (count - 1))
  const dx = (xmax - xmin) / (count - 1)
  const series = curves.map(({ fn, breaks = [] }) => {
    const ys = []
    for (const x of xs) {
      if (breaks.some((b) => Math.abs(x - b) <= dx * 0.6)) {
        ys.push(null)
        continue
      }
      let v = null
      try {
        const y = fn(x)
        v = typeof y === 'number' && Number.isFinite(y) ? y : null
      } catch {
        v = null
      }
      ys.push(v)
    }
    return ys
  })
  return { xs, series, dx }
}

/**
 * 纵轴范围：留边距，并保证不退化（hi > lo）。
 */
export function padRange(lo, hi, frac = 0.12) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: -1, max: 1 }
  if (hi <= lo) {
    const c = Number.isFinite(hi) ? hi : 0
    return { min: c - 1, max: c + 1 }
  }
  const pad = (hi - lo) * frac
  return { min: lo - pad, max: hi + pad }
}

/**
 * 从采样值里取分位数范围（抗离群点：sin(1/x) 这类函数直接取 min/max 会把图压扁）。
 */
export function robustRange(values, lo = 0.02, hi = 0.98) {
  const arr = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((p, q) => p - q)
  if (!arr.length) return null
  const at = (q) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(q * (arr.length - 1))))]
  return { min: at(lo), max: at(hi) }
}

/**
 * 一阶差分的区间阴影：把符号段落转成矩形条。
 */
export function bandsFromSegments(segments, sx, plotTop, plotH, key = 'sign') {
  return segments.map((s) => ({
    x: sx.to(s.from),
    w: Math.max(0.5, sx.to(s.to) - sx.to(s.from)),
    y: plotTop,
    h: plotH,
    sign: s[key] ?? s.sign
  }))
}

/**
 * 极值 / 驻点标记的位置（数学坐标 → 像素），配合 clipPath 使用。
 */
export function markerPoints(points, f, sx, sy) {
  return points
    .map((p) => {
      let y = null
      try {
        const v = f(p.x)
        y = typeof v === 'number' && Number.isFinite(v) ? v : null
      } catch {
        y = null
      }
      if (y === null) return null
      return { ...p, y, px: sx.to(p.x), py: sy.to(y) }
    })
    .filter(Boolean)
}
