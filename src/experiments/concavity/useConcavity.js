/**
 * 凹凸性与拐点 · 控制器
 *
 * 与单调性实验共用「三图 / 双图」的绘图组件与面板骨架，
 * 但内核走的是二阶导数：concavitySegments 里的拐点判定要求 f″ **变号**。
 */
import { computed, reactive, ref } from 'vue'

import { CONCAVITY_TERMS, concavitySegments, fmt } from '../../core/calculusTheorems.js'
import {
  makeScale,
  padRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:concavity:v1'

export const META = {
  title: '凹凸性与拐点',
  subtitle: '二阶导数的符号就是曲线的弯曲方向'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useConcavity() {
  const presetId = ref('cube')
  const preset = computed(() => presetById(presetId.value))
  const showDf = ref(false)

  /* ---------------------------------------------------------- 分析 */

  const analysis = computed(() => {
    const p = preset.value
    return concavitySegments(p.ddf, { a: p.a, b: p.b, count: 801, breaks: p.breaks })
  })

  const segments = computed(() =>
    (analysis.value.segments ?? [])
      .filter((s) => s.width > 1e-9)
      .map((s) => ({ ...s, term: CONCAVITY_TERMS[s.concavity] }))
  )

  /**
   * 拐点：只保留**真正异号**的（f″ 两侧同号的候选被拒绝，并在面板上点名）。
   */
  const inflections = computed(() =>
    (analysis.value.inflection ?? []).map((c) => {
      let y = null
      try {
        const v = preset.value.f(c.x)
        y = Number.isFinite(v) ? v : null
      } catch {
        y = null
      }
      return { ...c, y, isInflection: !c.rejected }
    })
  )

  const accepted = computed(() => inflections.value.filter((i) => i.isInflection))
  const rejected = computed(() => inflections.value.filter((i) => !i.isInflection))

  /** 极值点（用 f′ 的符号变化找，仅作对照：极值点与拐点是两个概念） */
  const extrema = computed(() => {
    const p = preset.value
    const out = []
    const df = (x) => {
      const v = p.df(x)
      return Number.isFinite(v) ? v : NaN
    }
    const n = 401
    const dx = (p.b - p.a) / (n - 1)
    let prev = null
    for (let i = 0; i < n; i += 1) {
      const x = p.a + i * dx
      const v = df(x)
      if (!Number.isFinite(v)) continue
      const s = Math.sign(v)
      if (prev !== null && s !== 0 && prev !== 0 && s !== prev) {
        let y = null
        try {
          const fv = p.f(x - dx / 2)
          y = Number.isFinite(fv) ? fv : null
        } catch {
          y = null
        }
        out.push({ x: x - dx / 2, kind: prev > 0 ? 'max' : 'min', y })
      }
      if (s !== 0) prev = s
    }
    return out
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 300 })
  const frames = computed(() => buildFrames(box.width, box.height, showDf.value))

  function buildFrames(width, height, withDf) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 16
    const padB = 30
    const gap = 26
    const p = preset.value
    const v = p.view
    const rows = withDf ? 3 : 2
    const paneH = Math.max(56, (H - padT - padB - gap * (rows - 1)) / rows)

    const mk = (range, y0, fn) => {
      const { xs, series } = sampleCurves([{ fn, breaks: p.breaks }], { xmin: v.xmin, xmax: v.xmax, count: 501 })
      const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
      // 纵轴的像素端点直接由本子图的上边界算，不依赖中间字段
      const sy = makeScale(range.ymin, range.ymax, paneH, 0)
      return {
        y0,
        h: paneH,
        // 局部画布：本面板自己的尺寸，纵向从 0 开始
        width: W,
        height: paneH + padB,
        top: 0,
        bottom: padB,
        left: padL,
        right: padR,
        x: { min: v.xmin, max: v.xmax, a: sx },
        y: { min: range.ymin, max: range.ymax, a: sy },
        line: toPolylines(xs, series[0], sx, sy, range.ymin, range.ymax)[0] ?? '',
        ticksY: ticksOf(range.ymin, range.ymax, 4).map((t) => ({ v: t, py: sy.to(t) })),
        ticksX: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) }))
      }
    }

    const top = mk({ ymin: v.ymin, ymax: v.ymax }, padT, p.f)
    const midRange = p.viewDdf ?? { ymin: -1, ymax: 1 }
    const mid = mk(midRange, padT + paneH + gap, p.ddf)
    const bottom = withDf ? mk(scaleRange(p.df, v), padT + 2 * (paneH + gap), p.df) : null

    // 注意：整体的纵向信息不能叫 y —— 子图自己也有 y（比例尺），同名会造成覆盖
    return { width: W, height: H, left: padL, right: padR, top, mid, bottom, paneH }
  }

  /** f′ 的纵轴：用采样分位数量级 */
  function scaleRange(fn, v) {
    const { series } = sampleCurves([{ fn, breaks: [] }], { xmin: v.xmin, xmax: v.xmax, count: 401 })
    const vals = series[0].filter((x) => Number.isFinite(x)).sort((m, n) => m - n)
    if (!vals.length) return padRange(-1, 1)
    const q = (r) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(r * (vals.length - 1))))]
    const span = Math.max(Math.abs(q(0.01)), Math.abs(q(0.99)))
    if (!(span > 0)) return { ymin: -1, ymax: 1 }
    return { ymin: -span * 1.12, ymax: span * 1.12 }
  }

  function resize(w, h) {
    if (w > 160) box.width = Math.round(w)
    if (h > 140) box.height = Math.round(h)
  }

  function setPreset(id) {
    const p = presetById(id)
    if (p) presetId.value = p.id
  }
  function toggleDf() {
    showDf.value = !showDf.value
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, showDf: showDf.value }))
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
    if (typeof saved.showDf === 'boolean') showDf.value = saved.showDf
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'cube'
    showDf.value = false
    suppress = false
  }

  return {
    META,
    TERMS: CONCAVITY_TERMS,
    presets,
    presetId,
    preset,
    setPreset,
    showDf,
    toggleDf,
    analysis,
    segments,
    inflections,
    accepted,
    rejected,
    extrema,
    box,
    frames,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
