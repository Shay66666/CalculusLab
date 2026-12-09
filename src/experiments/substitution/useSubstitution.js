/**
 * 换元积分 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { checkSubstitution, fmt, substitutionReport } from '../../core/antiderivative.js'
import {
  makeScale,
  padRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:substitution:v1'

export const META = {
  title: '换元积分的几何直观',
  subtitle: '两个坐标、一个微分因子、一组新的上下限'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useSubstitution() {
  const presetId = ref('cosx2')
  const preset = computed(() => presetById(presetId.value))

  /** 滑块：换元区间 [tLo, tHi]（t 是**新变量**，不是 x） */
  const tLo = ref(0)
  const tHi = ref(1)

  const report = computed(() =>
    substitutionReport({
      f: preset.value.f,
      phi: preset.value.phi,
      dphi: preset.value.dphi,
      tOfX: preset.value.tOfX,
      a: preset.value.a,
      b: preset.value.b,
      range: { lo: tLo.value, hi: tHi.value, count: 161 }
    })
  )

  const legal = computed(() =>
    checkSubstitution({
      f: preset.value.f,
      phi: preset.value.phi,
      dphi: preset.value.dphi,
      range: { lo: tLo.value, hi: tHi.value }
    })
  )

  /** 当前的 t 上下限对应的 x 上下限（用于定积分换限的显示） */
  const xEnds = computed(() => {
    const p = preset.value
    const lo = p.phi(tLo.value)
    const hi = p.phi(tHi.value)
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: null, hi: null }
    return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) }
  })

  /**
   * 定积分的两种算法（都是积分，但被积函数不同）：
   *  - 原积分 ∫f(x)dx 在 x 的上下限上（这里用**预设**的 a、b，保证是一个固定区间）
   *  - 换元后 ∫f(φ(t))φ′(t)dt 在对应的 t 上下限上
   * 两者相等才是换元正确的证据；漏掉 φ′ 的那个会明显不同。
   */
  const definite = computed(() => {
    const p = preset.value
    // t 区间取当前滑块值：图上阴影、上下限显示与「定积分对照」必须是同一组数
    const t0 = tLo.value
    const t1 = tHi.value
    if (!Number.isFinite(t0) || !Number.isFinite(t1) || !(t1 > t0)) return null
    const x0 = p.phi(t0)
    const x1 = p.phi(t1)
    if (!Number.isFinite(x0) || !Number.isFinite(x1)) return null
    return substitutionReport({
      f: p.f,
      phi: p.phi,
      dphi: p.dphi,
      tOfX: p.tOfX,
      a: Math.min(x0, x1),
      b: Math.max(x0, x1),
      range: { lo: t0, hi: t1 }
    })
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 340 })
  const frames = computed(() => buildFrames(box.width, box.height))

  function buildFrames(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 44
    const padR = 14
    const padT = 14
    const padB = 30
    const gap = 22
    const paneH = Math.max(70, (H - padT - padB - gap) / 2)
    const p = preset.value
    const pairs = report.value.pairs ?? []
    const xsv = pairs.map((q) => q.x).filter((v) => v !== null)
    const xlo = xsv.length ? Math.min(...xsv) : 0
    const xhi = xsv.length ? Math.max(...xsv) : 1
    const xs = pairs.map((q) => q.t)

    const mk = (axLo, axHi, fn, breaks) => {
      const { xs: X, series } = sampleCurves([{ fn, breaks }], { xmin: axLo, xmax: axHi, count: 401 })
      const vals = series[0].filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
      const q = (r) => (vals.length ? vals[Math.min(vals.length - 1, Math.max(0, Math.round(r * (vals.length - 1))))] : 0)
      const yr = padRange(Math.min(q(0.02), 0), Math.max(q(0.98), 0), 0.12)
      const sx = makeScale(axLo, axHi, padL, W - padR)
      const sy = makeScale(yr.min, yr.max, paneH, 0)
      return {
        width: W,
        height: paneH + padB,
        left: padL,
        right: padR,
        top: 0,
        bottom: padB,
        x: { min: axLo, max: axHi, a: sx },
        y: { min: yr.min, max: yr.max, a: sy },
        line: toPolylines(X, series[0], sx, sy, yr.min, yr.max)[0] ?? '',
        ticksX: ticksOf(axLo, axHi, 7).map((t) => ({ v: t, px: sx.to(t) })),
        ticksY: ticksOf(yr.min, yr.max, 4).map((t) => ({ v: t, py: sy.to(t) }))
      }
    }

    // 上图：x 坐标下的 f(x)
    const top = mk(xlo, xhi, p.f, [])
    // 下图：t 坐标下的 f(φ(t))·φ′(t)
    const tMin = Math.min(tLo.value, tHi.value)
    const tMax = Math.max(tLo.value, tHi.value)
    const bottom = mk(tMin, tMax, (t) => {
      const x = p.phi(t)
      const d = p.dphi(t)
      const fv = p.f(x)
      return Number.isFinite(fv) && Number.isFinite(d) ? fv * d : NaN
    }, [])

    return { width: W, height: paneH * 2 + gap, top, bottom, paneH, gap, pairs, xs }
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
    tLo.value = p.range.lo
    tHi.value = p.range.hi
  }
  function setTLo(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    tLo.value = Math.min(n, tHi.value - 1e-3)
  }
  function setTHi(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    tHi.value = Math.max(n, tLo.value + 1e-3)
  }

  /** t 范围（滑块边界） */
  const tBounds = computed(() => {
    const r = preset.value.range
    return { lo: r.lo, hi: r.hi }
  })

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, tLo: tLo.value, tHi: tHi.value }))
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
    const r = presetById(presetId.value).range
    if (Number.isFinite(Number(saved.tLo))) tLo.value = Math.min(Math.max(Number(saved.tLo), r.lo), r.hi)
    if (Number.isFinite(Number(saved.tHi))) tHi.value = Math.min(Math.max(Number(saved.tHi), r.lo), r.hi)
    if (!(tHi.value > tLo.value)) {
      tLo.value = r.lo
      tHi.value = r.hi
    }
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    const p = presetById('cosx2')
    presetId.value = p.id
    tLo.value = p.range.lo
    tHi.value = p.range.hi
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    tLo,
    tHi,
    setTLo,
    setTHi,
    tBounds,
    report,
    legal,
    xEnds,
    definite,
    box,
    frames,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
