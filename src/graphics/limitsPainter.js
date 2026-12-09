/**
 * 极限实验的共享绘图工具（纯函数，不碰 DOM）。
 *
 * 两个实验（数列极限 / 函数极限）共用刻度、坐标轴生成的逻辑，
 * 但各自的图形语义不同，所以每个实验仍保留自己的几何构造函数。
 */

/** 一轮「好看」的刻度：1 / 2 / 5 × 10^k */
export function niceTicks(lo, hi, target = 6) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return []
  const raw = (hi - lo) / Math.max(2, target)
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const out = []
  const start = Math.ceil(lo / step) * step
  for (let v = start; v <= hi + step * 1e-9; v += step) {
    // 去掉浮点尾巴
    out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)))
  }
  return out
}

/** 数字的紧凑写法：大数用 e 记法，小数留有限位 */
export function fmtNum(v, digits = 4) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '−∞'
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-4 || a >= 1e6)) return v.toExponential(Math.max(1, digits - 2))
  return Number(v.toFixed(digits)).toString()
}
