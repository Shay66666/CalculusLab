/**
 * ============================================================
 * 绘图层 · 导数双画板绘制器
 * ------------------------------------------------------------
 * 上图：f(x) + 割线 PQ + 切线 + P/Q + Δx/Δy 直角边
 * 下图：f′(x) 曲线（数值差分 / 符号求导两条）+ 当前点 + 断点空心圈
 *
 * 只负责「把算好的几何数据画出来」，不做任何数学判断。
 * 全部走对象池：拖动 P/Q 时每帧只改坐标，不 create / remove。
 *
 * JSXGraph 的 line 若用裸坐标创建，内部点不可访问；这里一律
 * 「先建两个隐藏点，再用点建线」，之后改点坐标即可。
 * ============================================================
 */

import JXG from 'jsxgraph'

const EMPTY = []

export const DERIV_COLORS = {
  f: '#243447',
  tangent: '#c2255c',
  secant: '#d9480f',
  pointP: '#2f5fe0',
  pointQ: '#0b8a6a',
  df: '#2f5fe0',
  dfSymbolic: '#0b8a6a',
  guide: '#9aa7b8',
  delta: '#8a6d3b'
}

export class DerivativePainter {
  /**
   * @param {*} topBoard    上图（f、割线、切线）
   * @param {*} bottomBoard 下图（f′）
   */
  constructor(topBoard, bottomBoard) {
    this.top = topBoard
    this.bottom = bottomBoard
    this.colors = { ...DERIV_COLORS }
    this._destroyed = false

    this.fCurves = []
    this.dfCurves = []
    this.dfSymbolicCurves = []

    this.show = { f: true, secant: true, tangent: true, delta: true, df: true, symbolic: true, point: true }
    this.view = { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }
    this.viewDf = { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }

    // ---- 上图 ----
    this.secantLine = this._makeLine(topBoard, this.colors.secant, 1.8, 0, 6, true)
    this.tangentLine = this._makeLine(topBoard, this.colors.tangent, 2, 0, 7, true)
    this.verticalTangent = this._makeLine(topBoard, this.colors.tangent, 1.8, 3, 7, true)
    this.guideTop = this._makeLine(topBoard, this.colors.guide, 1.2, 2, 3, true)

    this.dxLeg = this._makeLine(topBoard, this.colors.delta, 1.4, 2, 5, false)
    this.dyLeg = this._makeLine(topBoard, this.colors.delta, 1.4, 2, 5, false)

    this.pointP = this._makePoint(topBoard, this.colors.pointP, 5)
    this.pointQ = this._makePoint(topBoard, this.colors.pointQ, 5)
    /**
     * 补定义点之类的孤立点：函数只在这一个点有值。
     * 曲线在数学上是断的（两侧都没有值），折线画不出「一个点」，
     * 所以必须单独用一个实心点标出来，否则补定义等于什么都没发生。
     */
    this.isolatedPoints = []

    this.dxLabel = this._makeText(topBoard, 'Δx', this.colors.delta)
    this.dyLabel = this._makeText(topBoard, 'Δy', this.colors.delta)

    // ---- 下图 ----
    this.guideBottom = this._makeLine(bottomBoard, this.colors.guide, 1.2, 2, 3, true)
    this.currentPoint = this._makePoint(bottomBoard, this.colors.df, 4.5)
    this.breakPoints = []

    /** P / Q 手柄 */
    this.handleP = null
    this.handleQ = null
    this.dragP = null
    this.dragQ = null
    this.draggingP = false
    this.draggingQ = false
  }

  // ---------------------------------------------------------- 开关

  setShow(partial = {}) {
    Object.assign(this.show, partial)
    this._applyVisibility()
    this.top.update()
    this.bottom.update()
  }

  _applyVisibility() {
    for (const c of this.fCurves) if (c.__hasData) c.setAttribute({ visible: this.show.f })
    for (const c of this.dfCurves) if (c.__hasData) c.setAttribute({ visible: this.show.df })
    for (const c of this.dfSymbolicCurves) {
      if (c.__hasData) c.setAttribute({ visible: this.show.df && this.show.symbolic })
    }
    this.secantLine.setAttribute({ visible: this.show.secant && !!this.secantLine.__hasData })
    this.tangentLine.setAttribute({ visible: this.show.tangent && !!this.tangentLine.__hasData })
    this.verticalTangent.setAttribute({
      visible: this.show.tangent && !!this.verticalTangent.__hasData
    })
    this.dxLeg.setAttribute({ visible: this.show.delta && !!this.dxLeg.__hasData })
    this.dyLeg.setAttribute({ visible: this.show.delta && !!this.dyLeg.__hasData })
    this.dxLabel.setAttribute({ visible: this.show.delta && !!this.dxLeg.__hasData })
    this.dyLabel.setAttribute({ visible: this.show.delta && !!this.dyLeg.__hasData })
    this.pointP.setAttribute({ visible: this.show.point && !!this.pointP.__hasData })
    this.pointQ.setAttribute({ visible: this.show.point && !!this.pointQ.__hasData })
    this.currentPoint.setAttribute({ visible: this.show.point && !!this.currentPoint.__hasData })
    for (const p of this.breakPoints) p.setAttribute({ visible: this.show.df })
    for (const p of this.isolatedPoints) {
      p.setAttribute({ visible: this.show.f && !!p.__hasData })
    }
  }

  // ---------------------------------------------------------- 曲线

  /** @param {Array<{xs:number[], ys:number[]}>} segments */
  setFunction(segments) {
    if (this._destroyed) return
    this._syncCurves(this.fCurves, this.top, segments ?? [], this.colors.f, 2.4)
    this._applyVisibility()
  }

  /**
   * @param {{numeric:Array, symbolic:Array}} curves
   */
  setDerivative({ numeric = [], symbolic = [] } = {}) {
    if (this._destroyed) return
    this._syncCurves(this.dfCurves, this.bottom, numeric, this.colors.df, 2.6)
    this._syncCurves(this.dfSymbolicCurves, this.bottom, symbolic, this.colors.dfSymbolic, 1.8, 2)
    this._applyVisibility()
  }

  /**
   * 标出孤立点（补定义点）。
   * @param {Array<{x:number,y:number}>} points
   */
  setIsolated(points = []) {
    if (this._destroyed) return
    while (this.isolatedPoints.length < points.length) {
      const pt = this.top.create('point', [0, 0], {
        size: 4,
        face: 'circle',
        fillColor: this.colors.f,
        strokeColor: this.colors.f,
        strokeWidth: 1,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: 9,
        visible: false
      })
      this.isolatedPoints.push(pt)
    }
    for (let i = 0; i < this.isolatedPoints.length; i++) {
      const pt = this.isolatedPoints[i]
      const d = points[i]
      if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) {
        pt.setAttribute({ visible: false })
        pt.__hasData = false
        continue
      }
      pt.setAttribute({ visible: this.show.f })
      pt.__hasData = true
      pt.moveTo([d.x, d.y], 0)
    }
    this._applyVisibility()
  }

  /** 导函数断开处画空心圈：明确表示「这里没有值」 */
  setBreaks(points = []) {
    if (this._destroyed) return
    while (this.breakPoints.length < points.length) {
      const pt = this.bottom.create('point', [0, 0], {
        size: 3.2,
        face: 'circle',
        fillColor: '#ffffff',
        strokeColor: this.colors.df,
        strokeWidth: 1.4,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: 9,
        visible: false
      })
      this.breakPoints.push(pt)
    }
    for (let i = 0; i < this.breakPoints.length; i++) {
      const p = this.breakPoints[i]
      const d = points[i]
      if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) {
        p.setAttribute({ visible: false })
        continue
      }
      p.setPosition(JXG.COORDS_BY_USER, [d.x, d.y])
      p.setAttribute({ visible: this.show.df })
    }
    this.bottom.update()
  }

  // ---------------------------------------------------------- 当前点与割线

  /**
   * @param {{x0:number|null, h:number|null, fx:number|null, fq:number|null,
   *          slope:number|null, derivative:number|null, vertical:boolean}} frame
   */
  setFrame(frame = {}) {
    if (this._destroyed) return
    const { x0, h, fx, fq, slope, derivative, vertical } = frame
    const hasPoint = Number.isFinite(x0) && Number.isFinite(fx)
    const hasQ = hasPoint && Number.isFinite(h) && Number.isFinite(fq)

    if (hasPoint) {
      this.pointP.setPosition(JXG.COORDS_BY_USER, [x0, fx])
      this.pointP.__hasData = true
    } else {
      this.pointP.__hasData = false
    }

    if (hasQ) {
      this.pointQ.setPosition(JXG.COORDS_BY_USER, [x0 + h, fq])
      this.pointQ.__hasData = true
    } else {
      this.pointQ.__hasData = false
    }

    // 割线：P、Q 都在时画；Δx 太小时退化成点，仍保留（不跳到 0 宽度）
    if (hasQ && Math.abs(h) > 1e-12) {
      this._placeLine(this.secantLine, x0, fx, x0 + h, fq)
      this.secantLine.__hasData = true
    } else {
      this.secantLine.__hasData = false
    }

    // 切线
    if (hasPoint && Number.isFinite(slope)) {
      const half = Math.max(1e-6, (this.view.xmax - this.view.xmin) * 0.5)
      this._placeLine(
        this.tangentLine,
        x0 - half,
        fx - slope * half,
        x0 + half,
        fx + slope * half
      )
      this.tangentLine.__hasData = true
      this.verticalTangent.__hasData = false
    } else if (hasPoint && vertical) {
      this._placeLine(this.verticalTangent, x0, this.view.ymin - 1, x0, this.view.ymax + 1)
      this.verticalTangent.__hasData = true
      this.tangentLine.__hasData = false
    } else {
      this.tangentLine.__hasData = false
      this.verticalTangent.__hasData = false
    }

    // Δx / Δy 直角边
    if (hasQ && Math.abs(h) > 1e-12) {
      this._placeLine(this.dxLeg, x0, fx, x0 + h, fx)
      this._placeLine(this.dyLeg, x0 + h, fx, x0 + h, fq)
      this.dxLeg.__hasData = true
      this.dyLeg.__hasData = Math.abs(fq - fx) > 1e-12
      const midX = x0 + h / 2
      this.dxLabel.setPosition(JXG.COORDS_BY_USER, [midX, fx])
      this.dyLabel.setPosition(JXG.COORDS_BY_USER, [x0 + h, (fx + fq) / 2])
    } else {
      this.dxLeg.__hasData = false
      this.dyLeg.__hasData = false
    }

    // 下图当前点
    if (hasPoint && Number.isFinite(derivative)) {
      this.currentPoint.setPosition(JXG.COORDS_BY_USER, [x0, derivative])
      this.currentPoint.__hasData = true
    } else {
      this.currentPoint.__hasData = false
    }

    // 竖向参考线（两图都有）
    if (Number.isFinite(x0)) {
      this._placeLine(this.guideTop, x0, this.view.ymin - 1, x0, this.view.ymax + 1)
      this._placeLine(this.guideBottom, x0, this.viewDf.ymin - 1, x0, this.viewDf.ymax + 1)
      this.guideTop.setAttribute({ visible: true })
      this.guideBottom.setAttribute({ visible: true })
    } else {
      this.guideTop.setAttribute({ visible: false })
      this.guideBottom.setAttribute({ visible: false })
    }

    this._applyVisibility()
    this.top.update()
    this.bottom.update()
  }

  setView(view, viewDf) {
    if (view) this.view = view
    if (viewDf) this.viewDf = viewDf
  }

  // ---------------------------------------------------------- P / Q 手柄

  /**
   * 两个可拖拽手柄挂在**上图 x 轴**上：拖的是 x 坐标，点的 y 由 f 决定。
   * 这样 Q 可以拖到 P 左边，Δx 自然变成负数 —— 即「从左侧逼近」。
   */
  setHandles({ x0, h, onDragP, onDragQ, visible = true }) {
    if (this._destroyed) return
    const axis = this.top.defaultAxes?.x
    if (!axis) return
    if (typeof onDragP === 'function') this.dragP = onDragP
    if (typeof onDragQ === 'function') this.dragQ = onDragQ

    if (!this.handleP) {
      this.handleP = this._makeGlider(axis, this.colors.pointP)
      this.handleP.on('drag', () => {
        this.draggingP = true
        this.dragP?.(this.handleP.X())
      })
      this.handleP.on('up', () => {
        this.draggingP = false
        this.dragP?.(this.handleP.X())
      })
    }
    if (!this.handleQ) {
      this.handleQ = this._makeGlider(axis, this.colors.pointQ)
      this.handleQ.on('drag', () => {
        this.draggingQ = true
        this.dragQ?.(this.handleQ.X())
      })
      this.handleQ.on('up', () => {
        this.draggingQ = false
        this.dragQ?.(this.handleQ.X())
      })
    }

    if (!this.draggingP && Number.isFinite(x0)) {
      this.handleP.setPosition(JXG.COORDS_BY_USER, [x0, 0])
    }
    if (!this.draggingQ && Number.isFinite(x0) && Number.isFinite(h)) {
      this.handleQ.setPosition(JXG.COORDS_BY_USER, [x0 + h, 0])
    }
    this.handleP.setAttribute({ visible })
    this.handleQ.setAttribute({ visible })
  }

  // ---------------------------------------------------------- 内部工具

  _syncCurves(pool, board, list, color, width, dash = 0) {
    while (pool.length < list.length) {
      const curve = board.create('curve', [EMPTY, EMPTY], {
        strokeColor: color,
        strokeWidth: width,
        dash,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: dash ? 6 : 8,
        name: `deriv-curve-${pool.length}`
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
      strokeWidth: 1.6,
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
    return board.create('text', [0, 0, txt], {
      fontSize: 11,
      color,
      highlight: false,
      fixed: true,
      layer: 9,
      visible: false
    })
  }

  _makeGlider(axis, color) {
    return this.top.create('glider', [0, 0, axis], {
      name: '',
      withLabel: false,
      size: 5,
      fillColor: color,
      strokeColor: '#ffffff',
      strokeWidth: 1.8,
      highlightFillColor: color,
      highlightStrokeColor: '#ffffff',
      showInfobox: false,
      snapToGrid: false,
      layer: 13,
      fixed: false
    })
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
    for (const c of this.dfCurves) remove(this.bottom, c)
    for (const c of this.dfSymbolicCurves) remove(this.bottom, c)
    for (const p of this.breakPoints) remove(this.bottom, p)

    for (const line of [this.secantLine, this.tangentLine, this.verticalTangent, this.guideTop, this.dxLeg, this.dyLeg]) {
      remove(this.top, line?.__p1)
      remove(this.top, line?.__p2)
      remove(this.top, line)
    }
    for (const line of [this.guideBottom]) {
      remove(this.bottom, line?.__p1)
      remove(this.bottom, line?.__p2)
      remove(this.bottom, line)
    }

    remove(this.top, this.pointP)
    remove(this.top, this.pointQ)
    remove(this.top, this.dxLabel)
    remove(this.top, this.dyLabel)
    remove(this.top, this.handleP)
    remove(this.top, this.handleQ)
    remove(this.bottom, this.currentPoint)

    this.fCurves = []
    this.dfCurves = []
    this.dfSymbolicCurves = []
    this.breakPoints = []
  }
}

/**
 * 让两个画板的横轴保持一致。
 * 只同步 x 范围；y 轴各自独立（f 与 f′ 的量级往往差很多）。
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
