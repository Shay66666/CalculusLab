/**
 * 原函数与导函数联动 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { monotonicity, padRange, robustRange, samplePair, slopeAt } from '../../core/derivativeGraph.js'
import {
  makeScale,
  sampleCurves,
  toPolylines,
  ticksOf
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:derivative-graph:v1'

export const META = {
  title: '原函数与导函数联动',
  subtitle: 'f′ 的符号就是 f 的升降'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useDerivativeGraph() {
  const presetId = ref('negQuad')
  const preset = computed(() => presetById(presetId.value))

  const x0 = ref(presetById('negQuad').x0)
  const show = reactive({ f: true, df: true, tangent: true, sign: true })

  function toggleShow(key) {
    if (key in show) show[key] = !show[key]
  }

  const view = computed(() => ({ ...preset.value.view }))
  const viewDf = computed(() => ({ ...preset.value.viewDf }))

  /* ---------------------------------------------------------- 联动点 */

  /** 解析斜率（不可导点返回 null：这里绝不退回数值差商） */
  const slope = computed(() => slopeAt(preset.value.df, x0.value))
  const fValue = computed(() => {
    const v = preset.value.f(x0.value)
    return Number.isFinite(v) ? v : null
  })
  const differentiable = computed(() => slope.value !== null)

  /** 单调性分析 */
  const mono = computed(() =>
    monotonicity(preset.value.f, preset.value.df, {
      a: preset.value.a,
      b: preset.value.b,
      breaks: preset.value.breaksDf,
      monotonicSafe: preset.value.monotonicSafe !== false,
      count: 801
    })
  )

  /** 联动点所在区间：增 / 减 / 极值点 / 不可导 */
  const localBehavior = computed(() => {
    if (preset.value.monotonicSafe === false) return { kind: 'unknown', label: '振荡：无单调区间' }
    if (!differentiable.value) return { kind: 'corner', label: 'f′ 不存在（不可导点）' }
    const s = slope.value
    if (s > 0) return { kind: 'inc', label: 'f′ > 0 ⇒ f 递增' }
    if (s < 0) return { kind: 'dec', label: 'f′ < 0 ⇒ f 递减' }
    return { kind: 'flat', label: 'f′ = 0 ⇒ 切线水平（驻点）' }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 420 })
  const panels = computed(() => buildPanels(box.width, box.height))

  function buildPanels(width, height) {
    const W = Math.max(240, width)
    const H = Math.max(200, height)
    const padL = 40
    const padR = 12
    const gapY = 26
    const padT = 14
    const padB = 26
    const paneH = Math.max(60, (H - padT - padB - gapY) / 2)

    const mk = (v, y0, h, key, extra) => {
      const xa = makeScale(v.xmin, v.xmax, padL, W - padR)
      const ya = makeScale(v.ymin, v.ymax, y0 + h, y0)
      return {
        x: { min: v.xmin, max: v.xmax, a: xa },
        y: { min: v.ymin, max: v.ymax, a: ya },
        y0,
        h,
        w: W - padL - padR,
        ...extra
      }
    }

    const topV = visibleRange(view.value, preset.value.f, preset.value.breaks)
    const botV = visibleRange(viewDf.value, preset.value.df, preset.value.breaksDf)

    const top = mk(topV, padT, paneH, 'f', {})
    const bottom = mk(botV, padT + paneH + gapY, paneH, 'df', {})

    // 采样
    const pair = samplePair(preset.value.f, preset.value.df, topV.xmin, topV.xmax, 481)
    top.polyline = toPolylines(pair.xs, pair.ys, top.x.a, top.y.a, topV.ymin, topV.ymax)[0] ?? ''
    bottom.polyline = toPolylines(pair.xs, pair.ds, bottom.x.a, bottom.y.a, botV.ymin, botV.ymax)[0] ?? ''

    bottom.negSegments = mono.value.reliable ? mono.value.dec.filter((s) => s.width > 0) : []

    top.point = { x: x0.value, y: fValue.value, slope: slope.value }
    bottom.point = { x: x0.value, y: slope.value, slope: null }

    return { width: W, height: H, top, bottom }
  }

  /**
   * 视窗纵轴范围。
   *
   * 预设给了固定视窗（fixedY）时**直接用**：教学视窗是设计过的，
   * 自动并进采样范围只会让每换一个预设纵轴都跳一下。
   * 只有没有固定视窗的预设才把采样范围并进来（保证不切掉峰）。
   */
  function visibleRange(v, fn, breaks) {
    const base = { xmin: v.xmin, xmax: v.xmax, ymin: v.ymin, ymax: v.ymax }
    if (preset.value.fixedY) return base
    const { series } = sampleCurves([{ fn, breaks }], { xmin: v.xmin, xmax: v.xmax, count: 241 })
    const rr = robustRange(series[0] ?? [])
    if (!rr) return base
    return { ...base, ...padRange(Math.min(v.ymin, rr.min), Math.max(v.ymax, rr.max), 0.06) }
  }

  function resize(w, h) {
    if (w > 120) box.width = Math.round(w)
    if (h > 120) box.height = Math.round(h)
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    x0.value = p.x0
  }

  function setX0(v) {
    const n = Number(v)
    if (!Number.isFinite(n)) return
    x0.value = Math.min(preset.value.b, Math.max(preset.value.a, n))
  }

  function nudgeX0(delta) {
    setX0(x0.value + delta)
  }

  /**
   * 吸附到预设的「关注点」（不可导点、驻点）。
   *
   * 滑块只有 400 格，落在 0 附近时会停在 ±2e-16 这种数上；
   * 而 |x| 的不可导点、−x² 的驻点恰好都在 0 —— 差一个 1e-16 就是完全不同的结论
   * （f′ 从「不存在」变成「1」）。所以吸附必须比滑块步长更宽。
   */
  function snapToKey(x) {
    const n = Number(x)
    if (!Number.isFinite(n)) return x
    const p = preset.value
    const targets = [...(p.breaks ?? []), ...(p.snapPoints ?? [])]
    for (const t of targets) {
      if (Math.abs(n - t) < 1e-2) return t
    }
    return n
  }

  /** 滑块输入：先吸附关键点，再夹到区间内 */
  function setX0Snapped(v) {
    setX0(snapToKey(v))
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, x0: x0.value }))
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
    suppress = false
    return true
  }

  function resetAll() {
    suppress = true
    presetId.value = 'negQuad'
    x0.value = presetById('negQuad').x0
    show.f = true
    show.df = true
    show.tangent = true
    show.sign = true
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    x0,
    setX0,
    setX0Snapped,
    nudgeX0,
    show,
    toggleShow,
    view,
    viewDf,
    slope,
    fValue,
    differentiable,
    mono,
    localBehavior,
    box,
    resize,
    panels,
    persist,
    restore,
    resetAll
  }
}
