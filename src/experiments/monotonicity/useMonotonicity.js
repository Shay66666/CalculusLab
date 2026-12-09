/**
 * 单调性与极值 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import {
  classifyCriticalBySecondDerivative,
  fmt,
  signSegments
} from '../../core/calculusTheorems.js'
import {
  makeScale,
  padRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:monotonicity:v1'

export const META = {
  title: '单调性与极值判别',
  subtitle: 'f′ 的符号决定升降，符号变化决定极值'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useMonotonicity() {
  const presetId = ref('classic')
  const preset = computed(() => presetById(presetId.value))
  const showDf = ref(true)
  const showDdf = ref(false)

  /* ---------------------------------------------------------- 分析 */

  const analysis = computed(() => {
    const p = preset.value
    const r = signSegments(p.df, { a: p.a, b: p.b, count: 801, breaks: p.breaks })
    return r
  })

  /** 每个临界点：用第二充分条件试着分类；退化时保留「未决」 */
  const criticals = computed(() =>
    (analysis.value.critical ?? []).map((c) => {
      const second = preset.value.ddf ? classifyCriticalBySecondDerivative(preset.value.ddf, c.x, 1e-7) : { kind: 'undecided', reason: '没有二阶导数' }
      const kind = c.kind === 'flat' ? 'flat' : c.kind
      let label
      if (kind === 'flat') label = '驻点（f′ 不变号）'
      else if (kind === 'max') label = '极大值'
      else label = '极小值'
      // 与第一充分条件交叉验证
      const agree = kind === 'flat' ? second.kind === 'undecided' : second.kind === kind
      let y = null
      try {
        const v = preset.value.f(c.x)
        y = Number.isFinite(v) ? v : null
      } catch {
        y = null
      }
      return { ...c, label, y, second, agree, atBreak: (preset.value.breaks ?? []).some((bx) => Math.abs(bx - c.x) < 1e-2) }
    })
  )

  /** 单调区间（开区间表述：端点为零点处不属于任何一侧） */
  const intervals = computed(() =>
    (analysis.value.segments ?? [])
      .filter((s) => s.width > 1e-9)
      .map((s) => ({
        from: s.from,
        to: s.to,
        kind: s.sign > 0 ? 'inc' : s.sign < 0 ? 'dec' : 'flat',
        text: s.sign > 0 ? '单调递增' : s.sign < 0 ? '单调递减' : 'f′ ≈ 0'
      }))
  )

  const summary = computed(() => {
    const max = criticals.value.filter((c) => c.kind === 'max')
    const min = criticals.value.filter((c) => c.kind === 'min')
    const flat = criticals.value.filter((c) => c.kind === 'flat')
    return { max, min, flat }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 300 })
  const frames = computed(() => buildFrames(box.width, box.height, showDdf.value))

  function buildFrames(width, height, withDdf) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 16
    const padB = 30
    const gap = 26
    const p = preset.value
    const v = p.view
    const rows = withDdf ? 3 : 2
    const paneH = Math.max(56, (H - padT - padB - gap * (rows - 1)) / rows)

    const mk = (range, y0, fn, breaks) => {
      const { xs, series } = sampleCurves([{ fn, breaks }], { xmin: v.xmin, xmax: v.xmax, count: 501 })
      const yR = range
      const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
      const sy = makeScale(yR.ymin, yR.ymax, paneH, 0)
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
        y: { min: yR.ymin, max: yR.ymax, a: sy },
        line: toPolylines(xs, series[0], sx, sy, range.ymin, range.ymax)[0] ?? '',
        ticksY: ticksOf(yR.ymin, yR.ymax, 4).map((t) => ({ v: t, py: sy.to(t) })),
        ticksX: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) })),
        scaleX: sx
      }
    }

    const top = mk(pfRange(p, v), padT, p.f, p.breaks)
    const dfRange = yRangeOf(p, v, 'df')
    const mid = mk(dfRange, padT + paneH + gap, p.df, p.breaks)
    const bottom = withDdf
      ? mk(yRangeOf(p, v, 'ddf'), padT + 2 * (paneH + gap), p.ddf, p.breaks)
      : null

    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top,
      mid,
      bottom,
      paneH
    }
  }

  /** 函数自身的纵轴：预设给出（教学视窗是设计过的），不自动扩张 */
  function pfRange(p, v) {
    return { ymin: v.ymin, ymax: v.ymax }
  }

  /** 导函数 / 二阶导数的纵轴：用采样分位数量级，避免振荡函数把图压扁 */
  function yRangeOf(p, v, which) {
    const fn = which === 'df' ? p.df : p.ddf
    const { series } = sampleCurves([{ fn, breaks: p.breaks }], { xmin: v.xmin, xmax: v.xmax, count: 401 })
    const vals = series[0].filter((x) => Number.isFinite(x)).sort((m, n) => m - n)
    if (!vals.length) return { ymin: -1, ymax: 1 }
    const q = (r) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(r * (vals.length - 1))))]
    const lo = Math.min(q(0.01), q(0))
    const hi = Math.max(q(0.99), q(0))
    // 导数的量级与函数本身差很多，单独用采样极值定轴，不再按 1 兜底
    const span = Math.max(Math.abs(lo), Math.abs(hi))
    if (!(span > 0)) return { ymin: -1, ymax: 1 }
    return { ymin: -span * 1.15, ymax: span * 1.15 }
  }

  function resize(w, h) {
    if (w > 160) box.width = Math.round(w)
    if (h > 140) box.height = Math.round(h)
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (p) presetId.value = p.id
  }
  function toggleDdf() {
    showDdf.value = !showDdf.value
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, showDdf: showDdf.value }))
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
    if (typeof saved.showDdf === 'boolean') showDdf.value = saved.showDdf
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'classic'
    showDdf.value = false
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    showDf,
    showDdf,
    toggleDdf,
    analysis,
    criticals,
    intervals,
    summary,
    box,
    frames,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
