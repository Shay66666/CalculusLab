/**
 * ============================================================
 * 一维运动学 · 绘图层（纯几何计算，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 只负责把「模型 + 采样数据 + 时间游标」翻译成坐标与路径字符串，
 * 组件拿去做 SVG 渲染。
 *
 * 一条硬规矩：**这里的裁剪只影响画面，不回流到物理计算。**
 * 超出视窗的曲线会被截断，但位移、路程、速度、加速度一律用
 * 未裁剪的模型值（在 core/kinematics.js 里算）。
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

function ticksOf(lo, hi, target) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return []
  const step = niceStep(hi - lo, target)
  const out = []
  const start = Math.ceil(lo / step) * step
  for (let v = start; v <= hi + step * 1e-6; v += step) {
    // 消掉 0.30000000000000004 这类浮点毛刺
    const clean = Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12))
    out.push(clean)
  }
  return out
}

function fmtTick(v) {
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e4 || a < 1e-3) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(4)))
}

/**
 * 把点列切成若干段（NaN 断开），每段生成一条 polyline 的 points 字符串。
 *
 * **裁剪的坐标系是数学坐标，不是像素坐标。**
 * v0.4.0 曾经把 `top - 6` / `top + panelH + 6`（像素）当成函数值的上下界传进来，
 * 于是 `sy.to()` 收到的是「像素值当数学值」的输入，再映射一次，结果位置曲线起点
 * 被抬高、速度与加速度曲线整体飞出画板（实测 a 面板首点偏了 2 万像素）。
 *
 * 现在的做法：
 *  - 数学值只按**数学结果**裁剪到 y 轴范围（`yLo / yHi`），保证路径不会画出天文数字；
 *  - 真正的「只画在面板里」交给 SVG 的 clipPath（见 TripleChart.vue），
 *    它按像素裁，但**不改变任何一个坐标**。
 * 所以这里输出的每个点都严格等于 `sy.to(真实函数值)`（除非真的超出 y 轴范围）。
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
    // 数学裁剪：只防止极端值把路径拉爆，范围就是该面板的 y 轴范围
    const yc = Math.min(yHi, Math.max(yLo, y))
    cur.push(`${sx.to(x).toFixed(2)},${sy.to(yc).toFixed(2)}`)
  }
  if (cur.length) segs.push(cur)
  return segs.filter((s) => s.length >= 2).map((s) => s.join(' '))
}

/** 用线性插值在一个采样序列里取任意时刻的函数值（画面积补端点用） */
function interpAt(ts, ys, x) {
  const n = ts.length
  if (!n) return NaN
  if (x <= ts[0]) return ys[0]
  if (x >= ts[n - 1]) return ys[n - 1]
  for (let i = 1; i < n; i += 1) {
    if (ts[i] >= x) {
      const x0 = ts[i - 1]
      const x1 = ts[i]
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
/* 一、仿真区                                                          */
/* ================================================================== */

/**
 * 仿真区几何：道路、刻度、小车、速度/加速度箭头。
 *
 * @param {Object} opts
 * @param {{s:number|null,v:number|null,a:number|null,t:number}} opts.state
 * @param {Object} opts.model
 * @param {{width:number,height:number}} opts.box
 * @param {boolean} [opts.showArrows]
 */
export function buildSimulationGeometry({ state, model, box, showArrows = true }) {
  const W = box.width
  const H = box.height
  const roadY = Math.round(H * 0.66)
  const padL = 54
  const padR = 54

  const sMin = model.scales.sMin
  const sMax = model.scales.sMax
  const span = Math.max(sMax - sMin, 1e-9)
  // 位置范围加 12% 余量，避免车贴着边框
  const lo = sMin - span * 0.12
  const hi = sMax + span * 0.12
  const sx = makeScale(lo, hi, padL, W - padR)

  const sNow = Number.isFinite(state.s) ? state.s : null
  const carX = sNow === null ? null : Math.min(W - padR, Math.max(padL, sx.to(sNow)))

  const ticks = ticksOf(lo, hi, 8).map((v) => ({
    v,
    x: sx.to(v),
    label: fmtTick(v),
    isZero: v === 0
  }))

  // 箭头长度：相对该模型的速度 / 加速度峰值，最短 18px 保证可见
  const vScale = Math.max(model.scales.vScale, Number.MIN_VALUE)
  const aScale = Math.max(model.scales.aScale, Number.MIN_VALUE)
  const v = Number.isFinite(state.v) ? state.v : null
  const a = Number.isFinite(state.a) ? state.a : null
  const arrowMax = Math.min(140, W * 0.22)

  const arrow = (value, scale, y) => {
    if (!showArrows || value === null || Math.abs(value) <= scale * 1e-9) return null
    const len = Math.max(18, Math.min(arrowMax, (Math.abs(value) / scale) * arrowMax))
    const dir = value >= 0 ? 1 : -1
    return {
      x1: carX,
      x2: carX + dir * len,
      y,
      dir,
      value
    }
  }

  return {
    width: W,
    height: H,
    roadY,
    road: { x1: padL - 18, x2: W - padR + 18, y: roadY },
    scale: sx,
    ticks,
    car: {
      x: carX,
      y: roadY,
      // 车身尺寸固定：车不是「按比例」画的，避免误导
      w: 54,
      h: 26,
      wheelR: 6,
      outOfRange: sNow !== null && (sNow < lo || sNow > hi)
    },
    velocityArrow: arrow(v, vScale, roadY - 52),
    accelerationArrow: arrow(a, aScale, roadY - 84),
    velocityLabel: v === null ? '—' : `${v.toFixed(2)} m/s`,
    accelerationLabel: a === null ? '不存在' : `${a.toFixed(2)} m/s²`,
    positionLabel: sNow === null ? '—' : `${sNow.toFixed(2)} m`
  }
}

/* ================================================================== */
/* 二、三图联动                                                        */
/* ================================================================== */

const PANEL_IDS = ['s', 'v', 'a']

/**
 * 三图几何。
 *
 * 坐标约定（v0.4.1 起严格执行）：
 *  - 数学值 → 像素只经过 `sx.to()` / `sy.to()` **一次**；
 *  - 裁剪分两层：数学裁剪（限到 y 轴范围）与像素裁剪（SVG clipPath，逐面板一个）；
 *  - `panel.clipId` 给组件用来画 `clip-path="url(#…)"`，裁剪只影响可见性，
 *    不改变任何坐标。
 *
 * @param {Object} opts
 * @param {Object} opts.series  model.sampleSeries 的结果
 * @param {number} opts.t      当前时间游标
 * @param {{tmin:number,tmax:number}} opts.view
 * @param {Object} opts.model
 * @param {{width:number,height:number}} opts.box
 * @param {Object} opts.show   { tangent, area, cursor, labels }
 * @param {number} [opts.t0]   积分起点（默认取模型定义域起点，而不是视图左端）
 */
export function buildTripleGeometry({ series, t, view, model, box, show = {}, t0 = null }) {
  const W = box.width
  const H = box.height
  const padL = 56
  const padR = 22
  const padTop = 18
  const gap = 30
  const panelH = (H - padTop - gap * 2 - 12) / 3

  const sx = makeScale(view.tmin, view.tmax, padL, W - padR)
  // 积分/累计的起点是**物理初始时刻**，不是视图左端：
  // 视图缩放只改变画哪一段，不改变「位移从哪算起」。
  const start = Number.isFinite(t0) ? t0 : model.domain[0]

  const panels = PANEL_IDS.map((id, index) => {
    const top = padTop + index * (panelH + gap)
    const data = id === 's' ? series.s : id === 'v' ? series.v : series.a
    const finite = data.filter((x) => Number.isFinite(x))
    let lo = finite.length ? Math.min(...finite) : -1
    let hi = finite.length ? Math.max(...finite) : 1
    // y 轴一定包含 0：正负号是这一章的核心信息
    lo = Math.min(lo, 0)
    hi = Math.max(hi, 0)
    const pad = Math.max((hi - lo) * 0.14, 1e-9)
    lo -= pad
    hi += pad
    const sy = makeScale(lo, hi, top + panelH, top)

    // ✅ 数学裁剪：把范围限在 y 轴上，绝不把像素值当作函数值传进来
    const lines = toPolylines(series.ts, data, sx, sy, lo, hi)
    const zeroY = sy.to(0)

    // ---- 积分区域：从物理起点到游标，正负分开着色，过零点处补点 ----
    const areas = []
    if (show.area && (id === 'v' || id === 'a')) {
      const lo1 = Math.min(start, t)
      const hi1 = Math.max(start, t)
      const pts = []
      for (let i = 0; i < series.ts.length; i += 1) {
        const x = series.ts[i]
        const y = data[i]
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue
        if (x < lo1 - 1e-12 || x > hi1 + 1e-12) continue
        pts.push({ x, y })
      }
      // 端点补齐：起点与游标本身不一定落在采样点上，用同一序列插值
      const yStart = interpAt(series.ts, data, lo1)
      const yEnd = interpAt(series.ts, data, hi1)
      if (pts.length === 0) {
        if (Number.isFinite(yStart) && Number.isFinite(yEnd) && lo1 !== hi1) {
          pts.push({ x: lo1, y: yStart }, { x: hi1, y: yEnd })
        }
      } else {
        if (pts[0].x > lo1 + 1e-12 && Number.isFinite(yStart)) pts.unshift({ x: lo1, y: yStart })
        if (pts[pts.length - 1].x < hi1 - 1e-12 && Number.isFinite(yEnd)) pts.push({ x: hi1, y: yEnd })
      }

      // 按符号切段：变号处插入精确的（或插值得到的）零点，
      // 否则填色区域会在零线附近留下一个缺口
      const withZeros = []
      for (let i = 0; i < pts.length; i += 1) {
        const cur = pts[i]
        const prev = withZeros[withZeros.length - 1]
        if (prev && prev.y !== 0 && cur.y !== 0 && Math.sign(prev.y) !== Math.sign(cur.y)) {
          // 线性插值找零点（采样足够密，误差远小于一个像素）
          const frac = Math.abs(prev.y) / (Math.abs(prev.y) + Math.abs(cur.y))
          withZeros.push({ x: prev.x + (cur.x - prev.x) * frac, y: 0, isZero: true })
        }
        withZeros.push(cur)
      }

      let run = []
      let sign = 0
      const flush = () => {
        if (run.length < 2) {
          run = []
          return
        }
        const pts2 = run.map(
          (p) => `${sx.to(p.x).toFixed(2)},${sy.to(Math.min(hi, Math.max(lo, p.y))).toFixed(2)}`
        )
        const xa = sx.to(run[0].x).toFixed(2)
        const xb = sx.to(run[run.length - 1].x).toFixed(2)
        const path = `M ${xa} ${zeroY.toFixed(2)} L ${pts2.join(' L ')} L ${xb} ${zeroY.toFixed(2)} Z`
        areas.push({ path, sign })
        run = []
      }
      for (const p of withZeros) {
        const s2 = p.y === 0 ? sign || 0 : Math.sign(p.y)
        if (run.length && p.y !== 0 && s2 !== sign) flush()
        if (p.y !== 0) sign = s2
        run.push(p)
      }
      flush()
      // 零面积不画（避免零宽度填充块）
      for (let i = areas.length - 1; i >= 0; i -= 1) if (!areas[i].sign) areas.splice(i, 1)
    }

    // ---- 切线：位置图用斜率 v，速度图用斜率 a ----
    let tangent = null
    if (show.tangent && (id === 's' || id === 'v')) {
      const st = model.stateAt(t)
      const y0 = id === 's' ? st.s : st.v
      const slope = id === 's' ? st.v : st.a
      if (Number.isFinite(y0) && Number.isFinite(slope)) {
        const dtView = view.tmax - view.tmin
        const dx = dtView * 0.12
        const x1 = Math.max(view.tmin, t - dx)
        const x2 = Math.min(view.tmax, t + dx)
        tangent = {
          x1: sx.to(x1),
          y1: sy.to(y0 + slope * (x1 - t)),
          x2: sx.to(x2),
          y2: sy.to(y0 + slope * (x2 - t)),
          slope
        }
      }
    }

    // ---- 关键点：速度为 0 的时刻 ----
    const marks = []
    if (show.labels) {
      for (const z of model.zeroTimes) {
        if (z < view.tmin || z > view.tmax) continue
        const st = model.stateAt(z)
        const yv = id === 's' ? st.s : id === 'v' ? st.v : st.a
        if (!Number.isFinite(yv)) continue
        marks.push({ x: sx.to(z), y: sy.to(Math.min(hi, Math.max(lo, yv))), t: z })
      }
      // 已知分段点单独标注（制动模型的 t*）
      for (const b of model.breaks ?? []) {
        if (!Number.isFinite(b.t) || b.t < view.tmin || b.t > view.tmax) continue
        marks.push({
          x: sx.to(b.t),
          y: zeroY,
          t: b.t,
          kind: 'break',
          label: id === 'a' ? 'a 不存在' : '分段点'
        })
      }
    }

    // ---- 断点：曲线在这些时刻必须真的断开，不画虚假的连接线 ----
    const gaps = (model.breakTimes ?? [])
      .filter((bt) => Number.isFinite(bt) && bt >= view.tmin && bt <= view.tmax)
      .map((bt) => sx.to(bt))

    return {
      id,
      title: id === 's' ? 's(t) 位置 / m' : id === 'v' ? 'v(t) 速度 / (m/s)' : 'a(t) 加速度 / (m/s²)',
      top,
      height: panelH,
      yRange: [lo, hi],
      yTicks: ticksOf(lo, hi, 4).map((v) => ({ v, y: sy.to(v), label: fmtTick(v) })),
      zeroY,
      lines,
      areas,
      tangent,
      marks,
      gaps,
      clipId: `kin-clip-${id}`,
      sy,
      data
    }
  })

  const xTicks = ticksOf(view.tmin, view.tmax, 7).map((v) => ({ v, x: sx.to(v), label: fmtTick(v) }))
  const cursorX = sx.to(Math.min(view.tmax, Math.max(view.tmin, t)))
  const st = model.stateAt(t)

  return {
    width: W,
    height: H,
    padL,
    padR,
    view: { tmin: view.tmin, tmax: view.tmax },
    panels,
    xTicks,
    cursorX,
    cursorInRange: t >= view.tmin - 1e-12 && t <= view.tmax + 1e-12,
    readouts: {
      s: st.s,
      v: st.v,
      a: st.a
    }
  }
}

/** 面积图例文案：正负面积分别代表什么 */
export function areaLegend(panelId) {
  if (panelId === 'v') {
    return [
      { sign: 1, color: 'positive', label: '正面积：向正方向的位移' },
      { sign: -1, color: 'negative', label: '负面积：向负方向的位移' }
    ]
  }
  return [
    { sign: 1, color: 'positive', label: '正面积：速度增加量' },
    { sign: -1, color: 'negative', label: '负面积：速度减少量' }
  ]
}
