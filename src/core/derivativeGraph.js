/**
 * ============================================================
 * 数学内核 · 原函数与导函数联动
 * ------------------------------------------------------------
 * 这个实验不重新实现求导：可导性判定走 differentiation.js 的 classifyPoint，
 * 导函数曲线的采样走 sampleDerivative。
 * 这里只补三件事：
 *
 *  1. 把预设的**解析导数**与数值结果并排给出（两条路径独立，便于对照）；
 *  2. 由 f′ 的符号切出单调区间（判据是跨尺度的，见 signSegments）；
 *  3. 双面板视窗：f 与 f′ 纵轴各自独立 —— 它们的量级常差几个数量级。
 * ============================================================
 */

import { signSegments } from './calculusTheorems.js'
import { padRange, robustRange } from '../graphics/calculusGeometry.js'

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

export function fmt(v, digits = 4) {
  if (v === null || v === undefined) return '—'
  if (typeof v !== 'number' || Number.isNaN(v)) return '无定义'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '−∞'
  const a = Math.abs(v)
  if (a === 0) return '0'
  if (a >= 1e5 || a < 1e-4) return v.toExponential(1).replace('e+', 'e')
  return String(Number(v.toPrecision(digits)))
}

/**
 * 由 f′ 的符号给出单调区间。
 *
 * 注意：这只在 f 连续且 f′ 只在孤立点为零时成立。
 * 预设里用 `monotonicSafe: false` 标记「f′ 符号不稳定的函数」（例如 x·sin(1/x)），
 * 这类函数一律返回 `reliable: false`，界面不宣称「单调区间」。
 */
export function monotonicity(f, df, opts = {}) {
  const a = Number(opts.a)
  const b = Number(opts.b)
  const r = signSegments(df, { a, b, count: opts.count ?? 601, breaks: opts.breaks })
  if (opts.monotonicSafe === false) {
    return { ...r, reliable: false, note: '这个函数的 f′ 在任意小区间内都反复变号，不存在「单调区间」。' }
  }
  const inc = r.segments.filter((s) => s.sign > 0)
  const dec = r.segments.filter((s) => s.sign < 0)
  const flat = r.segments.filter((s) => s.sign === 0)
  return {
    ...r,
    inc,
    dec,
    flat,
    note: r.critical.length
      ? `找到 ${r.critical.length} 个 f′ 变号点：${r.critical.map((c) => `x ≈ ${fmt(c.x, 4)}`).join('、')}`
      : '这一段上 f′ 不变号，函数单调。'
  }
}

/**
 * 在 [xmin, xmax] 上采样 f 与 f′，返回可直接画的折线数据。
 * f 不参与绘图裁剪的数学计算 —— 这里只输出原始值。
 */
export function samplePair(f, df, xmin, xmax, count = 361) {
  const n = Math.max(9, Math.min(2001, Math.round(count)))
  const xs = []
  const ys = []
  const ds = []
  for (let i = 0; i < n; i += 1) {
    const x = xmin + ((xmax - xmin) * i) / (n - 1)
    xs.push(x)
    let y = null
    try {
      const v = f(x)
      y = isNum(v) ? v : null
    } catch {
      y = null
    }
    ys.push(y)
    let d = null
    try {
      const v = df(x)
      d = isNum(v) ? v : null
    } catch {
      d = null
    }
    ds.push(d)
  }
  return { xs, ys, ds }
}

/**
 * 一点处的切线斜率：优先用解析导数；解析导数在不可导点必须返回 NaN，
 * 此时**不**退回到数值差商（那正是「|x| 在 0 处斜率 0」这类错误的来源）。
 */
export function slopeAt(df, x) {
  if (typeof df !== 'function') return null
  try {
    const v = df(x)
    return isNum(v) ? v : null
  } catch {
    return null
  }
}

export { padRange, robustRange }
