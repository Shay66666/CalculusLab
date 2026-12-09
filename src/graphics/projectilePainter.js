/**
 * ============================================================
 * 二维抛体运动 · 绘图几何（纯函数，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 一条贯穿全文件的规矩：**画面必须是等比例的**。
 *
 * 如果横轴纵向缩放不同，抛物线会被「拉扁」或「拉高」，
 * 学生看到的抛射角、切线方向全是错的 —— 那比不画更有害。
 * 所以二维轨迹一律用**同一个 scale**，宁可浪费一些画布空间。
 *
 * 时间图（x-t、y-t、vx-t、vy-t、|v|-t）与轨迹不同，它们横纵轴本来就不同量纲，
 * 用独立 scale 是正确的。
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

/* ================================================================== */
/* 一、二维轨迹场景（等比例）                                          */
/* ================================================================== */

/**
 * 构建轨迹场景几何。
 *
 * @param {Object} opts
 * @param {{xs:number[],ys:number[]}} opts.trajectory 完整预测轨迹
 * @param {Object} opts.solution 解析解（用来标最高点/落地点）
 * @param {{width:number,height:number}} opts.box
 * @param {Object|null} opts.current 当前状态 {x,y,vx,vy,speed}
 * @param {boolean} [opts.showVectors]
 * @param {boolean} [opts.equalAspect] 是否等比例（默认 true）
 */
export function buildTrajectoryScene(opts) {
  const {
    trajectory = { xs: [], ys: [] },
    solution,
    box,
    current = null,
    showVectors = true,
    equalAspect = true
  } = opts

  const W = Math.max(160, box.width)
  const H = Math.max(140, box.height)
  const padL = 54
  const padR = 30
  const padTop = 22
  const padBottom = 42
  const plotW = Math.max(20, W - padL - padR)
  const plotH = Math.max(20, H - padTop - padBottom)

  // 数据范围
  const xs = trajectory.xs.filter((v) => Number.isFinite(v))
  const ys = trajectory.ys.filter((v) => Number.isFinite(v))
  const xMaxData = xs.length ? Math.max(...xs) : 1
  const yMaxData = ys.length ? Math.max(...ys) : 1
  const xLim = Math.max(xMaxData, 1e-6)
  const yLim = Math.max(yMaxData, 1e-6)

  let scaleX
  let scaleY
  if (equalAspect) {
    // 等比例：同一个 scale，取能放下两者的较小值
    const s = Math.min(plotW / xLim, plotH / yLim)
    scaleX = s
    scaleY = s
  } else {
    scaleX = plotW / xLim
    scaleY = plotH / yLim
  }

  // 原点放在左下角（地面 y = 0），x 从 0 开始
  const originX = padL
  const originY = padTop + plotH
  const sx = makeScale(0, xLim, originX, originX + xLim * scaleX)
  const sy = makeScale(0, yLim, originY, originY - yLim * scaleY)

  const path = trajectory.xs
    .map((x, i) => {
      const y = trajectory.ys[i]
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null
      return `${sx.to(x).toFixed(2)},${sy.to(Math.max(0, y)).toFixed(2)}`
    })
    .filter(Boolean)
    .join(' ')

  // 已走过的轨迹
  let traveled = ''
  if (current && Number.isFinite(current.t)) {
    const seg = []
    for (let i = 0; i < trajectory.xs.length; i += 1) {
      const tt = trajectory.ts?.[i]
      if (!Number.isFinite(tt) || tt > current.t + 1e-12) break
      const x = trajectory.xs[i]
      const y = trajectory.ys[i]
      if (Number.isFinite(x) && Number.isFinite(y)) {
        seg.push(`${sx.to(x).toFixed(2)},${sy.to(Math.max(0, y)).toFixed(2)}`)
      }
    }
    traveled = seg.join(' ')
  }

  // 关键点
  const landmarks = []
  if (solution?.ok) {
    if (solution.apexTime !== null) {
      landmarks.push({
        kind: 'apex',
        x: solution.apexX,
        y: solution.apexHeight,
        px: sx.to(solution.apexX),
        py: sy.to(solution.apexHeight),
        label: `最高点 ${solution.apexHeight.toFixed(1)} m`
      })
    }
    landmarks.push({
      kind: 'landing',
      x: solution.range,
      y: 0,
      px: sx.to(solution.range),
      py: sy.to(0),
      label: `落地点 ${solution.range.toFixed(1)} m`
    })
    landmarks.push({
      kind: 'launch',
      x: 0,
      y: solution.h0,
      px: sx.to(0),
      py: sy.to(solution.h0),
      label: ''
    })
  }

  // 当前点与向量
  let dot = null
  let velocityArrow = null
  let gravityArrow = null
  let components = null
  if (current && Number.isFinite(current.x) && Number.isFinite(current.y)) {
    const px = sx.to(current.x)
    const py = sy.to(current.y)
    dot = { px, py, speed: current.speed }
    if (showVectors) {
      // 速度向量：按「每 m/s 对应多少像素」缩放，且与轨迹同一比例（角比例）
      const vScale = Math.min(
        (plotW * 0.28) / Math.max(1e-9, Math.hypot(current.vx ?? 0, current.vy ?? 0)),
        scaleX * 4
      )
      const vx = (current.vx ?? 0) * vScale
      const vy = (current.vy ?? 0) * vScale
      velocityArrow = {
        x1: px,
        y1: py,
        x2: px + vx,
        // 屏幕上 y 向下，物理 y 向上 ⇒ 取负
        y2: py - vy
      }
      components = {
        vxLine: { x1: px, y1: py, x2: px + vx, y2: py },
        vyLine: { x1: px, y1: py, x2: px, y2: py - vy },
        boxPath: `M ${px} ${py} L ${px + vx} ${py} L ${px + vx} ${py - vy} L ${px} ${py - vy} Z`
      }
      const gLen = Math.min(plotH * 0.22, 46)
      gravityArrow = { x1: px, y1: py, x2: px, y2: py + gLen }
    }
  }

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    scaleX,
    scaleY,
    equalAspect,
    /** 等比例时横纵 1 m 对应同样像素 —— 这是本文件的核心保证 */
    pxPerMeter: { x: scaleX, y: scaleY },
    sx,
    sy,
    originX,
    originY,
    path,
    traveled,
    landmarks,
    dot,
    velocityArrow,
    gravityArrow,
    components,
    xTicks: ticksOf(0, xLim, 6).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) })),
    yTicks: ticksOf(0, yLim, 5).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
    groundY: sy.to(0),
    xLim,
    yLim
  }
}

/* ================================================================== */
/* 二、时间序列图（x-t / y-t / vx-t / vy-t / |v|-t）                    */
/* ================================================================== */

/**
 * @param {Object} opts
 * @param {number[]} opts.ts
 * @param {number[]} opts.ys
 * @param {string} opts.yLabel
 * @param {number} opts.tMin
 * @param {number} opts.tMax
 * @param {number} opts.cursor
 * @param {number[]} [opts.extraSeries] 额外曲线（例如 y-t 上的切线）
 * @param {boolean} [opts.includeZero]
 */
export function buildSeriesChart(opts) {
  const {
    ts = [],
    ys = [],
    yLabel = '',
    tMin,
    tMax,
    box,
    cursor = null,
    extraSeries = [],
    includeZero = true,
    shadeToCursor = false
  } = opts

  const W = Math.max(140, box.width)
  const H = Math.max(80, box.height)
  const padL = 52
  const padR = 16
  const padTop = 14
  const padBottom = 28
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const sx = makeScale(tMin, tMax, padL, padL + plotW)
  const vals = ys.filter((v) => Number.isFinite(v))
  let lo = vals.length ? Math.min(...vals) : -1
  let hi = vals.length ? Math.max(...vals) : 1
  if (includeZero) {
    lo = Math.min(lo, 0)
    hi = Math.max(hi, 0)
  }
  if (!(hi > lo)) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.14
  lo -= pad
  hi += pad
  const sy = makeScale(lo, hi, padTop + plotH, padTop)

  const line = (xs, vals2) => {
    const seg = []
    for (let i = 0; i < xs.length; i += 1) {
      const x = xs[i]
      const y = vals2[i]
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      seg.push(`${sx.to(x).toFixed(2)},${sy.to(Math.min(hi, Math.max(lo, y))).toFixed(2)}`)
    }
    return seg.join(' ')
  }

  const main = line(ts, ys)
  const extras = extraSeries.map((e) => ({ poly: line(e.ts ?? ts, e.ys), kind: e.kind ?? 'extra' }))

  const cursorX = Number.isFinite(cursor) && cursor >= tMin && cursor <= tMax ? sx.to(cursor) : null

  // 游标左侧的填色区域（「积分区域」）
  let shade = ''
  if (shadeToCursor && cursorX !== null) {
    const seg = []
    for (let i = 0; i < ts.length; i += 1) {
      const x = ts[i]
      const y = ys[i]
      if (!Number.isFinite(x) || !Number.isFinite(y) || x > cursor) break
      seg.push(`${sx.to(x).toFixed(2)},${sy.to(Math.min(hi, Math.max(lo, y))).toFixed(2)}`)
    }
    if (seg.length >= 2) {
      shade = `M ${sx.to(ts[0]).toFixed(2)} ${sy.to(0).toFixed(2)} L ${seg.join(' L ')} L ${cursorX.toFixed(2)} ${sy.to(0).toFixed(2)} Z`
    }
  }

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    xRange: [tMin, tMax],
    yRange: [lo, hi],
    sx,
    sy,
    zeroY: sy.to(0),
    main,
    extras,
    shade,
    cursorX,
    xTicks: ticksOf(tMin, tMax, 5).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) })),
    yTicks: ticksOf(lo, hi, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
    yLabel
  }
}

/* ================================================================== */
/* 三、射程随角度的曲线 R(θ)                                           */
/* ================================================================== */

/**
 * @param {Object} opts
 * @param {(deg:number)=>number} opts.rangeFn
 * @param {number|null} opts.currentAngle
 * @param {number|null} opts.optimalAngle
 * @param {{width:number,height:number}} opts.box
 */
export function buildRangeChart(opts) {
  const { rangeFn, currentAngle = null, optimalAngle = null, box } = opts
  const n = 181
  const angles = []
  const ranges = []
  for (let i = 0; i < n; i += 1) {
    const a = (90 * i) / (n - 1)
    angles.push(a)
    ranges.push(rangeFn(a))
  }
  const W = Math.max(160, box.width)
  const H = Math.max(100, box.height)
  const padL = 54
  const padR = 18
  const padTop = 16
  const padBottom = 30
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const sx = makeScale(0, 90, padL, padL + plotW)
  const vals = ranges.filter((v) => Number.isFinite(v))
  const hi = vals.length ? Math.max(...vals) : 1
  const sy = makeScale(0, hi * 1.12 || 1, padTop + plotH, padTop)

  const seg = []
  for (let i = 0; i < n; i += 1) {
    if (!Number.isFinite(ranges[i])) continue
    seg.push(`${sx.to(angles[i]).toFixed(2)},${sy.to(ranges[i]).toFixed(2)}`)
  }

  const marker = (deg, cls) => {
    if (!Number.isFinite(deg)) return null
    const r = rangeFn(deg)
    if (!Number.isFinite(r)) return null
    return { cls, deg, range: r, px: sx.to(deg), py: sy.to(r) }
  }

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    plotBottom: padTop + plotH,
    plotW,
    plotH,
    sx,
    sy,
    poly: seg.join(' '),
    current: marker(currentAngle, 'current'),
    optimal: marker(optimalAngle, 'optimal'),
    xTicks: [0, 15, 30, 45, 60, 75, 90].map((v) => ({ v, x: sx.to(v), label: String(v) })),
    yTicks: ticksOf(0, hi * 1.12 || 1, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) }))
  }
}
