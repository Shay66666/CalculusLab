/**
 * ============================================================
 * 累积量与总量 · 绘图层（纯几何，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 三块内容：
 *  1. 变化率图 q(u)：曲线 + 正负填色 + 游标
 *  2. 累积量图 A(u)：净变化量曲线 + 累计总量曲线（两条并列）
 *  3. 情景示意：水箱 / 电路 / 电器 / 滑块弹簧
 *
 * 两条硬规矩（与所有既有 painter 一致）：
 *  - **数学值 → 像素只经过一次映射**，裁剪交给 SVG clipPath；
 *  - 累计总量曲线的像素坐标单调性必须与真实值一致（不能用裁剪值代替）。
 * ============================================================
 */

/** 线性映射 */
export function makeScale(d0, d1, p0, p1) {
  const span = d1 - d0
  const safe = Math.abs(span) > 0 ? span : 1
  return {
    to: (v) => p0 + ((v - d0) / safe) * (p1 - p0),
    from: (px) => d0 + ((px - p0) / (p1 - p0)) * safe,
    span: safe
  }
}

export function niceStep(range, target = 6) {
  const raw = Math.abs(range) / Math.max(1, target)
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10
  return step * mag
}

export function ticksOf(lo, hi, target = 5) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return []
  const step = niceStep(hi - lo, target)
  const out = []
  const start = Math.ceil(lo / step) * step
  for (let v = start; v <= hi + step * 1e-6; v += step) {
    const clean = Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12))
    out.push(clean)
  }
  return out
}

export function fmtTick(v) {
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e5 || (a < 1e-3 && a > 0)) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(4)))
}

/** 采样点列 → polyline 字符串（NaN 断开） */
function toPolylines(xs, ys, sx, sy, yLo, yHi) {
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
  return segs.filter((s) => s.length >= 2).map((s) => s.join(' '))
}

/* ================================================================== */
/* 一、变化率图（含正负填色）                                          */
/* ================================================================== */

/**
 * @param {Object} opts
 * @param {number[]} opts.us 横轴采样点
 * @param {number[]} opts.qs 变化率值
 * @param {number[]} [opts.breaks] 已知分段点（竖直虚线）
 * @param {number} opts.uMin
 * @param {number} opts.uMax
 * @param {{width:number,height:number}} opts.box
 * @param {number|null} opts.cursor
 * @param {string} opts.xLabel
 * @param {string} opts.yLabel
 */
export function buildRateChart(opts) {
  const { us = [], qs = [], breaks = [], uMin, uMax, box, cursor = null, xLabel = '', yLabel = '' } = opts

  const W = Math.max(120, box.width)
  const H = Math.max(90, box.height)
  const padL = 58
  const padR = 18
  const padTop = 16
  const padBottom = 32
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const sx = makeScale(uMin, uMax, padL, padL + plotW)
  const vals = qs.filter((v) => Number.isFinite(v))
  let lo = vals.length ? Math.min(...vals) : -1
  let hi = vals.length ? Math.max(...vals) : 1
  lo = Math.min(lo, 0)
  hi = Math.max(hi, 0)
  if (!(hi > lo)) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  const sy = makeScale(lo, hi, padTop + plotH, padTop)
  const zeroY = sy.to(0)

  const lines = toPolylines(us, qs, sx, sy, lo, hi)

  // 正负填色：逐点扫，符号变化处线性插值插入零点
  const areas = []
  let run = []
  let curSign = 0
  const flush = () => {
    if (run.length < 2) {
      run = []
      return
    }
    const pts = run.map((p) => `${sx.to(p.x).toFixed(2)},${sy.to(Math.min(hi, Math.max(lo, p.y))).toFixed(2)}`)
    const xa = sx.to(run[0].x).toFixed(2)
    const xb = sx.to(run[run.length - 1].x).toFixed(2)
    areas.push({ path: `M ${xa} ${zeroY.toFixed(2)} L ${pts.join(' L ')} L ${xb} ${zeroY.toFixed(2)} Z`, sign: curSign })
    run = []
  }
  for (let i = 0; i < us.length; i += 1) {
    const x = us[i]
    const y = qs[i]
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      flush()
      curSign = 0
      continue
    }
    const s = Math.sign(y)
    const prev = run[run.length - 1]
    if (prev && prev.sign !== 0 && s !== 0 && prev.sign !== s) {
      // 插值零点
      const frac = Math.abs(prev.y) / (Math.abs(prev.y) + Math.abs(y))
      const zx = prev.x + (x - prev.x) * frac
      run.push({ x: zx, y: 0, sign: prev.sign })
      flush()
      run = [{ x: zx, y: 0, sign: s }]
      curSign = s
    } else if (s !== 0) {
      curSign = s
    }
    run.push({ x, y, sign: s || curSign })
  }
  flush()

  const cursorX = Number.isFinite(cursor) && cursor >= uMin && cursor <= uMax ? sx.to(cursor) : null

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    xRange: [uMin, uMax],
    yRange: [lo, hi],
    sx,
    sy,
    zeroY,
    lines,
    areas,
    cursorX,
    breaksX: breaks.filter((b) => b >= uMin && b <= uMax).map((b) => sx.to(b)),
    xTicks: ticksOf(uMin, uMax, 6).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) })),
    yTicks: ticksOf(lo, hi, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
    xLabel,
    yLabel
  }
}

/* ================================================================== */
/* 二、累积量图（净变化量 + 累计总量）                                 */
/* ================================================================== */

/**
 * @param {Object} opts
 * @param {number[]} opts.us
 * @param {number[]} opts.nets 净累积量（A₀ + ∫q）
 * @param {number[]} opts.grosses 累计总量
 * @param {number} opts.a0 初始量（画一条水平参考线）
 * @param {number} [opts.uRoot] 物理初始点（竖直参考线）
 */
export function buildAmountChart(opts) {
  const { us = [], nets = [], grosses = [], a0 = 0, uRoot = null, uMin, uMax, box, cursor = null, xLabel = '', yLabel = '' } = opts

  const W = Math.max(120, box.width)
  const H = Math.max(90, box.height)
  const padL = 62
  const padR = 18
  const padTop = 16
  const padBottom = 32
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const sx = makeScale(uMin, uMax, padL, padL + plotW)
  const vals = [...nets, ...grosses].filter((v) => Number.isFinite(v))
  let lo = vals.length ? Math.min(...vals) : 0
  let hi = vals.length ? Math.max(...vals) : 1
  if (Number.isFinite(a0)) {
    lo = Math.min(lo, a0)
    hi = Math.max(hi, a0)
  }
  if (!(hi > lo)) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  const sy = makeScale(lo, hi, padTop + plotH, padTop)

  const netLines = toPolylines(us, nets, sx, sy, lo, hi)
  const grossLines = toPolylines(us, grosses, sx, sy, lo, hi)

  const cursorX = Number.isFinite(cursor) && cursor >= uMin && cursor <= uMax ? sx.to(cursor) : null

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    xRange: [uMin, uMax],
    yRange: [lo, hi],
    sx,
    sy,
    a0Y: Number.isFinite(a0) ? sy.to(a0) : null,
    rootX: Number.isFinite(uRoot) && uRoot >= uMin && uRoot <= uMax ? sx.to(uRoot) : null,
    netLines,
    grossLines,
    cursorX,
    xTicks: ticksOf(uMin, uMax, 6).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) })),
    yTicks: ticksOf(lo, hi, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
    xLabel,
    yLabel
  }
}

/* ================================================================== */
/* 三、情景示意                                                        */
/* ================================================================== */

/**
 * 水箱：水位按「当前量 / 容量」映射。支持注满 / 抽空的状态标注。
 */
export function buildTankSketch({ amount, capacity, flow, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 42
  const padY = 18
  const tankW = Math.min(bw - padX * 2, 120)
  const tankH = bh - padY * 2 - 14
  const x = (bw - tankW) / 2
  const y = padY
  const frac = capacity > 0 ? Math.max(0, Math.min(1, amount / capacity)) : 0
  const waterH = tankH * frac
  const waterY = y + tankH - waterH
  // 进 / 排水箭头
  const dir = !Number.isFinite(flow) ? 0 : flow > 0 ? 1 : flow < 0 ? -1 : 0
  return {
    width: bw,
    height: bh,
    tank: { x, y, w: tankW, h: tankH, path: `M ${x} ${y} L ${x} ${y + tankH} L ${x + tankW} ${y + tankH} L ${x + tankW} ${y}` },
    water: {
      y: waterY,
      h: waterH,
      path: waterH > 0.5 ? `M ${x} ${waterY} L ${x + tankW} ${waterY} L ${x + tankW} ${y + tankH} L ${x} ${y + tankH} Z` : ''
    },
    fill: { volume: frac, full: frac >= 0.999, empty: frac <= 0.001 },
    flowArrow: dir
      ? {
          x: x + tankW / 2,
          y1: dir > 0 ? y - 2 : y + tankH + 14,
          y2: dir > 0 ? y - 16 : y + tankH + 28,
          dir
        }
      : null,
    top: y,
    bottom: y + tankH
  }
}

/**
 * 电路：一个简单的回路 + 电流方向箭头 + 电荷累积条。
 */
export function buildCircuitSketch({ current, charge, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const pad = 26
  const w = bw - pad * 2
  const h = bh - pad * 2 - 12
  const x = pad
  const y = pad
  const dir = !Number.isFinite(current) ? 0 : current > 0 ? 1 : current < 0 ? -1 : 0
  const dir2 = !Number.isFinite(current) ? 0 : current > 0 ? -1 : current < 0 ? 1 : 0
  return {
    width: bw,
    height: bh,
    loop: { x, y, w, h },
    path: `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`,
    source: { x: x, y: y + h / 2 },
    load: { x: x + w, y: y + h / 2 },
    arrows: dir
      ? [
          { x: x + w * 0.3, y: y, dir },
          { x: x + w * 0.7, y: y + h, dir: dir2 }
        ]
      : [],
    chargeBar: { x, y: y + h + 10, w, h: 6 }
  }
}

/**
 * 电器 / 电能表：功率仪表 + 累计能量条。
 */
export function buildApplianceSketch({ power, energy, maxEnergy, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 24
  const meterW = Math.min(120, bw * 0.42)
  const meterH = bh - 40
  const x = padX
  const y = 16
  const fracP = Number.isFinite(power) ? Math.max(0, Math.min(1, Math.abs(power) / 2500)) : 0
  const fracE = maxEnergy > 0 ? Math.max(0, Math.min(1, energy / maxEnergy)) : 0
  return {
    width: bw,
    height: bh,
    meter: { x, y, w: meterW, h: meterH },
    needle: { cx: x + meterW / 2, cy: y + meterH, r: meterW * 0.42, frac: fracP },
    energyBar: { x: x + meterW + 20, y: y + 10, w: Math.max(20, bw - (x + meterW + 20) - padX), h: 14, frac: fracE },
    label: { x: x + meterW / 2, y: y + meterH + 14 }
  }
}

/**
 * 变力做功：一个滑块 + 力箭头 + 弹簧（spiral）。
 */
export function buildWorkSketch({ x, xMax, force, box, springK = 0 }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 30
  const trackY = bh * 0.62
  const usable = bw - padX * 2
  const frac = xMax > 0 ? Math.max(0, Math.min(1, x / xMax)) : 0
  const blockX = padX + usable * frac
  const blockW = 26
  const blockH = 22
  const dir = !Number.isFinite(force) ? 0 : force > 0 ? 1 : force < 0 ? -1 : 0
  const arrowLen = Number.isFinite(force) ? Math.min(60, 14 + Math.abs(force) * 2.2) : 0
  // 弹簧：从左侧墙到滑块
  const coils = 10
  const springPath = (() => {
    const x1 = padX * 0.5
    const x2 = blockX - blockW / 2
    if (x2 <= x1) return ''
    const amp = 6
    let d = `M ${x1} ${trackY - blockH / 2}`
    for (let i = 1; i <= coils; i += 1) {
      const px = x1 + ((x2 - x1) * i) / coils
      const py = trackY - blockH / 2 + (i % 2 === 0 ? amp : -amp)
      d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`
    }
    d += ` L ${x2.toFixed(1)} ${trackY - blockH / 2}`
    return d
  })()
  return {
    width: bw,
    height: bh,
    track: { x1: padX, x2: bw - padX, y: trackY },
    block: { x: blockX - blockW / 2, y: trackY - blockH, w: blockW, h: blockH },
    wall: { x: padX * 0.5, y1: trackY - blockH - 10, y2: trackY + 6 },
    springPath,
    forceArrow: dir
      ? {
          x1: blockX + dir * (blockW / 2 + 4),
          x2: blockX + dir * (blockW / 2 + 4 + arrowLen),
          y: trackY - blockH / 2,
          dir
        }
      : null,
    dispArrow: {
      x1: padX + usable * (xMax > 0 ? Math.min(1, Math.max(0, 0)) : 0),
      x2: blockX - blockW / 2,
      y: trackY + 10
    },
    progress: frac
  }
}
