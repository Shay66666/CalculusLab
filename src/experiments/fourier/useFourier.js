/**
 * 傅里叶级数逼近方波 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { fmt } from '../../core/ode.js'
import { makeScale, padRange, ticksOf, toPolylines } from '../../graphics/calculusGeometry.js'

import { fourierPartial, gibbsPeak, jumpLimits, presetById, presets, sawtoothPeak } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:fourier:v1'
export const MAX_N = 60

export const META = {
  title: '傅里叶级数逼近方波',
  subtitle: '更多谐波让平台更平，但尖峰不会消失'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useFourier() {
  const presetId = ref('square')
  const preset = computed(() => presetById(presetId.value))
  const N = ref(5)
  const x0 = ref(0.5)

  /** 固定 N 的预设（用于「只看两个谐波」） */
  const fixedN = computed(() => preset.value.fixedN ?? null)
  const effectiveN = computed(() => fixedN.value ?? N.value)

  function sample(fn, Nv) {
    const v = preset.value.view
    const xs = []
    const ys = []
    const count = 601
    for (let i = 0; i < count; i += 1) {
      const x = v.xmin + ((v.xmax - v.xmin) * i) / (count - 1)
      xs.push(x)
      let y = null
      try {
        const r = typeof fn === 'function' && fn.length >= 2 ? fn(x, Nv) : fn(x)
        y = Number.isFinite(r) ? r : null
      } catch {
        y = null
      }
      ys.push(y)
    }
    return { xs, ys }
  }

  /** 目标曲线：方波要断开画（跳变处不能连） */
  const target = computed(() => {
    const { xs, ys } = sample(preset.value.target, effectiveN.value)
    // 跳变检测：相邻两点差超过 0.5 就断开（方波跳变是 2）
    const out = []
    let cur = []
    for (let i = 0; i < xs.length; i += 1) {
      const y = ys[i]
      if (y === null) {
        if (cur.length) out.push(cur)
        cur = []
        continue
      }
      if (cur.length) {
        const prev = cur[cur.length - 1]
        if (Math.abs(y - prev.y) > 0.5) {
          out.push(cur)
          cur = []
        }
      }
      cur.push({ x: xs[i], y })
    }
    if (cur.length) out.push(cur)
    return out
  })

  const partial = computed(() => {
    const { xs, ys } = sample((x, n) => preset.value.partial(x, n), effectiveN.value)
    return { xs, ys }
  })

  /**
   * 吉布斯峰值：**按当前波形**计算，不能拿方波的分折锯齿波。
   * 方波理论峰值 1.17898；锯齿波只有 1/2 的跳变方向，峰值不同（约 1.1593）。
   */
  const gibbs = computed(() => {
    const n = effectiveN.value
    const raw = preset.value.kind === 'sawtooth' ? sawtoothPeak(n, { samples: 12001 }) : gibbsPeak(n, { samples: 12001 })
    // 两种基准分别对应平台幅值 1、跳变幅度 2（两个预设的幅值都是 ±1）
    return { ...raw, relToJump: (raw.peak - 1) / 2, relToPlateau: raw.peak - 1 }
  })

  /** 当前波形的第一个跳变点（在视窗内）与其左右极限 */
  const jumpInfo = computed(() => {
    const p = preset.value
    const n = effectiveN.value
    const candidates = p.jumpAt ?? []
    const v = p.view
    const jx = candidates.find((x) => x >= v.xmin && x <= v.xmax) ?? 0
    if (p.kind === 'sawtooth') {
      // 锯齿波在 x = π 处从 +1 跳到 −1
      const left = 1
      const right = -1
      return { x: jx, at: p.partial(jx, n), left, right, average: (left + right) / 2, kind: 'sawtooth' }
    }
    const lim = jumpLimits(jx)
    return { x: jx, at: p.partial(jx, n), ...lim, kind: 'square' }
  })

  const atX = computed(() => {
    const p = preset.value
    let t = null
    try {
      const v = p.target(x0.value)
      t = Number.isFinite(v) ? v : null
    } catch {
      t = null
    }
    const s = p.partial(x0.value, effectiveN.value)
    return { target: t, partial: Number.isFinite(s) ? s : null, err: t !== null && Number.isFinite(s) ? Math.abs(s - t) : null }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 340 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 44
    const padR = 16
    const padT = 14
    const padB = 30
    const v = preset.value.view
    const yr = padRange(v.ymin, v.ymax, 0.06)
    const sx = makeScale(v.xmin, v.xmax, padL, W - padR)
    const sy = makeScale(yr.min, yr.max, H - padB, padT)
    const targetPaths = target.value
      .map((seg) => toPolylines(seg.map((p) => p.x), seg.map((p) => p.y), sx, sy, yr.min, yr.max)[0])
      .filter(Boolean)
    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: v.xmin, max: v.xmax, a: sx },
      y: { min: yr.min, max: yr.max, a: sy },
      targets: targetPaths,
      partial: toPolylines(partial.value.xs, partial.value.ys, sx, sy, yr.min, yr.max)[0] ?? '',
      ticks: {
        x: ticksOf(v.xmin, v.xmax, 9).map((t) => ({ v: t, px: sx.to(t) })),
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
    if (!p) return
    presetId.value = p.id
    N.value = p.fixedN ?? 5
    x0.value = 0.5
  }
  function setN(v) {
    const n = Math.round(Number(v))
    if (!Number.isFinite(n)) return
    if (fixedN.value) return
    N.value = Math.min(MAX_N, Math.max(1, n))
  }
  function setX0(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    x0.value = Math.min(p.view.xmax, Math.max(p.view.xmin, n))
  }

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
    if (Number.isFinite(Number(saved.N))) N.value = Math.min(MAX_N, Math.max(1, Number(saved.N)))
    if (Number.isFinite(Number(saved.x0))) x0.value = Number(saved.x0)
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'square'
    N.value = 5
    x0.value = 0.5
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
    effectiveN,
    fixedN,
    setN,
    x0,
    setX0,
    atX,
    gibbs,
    jumpInfo,
    frame,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
