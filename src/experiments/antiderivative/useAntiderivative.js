/**
 * 原函数族与积分曲线 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { familyRange, familySamples, fmt, probe } from '../../core/antiderivative.js'
import {
  makeScale,
  padRange,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:antiderivative:v1'

export const META = {
  title: '原函数族与积分曲线',
  subtitle: 'F′ = f：一族曲线，斜率处处相同'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useAntiderivative() {
  const presetId = ref('quad')
  const preset = computed(() => presetById(presetId.value))

  /** 常数 C（左支）与 C_b（右支，只有 split 预设用到） */
  const C = ref(0)
  const Cb = ref(0)
  /** 考察点 */
  const x0 = ref(1)

  const split = computed(() => preset.value.split === true)

  /** C 的合理范围：按 F 在区间上的跨度定，不用固定 ±10 */
  const span = computed(() => {
    const p = preset.value
    const s = familyRange(p.F, p.domains[0].lo, p.domains[p.domains.length - 1].hi)
    return { min: s.min, max: s.max, span: s.span }
  })
  const cMin = computed(() => -span.value.span)
  const cMax = computed(() => span.value.span)

  /* ---------------------------------------------------------- 读数 */

  const fValue = computed(() => probe(preset.value.f, x0.value))
  const FValue = computed(() => {
    const p = preset.value
    const base = probe(p.F, x0.value)
    if (base === null) return null
    return base + (split.value && x0.value < 0 ? Cb.value : C.value)
  })

  /** 数值差商核对：F′ 应当等于 f —— 两条独立路径 */
  const check = computed(() => {
    const p = preset.value
    const h = 1e-6
    const xm = x0.value - h
    const xp = x0.value + h
    const a = probe(p.F, xm)
    const b = probe(p.F, xp)
    if (a === null || b === null) return null
    const num = (b - a) / (2 * h)
    const ana = probe(p.f, x0.value)
    if (ana === null) return { num, ana: null, err: null }
    return { num, ana, err: Math.abs(num - ana) }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 380 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 16
    const padT = 16
    const padB = 32
    const p = preset.value
    const v = p.view

    // 整族的包络：给定 C 的范围，看曲线能覆盖到多高多低
    let lo = Infinity
    let hi = -Infinity
    for (const Cv of [cMin.value, 0, cMax.value]) {
      for (const d of p.domains) {
        const { ys } = familySamples(p.F, Cv, { lo: d.lo, hi: d.hi, count: 121 })
        for (const y of ys) {
          if (y === null) continue
          if (y < lo) lo = y
          if (y > hi) hi = y
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = v.ymin
      hi = v.ymax
    }
    // 视窗以预设为主，但整族必须放得下
    const yr = padRange(Math.min(v.ymin, lo), Math.max(v.ymax, hi), 0.05)

    const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
    const sy = makeScale(yr.min, yr.max, H - padB, padT)

    // 三条参考曲线（C_min / C_current(左右) / C_max），全部用数学值算
    const curves = []
    /**
     * 取整族里的若干条曲线。
     *
     * **只有 split 预设（1/x）才区分左右支的常数。** 其余预设的定义域里
     * 也可能有负的半边（例如 sin x 的 [−7, 7]），早期版本按 `d.lo < 0` 选 C_b，
     * 于是普通预设拖 C 时左半边不动、与面板里的 FValue 对不上。
     */
    const pull = (Cv, cb, kindOf) => {
      const useSplit = p.split === true
      p.domains.forEach((d, idx) => {
        const use = useSplit && idx === 0 ? cb : Cv
        const { xs, ys } = familySamples(p.F, use, { lo: d.lo, hi: d.hi, count: 241 })
        const dpath = toPolylines(xs, ys, sx, sy, yr.min, yr.max)[0]
        if (dpath) curves.push({ path: dpath, kind: kindOf(d, idx) })
      })
    }
    pull(cMin.value, cMin.value, () => 'ghost')
    pull(cMax.value, cMax.value, () => 'ghost')
    const mainStart = curves.length
    pull(C.value, Cb.value, (d, idx) => (p.split === true && idx === 0 ? 'left' : 'main'))

    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: v.xmin, max: v.xmax, a: sx },
      y: { min: yr.min, max: yr.max, a: sy },
      ticks: {
        x: ticksOf(v.xmin, v.xmax, 8).map((t) => ({ v: t, px: sx.to(t) })),
        y: ticksOf(yr.min, yr.max, 5).map((t) => ({ v: t, py: sy.to(t) }))
      },
      ghost: curves.slice(0, mainStart),
      main: curves.slice(mainStart)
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
    C.value = p.C0 ?? 0
    Cb.value = p.C0b ?? p.C0 ?? 0
    // 考察点放到一个 f 有定义、又不落在奇点上的位置
    x0.value = p.split ? 1.5 : (p.view.xmax + p.view.xmin) / 4
    if (probe(p.f, x0.value) === null) x0.value = (p.view.xmin + p.view.xmax) / 2
  }
  function setC(v) {
    const n = Number(v)
    if (Number.isFinite(n)) C.value = Math.min(cMax.value, Math.max(cMin.value, n))
  }
  function setCb(v) {
    const n = Number(v)
    if (Number.isFinite(n)) Cb.value = Math.min(cMax.value, Math.max(cMin.value, n))
  }
  function setX0(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    x0.value = Math.min(p.view.xmax, Math.max(p.view.xmin, n))
    if (probe(p.f, x0.value) === null) {
      // 落在奇点上：轻微移开，避免「f 无定义」把读数卡死
      x0.value += x0.value >= 0 ? 0.05 : -0.05
    }
  }

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, C: C.value, Cb: Cb.value, x0: x0.value }))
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
    if (Number.isFinite(Number(saved.C))) C.value = Number(saved.C)
    if (Number.isFinite(Number(saved.Cb))) Cb.value = Number(saved.Cb)
    if (Number.isFinite(Number(saved.x0))) x0.value = Number(saved.x0)
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'quad'
    C.value = 0
    Cb.value = 0
    x0.value = 1
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    split,
    C,
    Cb,
    setC,
    setCb,
    cMin,
    cMax,
    x0,
    setX0,
    fValue,
    FValue,
    check,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
