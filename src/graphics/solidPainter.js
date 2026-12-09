/**
 * ============================================================
 * 旋转体 · 伪三维几何（纯函数，不碰 DOM / Vue / JSXGraph）
 * ------------------------------------------------------------
 * 用「等轴测」投影把 (x, y 截面半径, 旋转角 θ) 投到二维：
 *
 *   屏幕 x = 轴位置 + r·cosθ·k
 *   屏幕 y = 中心  −  r·sinθ·k
 *
 * 其中 k 是半径方向的比例尺。绕 x 轴旋转的截面在屏幕上是一个**椭圆**
 * （水平半轴 a、竖直半轴 b），用 SVG 的 <ellipse> 画即可，
 * 不需要三维库，也不需要 Plotly。
 *
 * 硬规矩：
 *  - 截面积 π(R² − r²) **处处非负**；R < r 时明确报出来，不静默取绝对值；
 *  - 画出来的半径与用于积分的半径是**同一个数**，不存在「画的时候凑一凑」。
 * ============================================================
 */

/** 线性映射 */
export function makeScale(d0, d1, p0, p1) {
  const span = d1 - d0
  const safe = Math.abs(span) > 0 ? span : 1
  return { to: (v) => p0 + ((v - d0) / safe) * (p1 - p0), span: safe }
}

/**
 * 构建旋转体示意。
 *
 * @param {object} opts
 * @param {{a:number,b:number,rMax:number}} opts.span   轴向范围与最大半径
 * @param {{width:number,height:number}} opts.box
 * @param {(x:number)=>{rIn:number,rOut:number}|null} opts.profile
 * @param {number} opts.slices  切片数（教学滑块）
 * @param {number} opts.tilt    θ 方向压缩比（0.25 ~ 0.6，越小越「扁」）
 */
export function buildSolidScene(opts) {
  const W = Math.max(280, opts.box.width)
  const H = Math.max(220, opts.box.height)
  const padL = 44
  const padR = 44
  const padT = 26
  const padB = 34
  const span = opts.span
  const slices = Math.max(2, Math.min(120, Math.round(opts.slices ?? 20)))
  const tilt = Math.max(0.15, Math.min(0.7, opts.tilt ?? 0.38))

  const plotW = Math.max(20, W - padL - padR)
  const plotH = Math.max(20, H - padT - padB)

  // 轴方向的像素比例：把 [a, b] 铺满左右
  const sx = makeScale(span.a, span.b, padL, W - padR)
  // 半径方向的像素比例：rMax 对应略小于半个 plotH，给椭圆上下沿留边
  const ky = (plotH * 0.42) / Math.max(1e-9, span.rMax)
  const cy = padT + plotH / 2

  const shells = []
  for (let i = 0; i < slices; i += 1) {
    const x0 = span.a + ((span.b - span.a) * i) / slices
    const x1 = span.a + ((span.b - span.a) * (i + 1)) / slices
    const xm = (x0 + x1) / 2
    const prof = opts.profile(xm)
    if (!prof) continue
    const rIn = Math.max(0, Number(prof.rIn) || 0)
    const rOut = Math.max(0, Number(prof.rOut) || 0)
    shells.push({
      x0,
      x1,
      xm,
      rIn,
      rOut,
      // 屏幕几何：轴向宽度、外椭圆（水平半轴 = rOut·ky，竖直半轴 = rOut·ky·tilt）
      px0: sx.to(x0),
      px1: sx.to(x1),
      cx: (sx.to(x0) + sx.to(x1)) / 2,
      cy,
      rxOut: rOut * ky,
      ryOut: rOut * ky * tilt,
      rxIn: rIn * ky,
      ryIn: rIn * ky * tilt,
      valid: rOut + 1e-12 >= rIn
    })
  }

  // 母线：上轮廓 y = R(x)，下轮廓 y = r(x)（只画在正半侧，另半侧靠椭圆体现）
  const outline = []
  const N = 121
  for (let i = 0; i < N; i += 1) {
    const x = span.a + ((span.b - span.a) * i) / (N - 1)
    const prof = opts.profile(x)
    if (!prof) continue
    outline.push({
      x,
      px: sx.to(x),
      pyOut: cy - Math.max(0, prof.rOut) * ky,
      pyIn: cy - Math.max(0, prof.rIn) * ky
    })
  }

  return {
    width: W,
    height: H,
    left: padL,
    right: padR,
    top: padT,
    bottom: padB,
    axisY: cy,
    sx,
    ky,
    tilt,
    shells,
    outline,
    span
  }
}

/**
 * 侧面（平面区域）视图：x 轴 + 区域填充。用来说明「平面区域长什么样」。
 */
export function buildRegionScene(opts) {
  const W = Math.max(280, opts.box.width)
  const H = Math.max(160, opts.box.height)
  const padL = 44
  const padR = 44
  const padT = 14
  const padB = 28
  const span = opts.span
  const sx = makeScale(span.a, span.b, padL, W - padR)
  const sy = makeScale(-span.rMax, span.rMax, H - padB, padT)
  const N = 161
  const upper = []
  const lower = []
  for (let i = 0; i < N; i += 1) {
    const x = span.a + ((span.b - span.a) * i) / (N - 1)
    const prof = opts.profile(x)
    if (!prof) continue
    upper.push({ x, px: sx.to(x), py: sy.to(prof.rOut) })
    lower.push({ x, px: sx.to(x), py: sy.to(prof.rIn) })
  }
  const path =
    upper.length > 1
      ? `M${upper.map((p) => `${p.px.toFixed(2)},${p.py.toFixed(2)}`).join(' L')} L${lower
          .slice()
          .reverse()
          .map((p) => `${p.px.toFixed(2)},${p.py.toFixed(2)}`)
          .join(' L')} Z`
      : ''
  return { width: W, height: H, left: padL, right: padR, top: padT, bottom: padB, sx, sy, path, axisY: sy.to(0) }
}
