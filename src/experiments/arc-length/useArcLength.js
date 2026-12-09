/**
 * 弧长与旋转曲面面积 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { arcLength, fmt, polylineLength, probe, surfaceArea } from '../../core/antiderivative.js'
import {
  makeScale,
  padRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:arc-length:v1'
/** 分割数上限：滑块、setSegments、ratio 判据必须共用同一个常量 */
export const MAX_SEGMENTS = 400

export const META = {
  title: '弧长与旋转曲面面积',
  subtitle: '用折线逼近曲线，再把折线绕轴转起来'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useArcLength() {
  const presetId = ref('line')
  const preset = computed(() => presetById(presetId.value))
  const segments = ref(8)
  const a = ref(0)
  const b = ref(2)

  /* ---------------------------------------------------------- 数值 */

  /** 弧长：精确积分（自适应 Simpson） */
  const exact = computed(() => arcLength(preset.value.f, preset.value.df, a.value, b.value, {}))
  /** 曲面面积：S = 2π∫|y|√(1+y′²)dx */
  const surface = computed(() => surfaceArea(preset.value.f, preset.value.df, a.value, b.value, {}))
  /** 折线逼近（教学直观；分割数由滑块控制） */
  const poly = computed(() => polylineLength(preset.value.f, a.value, b.value, segments.value))

  /** 折线逼近的误差与收敛速度 */
  const convergence = computed(() => {
    if (poly.value.length === null || exact.value.length === null) return null
    const err = Math.abs(poly.value.length - exact.value.length)
    return { err, rel: err / Math.max(1e-12, Math.abs(exact.value.length)) }
  })

  /**
   * 提高一档分割数后，误差缩小多少倍。
   * 对光滑曲线理论上是 4 倍（O(1/n²)）；直线则一开始就精确。
   */
  const ratio = computed(() => {
    const f = preset.value.f
    const n = segments.value
    // 分割数已顶到上限时不再谈「再加密一倍」
    // 「再加密一倍」意味着要算 n×2 段；n×2 超过上限时这个对照根本做不出来
    if (n * 2 > MAX_SEGMENTS) return { ratio: null, note: `已到最大分割数 ${MAX_SEGMENTS}，无法再加密一倍` }
    const e1 = polylineLength(f, a.value, b.value, n)
    const e2 = polylineLength(f, a.value, b.value, n * 2)
    const L = exact.value.length
    if (e1.length === null || e2.length === null || L === null) return null
    const d1 = Math.abs(e1.length - L)
    const d2 = Math.abs(e2.length - L)
    if (d1 < 1e-14) return { ratio: null, note: '折线已经精确（直线情形）' }
    return { ratio: d1 / Math.max(1e-300, d2), note: '' }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 320 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 44
    const padR = 16
    const padT = 14
    const padB = 30
    const p = preset.value
    const v = p.view

    const { xs, series } = sampleCurves([{ fn: p.f }], { xmin: v.xmin, xmax: v.xmax, count: 481 })
    const vals = series[0].filter((y) => Number.isFinite(y))
    const lo = Math.min(v.ymin, ...vals)
    const hi = Math.max(v.ymax, ...vals)
    const yr = padRange(lo, hi, 0.08)

    const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
    const sy = makeScale(yr.min, yr.max, H - padB, padT)

    // 折线的顶点（只用绘图；弧长另算，不读这里的坐标）
    const pts = poly.value.points
    const polyPath = pts
      .filter((q) => q.y !== null)
      .map((q, i) => `${i === 0 ? 'M' : 'L'}${sx.to(q.x).toFixed(1)},${sy.to(q.y).toFixed(1)}`)
      .join(' ')

    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: v.xmin, max: v.xmax, a: sx },
      y: { min: yr.min, max: yr.max, a: sy },
      curve: toPolylines(xs, series[0], sx, sy, yr.min, yr.max)[0] ?? '',
      polyline: polyPath,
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
    a.value = p.a
    b.value = p.b
    segments.value = 8
  }
  function setA(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    const lo = p.openStart ? Math.max(n, 1e-6) : Math.max(n, p.view.xmin)
    a.value = Math.min(lo, b.value - 0.02)
  }
  function setB(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    b.value = Math.max(Math.min(n, p.view.xmax), a.value + 0.02)
  }
  function setSegments(v) {
    const n = Math.round(Number(v))
    if (Number.isFinite(n)) segments.value = Math.min(MAX_SEGMENTS, Math.max(1, n))
  }

  const bounds = computed(() => {
    const p = preset.value
    return { lo: p.openStart ? 1e-6 : p.view.xmin, hi: p.view.xmax }
  })

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, a: a.value, b: b.value, segments: segments.value }))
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
    a.value = Number.isFinite(Number(saved.a)) ? Math.max(Number(saved.a), p.openStart ? 1e-6 : p.view.xmin) : p.a
    b.value = Number.isFinite(Number(saved.b)) ? Math.min(Number(saved.b), p.view.xmax) : p.b
    if (!(b.value > a.value)) {
      a.value = p.a
      b.value = p.b
    }
    if (Number.isFinite(Number(saved.segments))) segments.value = Math.min(MAX_SEGMENTS, Math.max(1, Number(saved.segments)))
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    const p = presetById('line')
    presetId.value = p.id
    a.value = p.a
    b.value = p.b
    segments.value = 8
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
    bounds,
    segments,
    MAX_SEGMENTS,
    setSegments,
    exact,
    surface,
    poly,
    convergence,
    ratio,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt,
    probe
  }
}
