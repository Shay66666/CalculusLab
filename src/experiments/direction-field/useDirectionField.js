/**
 * 方向场 · 控制器（与欧拉法实验共用 core/ode.js）
 */
import { computed, reactive, ref } from 'vue'

import { evalField, fmt, slopeField } from '../../core/ode.js'
import { makeScale, padRange, ticksOf, toPolylines } from '../../graphics/calculusGeometry.js'

import { logisticSolutionInterval, presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:direction-field:v1'

export const META = {
  title: '一阶微分方程的向量场',
  subtitle: '斜率场铺开，一条解曲线穿过初值点'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useDirectionField() {
  const presetId = ref('exp-growth')
  const preset = computed(() => presetById(presetId.value))

  const y0 = ref(1)
  const x0 = ref(0)
  const showField = ref(true)

  /** 斜率场 */
  const field = computed(() => {
    const v = preset.value.view
    return slopeField(preset.value.field, { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax, nx: 23, ny: 15 })
  })

  /**
   * Logistic 的有限时间奇点（只在 logistic 预设上非空）。
   * 解在这里爆掉，必须断开，不能连着画另一支。
   */
  const poles = computed(() => {
    const p = preset.value
    if (p.id !== 'logistic') return []
    return logisticSolutionInterval(p.K ?? 4, p.r ?? 1, x0.value, y0.value).poles
  })

  /** 包含初值点的最大解区间（±∞ 表示无界） */
  const domain = computed(() => {
    const p = preset.value
    const v = p.view
    if (p.id !== 'logistic') return { lo: -Infinity, hi: Infinity }
    const iv = logisticSolutionInterval(p.K ?? 4, p.r ?? 1, x0.value, y0.value)
    return { lo: iv.lo, hi: iv.hi }
  })

  /**
   * 解析解：从 **(x0, y0)** 出发 —— x0 是用户拖动的那一个，不是预设里的固定值。
   * 解只画在**包含初值点的最大解区间内**；越过奇点的那一支不画。
   */
  const solution = computed(() => {
    const p = preset.value
    const v = p.view
    let fn
    try {
      fn = p.exact(x0.value, y0.value)(x0.value)
    } catch {
      return { xs: [], ys: [], ok: false, segments: [] }
    }
    const xs = []
    const ys = []
    const count = 401
    for (let i = 0; i < count; i += 1) {
      const x = v.xmin + ((v.xmax - v.xmin) * i) / (count - 1)
      xs.push(x)
      // 解区间之外（被奇点截断）一律记为 null —— 断开画
      const inside = x > domain.value.lo + 1e-9 && x < domain.value.hi - 1e-9
      if (!inside) {
        ys.push(null)
        continue
      }
      let y = null
      try {
        const r = fn(x)
        y = Number.isFinite(r) ? r : null
      } catch {
        y = null
      }
      ys.push(y)
    }
    return { xs, ys, ok: ys.some((y) => y !== null) }
  })

  /** 初值点处的斜率，用来核对「解曲线过该点且斜率为 f」 */
  const slopeAtInit = computed(() => evalField(preset.value.field, x0.value, y0.value))

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 380 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 14
    const padB = 30
    const v = preset.value.view
    const yr = padRange(v.ymin, v.ymax, 0.02)
    const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
    const sy = makeScale(yr.min, yr.max, H - padB, padT)
    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: v.xmin, max: v.xmax, a: sx },
      y: { min: yr.min, max: yr.max, a: sy },
      curve: toPolylines(solution.value.xs, solution.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      ticks: {
        x: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) })),
        y: ticksOf(yr.min, yr.max, 6).map((t) => ({ v: t, py: sy.to(t) }))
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
    y0.value = p.y0
    x0.value = p.x0
  }
  function setY0(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    y0.value = Math.min(p.view.ymax, Math.max(p.view.ymin, n))
  }
  function setX0(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    x0.value = Math.min(p.view.xmax, Math.max(p.view.xmin, n))
  }
  function toggleField() {
    showField.value = !showField.value
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, x0: x0.value, y0: y0.value }))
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
    if (Number.isFinite(Number(saved.x0))) x0.value = Number(saved.x0)
    if (Number.isFinite(Number(saved.y0))) y0.value = Number(saved.y0)
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'exp-growth'
    x0.value = 0
    y0.value = 1
    showField.value = true
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    x0,
    y0,
    setX0,
    setY0,
    showField,
    toggleField,
    field,
    solution,
    poles,
    domain,
    slopeAtInit,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
