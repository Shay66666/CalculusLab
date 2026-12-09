/**
 * 幂级数与收敛半径 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { fmt } from '../../core/ode.js'
import { makeScale, padRange, ticksOf, toPolylines } from '../../graphics/calculusGeometry.js'

import { closedForm, partialSum, presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:power-series:v1'
export const MAX_N = 40

export const META = {
  title: '幂级数与收敛半径',
  subtitle: '部分和一步步靠近目标函数 —— 但只在收敛区间里'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function usePowerSeries() {
  const presetId = ref('geom')
  const preset = computed(() => presetById(presetId.value))
  const N = ref(6)
  const x0 = ref(0.6)

  /** 目标函数曲线（闭式） */
  const targetLine = computed(() => sample(preset.value.target))

  /** 部分和曲线：按当前 N 逐点累加 */
  const partialLine = computed(() => sample((x) => partialSum(preset.value, N.value, x)))

  /** 上一步的部分和（N−1）作对照 */
  const prevLine = computed(() => {
    const n = N.value - 1
    if (n < 0) return ''
    return sample((x) => partialSum(preset.value, n, x))
  })

  function sample(fn) {
    const v = preset.value.view
    const xs = []
    const ys = []
    const count = 401
    for (let i = 0; i < count; i += 1) {
      const x = v.xmin + ((v.xmax - v.xmin) * i) / (count - 1)
      xs.push(x)
      let y = null
      try {
        const r = fn(x)
        y = Number.isFinite(r) ? r : null
      } catch {
        y = null
      }
      ys.push(y)
    }
    const sx = makeScale(v.xmin, v.xmax, 46, 0) // 仅用于占位；真实映射在 frame 里
    void sx
    return { xs, ys, sx: null }
  }

  /* ---------------------------------------------------------- 读数 */

  const atX = computed(() => {
    const p = preset.value
    const s = partialSum(p, N.value, x0.value)
    const c = closedForm(p, N.value, x0.value)
    let t = null
    try {
      const v = p.target(x0.value)
      t = Number.isFinite(v) ? v : null
    } catch {
      t = null
    }
    const inside = Number.isFinite(p.radius) ? Math.abs(x0.value - p.center) < p.radius : true
    return {
      partial: s,
      closed: c,
      target: t,
      err: s !== null && t !== null ? Math.abs(s - t) : null,
      inside
    }
  })

  /** 端点结论：只有几何 / ln 有；不能由 |x| < R 推出 */
  const endpoints = computed(() => preset.value.endpoints ?? [])

  /** 收敛区间（开区间）：(c − R, c + R) */
  const interval = computed(() => {
    const p = preset.value
    if (!Number.isFinite(p.radius)) return { text: '(−∞, +∞)', open: true }
    return {
      text: `(${fmt(p.center - p.radius, 4)}, ${fmt(p.center + p.radius, 4)})`,
      open: true
    }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 340 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 16
    const padB = 32
    const v = preset.value.view
    const yr = padRange(v.ymin, v.ymax, 0.06)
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
      target: toPolylines(targetLine.value.xs, targetLine.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      partial: toPolylines(partialLine.value.xs, partialLine.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      prev: toPolylines(prevLine.value.xs, prevLine.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      ticks: {
        x: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) })),
        y: ticksOf(yr.min, yr.max, 5).map((t) => ({ v: t, py: sy.to(t) }))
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
    N.value = 6
    x0.value = p.x0
  }
  function setN(v) {
    const n = Math.round(Number(v))
    if (Number.isFinite(n)) N.value = Math.min(MAX_N, Math.max(0, n))
  }
  function setX0(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    x0.value = Math.min(p.view.xmax, Math.max(p.view.xmin, n))
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, N: N.value, x0: x0.value }))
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
    if (Number.isFinite(Number(saved.N))) N.value = Math.min(MAX_N, Math.max(0, Number(saved.N)))
    if (Number.isFinite(Number(saved.x0))) x0.value = Number(saved.x0)
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'geom'
    N.value = 6
    x0.value = 0.6
    suppress = false
  }

  return {
    META,
    MAX_N,
    presets,
    presetId,
    preset,
    setPreset,
    N,
    setN,
    x0,
    setX0,
    atX,
    endpoints,
    interval,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
