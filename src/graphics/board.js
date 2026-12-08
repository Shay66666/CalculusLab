/**
 * ============================================================
 * 绘图层 · 画板工厂
 * 只负责“一块画布怎么长出来、怎么看”，不含任何数学逻辑。
 * ============================================================
 */

import JXG from 'jsxgraph'

/** 默认坐标视窗（左, 上, 右, 下） */
export const DEFAULT_VIEW = { xmin: -10, xmax: 10, ymin: -6, ymax: 6 }

const AXIS_STYLE = {
  strokeColor: '#8a99ad',
  strokeWidth: 1.2,
  highlight: false,
  fixed: true,
  ticks: {
    strokeColor: '#c2ccda',
    strokeWidth: 1,
    highlight: false,
    label: { fontSize: 10.5, color: '#7a8798', highlight: false },
    ticksDistance: 1.6
  },
  labels: { fontSize: 11, color: '#6b7c92' }
}

/**
 * 创建画板
 * @param {HTMLElement} container
 * @param {{boundingBox?: number[], grid?: boolean}} [opts]
 */
export function createBoard(container, opts = {}) {
  const bb = opts.boundingBox ?? [
    DEFAULT_VIEW.xmin,
    DEFAULT_VIEW.ymax,
    DEFAULT_VIEW.xmax,
    DEFAULT_VIEW.ymin
  ]

  const board = JXG.JSXGraph.initBoard(container, {
    boundingbox: bb,
    axis: true,
    grid: false,
    showNavigation: false,
    showCopyright: false,
    showInfobox: false,
    keepaspectratio: false,
    resize: { enabled: false },
    pan: { enabled: true, needShift: false, needTwoFingers: false, highlight: false },
    zoom: {
      enabled: true,
      wheel: true,
      needShift: false,
      min: 0.02,
      max: 200,
      factorX: 1.18,
      factorY: 1.18
    },
    defaultAxes: {
      x: {
        ...AXIS_STYLE,
        name: 'x',
        withLabel: true,
        label: { position: 'rt', offset: [-16, -16], fontSize: 13, color: '#6b7c92' }
      },
      y: {
        ...AXIS_STYLE,
        name: 'y',
        withLabel: true,
        label: { position: 'rt', offset: [10, -12], fontSize: 13, color: '#6b7c92' }
      }
    }
  })

  board.isMathLabBoard = true
  applyGrid(board, opts.grid !== false)

  return board
}

/**
 * 创建 / 切换网格。
 * JSXGraph 的 Grid 是曲线子类，这里统一用 board.grids 管理。
 */
export function applyGrid(board, on) {
  if (!board.grids || board.grids.length === 0) {
    try {
      board.create('grid', [], {
        majorStep: 'auto',
        minorElements: 0,
        strokeColor: '#e2e8f2',
        strokeWidth: 0.85,
        dash: 0,
        highlight: false,
        fixed: true,
        visible: !!on
      })
    } catch {
      // 极少数环境（无默认坐标轴）下创建失败，静默降级
      return
    }
  }
  board.grids.forEach((g) => {
    g.setAttribute({ visible: !!on })
    g.setAttribute({ strokeColor: '#e2e8f2', strokeWidth: 0.85 })
  })
  board.update()
}

/** 读取当前视窗（数学坐标） */
export function getView(board) {
  const bb = board.getBoundingBox()
  return {
    xmin: Math.min(bb[0], bb[2]),
    xmax: Math.max(bb[0], bb[2]),
    ymin: Math.min(bb[1], bb[3]),
    ymax: Math.max(bb[1], bb[3])
  }
}

/**
 * 取一个“好看的”步长（1 / 2 / 5 × 10ⁿ）
 */
export function niceStep(span, target = 10) {
  if (!(span > 0)) return 1
  const raw = span / target
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / pow
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return mult * pow
}

/**
 * 让两个坐标轴使用相同的刻度步长。
 * 因为 x、y 的“单位像素”相同，步长相同就意味着网格是正方形。
 */
export function applyScale(board, view) {
  const spanX = (view?.xmax ?? 0) - (view?.xmin ?? 0)
  const spanY = (view?.ymax ?? 0) - (view?.ymin ?? 0)
  if (!(spanX > 0) || !(spanY > 0)) return

  // 以较短的边为准取步长，避免竖方向只剩两三条网格线
  let step = niceStep(Math.min(spanX, spanY), 6)
  // 再兜一层：横方向网格线不超过 60 条
  step = Math.max(step, spanX / 60)

  if (board.__labScaleStep && Math.abs(step - board.__labScaleStep) < 1e-12) return
  board.__labScaleStep = step

  try {
    board.defaultAxes?.x?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: step })
    board.defaultAxes?.y?.defaultTicks?.setAttribute({ insertTicks: false, ticksDistance: step })
    board.grids?.forEach((g) => g.setAttribute({ majorStep: [step, step] }))
  } catch {
    /* 某些自定义坐标轴没有 defaultTicks，忽略即可 */
  }
  board.update()
}

/**
 * 投影 / 演示模式：放大坐标轴刻度数字与轴名。
 *
 * JSXGraph 的刻度字号写在轴对象上，纯 CSS 改不到，
 * 所以全屏演示时必须从这一层同步放大，否则后排看不清刻度。
 */
export function setReadableMode(board, on) {
  const tickSize = on ? 15 : 10.5
  const tickColor = on ? '#5f7086' : '#7a8798'
  const nameSize = on ? 17 : 13
  try {
    for (const key of ['x', 'y']) {
      const axis = board.defaultAxes?.[key]
      if (!axis) continue
      axis.defaultTicks?.setAttribute({ label: { fontSize: tickSize, color: tickColor } })
      axis.setAttribute({ label: { fontSize: nameSize } })
    }
    board.grids?.forEach((g) => g.setAttribute({ strokeWidth: on ? 1.05 : 0.85 }))
  } catch {
    /* 没有默认坐标轴的画板忽略即可 */
  }
  board.update()
}

/** 设置视窗 */
export function setView(board, view, animate = false) {  board.setBoundingBox(
    [view.xmin, view.ymax, view.xmax, view.ymin],
    animate
  )
}

/** 以视窗中心为基准缩放 */
export function zoomView(board, factor) {
  const v = getView(board)
  const cx = (v.xmin + v.xmax) / 2
  const cy = (v.ymin + v.ymax) / 2
  const hx = ((v.xmax - v.xmin) / 2) * factor
  const hy = ((v.ymax - v.ymin) / 2) * factor
  setView(board, { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy }, true)
}

/**
 * 容器尺寸变化时保持“正方形网格”：
 * 固定 x 范围与中心，按像素比例重算 y 范围。
 *
 * 注意：JSXGraph 会往容器上写死内联的 width/height，
 * 所以尺寸必须从**父元素**读取，否则会永远停在初始大小。
 */
export function fitToContainer(board, view) {
  const el = board.containerObj
  if (!el) return
  const host = el.parentElement ?? el
  const w = host.clientWidth
  const h = host.clientHeight
  if (w < 2 || h < 2) return

  el.style.width = `${w}px`
  el.style.height = `${h}px`
  board.resizeContainer(w, h, false)

  const target = view ?? getView(board)
  const cx = (target.xmin + target.xmax) / 2
  const cy = (target.ymin + target.ymax) / 2
  const halfY = Math.max(1e-6, (target.ymax - target.ymin) / 2)
  // 以纵向跨度为基准反推横向跨度：切换全屏 / 旋转屏幕时容器宽高比会变，
  // 若固定横轴再算纵轴，函数峰值会被裁出画面。宁可多露出左右两侧。
  const unitPerPx = (target.ymax - target.ymin) / h
  const halfX = Math.max(1e-6, (unitPerPx * w) / 2)

  setView(board, { xmin: cx - halfX, xmax: cx + halfX, ymin: cy - halfY, ymax: cy + halfY })
  board.update()
}

/**
 * 监听视窗变化（平移 / 缩放 / 自适应），用 rAF 合并高频事件。
 * @param {*} board
 * @param {(view:object)=>void} cb
 * @returns {()=>void} 取消监听
 */
export function observeView(board, cb) {
  let last = null
  let scheduled = false
  let disposed = false

  const fire = () => {
    scheduled = false
    if (disposed) return
    const v = getView(board)
    if (
      last &&
      Math.abs(v.xmin - last.xmin) < 1e-9 &&
      Math.abs(v.xmax - last.xmax) < 1e-9 &&
      Math.abs(v.ymin - last.ymin) < 1e-9 &&
      Math.abs(v.ymax - last.ymax) < 1e-9
    ) {
      return
    }
    last = v
    cb(v)
  }

  const schedule = () => {
    if (scheduled || disposed) return
    scheduled = true
    requestAnimationFrame(fire)
  }

  board.on('update', schedule)
  board.on('boundingbox', schedule)

  return () => {
    disposed = true
    board.off('update', schedule)
    board.off('boundingbox', schedule)
  }
}

/** 鼠标在画板上的数学坐标 */
export function pointerCoords(board, evt) {
  try {
    const c = board.getUsrCoordsOfMouse(evt)
    if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null
    return { x: c[0], y: c[1] }
  } catch {
    return null
  }
}

export { JXG }
