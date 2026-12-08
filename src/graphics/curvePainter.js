/**
 * ============================================================
 * 绘图层 · 曲线绘制器
 * ------------------------------------------------------------
 * 核心难点：函数可能被切成多段（间断点），并且要支持
 * “从左向右逐步绘制”。这里用 JSXGraph 的 curve 元素 +
 * 重写 updateDataArray 实现，避免每帧重建图形对象。
 * ============================================================
 */

import JXG from 'jsxgraph'

const EMPTY = []

/** 在升序数组中找出 ≤ cut 的元素个数 */
function countUpTo(xs, cut) {
  let lo = 0
  let hi = xs.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= cut) lo = mid + 1
    else hi = mid
  }
  return lo
}

export class CurvePainter {
  /**
   * @param {*} board JSXGraph board
   * @param {{color:string, width?:number, dash?:number, opacity?:number}} style
   */
  constructor(board, style = {}) {
    this.board = board
    this.style = {
      color: style.color || '#2f5fe0',
      width: style.width ?? 2.2,
      dash: style.dash ?? 0,
      opacity: style.opacity ?? 1
    }
    this.segments = []
    this.curves = []
    this.view = { xmin: -10, xmax: 10, ymin: -6, ymax: 6 }
    this.progress = 1
    this.visible = true
    this.showTip = false
    this.tip = null
    this._destroyed = false
    /** 间断点标记：{x, y, filled} */
    this.markers = []
    this.markerObjs = []
    /** 垂直渐近线位置 */
    this.asymptotes = []
    this.asymptoteObjs = []
    /** 空心圆的填充色（用背景色"挖洞"） */
    this.holeColor = style.holeColor || '#ffffff'
    this.showAsymptotes = true
  }

  /** 更新样式（颜色/线宽/虚线） */
  setStyle(partial = {}) {
    Object.assign(this.style, partial)
    for (const c of this.curves) {
      c.setAttribute({
        strokeColor: this.style.color,
        strokeWidth: this.style.width,
        dash: this.style.dash,
        strokeOpacity: this.style.opacity
      })
    }
    if (this.tip) {
      this.tip.setAttribute({ fillColor: this.style.color, strokeColor: this.style.color })
    }
    this.board.update()
  }

  /**
   * 设置曲线数据。
   * @param {Array<{xs:number[], ys:number[]}>} segments
   * @param {{xmin:number,xmax:number,ymin:number,ymax:number}} view
   * @param {boolean} [redraw] 是否立即重绘（批量更新时可传 false）
   */
  setData(segments, view, redraw = true) {
    if (this._destroyed) return
    this.view = view
    this.segments = segments || []

    if (this.segments.length !== this.curves.length) {
      this._rebuild(redraw)
    } else {
      this._invalidate(redraw)
    }
  }

  /**
   * 设置绘制进度（0 → 1）
   * @param {number} p
   * @param {boolean} [redraw]
   */
  setProgress(p, redraw = true) {
    const next = Math.max(0, Math.min(1, p))
    if (Math.abs(next - this.progress) < 1e-6) return
    this.progress = next
    this._invalidate(redraw)
  }

  setVisible(v) {
    this.visible = !!v
    for (const c of this.curves) c.setAttribute({ visible: this.visible })
    if (this.tip) this.tip.setAttribute({ visible: this.visible && this.showTip })
    this._syncMarkers()
    this._syncAsymptotes()
    this.board.update()
  }

  /**
   * 设置间断点标记。
   * @param {Array<{x:number,y:number,filled:boolean}>} list
   *   filled=true 表示函数在该点取到值（实心圆）；
   *   filled=false 表示该点被挖掉（空心圆）。
   * @param {boolean} [redraw]
   */
  setMarkers(list, redraw = true) {
    if (this._destroyed) return
    this.markers = list || []
    this._syncMarkers()
    if (redraw) this.board.update()
  }

  /** 设置垂直渐近线的位置列表 */
  setAsymptotes(list, redraw = true) {
    if (this._destroyed) return
    this.asymptotes = list || []
    this._syncAsymptotes()
    if (redraw) this.board.update()
  }

  /** 是否显示渐近线 */
  setAsymptoteVisible(v, redraw = true) {
    const next = !!v
    if (next === this.showAsymptotes) return
    this.showAsymptotes = next
    this._syncAsymptotes()
    if (redraw) this.board.update()
  }

  /** 是否显示“笔尖”光标 */
  setTipVisible(v) {
    this.showTip = !!v
    this._updateTip()
  }

  // ------------------------------------------------------------ 内部

  get cutX() {
    const { xmin, xmax } = this.view
    return xmin + this.progress * (xmax - xmin)
  }

  _rebuild(redraw = true) {
    this._disposeCurves()
    this.segments.forEach((_seg, index) => {
      const curve = this.board.create('curve', [EMPTY, EMPTY], {
        strokeColor: this.style.color,
        strokeWidth: this.style.width,
        dash: this.style.dash,
        strokeOpacity: this.style.opacity,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: 8,
        name: `curve-${index}`
      })

      curve.updateDataArray = () => {
        // 必须在这里现取 this.segments[index]，不能闭包捕获 seg：
        // 表达式改了但分段数没变时不会重建对象，闭包会一直重绘旧数据。
        const seg = this.segments[index]
        if (!seg || !seg.xs || seg.xs.length < 1) {
          curve.dataX = EMPTY
          curve.dataY = EMPTY
          return
        }
        const cutX = this.cutX
        const n = this.progress >= 1 ? seg.xs.length : countUpTo(seg.xs, cutX)
        if (n < 1) {
          curve.dataX = EMPTY
          curve.dataY = EMPTY
          return
        }
        if (n >= seg.xs.length) {
          // 完整显示：直接复用原数组，避免每帧复制
          curve.dataX = seg.xs
          curve.dataY = seg.ys
          return
        }
        const arrX = seg.xs.slice(0, n)
        const arrY = seg.ys.slice(0, n)
        // 在揭示前沿插值出一个“笔尖”点，让生长过程更平滑
        const x1 = seg.xs[n - 1]
        const x2 = seg.xs[n]
        if (x2 > x1) {
          const t = Math.min(1, Math.max(0, (cutX - x1) / (x2 - x1)))
          arrX.push(cutX)
          arrY.push(seg.ys[n - 1] + t * (seg.ys[n] - seg.ys[n - 1]))
        }
        curve.dataX = arrX
        curve.dataY = arrY
      }

      this.curves.push(curve)
    })

    this._ensureTip()
    this._invalidate(redraw)
  }

  _ensureTip() {
    if (this.tip || this._destroyed) return
    this.tip = this.board.create('point', [0, 0], {
      size: 3.6,
      color: this.style.color,
      fillColor: this.style.color,
      strokeColor: '#fff',
      strokeWidth: 1.6,
      fixed: true,
      highlight: false,
      withLabel: false,
      visible: false,
      layer: 9,
      name: 'tip'
    })
  }

  _updateTip() {
    if (!this.tip) return
    const show = this.visible && this.showTip && this.progress > 0 && this.progress < 1
    if (!show) {
      this.tip.setAttribute({ visible: false })
      return
    }
    const cutX = this.cutX
    const y = this._interpolateAt(cutX)
    if (y === null) {
      this.tip.setAttribute({ visible: false })
      return
    }
    this.tip.setAttribute({ visible: true })
    this.tip.setPosition(JXG.COORDS_BY_USER, [cutX, y])
  }

  /** 该 x 是否已经被"画到"了（配合生长动画） */
  _revealed(x) {
    return this.progress >= 1 || x <= this.cutX
  }

  /**
   * 同步间断点标记。用对象池复用 JSXGraph 元素，
   * 避免每次缩放 / 拖参数都创建销毁一遍。
   */
  _syncMarkers() {
    if (this._destroyed) return

    while (this.markerObjs.length < this.markers.length) {
      const point = this.board.create('point', [0, 0], {
        size: 3.6,
        fixed: true,
        highlight: false,
        withLabel: false,
        layer: 10,
        visible: false,
        name: `marker-${this.markerObjs.length}`
      })
      this.markerObjs.push(point)
    }

    for (let i = 0; i < this.markerObjs.length; i++) {
      const point = this.markerObjs[i]
      const m = this.markers[i]
      if (!m) {
        point.setAttribute({ visible: false })
        continue
      }
      point.setPosition(JXG.COORDS_BY_USER, [m.x, m.y])
      point.setAttribute({
        visible: this.visible && this._revealed(m.x),
        fillColor: m.filled ? this.style.color : this.holeColor,
        strokeColor: this.style.color,
        strokeWidth: 1.8,
        size: m.filled ? 3.2 : 3.8
      })
    }
  }

  /** 同步垂直渐近线（虚线，贯穿当前视窗） */
  _syncAsymptotes() {
    if (this._destroyed) return

    while (this.asymptoteObjs.length < this.asymptotes.length) {
      const seg = this.board.create(
        'segment',
        [
          [0, 0],
          [0, 0]
        ],
        {
          strokeColor: '#9aa4b2',
          strokeWidth: 1.2,
          dash: 2,
          layer: 6,
          fixed: true,
          highlight: false,
          withLabel: false,
          visible: false,
          name: `asymptote-${this.asymptoteObjs.length}`
        }
      )
      this.asymptoteObjs.push(seg)
    }

    const { ymin, ymax } = this.view
    for (let i = 0; i < this.asymptoteObjs.length; i++) {
      const seg = this.asymptoteObjs[i]
      const a = this.asymptotes[i]
      if (!a) {
        seg.setAttribute({ visible: false })
        continue
      }
      seg.point1.setPosition(JXG.COORDS_BY_USER, [a.x, ymin])
      seg.point2.setPosition(JXG.COORDS_BY_USER, [a.x, ymax])
      seg.setAttribute({
        visible: this.visible && this.showAsymptotes && this._revealed(a.x)
      })
    }
  }

  /** 在当前数据中插值取 y，取不到返回 null */
  _interpolateAt(x) {
    for (const seg of this.segments) {
      const xs = seg.xs
      if (x < xs[0] || x > xs[xs.length - 1]) continue
      const n = countUpTo(xs, x)
      if (n <= 0) return seg.ys[0]
      if (n >= xs.length) return seg.ys[seg.ys.length - 1]
      const x1 = xs[n - 1]
      const x2 = xs[n]
      if (x2 <= x1) return seg.ys[n - 1]
      const t = (x - x1) / (x2 - x1)
      const y = seg.ys[n - 1] + t * (seg.ys[n] - seg.ys[n - 1])
      const { ymin, ymax } = this.view
      const pad = (ymax - ymin) * 0.06
      if (y < ymin - pad || y > ymax + pad) return null
      return y
    }
    return null
  }

  _invalidate(redraw = true) {
    if (this._destroyed) return
    for (const c of this.curves) c.needsUpdate = true
    this._updateTip()
    // 标记与渐近线也要跟着生长进度走
    this._syncMarkers()
    this._syncAsymptotes()
    if (redraw) this.board.update()
  }

  _disposeCurves() {
    for (const c of this.curves) {
      try {
        this.board.removeObject(c)
      } catch {
        /* 忽略重复移除 */
      }
    }
    this.curves = []
  }

  destroy() {
    this._destroyed = true
    this._disposeCurves()
    for (const p of this.markerObjs) {
      try {
        this.board.removeObject(p)
      } catch {
        /* ignore */
      }
    }
    this.markerObjs = []
    for (const s of this.asymptoteObjs) {
      try {
        this.board.removeObject(s)
      } catch {
        /* ignore */
      }
    }
    this.asymptoteObjs = []
    if (this.tip) {
      try {
        this.board.removeObject(this.tip)
      } catch {
        /* ignore */
      }
      this.tip = null
    }
  }
}
