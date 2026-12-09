/**
 * 洛必达法则 · 控制器
 *
 * 这个实验的重点不是「算极限」，而是**看两个比值如何趋近**：
 *   - 原比值 f/g；
 *   - 分子分母分别求导后的比值 f′/g′。
 * 洛必达法则主张两者同极限。什么时候不同，就是法则失效的时候。
 */
import { computed, reactive, ref } from 'vue'

import {
  detectIndeterminate,
  fmt,
  INDETERMINATE,
  lhopitalTrace
} from '../../core/calculusTheorems.js'
import {
  makeScale,
  padRange,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:lhopital:v1'

export const META = {
  title: '洛必达法则的可视化验证',
  subtitle: '两个比值趋于同一个极限 —— 但只在条件满足时'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useLhopital() {
  const presetId = ref('lin-over-sin')
  const preset = computed(() => presetById(presetId.value))

  /** 逼近步数（对数等距） */
  const steps = ref(26)

  const side = computed(() => preset.value.side ?? 'both')

  /* ---------------------------------------------------------- 判定 */

  const kind = computed(() => {
    const p = preset.value
    return detectIndeterminate({
      x0: p.x0,
      f: p.f,
      g: p.g,
      side: p.side === 'right' ? 'right' : 'right',
      // x → +∞ 与 x → 0 的采样方式不同：前者取 1/h 的远点
      atInfinity: p.atInfinity === true
    })
  })

  /** 左右两侧的轨迹（x₀ = ±∞ 方向时只有一侧有意义） */
  const traceRight = computed(() =>
    lhopitalTrace({ x0: preset.value.x0, f: preset.value.f, g: preset.value.g, df: preset.value.df, dg: preset.value.dg, side: 'right' }, { steps: steps.value, from: preset.value.side === 'right' ? 10 : 1, to: 1e-6 })
  )
  const traceLeft = computed(() => {
    if (side.value !== 'both') return null
    return lhopitalTrace({ x0: preset.value.x0, f: preset.value.f, g: preset.value.g, df: preset.value.df, dg: preset.value.dg, side: 'left' }, { steps: steps.value, from: 1, to: 1e-6 })
  })

  const rows = computed(() => traceRight.value.rows ?? [])

  /** 每步的读数表（供面板显示） */
  const table = computed(() =>
    rows.value
      .filter((_, i) => i % Math.max(1, Math.floor(rows.value.length / 8)) === 0)
      .map((r) => ({
        t: r.t,
        x: r.x,
        ratio: r.ratio,
        ratioDeriv: r.ratioDeriv
      }))
  )

  /**
   * 收敛性判定：只看**尾部**（最后三分之一）。
   * 不用「与理论极限比较」—— 那等于拿答案验答案。
   */
  const verdict = computed(() => {
    const tail = rows.value.slice(Math.floor(rows.value.length * 0.6))
    const pick = (k) => tail.map((r) => r[k]).filter((v) => Number.isFinite(v))
    const a = pick('ratio')
    const b = pick('ratioDeriv')
    const stable = (arr) => {
      if (arr.length < 3) return null
      const last = arr[arr.length - 1]
      const first = arr[0]
      const scale = Math.max(Math.abs(last), Math.abs(first), 1e-12)
      return Math.abs(last - first) <= 0.05 * scale ? last : null
    }
    const sa = stable(a)
    const sb = stable(b)
    return {
      ratioStable: sa,
      derivStable: sb,
      agree: sa !== null && sb !== null && Math.abs(sa - sb) <= 0.05 * Math.max(1, Math.abs(sa)),
      ratioOscillates: a.length >= 3 && !stable(a) ? true : false,
      derivOscillates: b.length >= 3 && !stable(b)
    }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 300 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 48
    const padR = 16
    const padT = 16
    const padB = 32
    const v = preset.value.view

    // 只显示**比值**曲线：把 f/g 与 f′/g′ 逐点算成采样序列
    const n = 501
    const xs = []
    for (let i = 0; i < n; i += 1) xs.push(v.xmin + ((v.xmax - v.xmin) * i) / (n - 1))
    const ratioF = []
    const ratioD = []
    for (let i = 0; i < xs.length; i += 1) {
      const x = xs[i]
      let f = null
      let g = null
      let df = null
      let dg = null
      try {
        const a = preset.value.f(x)
        f = Number.isFinite(a) ? a : null
      } catch {
        f = null
      }
      try {
        const a = preset.value.g(x)
        g = Number.isFinite(a) ? a : null
      } catch {
        g = null
      }
      try {
        const a = preset.value.df(x)
        df = Number.isFinite(a) ? a : null
      } catch {
        df = null
      }
      try {
        const a = preset.value.dg(x)
        dg = Number.isFinite(a) ? a : null
      } catch {
        dg = null
      }
      // 只显示有界的比值：裁剪用 clipPath，这里不塞极值进纵轴
      const r = f !== null && g !== null && g !== 0 ? f / g : null
      ratioF.push(r !== null && Math.abs(r) < 1e4 ? r : null)
      ratioD.push(df !== null && dg !== null && dg !== 0 ? df / dg : null)
    }

    const all = [...ratioF, ...(preset.value.ratioOnly ? [] : ratioD)].filter((x) => Number.isFinite(x))
    const sorted = all.slice().sort((a, b) => a - b)
    const q = (r) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(r * (sorted.length - 1))))] : 0)
    // 预设视窗是设计过的：教学预设优先，只有在数据明显越界时才适度让步
    let lo = Math.min(v.ymin, q(0.05) * 0.5)
    let hi = Math.max(v.ymax, q(0.95) * 1.5)
    if (Number.isFinite(preset.value.limit)) {
      lo = Math.min(lo, preset.value.limit)
      hi = Math.max(hi, preset.value.limit)
    }
    // 上下各留 6% 空白即可：再大就把比值挤成一条平线
    const yr = { min: lo, max: hi }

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
      ratioLine: toPolylines(xs, ratioF, sx, sy, yr.min, yr.max)[0] ?? '',
      derivLine: toPolylines(xs, ratioD, sx, sy, yr.min, yr.max)[0] ?? '',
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

  function setPreset(id) {
    const p = presetById(id)
    if (p) presetId.value = p.id
  }
  function setSteps(n) {
    const k = Math.round(Number(n))
    if (Number.isFinite(k)) steps.value = Math.min(48, Math.max(6, k))
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, steps: steps.value }))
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
    if (Number.isFinite(Number(saved.steps))) steps.value = Math.min(48, Math.max(6, Number(saved.steps)))
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'lin-over-sin'
    steps.value = 26
    suppress = false
  }

  return {
    META,
    INDETERMINATE,
    presets,
    presetId,
    preset,
    setPreset,
    steps,
    setSteps,
    side,
    kind,
    traceRight,
    traceLeft,
    rows,
    table,
    verdict,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
