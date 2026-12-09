/**
 * 中值定理 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import {
  bisectRoot,
  checkMvtConditions,
  findLagrangePoints,
  fmt
} from '../../core/calculusTheorems.js'
import {
  makeScale,
  padRange,
  robustRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:mvt:v1'

export const META = {
  title: '罗尔定理与拉格朗日中值定理',
  subtitle: '至少存在一个 ξ，让切线平行于割线'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

/**
 * 单侧邻域取值：取紧邻的那一个点（h 固定为 1e-9）。
 *
 * 不能用「逐级放大 h 取最接近的那个」—— 那样对 sign(x) 会取到 x = 0.01，
 * 于是 f 在 −1 与 +1 之间跳动，端点连续性判断永远通不过。
 * 值本身取不到（例如 √x 在 −1e-9 处）返回 null，由调用方当成「该侧无定义」。
 */
function neighbor(fn, x, dir) {
  const h = 1e-9
  try {
    const y = fn(x + dir * h)
    return typeof y === 'number' && !Number.isNaN(y) ? y : null
  } catch {
    return null
  }
}

export function useMvt() {
  const presetId = ref('rolle-basic')
  const preset = computed(() => presetById(presetId.value))

  /** 区间端点（可拖） */
  const a = ref(presetById('rolle-basic').a)
  const b = ref(presetById('rolle-basic').b)

  /** 用户手动选中的 ξ（只在找到答案后可用） */
  const pickedXi = ref(0)

  /* ---------------------------------------------------------- 条件检查 */

  const condition = computed(() => {
    const p = preset.value
    return checkMvtConditions({
      a: a.value,
      b: b.value,
      breaks: p.breaks,
      fAt: p.f,
      // 端点连续：在紧邻的采样点上与函数值比较，判据交给 checkMvtConditions
      rightAt: (x) => neighbor(p.f, x, +1),
      leftAt: (x) => neighbor(p.f, x, -1)
    })
  })

  /** 端点是否等高（决定该不该提罗尔定理） */
  const endpoints = computed(() => {
    const f = preset.value.f
    const fa = f(a.value)
    const fb = f(b.value)
    const ok = Number.isFinite(fa) && Number.isFinite(fb)
    return {
      fa: ok ? fa : null,
      fb: ok ? fb : null,
      ok,
      slope: ok ? (fb - fa) / (b.value - a.value) : null,
      equal: ok ? Math.abs(fb - fa) <= 1e-9 * Math.max(1, Math.abs(fa)) : false
    }
  })

  /* ---------------------------------------------------------- 求 ξ */

  const result = computed(() => {
    const p = preset.value
    const lo = Math.min(a.value, b.value)
    const hi = Math.max(a.value, b.value)
    if (!(hi - lo > 1e-6)) {
      return { ok: false, reason: 'degenerate', points: [], note: '区间长度太小，中值定理没有意义' }
    }
    const df = (x) => {
      const v = p.df(x)
      return Number.isFinite(v) ? v : NaN
    }
    return findLagrangePoints(p.f, df, { a: lo, b: hi, samples: 801 })
  })

  /**
   * 解析 ξ（两条独立路径里的「解析」一侧）。
   *
   * 端点会拖动，所以解析 ξ **必须按当前区间重算**：
   * 预设给的是函数 `(a, b) => number[]`，不是一组固定的数。
   * 早期版本直接沿用初始区间的手推值，拖动端点后界面上的「解析解」就是错的。
   */
  const analytic = computed(() => {
    const p = preset.value
    if (typeof p.analyticXi !== 'function') return null
    const lo = Math.min(a.value, b.value)
    const hi = Math.max(a.value, b.value)
    if (!(hi - lo > 1e-6)) return { none: true, values: [] }
    const raw = p.analyticXi(lo, hi)
    const values = Array.isArray(raw) ? raw.filter((x) => Number.isFinite(x)) : []
    return values.length ? { none: false, values } : { none: true, values: [] }
  })

  /** 默认选中第一个 ξ */
  const firstXi = computed(() => (result.value.ok ? result.value.points[0].x : null))

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 400 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 18
    const padB = 34
    const vp = preset.value.view
    const lo = Math.min(a.value, b.value)
    const hi = Math.max(a.value, b.value)
    // 横轴：预设视窗 ∪ 当前区间（拖动端点时画布跟着扩，但不无限放大）
    const xmin = Math.min(vp.xmin, lo - (hi - lo) * 0.15)
    const xmax = Math.max(vp.xmax, hi + (hi - lo) * 0.15)

    const { xs, series } = sampleCurves([{ fn: preset.value.f, breaks: [] }], {
      xmin,
      xmax,
      count: 501
    })
    const rr = robustRange(series[0], 0.005, 0.995)
    let ylo = vp.ymin
    let yhi = vp.ymax
    if (rr) {
      // 教学视窗优先，但曲线超出太多时让步（否则割线看不到）
      if (rr.min < ylo) ylo = ylo + (rr.min - ylo) * 0.7
      if (rr.max > yhi) yhi = yhi + (rr.max - yhi) * 0.7
    }
    const padded = padRange(ylo, yhi, 0.08)

    const sx = makeScale(xmin, xmax, padL, W - padR)
    const sy = makeScale(padded.min, padded.max, H - padB, padT)

    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: xmin, max: xmax, a: sx },
      y: { min: padded.min, max: padded.max, a: sy },
      line: toPolylines(xs, series[0], sx, sy, padded.min, padded.max)[0] ?? '',
      ticks: {
        x: ticksOf(xmin, xmax, 8).map((v) => ({ v, px: sx.to(v) })),
        y: ticksOf(padded.min, padded.max, 5).map((v) => ({ v, py: sy.to(v) }))
      }
    }
  }

  function resize(w, h) {
    if (w > 160) box.width = Math.round(w)
    if (h > 140) box.height = Math.round(h)
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    a.value = p.a
    b.value = p.b
    pickedXi.value = 0
  }

  /** 拖动端点：必须保持 a < b，且两个端点都在预设的允许范围内 */
  function setA(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    const p = preset.value
    const min = Math.min(p.view.xmin, p.a, p.b) + 1e-6
    a.value = Math.max(min, Math.min(n, b.value - 0.05))
  }
  function setB(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    const p = preset.value
    const max = Math.max(p.view.xmax, p.a, p.b) - 1e-6
    b.value = Math.min(max, Math.max(n, a.value + 0.05))
  }

  /** 割线：过 (a, f(a)) 与 (b, f(b)) */
  function secantY(x) {
    const e = endpoints.value
    if (!e.ok) return null
    return e.fa + e.slope * (x - a.value)
  }

  /** 选定 ξ 处的切线 */
  function tangentAt(xi) {
    const p = preset.value
    const y = p.f(xi)
    const k = p.df(xi)
    if (!Number.isFinite(y) || !Number.isFinite(k)) return null
    return { y, k, b: y - k * xi }
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, a: a.value, b: b.value }))
    } catch {
      /* 忽略 */
    }
  }

  function restore() {
    if (!canStore()) return false
    let saved = null
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return false
      saved = JSON.parse(raw)
    } catch {
      return false
    }
    if (!saved || saved.v !== 1) return false
    suppress = true
    if (presets.some((p) => p.id === saved.presetId)) presetId.value = saved.presetId
    const p = presetById(presetId.value)
    if (Number.isFinite(Number(saved.a)) && Number.isFinite(Number(saved.b))) {
      const lo = Math.min(Number(saved.a), Number(saved.b))
      const hi = Math.max(Number(saved.a), Number(saved.b))
      if (hi - lo > 0.05) {
        a.value = lo
        b.value = hi
      }
    }
    a.value = Math.min(Math.max(a.value, p.view.xmin), p.view.xmax)
    b.value = Math.min(Math.max(b.value, p.view.xmin), p.view.xmax)
    suppress = false
    return true
  }

  function resetAll() {
    suppress = true
    const p = presetById('rolle-basic')
    presetId.value = p.id
    a.value = p.a
    b.value = p.b
    pickedXi.value = 0
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    a,
    b,
    setA,
    setB,
    condition,
    endpoints,
    result,
    analytic,
    firstXi,
    pickedXi,
    secantY,
    tangentAt,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt,
    bisectRoot
  }
}
