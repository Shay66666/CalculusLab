/**
 * ============================================================
 * 绘图层 · 变上限积分双画板绘制器
 * ------------------------------------------------------------
 * 上图：f(t) 曲线 + [下限, 上限] 之间的正负面积 + 上下限竖线
 * 下图：F(x) 曲线（可能分段，断口处不连线）+ 割线 / 切线 + 当前点
 *
 * 只负责「把算好的几何数据画出来」，不做任何数学判断。
 * 全部走对象池：拖动上限时每帧只改坐标，不 create / remove。
 *
 * 注意：JSXGraph 的 line / segment 若用坐标创建，内部点不可直接访问，
 * 因此这里一律「先建两个隐藏点，再用点建线」，之后改点坐标即可。
 * ============================================================
 */

import JXG from 'jsxgraph'

const EMPTY = []

export const ACC_COLORS = {
  f: '#243447',
  positive: '#2f9e6f',
  negative: '#d64545',
  F: '#2f5fe0',
  tangent: '#c2255c',
  secant: '#d9480f',
  lower: '#0b8a6a',
  current: '#2f5fe0'
}

/** 区域填充每段最多用多少个顶点 */
const REGION_MAX_POINTS = 120

function decimate(points, maxPoints) {
  if (points.length <= maxPoints) return points
  const step = (points.length - 1) / (maxPoints - 1)
  const out = []
  for (let i = 0; i < maxPoints; i++) out.push(points[Math.round(i * step)])
  return out
}

export class AccumulationPainter {
  /**
   * @param {*} topBoard    上图（f 与面积）
   * @param {*} bottomBoard 下图（F 与切线）
   */
  constructor(topBoard, bottomBoard) {
    this.top = topBoard
    this.bottom = bottomBoard
    this.colors = { ...ACC_COLORS }
    this._destroyed = false

    this.fCurves = []
    this.regionPolys = []
    this.FCurves = []

    this.show = { f: true, region: true, F: true, tangent: true, secant: true, point: true }
    this.view = { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }

    // ---- 上图标记 ----
    this.lowerGuideTop = this._makeLine(topBoard, this.colors.lower, 1.5, 2, 5, true)
    this.upperGuideTop = this._makeLine(topBoard, this.colors.current, 1.5, 2, 5, true)
    this.lowerLabel = this._makeText(topBoard, 'a', this.colors.lower)
    this.upperLabel = this._makeText(topBoard, 'x', this.colors.current)

    // ---- 下图标记 ----
    this.lowerGuideBottom = this._makeLine(bottomBoard, this.colors.lower, 1.5, 2, 5, true)
    this.tangentLine = this._makeLine(bottomBoard, this.colors.tangent, 2, 0, 7, true)
    this.secantLine = this._makeLine(bottomBoard, this.colors.secant, 1.8, 2, 6, false)

    this.currentPoint = this._makePoint(bottomBoard, this.colors.current, 4)
    this.secantPoint = this._makePoint(bottomBoard, this.colors.secant, 3)

    /** 上限 x 的拖拽手柄（挂在上图 x 轴上） */
    this.handle = null
    this.dragHandler = null
    this.dragging = false
  }

  // ---------------------------------------------------------- 开关

  setShow(partial = {}) {
    Object.assign(this.show, partial)
    this._applyVisibility()
    this.top.update()
    this.bottom.update()
  }

  _applyVisibility() {
    for (const c of this.fCurves) {
      if (c.__hasData) c.setAttribute({ visible: this.show.f })
    }
    for (const p of this.regionPolys) {
      if (p.__hasData) p.setAttribute({ visible: this.show.region })
    }
    for (const c of this.FCurves) {
      if (c.__hasData) c.setAttribute({ visible: this.show.F })
    }
    this.tangentLine.setAttribute({ visible: this.show.tangent && !!this.tangentLine.__hasData })
    this.secantLine.setAttribute({ visible: this.show.secant && !!this.secantLine.__hasData })
    this.currentPoint.setAttribute({ visible: this.show.point && !!this.currentPoint.__hasData })
    this.secantPoint.setAttribute({ visible: this.show.point && !!this.secantPoint.__hasData })
  }

  // ---------------------------------------------------------- 上图：f 曲线

  /** @param {Array<{xs:number[], ys:number[]}>} segments */
  setFunction(segments) {
    if (this._destroyed) return
    this._syncCurves(this.fCurves, this.top, segments ?? [], this.colors.f, 2.4)
    this._applyVisibility()
  }

  // ---------------------------------------------------------- 上图：面积

  /**
   * @param {{positive:Array<Array<{x:number,y:number}>>,
   *          negative:Array<Array<{x:number,y:number}>>}} runs
   */
  setRegion(runs) {
    if (this._destroyed) return
    const groups = [
      ...((runs?.positive ?? []).map((pts) => ({ pts, sign: 1 }))),
      ...((runs?.negative ?? []).map((pts) => ({ pts, sign: -1 })))
    ]

    while (this.regionPolys.length < groups.length) {
      this.regionPolys.push(
        this._makePoolPolygon(this.top, REGION_MAX_POINTS + 2, `acc-region-${this.regionPolys.length}`)
      )
    }

    for (let i = 0; i < this.regionPolys.length; i++) {
      const poly = this.regionPolys[i]
      const g = groups[i]
      if (!g || g.pts.length < 2) {
        poly.__hasData = false
        poly.setAttribute({ visible: false })
        continue
      }
      const top = decimate(g.pts, REGION_MAX_POINTS)
      const path = top.map((p) => [p.x, p.y])
      path.push([top[top.length - 1].x, 0], [top[0].x, 0])
      this._writePolygon(poly, path)
      poly.__hasData = true
      const color = g.sign > 0 ? this.colors.positive : this.colors.negative
      poly.setAttribute({
        fillColor: color,
        fillOpacity: 0.22,
        strokeColor: color,
        strokeWidth: 0.8,
        strokeOpacity: 0.5,
        visible: this.show.region
      })
    }
  }

  // ---------------------------------------------------------- 上图：上下限标记

  setMarkers({ lower, x, view }) {
    if (this._destroyed) return
    if (view) this.view = view
    const span = this.view.ymax - this.view.ymin
    const labelY = this.view.ymax - span * 0.08

    if (Number.isFinite(lower)) {
      this._placeLine(this.lowerGuideTop, lower, 0, lower, 1)
      this.lowerLabel.setPosition(JXG.COORDS_BY_USER, [lower, labelY])
      this.lowerLabel.setAttribute({ visible: true })
    } else {
      this.lowerGuideTop.setAttribute({ visible: false })
      this.lowerLabel.setAttribute({ visible: false })
    }

    if (Number.isFinite(x)) {
      this._placeLine(this.upperGuideTop, x, 0, x, 1)
      this.upperLabel.setPosition(JXG.COORDS_BY_USER, [x, labelY])
      this.upperLabel.setAttribute({ visible: true })
    } else {
      this.upperGuideTop.setAttribute({ visible: false })
      this.upperLabel.setAttribute({ visible: false })
    }
  }

  // ---------------------------------------------------------- 下图：F 曲线

  /** @param {Array<{xs:number[], ys:number[]}>} segments 断口处必须是独立的段 */
  setAccumulation(segments) {
    if (this._destroyed) return
    this._syncCurves(this.FCurves, this.bottom, segments ?? [], this.colors.F, 2.6)
    this._applyVisibility()
  }

  // ---------------------------------------------------------- 下图：切线 / 割线

  /**
   * @param {{x:number, y:number, slope:number|null,
   *          secant?:{x1:number,y1:number,x2:number,y2:number}|null,
   *          lower:number|null}} p
   */
  setTangent(p) {
    if (this._destroyed) return
    const view = this.view
    const halfSpan = Math.max(1e-6, (view.xmax - view.xmin) * 0.5)

    if (Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.slope)) {
      const x1 = p.x - halfSpan
      const x2 = p.x + halfSpan
      this._placeLine(this.tangentLine, x1, p.y + p.slope * (x1 - p.x), x2, p.y + p.slope * (x2 - p.x))
      this.tangentLine.__hasData = true
      this.tangentLine.setAttribute({ visible: this.show.tangent })
    } else {
      this.tangentLine.__hasData = false
      this.tangentLine.setAttribute({ visible: false })
    }

    if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) {
      this.currentPoint.setPosition(JXG.COORDS_BY_USER, [p.x, p.y])
      this.currentPoint.__hasData = true
      this.currentPoint.setAttribute({ visible: this.show.point })
    } else {
      this.currentPoint.__hasData = false
      this.currentPoint.setAttribute({ visible: false })
    }

    const s = p?.secant
    if (
      s &&
      Number.isFinite(s.x1) &&
      Number.isFinite(s.y1) &&
      Number.isFinite(s.x2) &&
      Number.isFinite(s.y2)
    ) {
      this._placeLine(this.secantLine, s.x1, s.y1, s.x2, s.y2)
      this.secantLine.__hasData = true
      this.secantLine.setAttribute({ visible: this.show.secant })
      this.secantPoint.setPosition(JXG.COORDS_BY_USER, [s.x2, s.y2])
      this.secantPoint.__hasData = true
      this.secantPoint.setAttribute({ visible: this.show.point })
    } else {
      this.secantLine.__hasData = false
      this.secantLine.setAttribute({ visible: false })
      this.secantPoint.__hasData = false
      this.secantPoint.setAttribute({ visible: false })
    }

    if (Number.isFinite(p?.lower)) {
      this._placeLine(this.lowerGuideBottom, p.lower, 0, p.lower, 1)
      this.lowerGuideBottom.setAttribute({ visible: true })
    } else {
      this.lowerGuideBottom.setAttribute({ visible: false })
    }

    this.bottom.update()
  }

  // ---------------------------------------------------------- 上限手柄

  /**
   * 上限 x 的拖拽手柄。挂在**上图**的 x 轴上 —— 用户拖的是「积分区间」，
   * 而区间画在上图，拖拽点和视觉对象必须在同一张图上。
   */
  setHandle({ x, onChange, visible = true }) {
    if (this._destroyed) return
    const axis = this.top.defaultAxes?.x
    if (!axis) return
    if (typeof onChange === 'function') this.dragHandler = onChange

    if (!this.handle) {
      this.handle = this.top.create('glider', [0, 0, axis], {
        name: '',
        withLabel: false,
        size: 6,
        fillColor: this.colors.current,
        strokeColor: '#ffffff',
        strokeWidth: 2,
        highlightFillColor: this.colors.current,
        highlightStrokeColor: '#ffffff',
        showInfobox: false,
        snapToGrid: false,
        layer: 13,
        fixed: false
      })
      this.handle.on('drag', () => {
        this.dragging = true
        this.dragHandler?.(this.handle.X())
      })
      this.handle.on('up', () => {
        this.dragging = false
        this.dragHandler?.(this.handle.X())
      })
    }

    // 正在拖时不要回写坐标，否则会和指针抢位置
    if (!this.dragging && Number.isFinite(x)) {
      this.handle.setPosition(JXG.COORDS_BY_USER, [x, 0])
    }
    this.handle.setAttribute({ visible })
  }

  // ---------------------------------------------------------- 内部工具

  _syncCurves(pool, board, list, color, width) {
    while (pool.length < list.length) {
      const curve = board.create('curve', [EMPTY, EMPTY], {
        strokeColor: color,
        strokeWidth: width,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: 8,
        name: `acc-curve-${pool.length}`
      })
      curve.__hasData = false
      pool.push(curve)
    }

    for (let i = 0; i < pool.length; i++) {
      const curve = pool[i]
      const seg = list[i]
      if (!seg || !seg.xs || seg.xs.length < 2) {
        curve.__hasData = false
        curve.dataX = EMPTY
        curve.dataY = EMPTY
        curve.setAttribute({ visible: false })
        continue
      }
      curve.__hasData = true
      curve.dataX = seg.xs
      curve.dataY = seg.ys
      curve.needsUpdate = true
      curve.setAttribute({ visible: true, strokeColor: seg.color ?? color })
    }
  }

  /** 两个隐藏点 + 一条线；straight=true 时向两端无限延伸 */
  _makeLine(board, color, width, dash, layer, straight) {
    const p1 = board.create('point', [0, 0], {
      visible: false,
      fixed: true,
      highlight: false,
      withLabel: false
    })
    const p2 = board.create('point', [0, 0], {
      visible: false,
      fixed: true,
      highlight: false,
      withLabel: false
    })
    const line = board.create('line', [p1, p2], {
      strokeColor: color,
      strokeWidth: width,
      dash: dash || 0,
      straightFirst: !!straight,
      straightLast: !!straight,
      highlight: false,
      fixed: true,
      layer,
      visible: false
    })
    line.__p1 = p1
    line.__p2 = p2
    line.__hasData = false
    return line
  }

  _placeLine(line, x1, y1, x2, y2) {
    line.__p1.setPosition(JXG.COORDS_BY_USER, [x1, y1])
    line.__p2.setPosition(JXG.COORDS_BY_USER, [x2, y2])
    line.needsUpdate = true
  }

  _makePoint(board, color, size) {
    const pt = board.create('point', [0, 0], {
      size,
      face: 'circle',
      fillColor: color,
      strokeColor: '#ffffff',
      strokeWidth: 1.5,
      highlight: false,
      fixed: true,
      withLabel: false,
      layer: 9,
      visible: false
    })
    pt.__hasData = false
    return pt
  }

  _makeText(board, txt, color) {
    const t = board.create('text', [0, 0, txt], {
      fontSize: 12,
      color,
      highlight: false,
      fixed: true,
      layer: 9,
      visible: false
    })
    return t
  }

  _makePoolPolygon(board, vertexCount, name) {
    const points = []
    for (let i = 0; i < vertexCount; i++) {
      points.push(
        board.create('point', [0, 0], {
          visible: false,
          fixed: true,
          highlight: false,
          withLabel: false,
          name: `${name}-v${i}`
        })
      )
    }
    const poly = board.create('polygon', points, {
      fillColor: this.colors.positive,
      fillOpacity: 0.22,
      strokeColor: this.colors.positive,
      strokeWidth: 0.8,
      vertices: { visible: false, fixed: true },
      borders: { highlight: false, fixed: true },
      highlight: false,
      fixed: true,
      hasInnerPoints: false,
      layer: 4,
      visible: false,
      name
    })
    poly.__points = points
    poly.__hasData = false
    return poly
  }

  _writePolygon(poly, path) {
    const pts = poly.__points
    const n = Math.min(path.length, pts.length)
    const lastX = path[n - 1][0]
    const lastY = path[n - 1][1]
    for (let i = 0; i < pts.length; i++) {
      if (i < n) pts[i].setPosition(JXG.COORDS_BY_USER, path[i])
      else pts[i].setPosition(JXG.COORDS_BY_USER, [lastX, lastY])
    }
    poly.needsUpdate = true
  }

  destroy() {
    if (this._destroyed) return
    this._destroyed = true

    const remove = (board, el) => {
      if (!el) return
      try {
        board.removeObject(el)
      } catch {
        /* 忽略重复移除 */
      }
    }

    for (const c of this.fCurves) remove(this.top, c)
    for (const c of this.FCurves) remove(this.bottom, c)
    for (const poly of this.regionPolys) {
      for (const pt of poly.__points ?? []) remove(this.top, pt)
      remove(this.top, poly)
    }

    for (const line of [this.lowerGuideTop, this.upperGuideTop]) {
      remove(this.top, line?.__p1)
      remove(this.top, line?.__p2)
      remove(this.top, line)
    }
    for (const line of [this.lowerGuideBottom, this.tangentLine, this.secantLine]) {
      remove(this.bottom, line?.__p1)
      remove(this.bottom, line?.__p2)
      remove(this.bottom, line)
    }
    remove(this.top, this.lowerLabel)
    remove(this.top, this.upperLabel)
    remove(this.top, this.handle)
    remove(this.bottom, this.currentPoint)
    remove(this.bottom, this.secantPoint)

    this.fCurves = []
    this.FCurves = []
    this.regionPolys = []
  }
}

/**
 * 让两个画板的横轴保持一致。
 *
 * 只同步 x 范围（y 各自独立，因为 f 与 F 的量级完全不同），
 * 并用「正在同步」标志防止 A→B→A 的无限递归。
 */
export function linkBoardsX(a, b) {
  let busy = false

  const sync = (from, to) => {
    if (busy) return
    const bb = from.getBoundingBox()
    const xmin = Math.min(bb[0], bb[2])
    const xmax = Math.max(bb[0], bb[2])
    const tb = to.getBoundingBox()
    const txmin = Math.min(tb[0], tb[2])
    const txmax = Math.max(tb[0], tb[2])
    if (Math.abs(xmin - txmin) < 1e-9 && Math.abs(xmax - txmax) < 1e-9) return

    busy = true
    try {
      const top = Math.max(tb[1], tb[3])
      const bottom = Math.min(tb[1], tb[3])
      to.setBoundingBox([xmin, top, xmax, bottom], false)
      to.update()
    } finally {
      busy = false
    }
  }

  const onA = () => sync(a, b)
  const onB = () => sync(b, a)
  a.on('boundingbox', onA)
  b.on('boundingbox', onB)

  return () => {
    a.off('boundingbox', onA)
    b.off('boundingbox', onB)
  }
}
