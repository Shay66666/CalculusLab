/**
 * 旋转体体积 · 控制器
 */
import { computed, reactive, ref } from 'vue'

import { diskVolume, fmt, probe, shellSum, washerVolume } from '../../core/antiderivative.js'
import { buildRegionScene, buildSolidScene } from '../../graphics/solidPainter.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:solid-of-revolution:v1'

export const META = {
  title: '旋转体体积',
  subtitle: '把截面积沿轴向累起来'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useSolid() {
  const presetId = ref('cone')
  const preset = computed(() => presetById(presetId.value))

  /** 积分区间（可调，但受预设的合理范围限制） */
  const a = ref(0)
  const b = ref(2)
  /** 切片数（只影响示意，不影响积分） */
  const slices = ref(24)
  /** 视角压缩比 */
  const tilt = ref(0.38)

  const isWasher = computed(() => preset.value.kind === 'washer')

  /** 截面轮廓：内外半径 */
  const profile = (x) => {
    const p = preset.value
    if (p.kind === 'washer') {
      const R = probe(p.R, x)
      const r = probe(p.r, x)
      if (R === null || r === null) return null
      return { rIn: Math.min(R, r), rOut: Math.max(R, r) }
    }
    const y = probe(p.f, x)
    if (y === null) return null
    return { rIn: 0, rOut: Math.abs(y) }
  }

  /** 最大半径（定视窗用） */
  const rMax = computed(() => {
    let m = 0
    const p = preset.value
    for (let i = 0; i <= 120; i += 1) {
      const x = a.value + ((b.value - a.value) * i) / 120
      const pr = profile(x)
      if (!pr) continue
      m = Math.max(m, pr.rOut)
    }
    void p
    return Math.max(m, 1e-6)
  })

  /* ---------------------------------------------------------- 体积 */

  const volume = computed(() => {
    const p = preset.value
    if (!(b.value > a.value)) return { ok: false, volume: null, note: '区间退化' }
    if (p.kind === 'washer') return washerVolume(p.R, p.r, a.value, b.value)
    return diskVolume(p.f, a.value, b.value)
  })

  /** 逐片求和（教学用的直观近似；与精确积分共用同一套半径，不是独立验证） */
  const shellVolume = computed(() => {
    const scene = solidScene.value
    if (!scene) return null
    return shellSum(scene.shells)
  })

  /** 解析值（手推）：只在预设默认区间上成立 */
  const exact = computed(() => {
    const p = preset.value
    if (Math.abs(a.value - p.a) > 1e-9 || Math.abs(b.value - p.b) > 1e-9) return null
    if (p.id === 'cone') return (Math.PI * (p.b ** 3 - p.a ** 3)) / 3
    if (p.id === 'parabola') return Math.PI * (p.b ** 2 - p.a ** 2) / 2
    if (p.id === 'cylinder') return Math.PI * (p.b - p.a)
    if (p.id === 'washer') {
      // π∫(x − x⁴)dx = π(1/2 − 1/5) = 3π/10
      return (3 * Math.PI) / 10
    }
    return null
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 340 })
  const sceneBox = reactive({ width: 640, height: 300 })

  const span = computed(() => ({ a: a.value, b: b.value, rMax: rMax.value }))

  const solidScene = computed(() =>
    buildSolidScene({ span: span.value, box: sceneBox, profile: (x) => profile(x), slices: slices.value, tilt: tilt.value })
  )
  const regionScene = computed(() => buildRegionScene({ span: span.value, box, profile: (x) => profile(x) }))

  function resize(w, h) {
    if (w > 160) {
      box.width = Math.round(w)
      sceneBox.width = Math.round(w)
    }
    if (h > 140) {
      box.height = Math.round(h)
      sceneBox.height = Math.round(h)
    }
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    a.value = p.a
    b.value = p.b
    slices.value = 24
  }
  function setA(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    a.value = Math.min(Math.max(n, p.view.xmin + 0.01), b.value - 0.05)
  }
  function setB(v) {
    const n = Number(v)
    const p = preset.value
    if (!Number.isFinite(n)) return
    b.value = Math.max(Math.min(n, p.view.xmax - 0.01), a.value + 0.05)
  }
  function setSlices(v) {
    const n = Math.round(Number(v))
    if (Number.isFinite(n)) slices.value = Math.min(120, Math.max(2, n))
  }
  function setTilt(v) {
    const n = Number(v)
    if (Number.isFinite(n)) tilt.value = Math.min(0.7, Math.max(0.15, n))
  }

  /** 区间范围（滑块边界） */
  const bounds = computed(() => {
    const p = preset.value
    return { lo: p.view.xmin, hi: p.view.xmax }
  })

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, a: a.value, b: b.value, slices: slices.value }))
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
    a.value = Number.isFinite(Number(saved.a)) ? Math.max(Number(saved.a), p.view.xmin) : p.a
    b.value = Number.isFinite(Number(saved.b)) ? Math.min(Number(saved.b), p.view.xmax) : p.b
    if (!(b.value > a.value)) {
      a.value = p.a
      b.value = p.b
    }
    if (Number.isFinite(Number(saved.slices))) slices.value = Math.min(120, Math.max(2, Number(saved.slices)))
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    const p = presetById('cone')
    presetId.value = p.id
    a.value = p.a
    b.value = p.b
    slices.value = 24
    tilt.value = 0.38
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    isWasher,
    a,
    b,
    setA,
    setB,
    bounds,
    slices,
    setSlices,
    tilt,
    setTilt,
    profile,
    rMax,
    volume,
    shellVolume,
    exact,
    box,
    sceneBox,
    span,
    solidScene,
    regionScene,
    resize,
    persist,
    restore,
    resetAll,
    fmt
  }
}
