/**
 * 二元函数曲面与等高线 · 控制器
 * （三维曲面与等高线共用同一份数学状态：preset、网格、当前点）
 */
import { computed, ref } from 'vue'

import { contourLines, fmt, sampleSurface, safe2 } from '../../core/multivariable.js'

import { gradientAt, presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:surface-contour:v1'

export const META = {
  title: '二元函数曲面与等高线',
  subtitle: '同一个函数，两种看法：高度图与等高线'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useSurfaceContour() {
  const presetId = ref('paraboloid')
  const preset = computed(() => presetById(presetId.value))
  const px = ref(0.8)
  const py = ref(0.6)
  /** 网格密度：太大时 Plotly 会卡，限制在 20~80 */
  const grid = ref(40)

  const surface = computed(() => sampleSurface(preset.value.f, { ...preset.value.domain, n: grid.value }))

  const zAt = computed(() => safe2(preset.value.f, px.value, py.value))
  const grad = computed(() => gradientAt(preset.value, px.value, py.value))

  /** 等高线：每条 level 的线段集合（数学坐标） */
  const contours = computed(() =>
    (preset.value.levels ?? []).map((level) => ({
      level,
      segs: contourLines(preset.value.f, level, { ...preset.value.domain, n: 80 })
    }))
  )

  /** 沿 x 方向的截面（固定 y = py），以及沿 y 方向的截面（固定 x = px） */
  const sectionX = computed(() => {
    const d = preset.value.domain
    const n = 81
    const xs = []
    const ys = []
    for (let i = 0; i < n; i += 1) {
      const x = d.xmin + ((d.xmax - d.xmin) * i) / (n - 1)
      xs.push(x)
      ys.push(safe2(preset.value.f, x, py.value))
    }
    return { xs, ys }
  })
  const sectionY = computed(() => {
    const d = preset.value.domain
    const n = 81
    const xs = []
    const ys = []
    for (let i = 0; i < n; i += 1) {
      const y = d.ymin + ((d.ymax - d.ymin) * i) / (n - 1)
      xs.push(y)
      ys.push(safe2(preset.value.f, px.value, y))
    }
    return { xs, ys }
  })

  /* ---------------------------------------------------------- Plotly traces */

  const surfaceTraces = computed(() => {
    const s = surface.value
    if (!s.xs.length) return []
    return [
      {
        type: 'surface',
        x: s.xs,
        y: s.ys,
        z: s.z,
        colorscale: 'Blues',
        opacity: 0.94,
        showscale: false,
        contours: {
          z: { show: true, usecolormap: true, highlightcolor: '#c2255c', project: { z: false } }
        },
        hovertemplate: 'x=%{x:.2f}<br>y=%{y:.2f}<br>z=%{z:.3f}<extra></extra>'
      },
      {
        type: 'scatter3d',
        mode: 'markers',
        x: [px.value],
        y: [py.value],
        z: [zAt.value ?? 0],
        marker: { size: 4.5, color: '#c2255c' },
        name: '当前点',
        hovertemplate: '(x₀,y₀)=(%{x:.2f},%{y:.2f})<br>z=%{z:.3f}<extra></extra>'
      }
    ]
  })

  /** 等高线（2D） */
  const contourTraces = computed(() => {
    const out = []
    for (const c of contours.value) {
      for (const seg of c.segs) {
        out.push({
          type: 'scatter',
          mode: 'lines',
          x: seg.map((p) => p[0]),
          y: seg.map((p) => p[1]),
          line: { width: 1.1, color: 'rgba(47,95,224,0.65)' },
          hoverinfo: 'skip',
          showlegend: false
        })
      }
    }
    // 当前点
    out.push({
      type: 'scatter',
      mode: 'markers',
      x: [px.value],
      y: [py.value],
      marker: { size: 9, color: '#c2255c', line: { width: 1.5, color: '#fff' } },
      name: '当前点',
      hovertemplate: '(x₀,y₀)=(%{x:.2f},%{y:.2f})<extra></extra>'
    })
    // 两条截面参考线
    out.push({
      type: 'scatter',
      mode: 'lines',
      x: [preset.value.domain.xmin, preset.value.domain.xmax],
      y: [py.value, py.value],
      line: { width: 1, dash: 'dot', color: '#e8590c' },
      name: `y = ${fmt(py.value, 2)}`,
      hoverinfo: 'skip'
    })
    out.push({
      type: 'scatter',
      mode: 'lines',
      x: [px.value, px.value],
      y: [preset.value.domain.ymin, preset.value.domain.ymax],
      line: { width: 1, dash: 'dot', color: '#9c36b5' },
      name: `x = ${fmt(px.value, 2)}`,
      hoverinfo: 'skip'
    })
    return out
  })

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    px.value = p.center.x || 0.8
    py.value = p.center.y || 0.6
    if (p.id === 'waves') {
      px.value = 0.8
      py.value = 0.6
    }
    clampPoint()
  }
  function clampPoint() {
    const d = preset.value.domain
    px.value = Math.min(d.xmax, Math.max(d.xmin, px.value))
    py.value = Math.min(d.ymax, Math.max(d.ymin, py.value))
  }
  function setPx(v) {
    const n = Number(v)
    if (Number.isFinite(n)) {
      px.value = n
      clampPoint()
    }
  }
  function setPy(v) {
    const n = Number(v)
    if (Number.isFinite(n)) {
      py.value = n
      clampPoint()
    }
  }
  function setGrid(v) {
    const n = Math.round(Number(v))
    if (Number.isFinite(n)) grid.value = Math.min(80, Math.max(20, n))
  }

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, px: px.value, py: py.value }))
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
    if (Number.isFinite(Number(saved.px))) px.value = Number(saved.px)
    if (Number.isFinite(Number(saved.py))) py.value = Number(saved.py)
    clampPoint()
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'paraboloid'
    px.value = 0.8
    py.value = 0.6
    grid.value = 40
    suppress = false
  }

  return {
    META,
    presets,
    presetId,
    preset,
    setPreset,
    px,
    py,
    setPx,
    setPy,
    grid,
    setGrid,
    surface,
    zAt,
    grad,
    contours,
    sectionX,
    sectionY,
    surfaceTraces,
    contourTraces,
    persist,
    restore,
    resetAll,
    fmt
  }
}
