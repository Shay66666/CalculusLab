/**
 * ============================================================
 * 绘图层 · 定积分 / 黎曼和绘制器
 * ------------------------------------------------------------
 * 只负责「把已经算好的几何数据画出来」，不做任何数学判断。
 * 所有输入都是纯数据：折线点、矩形端点、区间端点。
 *
 * 性能要点：JSXGraph 每创建一个点都有固定开销，而拖动滑块时
 * 每帧都要重画上百个矩形。因此这里全部用**对象池 + 改坐标**，
 * 绝不每帧 create / remove。
 * ============================================================
 */

import JXG from 'jsxgraph'

const EMPTY = []

export const RIEMANN_COLORS = {
  positive: '#2f9e6f',
  negative: '#d64545',
  approx: '#2f5fe0',
  curve: '#243447',
  handleA: '#0b8a6a',
  handleB: '#c2255c',
  sample: '#d9480f'
}

/** 逐段矩形对象池上限：超过这个数量改用整体多边形 */
const RECT_POOL = 60
/** 整体多边形最多用多少个顶点（再多屏幕上已经看不出差别） */
const BIG_MAX_POINTS = 132
/** 真值区域填充每段最多用多少个顶点 */
const REGION_MAX_POINTS = 96
/** 采样点最多画多少个 */
const SAMPLE_MAX = 80

/** 按最大顶点数抽稀一条折线（保留首尾） */
function decimate(points, maxPoints) {
  if (points.length <= maxPoints) return points
  const step = (points.length - 1) / (maxPoints - 1)
  const out = []
  for (let i = 0; i < maxPoints; i++) out.push(points[Math.round(i * step)])
  return out
}

export class RiemannPainter {
  /**
   * @param {*} board JSXGraph board
   */
  constructor(board) {
    this.board = board
    this.colors = { ...RIEMANN_COLORS }
    this._destroyed = false

    /** 函数曲线（按采样段复用） */
    this.curveObjs = []
    /** 真值区域填充多边形 */
    this.regionObjs = []
    /** 逐段矩形 / 梯形 */
    this.rectObjs = []
    /** 分割数很大时用的整体多边形 */
    this.bigObjs = []
    /** 采样点 */
    this.sampleObjs = []
    /** 区间边界手柄 */
    this.handleA = null
    this.handleB = null
    this.guideA = null
    this.guideB = null
    this.labelA = null
    this.labelB = null

    this.show = { curve: true, region: true, approx: true, samples: true }
    this.view = { xmin: -1, xmax: 1, ymin: -1, ymax: 1 }
    this.dragHandler = null
    /** 正在拖动的手柄（'a' | 'b' | null） */
    this.dragging = null
    this.labels = { a: 'α', b: 'β' }
  }

  // ---------------------------------------------------------- 开关

  setShow(partial = {}) {
    Object.assign(this.show, partial)
    this._applyVisibility()
    this.board.update()
  }

  _applyVisibility() {
    for (const c of this.curveObjs) {
      if (c.__hasData) c.setAttribute({ visible: this.show.curve })
    }
    for (const p of this.regionObjs) {
      if (p.__hasData) p.setAttribute({ visible: this.show.region })
    }
    const approxObjs = this.rectObjs.concat(this.bigObjs)
    for (const p of approxObjs) {
      if (p.__hasData) p.setAttribute({ visible: this.show.approx })
    }
    for (const p of this.sampleObjs) {
      if (p.__hasData) p.setAttribute({ visible: this.show.samples })
    }
  }

  // ---------------------------------------------------------- 函数曲线

  /** @param {Array<{xs:number[], ys:number[]}>} segments */
  setFunction(segments) {
    if (this._destroyed) return
    const list = segments ?? []

    while (this.curveObjs.length < list.length) {
      const curve = this.board.create('curve', [EMPTY, EMPTY], {
        strokeColor: this.colors.curve,
        strokeWidth: 2.4,
        highlight: false,
        fixed: true,
        withLabel: false,
        layer: 8,
        name: `riemann-curve-${this.curveObjs.length}`
      })
      curve.__hasData = false
      this.curveObjs.push(curve)
    }

    for (let i = 0; i < this.curveObjs.length; i++) {
      const curve = this.curveObjs[i]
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
      curve.setAttribute({ visible: this.show.curve })
    }
  }

  // ---------------------------------------------------------- 真值区域

  /**
   * @param {{positive:Array<Array<{x:number,y:number}>>, negative:Array<Array<{x:number,y:number}>>}} runs
   */
  setRegion(runs) {
    if (this._destroyed) return
    const groups = [
      ...((runs?.positive ?? []).map((pts) => ({ pts, sign: 1 }))),
      ...((runs?.negative ?? []).map((pts) => ({ pts, sign: -1 })))
    ]

    while (this.regionObjs.length < groups.length) {
      this.regionObjs.push(this._makePoolPolygon(REGION_MAX_POINTS + 2, `riemann-region-${this.regionObjs.length}`))
    }

    for (let i = 0; i < this.regionObjs.length; i++) {
      const poly = this.regionObjs[i]
      const g = groups[i]
      if (!g || g.pts.length < 2) {
        poly.__hasData = false
        poly.setAttribute({ visible: false })
        continue
      }
      const top = decimate(g.pts, REGION_MAX_POINTS)
      // 闭合：曲线 → 右端落到 x 轴 → 沿 x 轴回到左端
      const path = top.map((p) => [p.x, p.y])
      path.push([top[top.length - 1].x, 0], [top[0].x, 0])
      this._writePolygon(poly, path)
      poly.__hasData = true
      poly.setAttribute({
        fillColor: g.sign > 0 ? this.colors.positive : this.colors.negative,
        fillOpacity: 0.22,
        strokeColor: g.sign > 0 ? this.colors.positive : this.colors.negative,
        strokeWidth: 0.8,
        strokeOpacity: 0.5,
        visible: this.show.region
      })
    }
  }

  // ---------------------------------------------------------- 近似图形

  /**
   * @param {Array} parts riemannSum 返回的 parts
   * @param {string} method
   */
  setApproximation(parts, method) {
    if (this._destroyed) return
    const list = (parts ?? []).filter((p) => p && p.valid)

    if (list.length === 0) {
      for (const p of this.rectObjs) {
        p.__hasData = false
        p.setAttribute({ visible: false })
      }
      for (const p of this.bigObjs) {
        p.__hasData = false
        p.setAttribute({ visible: false })
      }
      return
    }

    if (list.length <= RECT_POOL) {
      this._syncRects(list)
      this._hideBig()
    } else {
      for (const p of this.rectObjs) {
        p.__hasData = false
        p.setAttribute({ visible: false })
      }
      this._syncBig(list, method)
    }
  }

  _syncRects(list) {
    while (this.rectObjs.length < RECT_POOL) {
      this.rectObjs.push(this._makePoolPolygon(4, `riemann-rect-${this.rectObjs.length}`))
    }
    for (let i = 0; i < this.rectObjs.length; i++) {
      const poly = this.rectObjs[i]
      const part = list[i]
      if (!part) {
        poly.__hasData = false
        poly.setAttribute({ visible: false })
        continue
      }
      const h0 = part.kind === 'trapezoid' ? part.y0 : part.height
      const h1 = part.kind === 'trapezoid' ? part.y1 : part.height
      this._writePolygon(poly, [
        [part.x0, 0],
        [part.x1, 0],
        [part.x1, h1],
        [part.x0, h0]
      ])
      poly.__hasData = true
      poly.setAttribute({
        fillColor: this.colors.approx,
        fillOpacity: 0.13,
        strokeColor: this.colors.approx,
        strokeWidth: 1.1,
        strokeOpacity: 0.85,
        visible: this.show.approx
      })
    }
  }

  _syncBig(list, method) {
    // 把「每段的顶部」串成一条折线，按符号分组后各画一个多边形。
    // 分割数很大时，逐段矩形在屏幕上已经窄到 1–2 px，这样画视觉上完全一致。
    const top = []
    for (const part of list) {
      if (part.kind === 'trapezoid') {
        top.push({ x: part.x0, y: part.y0 }, { x: part.x1, y: part.y1 })
      } else {
        top.push({ x: part.x0, y: part.height }, { x: part.x1, y: part.height })
      }
    }

    const runs = []
    let cur = null
    for (const p of top) {
      const s = p.y > 0 ? 1 : p.y < 0 ? -1 : 0
      const sign = s === 0 ? (cur ? cur.sign : 1) : s
      if (!cur || sign !== cur.sign) {
        cur = { sign, pts: [] }
        runs.push(cur)
      }
      cur.pts.push(p)
    }

    while (this.bigObjs.length < runs.length) {
      this.bigObjs.push(this._makePoolPolygon(BIG_MAX_POINTS + 2, `riemann-big-${this.bigObjs.length}`))
    }

    for (let i = 0; i < this.bigObjs.length; i++) {
      const poly = this.bigObjs[i]
      const run = runs[i]
      if (!run || run.pts.length < 2) {
        poly.__hasData = false
        poly.setAttribute({ visible: false })
        continue
      }
      const pts = decimate(run.pts, BIG_MAX_POINTS)
      const path = pts.map((p) => [p.x, p.y])
      path.push([pts[pts.length - 1].x, 0], [pts[0].x, 0])
      this._writePolygon(poly, path)
      poly.__hasData = true
      poly.setAttribute({
        fillColor: this.colors.approx,
        fillOpacity: 0.13,
        strokeColor: this.colors.approx,
        strokeWidth: 1,
        strokeOpacity: 0.7,
        visible: this.show.approx
      })
    }
  }

  _hideBig() {
    for (const p of this.bigObjs) {
      p.__hasData = false
      p.setAttribute({ visible: false })
    }
  }

  // ---------------------------------------------------------- 采样点

  /** @param {Array<{x:number,y:number}>} points */
  setSamples(points) {
    if (this._destroyed) return
    const list = (points ?? []).slice(0, SAMPLE_MAX)

    while (this.sampleObjs.length < list.length) {
      const pt = this.board.create('point', [0, 0], {
        size: 2.6,
        fixed: true,
        highlight: false,
        withLabel: false,
        fillColor: this.colors.sample,
        strokeColor: '#ffffff',
        strokeWidth: 1,
        layer: 9,
        visible: false,
        name: `riemann-sample-${this.sampleObjs.length}`
      })
      pt.__hasData = false
      this.sampleObjs.push(pt)
    }

    for (let i = 0; i < this.sampleObjs.length; i++) {
      const pt = this.sampleObjs[i]
      const p = list[i]
      if (!p) {
        pt.__hasData = false
        pt.setAttribute({ visible: false })
        continue
      }
      pt.setPosition(JXG.COORDS_BY_USER, [p.x, p.y])
      pt.__hasData = true
      pt.setAttribute({ visible: this.show.samples })
    }
  }

  // ---------------------------------------------------------- 边界手柄

  /**
   * 创建 / 移动 α、β 两个可拖拽手柄。
   * 注意：界面上叫 α / β，不叫 a / b —— a、b 是函数参数，混用会误导学生。
   * @param {{a:number, b:number, view:object, labels?:{a:string,b:string},
   *          onChange:(which:'a'|'b', x:number)=>void}} opts
   */
  setHandles({ a, b, view, labels, onChange }) {
    if (this._destroyed) return
    if (view) this.view = view
    const axis = this.board.defaultAxes?.x
    if (!axis) return

    if (typeof onChange === 'function') this.dragHandler = onChange
    if (labels) this.labels = { ...this.labels, ...labels }

    if (!this.handleA) {
      this.handleA = this._makeHandle(axis, 'a', this.colors.handleA)
      this.handleB = this._makeHandle(axis, 'b', this.colors.handleB)
      this.guideA = this._makeGuide(this.colors.handleA)
      this.guideB = this._makeGuide(this.colors.handleB)
      this.labelA = this._makeLabel(this.colors.handleA)
      this.labelB = this._makeLabel(this.colors.handleB)
    }

    // 正在拖的那个手柄不再回写坐标，否则会和指针抢位置
    if (this.dragging !== 'a') this._placeHandle(this.handleA, a)
    if (this.dragging !== 'b') this._placeHandle(this.handleB, b)
    this._placeGuide(this.guideA, a)
    this._placeGuide(this.guideB, b)
    this._placeLabel(this.labelA, a, this.labels.a)
    this._placeLabel(this.labelB, b, this.labels.b)
  }

  _makeHandle(axis, which, color) {
    const handle = this.board.create('glider', [0, 0, axis], {
      name: '',
      withLabel: false,
      size: 6,
      fillColor: color,
      strokeColor: '#ffffff',
      strokeWidth: 2,
      highlightFillColor: color,
      highlightStrokeColor: '#ffffff',
      showInfobox: false,
      snapToGrid: false,
      layer: 13,
      fixed: false
    })
    handle.on('drag', () => {
      this.dragging = which
      if (this.dragHandler) this.dragHandler(which, handle.X())
    })
    // 松手后再通知一次，让上层做一次精确重算
    handle.on('up', () => {
      this.dragging = null
      if (this.dragHandler) this.dragHandler(which, handle.X())
    })
    return handle
  }

  _placeHandle(handle, x) {
    if (!handle) return
    handle.setPosition(JXG.COORDS_BY_USER, [x, 0])
    handle.setAttribute({ visible: true })
  }

  _makeGuide(color) {
    return this.board.create('line', [[0, 0], [0, 1]], {
      straightFirst: true,
      straightLast: true,
      strokeColor: color,
      strokeWidth: 1.4,
      strokeOpacity: 0.55,
      dash: 2,
      fixed: true,
      highlight: false,
      withLabel: false,
      layer: 7,
      name: ''
    })
  }

  _placeGuide(guide, x) {
    if (!guide) return
    guide.point1.setPosition(JXG.COORDS_BY_USER, [x, 0])
    guide.point2.setPosition(JXG.COORDS_BY_USER, [x, 1])
  }

  _makeLabel(color) {
    return this.board.create('text', [0, 0, ''], {
      strokeColor: color,
      fontSize: 11,
      fixed: true,
      highlight: false,
      layer: 14,
      anchorX: 'middle',
      anchorY: 'middle',
      visible: true
    })
  }

  _placeLabel(label, x, prefix) {
    if (!label) return
    const span = Math.max(1e-9, this.view.xmax - this.view.xmin)
    // 贴顶显示，同时把文字夹在视窗内，避免 α / β 拖到边缘时被裁掉
    const y = this.view.ymax - (this.view.ymax - this.view.ymin) * 0.06
    const cx = Math.min(this.view.xmax - span * 0.07, Math.max(this.view.xmin + span * 0.07, x))
    label.setPosition(JXG.COORDS_BY_USER, [cx, y])
    // 用不换行空格：否则 JSXGraph 会在窄屏上把 "β = 6.283" 拆成两行
    label.setText(`${prefix}\u00A0=\u00A0${Number(x.toFixed(3))}`)
  }

  // ---------------------------------------------------------- 内部工具

  /**
   * 建一个「顶点全部预分配」的多边形，之后只改坐标。
   * JSXGraph 的 polygon 顶点数量在创建时固定，所以池子按最大顶点数建，
   * 用不到的顶点统一缩到同一点（退化成零长度边，渲染上无影响）。
   */
  _makePoolPolygon(vertexCount, name) {
    const points = []
    for (let i = 0; i < vertexCount; i++) {
      points.push(
        this.board.create('point', [0, 0], {
          visible: false,
          fixed: true,
          highlight: false,
          withLabel: false,
          name: `${name}-v${i}`
        })
      )
    }
    const poly = this.board.create('polygon', points, {
      fillColor: this.colors.approx,
      fillOpacity: 0.13,
      strokeColor: this.colors.approx,
      strokeWidth: 1,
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

  /** 把 path（[[x,y],...]）写进池化多边形，多余顶点缩到末点 */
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
    this._destroyed = true
    const all = [
      ...this.curveObjs,
      ...this.regionObjs,
      ...this.rectObjs,
      ...this.bigObjs,
      ...this.sampleObjs
    ]
    for (const el of all) {
      try {
        this.board.removeObject(el)
      } catch {
        /* 忽略重复移除 */
      }
    }
    for (const poly of this.regionObjs.concat(this.rectObjs, this.bigObjs)) {
      for (const p of poly.__points ?? []) {
        try {
          this.board.removeObject(p)
        } catch {
          /* ignore */
        }
      }
    }
    for (const el of [this.handleA, this.handleB, this.guideA, this.guideB, this.labelA, this.labelB]) {
      if (!el) continue
      try {
        this.board.removeObject(el)
      } catch {
        /* ignore */
      }
    }
    this.curveObjs = []
    this.regionObjs = []
    this.rectObjs = []
    this.bigObjs = []
    this.sampleObjs = []
    this.handleA = this.handleB = this.guideA = this.guideB = this.labelA = this.labelB = null
  }
}
