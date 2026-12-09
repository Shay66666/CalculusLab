/**
 * ============================================================
 * 最优化 · 绘图层（纯几何，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 三块内容：
 *  1. 目标函数图：曲线 + 可行域阴影 + 候选点标记 + 当前点
 *  2. 导函数图：f′ 曲线 + 零线 + 驻点位置（可选，与目标函数共用横轴）
 *  3. 盒子 / 圆柱的示意图（建模案例专用）
 *
 * 一条硬规矩（与 kinematicsPainter 一致）：
 * **数学值 → 像素只经过一次映射**。裁剪用 SVG clipPath，不在这里做像素裁剪。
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

function fmtTick(v) {
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(4)))
}

/** 数值格式化：给读数用 */
export function fmtNum(v, digits = 4) {
  if (!Number.isFinite(v)) return '—'
  const a = Math.abs(v)
  if (a !== 0 && (a >= 1e6 || a < 1e-4)) return v.toExponential(3)
  return String(Number(v.toPrecision(digits)))
}

/**
 * 把采样点列切成若干段（NaN 处断开），生成 polyline 的 points 字符串。
 * 传入的 yLo / yHi 是**数学坐标**的裁剪范围（不是像素）。
 */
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

/** 在 [xmin,xmax] 上采样函数，输出可直接画的两条曲线（f 与 f′） */
export function sampleCurve(f, df, xmin, xmax, count = 400) {
  const n = Math.max(2, Math.floor(count))
  const xs = []
  const ys = []
  const ds = []
  for (let i = 0; i < n; i += 1) {
    const x = i === n - 1 ? xmax : xmin + ((xmax - xmin) * i) / (n - 1)
    xs.push(x)
    const y = f(x)
    ys.push(Number.isFinite(y) ? y : NaN)
    const d = df(x)
    ds.push(Number.isFinite(d) ? d : NaN)
  }
  return { xs, ys, ds }
}

/**
 * 主图几何：目标函数 + 可行域 + 候选点。
 *
 * @param {Object} opts
 * @param {{xs:number[],ys:number[],ds:number[]}} opts.curve
 * @param {Object} opts.feasible createFeasible 的结果
 * @param {Array} opts.candidates 候选点 [{x, y, label, kind, best}]
 * @param {number|null} opts.currentX 当前游标位置
 * @param {{xmin:number,xmax:number}} opts.view
 * @param {{width:number,height:number}} opts.box
 * @param {boolean} [opts.showFeasible]
 * @param {boolean} [opts.showCandidates]
 * @param {boolean} [opts.showDerivative] 是否在同一张图里叠加 f′
 */
export function buildMainGeometry(opts) {
  const {
    curve,
    feasible,
    candidates = [],
    currentX = null,
    view,
    box,
    showFeasible = true,
    showCandidates = true,
    showDerivative = false
  } = opts

  const W = box.width
  const H = box.height
  const padL = 58
  const padR = 26
  const padTop = 24
  const padBottom = 40
  const plotW = Math.max(10, W - padL - padR)
  const plotH = Math.max(10, H - padTop - padBottom)

  const sx = makeScale(view.xmin, view.xmax, padL, padL + plotW)

  // y 范围：f 与（可选的）f′ 都考虑
  const vals = []
  for (const y of curve.ys) if (Number.isFinite(y)) vals.push(y)
  if (showDerivative) for (const d of curve.ds) if (Number.isFinite(d)) vals.push(d)
  for (const c of candidates) if (Number.isFinite(c.y)) vals.push(c.y)
  let lo = vals.length ? Math.min(...vals) : -1
  let hi = vals.length ? Math.max(...vals) : 1
  if (!(hi > lo)) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  // 保证 0 在范围内（可行域阴影与导数的零线都要用到它）
  if (lo > 0) lo = 0
  if (hi < 0) hi = 0

  const sy = makeScale(lo, hi, padTop + plotH, padTop)
  const zeroY = sy.to(0)

  const lines = toPolylines(curve.xs, curve.ys, sx, sy, lo, hi)
  const dLines = showDerivative ? toPolylines(curve.xs, curve.ds, sx, sy, lo, hi) : []

  // 可行域阴影：每一段一个矩形（数学坐标 → 像素只映射一次）
  const bands = []
  if (showFeasible) {
    for (const [a, b] of feasible.segments) {
      const x1 = Math.max(view.xmin, a)
      const x2 = Math.min(view.xmax, b)
      if (x2 <= x1) continue
      bands.push({
        x: sx.to(x1),
        y: padTop,
        width: Math.max(1, sx.to(x2) - sx.to(x1)),
        height: plotH,
        label: `${fmtTick(Number(x1.toPrecision(6)))} ~ ${fmtTick(Number(x2.toPrecision(6)))}`
      })
    }
  }

  // 候选点
  const points = showCandidates
    ? candidates
        .filter((c) => Number.isFinite(c.x) && (c.x >= view.xmin - 1e-12 && c.x <= view.xmax + 1e-12))
        .map((c) => ({
          ...c,
          px: sx.to(c.x),
          py: Number.isFinite(c.y) ? sy.to(Math.min(hi, Math.max(lo, c.y))) : zeroY
        }))
    : []

  // 当前点（游标）
  let current = null
  if (Number.isFinite(currentX) && currentX >= view.xmin && currentX <= view.xmax) {
    const yNow = interpolate(curve.xs, curve.ys, currentX)
    current = {
      x: currentX,
      y: yNow,
      px: sx.to(currentX),
      py: Number.isFinite(yNow) ? sy.to(Math.min(hi, Math.max(lo, yNow))) : zeroY
    }
  }

  const xTicks = ticksOf(view.xmin, view.xmax, 7).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) }))
  const yTicks = ticksOf(lo, hi, 5).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) }))

  return {
    width: W,
    height: H,
    padL,
    padR,
    padTop,
    padBottom,
    plotW,
    plotH,
    view: { xmin: view.xmin, xmax: view.xmax },
    yRange: [lo, hi],
    sx,
    sy,
    zeroY,
    lines,
    derivativeLines: dLines,
    bands,
    points,
    current,
    xTicks,
    yTicks,
    clipId: 'opt-main-clip'
  }
}

/** 线性插值取曲线上的点 */
function interpolate(xs, ys, x) {
  const n = xs.length
  if (!n) return NaN
  if (x <= xs[0]) return ys[0]
  if (x >= xs[n - 1]) return ys[n - 1]
  for (let i = 1; i < n; i += 1) {
    if (xs[i] >= x) {
      const x0 = xs[i - 1]
      const x1 = xs[i]
      const y0 = ys[i - 1]
      const y1 = ys[i]
      if (!Number.isFinite(y0) || !Number.isFinite(y1)) return NaN
      if (x1 === x0) return y0
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return ys[n - 1]
}

/* ================================================================== */
/* 盒子示意图（伪三维：等轴测投影）                                    */
/* ================================================================== */

/**
 * 把 L×W 的纸板与剪去四角、折起成盒子的过程画成几何数据。
 *
 * 用等轴测投影（把 (u,v) 平面上的点映射到屏幕）：
 *   screenX = originX + (u − v) * cos30°
 *   screenY = originY + (u + v) * sin30° − h * 1
 * 这样不用三维库也能看出「高度」这一维。
 *
 * @param {Object} opts
 * @param {number} opts.L 纸板长
 * @param {number} opts.W 纸板宽
 * @param {number} opts.x 剪角边长
 * @param {{width:number,height:number}} opts.box
 * @param {number} [opts.fold] 折叠进度 0..1
 */
export function buildBoxGeometry({ L, W, x, box, fold = 1 }) {
  const bw = Math.max(80, box.width)
  const bh = Math.max(70, box.height)
  const cos30 = Math.cos(Math.PI / 6)
  const sin30 = Math.sin(Math.PI / 6)

  // 缩放：让纸板在画面里留出边距
  const spanU = L + W
  const scale = Math.min((bw - 46) / (spanU * cos30), (bh - 42) / (spanU * sin30))
  const originX = bw / 2
  const originY = (bh - spanU * sin30 * scale) / 2 + 8

  const proj = (u, v, h = 0) => ({
    x: originX + (u - v) * cos30 * scale,
    y: originY + (u + v) * sin30 * scale - h * scale
  })

  const safeX = Math.max(0, Math.min(x, Math.min(L, W) / 2))
  const bx = L - 2 * safeX // 底面长
  const by = W - 2 * safeX // 底面宽
  const height = safeX * fold

  // 纸板外框的四个角
  const boardCorners = [proj(0, 0), proj(L, 0), proj(L, W), proj(0, W)]
  // 四个剪角（每个是一个正方形，4 个顶点）
  const cuts = [
    [
      [0, 0],
      [safeX, 0],
      [safeX, safeX],
      [0, safeX]
    ],
    [
      [L - safeX, 0],
      [L, 0],
      [L, safeX],
      [L - safeX, safeX]
    ],
    [
      [L - safeX, W - safeX],
      [L, W - safeX],
      [L, W],
      [L - safeX, W]
    ],
    [
      [0, W - safeX],
      [safeX, W - safeX],
      [safeX, W],
      [0, W]
    ]
  ].map((poly) => poly.map(([u, v]) => proj(u, v)))

  // 折起后的盒子：底面 + 4 个侧面（顶面开口）
  const b0 = proj(safeX, safeX, height)
  const b1 = proj(safeX + bx, safeX, height)
  const b2 = proj(safeX + bx, safeX + by, height)
  const b3 = proj(safeX, safeX + by, height)

  const faces = [
    {
      id: 'bottom',
      // 底面（在高度 height 处）
      poly: [proj(safeX, safeX, height), proj(safeX + bx, safeX, height), proj(safeX + bx, safeX + by, height), proj(safeX, safeX + by, height)],
      tone: 'bottom'
    },
    {
      id: 'left',
      poly: [proj(safeX, safeX, height), proj(safeX, safeX, 0), proj(safeX, safeX + by, 0), proj(safeX, safeX + by, height)],
      tone: 'side-dark'
    },
    {
      id: 'right',
      poly: [proj(safeX + bx, safeX, height), proj(safeX + bx, safeX, 0), proj(safeX + bx, safeX + by, 0), proj(safeX + bx, safeX + by, height)],
      tone: 'side'
    },
    {
      id: 'front',
      poly: [proj(safeX, safeX + by, height), proj(safeX, safeX + by, 0), proj(safeX + bx, safeX + by, 0), proj(safeX + bx, safeX + by, height)],
      tone: 'side-light'
    },
    {
      id: 'back',
      poly: [proj(safeX, safeX, height), proj(safeX, safeX, 0), proj(safeX + bx, safeX, 0), proj(safeX + bx, safeX, height)],
      tone: 'side-darker'
    }
  ]

  const toPath = (poly) => poly.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') + ' Z'

  return {
    width: bw,
    height: bh,
    scale,
    origin: { x: originX, y: originY },
    board: { path: toPath(boardCorners), corners: boardCorners },
    cuts: cuts.map((poly) => ({ path: toPath(poly), poly })),
    faces: faces.map((f) => ({ ...f, path: toPath(f.poly) })),
    base: { b0, b1, b2, b3 },
    dims: {
      L: bx,
      W: by,
      h: height,
      volume: fold > 0.98 ? bx * by * height : null,
      baseArea: bx * by
    },
    /** 退化判断：底面边长 ≤ 0 或高度为 0 */
    degenerate: bx <= 1e-9 || by <= 1e-9,
    degenerateReason:
      bx <= 1e-9 || by <= 1e-9
        ? '剪角边长已经达到或超过纸板短边的一半：底面退化，盒子不存在。'
        : ''
  }
}

/* ================================================================== */
/* 圆柱示意图                                                          */
/* ================================================================== */

/**
 * 圆柱侧视图 + 上下底面（等轴测看成一个椭圆）。
 *
 * @param {Object} opts
 * @param {number} opts.r 半径
 * @param {number} opts.h 高度
 * @param {{width:number,height:number}} opts.box
 * @param {boolean} [opts.lid] 是否有盖
 */
export function buildCylinderGeometry({ r, h, box, lid = true }) {
  const bw = Math.max(80, box.width)
  const bh = Math.max(70, box.height)
  if (!(r > 0) || !(h > 0)) {
    return { width: bw, height: bh, degenerate: true, reason: '半径或高度为 0，容器退化。' }
  }

  const padX = 40
  const padY = 30
  const availW = bw - padX * 2
  const availH = bh - padY * 2
  // 侧视图的包围盒：宽 2r，高 h（椭圆短轴按 0.32 压缩）
  const squash = 0.32
  const totalW = 2 * r
  const totalH = h + 2 * r * squash
  const scale = Math.min(availW / totalW, availH / totalH)

  const cx = bw / 2
  const topY = (bh - totalH * scale) / 2
  const bottomY = topY + totalH * scale
  const rx = r * scale
  const ry = r * scale * squash

  const topCenterY = topY + ry
  const bottomCenterY = bottomY - ry

  // 侧壁：两条竖直线 + 上下两个半椭圆弧
  const side = `M ${cx - rx} ${topCenterY} L ${cx - rx} ${bottomCenterY} A ${rx} ${ry} 0 0 0 ${cx + rx} ${bottomCenterY} L ${cx + rx} ${topCenterY}`

  return {
    width: bw,
    height: bh,
    scale,
    cx,
    rx,
    ry,
    topCenterY,
    bottomCenterY,
    sidePath: side,
    topEllipse: { cx, cy: topCenterY, rx, ry },
    bottomEllipse: { cx, cy: bottomCenterY, rx, ry },
    /** 有盖才画顶面；无盖时顶面用虚线表示「开口」 */
    lid,
    dims: { r, h, ratio: h / r },
    degenerate: false,
    reason: ''
  }
}

/* ================================================================== */
/* 小图例                                                              */
/* ================================================================== */

export function candidateLegend(kind) {
  if (kind === 'best') return { color: 'best', label: '最优解' }
  if (kind === 'endpoint') return { color: 'endpoint', label: '可行域端点' }
  if (kind === 'singular') return { color: 'singular', label: '不可导点（候选）' }
  if (kind === 'min') return { color: 'min', label: '极小值点' }
  if (kind === 'max') return { color: 'max', label: '极大值点' }
  if (kind === 'neither') return { color: 'neither', label: '驻点（不是极值）' }
  return { color: 'critical', label: '驻点' }
}
