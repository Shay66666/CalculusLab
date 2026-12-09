/**
 * 偏导数与切平面 · 控制器
 *
 * 复用 surface-contour 的函数预设（同一份曲面，不重复定义）。
 * 数学部分全部来自 core/multivariable.js。
 */
import { computed, ref } from 'vue'

import { fmt, numericPartial, sampleSurface, safe2, tangentPlane } from '../../core/multivariable.js'
import { presetById, presets } from '../surface-contour/presets.js'

export const STORAGE_KEY = 'calculus-lab:partial-derivative:v1'

export const META = {
  title: '偏导数与切平面',
  subtitle: '两个方向各切一刀，合成一块切平面'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function usePartialDerivative() {
  const presetId = ref('paraboloid')
  const preset = computed(() => presetById(presetId.value))
  const x0 = ref(0.8)
  const y0 = ref(0.6)
  const showPlane = ref(true)
  const showTangents = ref(true)

  const z0 = computed(() => safe2(preset.value.f, x0.value, y0.value))
  const fx = computed(() => safe2(preset.value.fx2, x0.value, y0.value))
  const fy = computed(() => safe2(preset.value.fy2, x0.value, y0.value))

  /** 数值核对：两条独立路径 */
  const check = computed(() => {
    const p = preset.value
    const nx = numericPartial(p.f, x0.value, y0.value, 'x')
    const ny = numericPartial(p.f, x0.value, y0.value, 'y')
    return {
      nx,
      ny,
      ex: nx !== null && fx.value !== null ? Math.abs(nx - fx.value) : null,
      ey: ny !== null && fy.value !== null ? Math.abs(ny - fy.value) : null
    }
  })

  const plane = computed(() => tangentPlane(preset.value.f, preset.value.fx2, preset.value.fy2, x0.value, y0.value))

  /** 曲面（比 surface-contour 略粗，切平面要看得清） */
  const surface = computed(() => sampleSurface(preset.value.f, { ...preset.value.domain, n: 36 }))

  /** 区域大小：切平面只画在切点附近的一小块，否则会把整张图遮住 */
  const patchSize = computed(() => {
    const d = preset.value.domain
    return Math.min((d.xmax - d.xmin), (d.ymax - d.ymin)) * 0.32
  })

  /** 切平面的四个角（用于 Plotly 的 mesh3d） */
  const planeCorners = computed(() => {
    const pl = plane.value
    if (!pl) return null
    const s = patchSize.value
    const pts = [
      [x0.value - s, y0.value - s],
      [x0.value + s, y0.value - s],
      [x0.value + s, y0.value + s],
      [x0.value - s, y0.value + s]
    ]
    return pts.map(([x, y]) => ({ x, y, z: pl.at(x, y) }))
  })

  const traces = computed(() => {
    const out = []
    const s = surface.value
    if (s.xs.length) {
      out.push({
        type: 'surface',
        x: s.xs,
        y: s.ys,
        z: s.z,
        colorscale: 'Blues',
        opacity: 0.55,
        showscale: false,
        hovertemplate: 'x=%{x:.2f}<br>y=%{y:.2f}<br>z=%{z:.3f}<extra></extra>'
      })
    }
    // 切平面
    const c = planeCorners.value
    if (showPlane.value && c) {
      out.push({
        type: 'mesh3d',
        x: c.map((p) => p.x),
        y: c.map((p) => p.y),
        z: c.map((p) => p.z),
        i: [0, 0],
        j: [1, 2],
        k: [2, 3],
        color: '#e8590c',
        opacity: 0.55,
        name: '切平面',
        hovertemplate: '切平面<extra></extra>'
      })
    }
    // 两条切线（沿 x / 沿 y）
    if (showTangents.value && plane.value) {
      const pl = plane.value
      const s2 = patchSize.value
      const xt = [x0.value - s2, x0.value + s2]
      const yt = [y0.value - s2, y0.value + s2]
      out.push({
        type: 'scatter3d',
        mode: 'lines',
        x: xt,
        y: [y0.value, y0.value],
        z: xt.map((x) => pl.at(x, y0.value)),
        line: { width: 5, color: '#c2255c' },
        name: '沿 x 的切线'
      })
      out.push({
        type: 'scatter3d',
        mode: 'lines',
        x: [x0.value, x0.value],
        y: yt,
        z: yt.map((y) => pl.at(x0.value, y)),
        line: { width: 5, color: '#9c36b5' },
        name: '沿 y 的切线'
      })
    }
    // 切点
    out.push({
      type: 'scatter3d',
      mode: 'markers',
      x: [x0.value],
      y: [y0.value],
      z: [z0.value ?? 0],
      marker: { size: 5, color: '#101e36' },
      name: '切点'
    })
    return out
  })

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    x0.value = p.id === 'waves' ? 0.8 : 0.6
    y0.value = p.id === 'waves' ? 0.6 : 0.4
    clamp()
  }
  function clamp() {
    const d = preset.value.domain
    x0.value = Math.min(d.xmax, Math.max(d.xmin, x0.value))
    y0.value = Math.min(d.ymax, Math.max(d.ymin, y0.value))
  }
  function setX0(v) {
    const n = Number(v)
    if (Number.isFinite(n)) {
      x0.value = n
      clamp()
    }
  }
  function setY0(v) {
    const n = Number(v)
    if (Number.isFinite(n)) {
      y0.value = n
      clamp()
    }
  }
  function togglePlane() {
    showPlane.value = !showPlane.value
  }
  function toggleTangents() {
    showTangents.value = !showTangents.value
  }

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, x0: x0.value, y0: y0.value }))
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
    if (Number.isFinite(Number(saved.y0))) y0.value = Number(saved.y0)
    clamp()
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'paraboloid'
    x0.value = 0.6
    y0.value = 0.4
    showPlane.value = true
    showTangents.value = true
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    x0,
    y0,
    setX0,
    setY0,
    z0,
    fx,
    fy,
    check,
    plane,
    planeCorners,
    traces,
    showPlane,
    showTangents,
    togglePlane,
    toggleTangents,
    persist,
    restore,
    resetAll,
    fmt
  }
}
