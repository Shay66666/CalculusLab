/**
 * ============================================================
 * 相关变化率 · 绘图层（纯几何，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 三块内容：
 *  1. 场景示意：圆柱箱、圆锥箱、路灯影子、溶液箱（正视图）
 *  2. 三张共享时间轴的曲线图：量–时间、变化率–时间、变化率–量
 *  3. 坐标映射与刻度工具
 *
 * 一条硬规矩（与 kinematicsPainter 一致）：
 * **数学值 → 像素只经过一次映射**，裁剪交给 SVG clipPath。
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

/** 取一个「好看」的刻度步长（1 / 2 / 5 × 10ⁿ） */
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
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(4)))
}

/* ================================================================== */
/* 一、场景示意                                                        */
/* ================================================================== */

/**
 * 圆柱水箱正视图。
 *
 * @param {Object} opts
 * @param {number} opts.R 半径
 * @param {number} opts.H 高度
 * @param {number} opts.h 当前水位
 * @param {{width:number,height:number}} opts.box
 */
export function buildCylinderSketch({ R, H, h, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 46
  const padY = 22
  const scale = Math.min((bw - padX * 2) / (2 * R), (bh - padY * 2) / H)
  const cx = bw / 2
  const halfW = R * scale
  const tankTop = padY
  const tankH = H * scale
  const tankBottom = tankTop + tankH
  const safeH = Math.max(0, Math.min(H, Number.isFinite(h) ? h : 0))
  const waterTop = tankBottom - safeH * scale

  return {
    width: bw,
    height: bh,
    cx,
    halfW,
    tankTop,
    tankBottom,
    tankH,
    tankPath: `M ${cx - halfW} ${tankTop} L ${cx - halfW} ${tankBottom} L ${cx + halfW} ${tankBottom} L ${cx + halfW} ${tankTop}`,
    water: {
      y: waterTop,
      height: tankBottom - waterTop,
      path:
        tankBottom - waterTop > 0.5
          ? `M ${cx - halfW} ${waterTop} L ${cx + halfW} ${waterTop} L ${cx + halfW} ${tankBottom} L ${cx - halfW} ${tankBottom} Z`
          : ''
    },
    /** 水位标尺：从底到顶若干刻度 */
    ticks: ticksOf(0, H, 5).map((v) => ({
      v,
      y: tankBottom - v * scale,
      label: fmtTick(v)
    })),
    /** 半径标注 */
    radius: { x1: cx, x2: cx + halfW, y: tankBottom + 12 },
    levels: {
      H: tankTop,
      empty: tankBottom
    }
  }
}

/**
 * 倒圆锥水箱（尖头朝下）正视图。
 */
export function buildConeSketch({ R, H, h, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 46
  const padY = 22
  const scale = Math.min((bw - padX * 2) / (2 * R), (bh - padY * 2) / H)
  const cx = bw / 2
  const apexY = padY + H * scale // 尖顶在下方
  const topY = padY
  const halfW = R * scale
  const safeH = Math.max(0, Math.min(H, Number.isFinite(h) ? h : 0))
  const waterY = apexY - safeH * scale
  const waterHalf = (safeH / H) * halfW

  return {
    width: bw,
    height: bh,
    cx,
    halfW,
    scale,
    apexY,
    topY,
    conePath: `M ${cx} ${apexY} L ${cx - halfW} ${topY} L ${cx + halfW} ${topY} Z`,
    water: {
      y: waterY,
      halfW: waterHalf,
      height: safeH * scale,
      path:
        safeH > 1e-9
          ? `M ${cx} ${apexY} L ${cx - waterHalf} ${waterY} L ${cx + waterHalf} ${waterY} Z`
          : ''
    },
    /** 当前水面的横向线段（单独强调） */
    surface: safeH > 1e-9
      ? { x1: cx - waterHalf, x2: cx + waterHalf, y: waterY }
      : null,
    /** 相似三角形的两条对应边：总线（从尖到顶）与当前母线 */
    similar: {
      full: { x1: cx, y1: apexY, x2: cx + halfW, y2: topY },
      partial: safeH > 1e-9 ? { x1: cx, y1: apexY, x2: cx + waterHalf, y2: waterY } : null
    },
    ticks: ticksOf(0, H, 5).map((v) => ({
      v,
      y: apexY - v * scale,
      label: fmtTick(v)
    })),
    levels: { H: topY, empty: apexY }
  }
}

/**
 * 路灯与影子侧视图。
 *
 * 坐标约定：地面在底部，灯柱在左侧，人向右走。
 */
export function buildShadowSketch({ H, h, x, y, box }) {
  const bw = Math.max(140, box.width)
  const bh = Math.max(90, box.height)
  const padX = 34
  const padY = 20
  const totalX = Math.max(x + y, H * 0.6, 1)
  const scale = Math.min((bw - padX * 2) / totalX, (bh - padY * 2) / H)
  const groundY = bh - padY
  const lampX = padX
  const lampTopY = groundY - H * scale
  const personX = lampX + x * scale
  const personTopY = groundY - h * scale
  const tipX = lampX + (x + y) * scale

  return {
    width: bw,
    height: bh,
    groundY,
    scale,
    lamp: { x: lampX, topY: lampTopY, baseY: groundY, height: H * scale },
    person: { x: personX, topY: personTopY, baseY: groundY, height: h * scale },
    shadow: {
      x1: personX,
      x2: tipX,
      y: groundY,
      length: Math.max(0, tipX - personX)
    },
    /** 光线：从灯顶到影子末端 */
    ray: { x1: lampX, y1: lampTopY, x2: tipX, y2: groundY },
    /** 相似三角形的两条竖直边 */
    verticals: [
      { x: lampX, y1: lampTopY, y2: groundY, kind: 'lamp' },
      { x: personX, y1: personTopY, y2: groundY, kind: 'person' }
    ],
    /** 距离标注线 */
    dims: {
      x: { x1: lampX, x2: personX, y: groundY + 12, label: 'x' },
      y: { x1: personX, x2: tipX, y: groundY + 12, label: 'y' }
    }
  }
}

/**
 * 溶液箱正视图：用左右两个柱表示体积与质量。
 */
export function buildDilutionSketch({ V, Vmax, M, M0, box }) {
  const bw = Math.max(120, box.width)
  const bh = Math.max(90, box.height)
  const padX = 30
  const padY = 20
  const tankW = Math.min(140, bw * 0.42)
  const tankH = bh - padY * 2 - 18
  const tankX = padX
  const tankTop = padY
  const tankBottom = tankTop + tankH
  const frac = Math.max(0, Math.min(1, Vmax > 0 ? V / Vmax : 0))
  const waterH = tankH * frac
  const waterTop = tankBottom - waterH
  const massFrac = M0 > 0 ? Math.max(0, Math.min(1, M / M0)) : 0

  return {
    width: bw,
    height: bh,
    tank: {
      x: tankX,
      y: tankTop,
      w: tankW,
      h: tankH,
      path: `M ${tankX} ${tankTop} L ${tankX} ${tankBottom} L ${tankX + tankW} ${tankBottom} L ${tankX + tankW} ${tankTop}`
    },
    water: {
      y: waterTop,
      h: waterH,
      path:
        waterH > 0.5
          ? `M ${tankX} ${waterTop} L ${tankX + tankW} ${waterTop} L ${tankX + tankW} ${tankBottom} L ${tankX} ${tankBottom} Z`
          : ''
    },
    /** 溶质质量条：长度不变（守恒），这里用一条定长的横条表示 */
    massBar: {
      x: tankX + tankW + 24,
      y: tankTop + 12,
      w: Math.max(20, bw - (tankX + tankW + 24) - padX),
      h: 12,
      frac: massFrac
    },
    /** 体积比例 */
    fills: { volume: frac, mass: massFrac }
  }
}

/* ================================================================== */
/* 二、曲线图                                                          */
/* ================================================================== */

/**
 * 单张曲线图几何。
 *
 * @param {Object} opts
 * @param {Array<{x:number,y:number}>} opts.points 数据点（NaN 处断开）
 * @param {number} opts.xMin
 * @param {number} opts.xMax
 * @param {{width:number,height:number}} opts.box
 * @param {boolean} [opts.logX] 横轴是否按对数处理（dh/dt–h 图用，便于看清空箱附近）
 * @param {number|null} [opts.cursorX]
 * @param {string} [opts.xLabel]
 * @param {string} [opts.yLabel]
 * @param {boolean} [opts.includeZeroY]
 */
export function buildCurveGeometry(opts) {
  const {
    points = [],
    xMin,
    xMax,
    box,
    logX = false,
    cursorX = null,
    xLabel = '',
    yLabel = '',
    includeZeroY = true
  } = opts

  const W = Math.max(120, box.width)
  const H = Math.max(90, box.height)
  const padL = 56
  const padR = 18
  const padTop = 16
  const padBottom = 34
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const tx = logX
    ? (v) => (v <= 0 ? 0 : Math.log10(v))
    : (v) => v
  const x0 = tx(xMin)
  const x1 = tx(xMax)
  const sx = makeScale(x0, x1, padL, padL + plotW)

  const ys = points.map((p) => p.y).filter((v) => Number.isFinite(v))
  let lo = ys.length ? Math.min(...ys) : -1
  let hi = ys.length ? Math.max(...ys) : 1
  if (includeZeroY) {
    lo = Math.min(lo, 0)
    hi = Math.max(hi, 0)
  }
  if (!(hi > lo)) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  const sy = makeScale(lo, hi, padTop + plotH, padTop)

  const lines = toPolylines(points, tx, sx, sy, lo, hi)

  const cursor =
    Number.isFinite(cursorX) && cursorX >= xMin && cursorX <= xMax
      ? { x: sx.to(tx(cursorX)), value: cursorX }
      : null

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    logX,
    xRange: [xMin, xMax],
    yRange: [lo, hi],
    sx,
    sy,
    zeroY: sy.to(0),
    lines,
    cursor,
    xTicks: ticksOf(logX ? Math.log10(Math.max(xMin, 1e-9)) : xMin, logX ? Math.log10(xMax) : xMax, 6).map(
      (v) => ({ v: logX ? Math.pow(10, v) : v, x: sx.to(v), label: fmtTick(logX ? Math.pow(10, v) : v) })
    ),
    yTicks: ticksOf(lo, hi, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
    xLabel,
    yLabel,
    clipId: 'rr-clip'
  }
}

function toPolylines(points, tx, sx, sy, yLo, yHi) {
  const segs = []
  let cur = []
  for (const p of points) {
    const x = p?.x
    const y = p?.y
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (cur.length) segs.push(cur)
      cur = []
      continue
    }
    const yc = Math.min(yHi, Math.max(yLo, y))
    cur.push(`${sx.to(tx(x)).toFixed(2)},${sy.to(yc).toFixed(2)}`)
  }
  if (cur.length) segs.push(cur)
  return segs.filter((s) => s.length >= 2).map((s) => s.join(' '))
}

/**
 * 采样一条时间序列，返回 {t, value} 点列。
 * 用于「量–时间」与「变化率–时间」两张图。
 */
export function sampleTimeSeries(stateOf, tMin, tMax, count = 240) {
  const n = Math.max(2, Math.floor(count))
  const out = []
  for (let i = 0; i < n; i += 1) {
    const t = i === n - 1 ? tMax : tMin + ((tMax - tMin) * i) / (n - 1)
    out.push({ t, state: stateOf(t) })
  }
  return out
}
