/**
 * 二重积分的分割求和 · 控制器
 */
import { computed, ref } from 'vue'

import { doubleIntegral, fmt, riemann2D } from '../../core/multivariable.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:double-integral:v1'
export const MAX_CELLS = 1200

export const META = {
  title: '二重积分的分割求和',
  subtitle: '把底面上的小方格竖起来，看它怎么逼近体积'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useDoubleIntegral() {
  const presetId = ref('paraboloid')
  const preset = computed(() => presetById(presetId.value))

  /** 两个方向的网格数 */
  const nx = ref(10)
  const ny = ref(10)

  /** 网格总数上限：超过就按比例缩小，避免 Plotly 卡死 */
  const cells = computed(() => nx.value * ny.value)
  const tooMany = computed(() => cells.value > MAX_CELLS)

  const approx = computed(() => riemann2D(preset.value.f, preset.value.region.a, preset.value.region.b, preset.value.region.c, preset.value.region.d, nx.value, ny.value))

  /** 高精度数值参考值（Simpson，200×200 节点） */
  const reference = computed(() => {
    const r = preset.value.region
    return doubleIntegral(preset.value.f, r.a, r.b, r.c, r.d, { n: 200 })
  })

  const error = computed(() => {
    const a = approx.value.sum
    const b = reference.value.signed
    if (a === null || b === null) return null
    return Math.abs(a - b)
  })

  /** 网格细化一倍后，误差缩小几倍（中点法则约 4，即 O(1/n²)） */
  const halving = computed(() => {
    const r = preset.value.region
    const a = riemann2D(preset.value.f, r.a, r.b, r.c, r.d, nx.value, ny.value).sum
    const b = riemann2D(preset.value.f, r.a, r.b, r.c, r.d, nx.value * 2, ny.value * 2).sum
    const ref = reference.value.signed
    if (a === null || b === null || ref === null) return null
    const e1 = Math.abs(a - ref)
    const e2 = Math.abs(b - ref)
    if (e1 < 1e-13) return { ratio: null, note: '已到浮点精度' }
    return { ratio: e1 / Math.max(e2, 1e-300), note: '' }
  })

  /* ---------------------------------------------------------- Plotly traces */

  const traces = computed(() => {
    const p = preset.value
    const r = p.region
    const out = []
    const cellsList = approx.value.cells
    // 每块小柱体：底面 + 四个侧面（用 mesh3d 太贵，这里用 scatter3d 的多边形）
    // 为了控量，只在 cells ≤ 400 时逐个画；否则只画表面 + 抽样柱体
    const step = Math.max(1, Math.ceil(cellsList.length / 400))
    const verts = []
    const I = []
    const J = []
    const K = []
    const colors = []
    for (let idx = 0; idx < cellsList.length; idx += step) {
      const c = cellsList[idx]
      const x0 = c.x - c.dx / 2
      const x1 = c.x + c.dx / 2
      const y0 = c.y - c.dy / 2
      const y1 = c.y + c.dy / 2
      const z = c.v
      const base = verts.length
      // 顶面 4 个点 + 底面 4 个点
      verts.push([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z])
      verts.push([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0])
      // 顶面两个三角
      I.push(base, base + 1)
      J.push(base + 1, base + 2)
      K.push(base + 2, base + 3)
      // 侧面（4 个）
      for (let k = 0; k < 4; k += 1) {
        const n = (k + 1) % 4
        I.push(base + k)
        J.push(base + n)
        K.push(base + 4 + n)
        I.push(base + k)
        J.push(base + 4 + n)
        K.push(base + 4 + k)
      }
      colors.push(z)
    }
    if (verts.length) {
      out.push({
        type: 'mesh3d',
        x: verts.map((v) => v[0]),
        y: verts.map((v) => v[1]),
        z: verts.map((v) => v[2]),
        i: I,
        j: J,
        k: K,
        intensity: colors,
        colorscale: 'RdBu',
        cmin: -Math.max(1e-9, ...colors.map(Math.abs)),
        cmax: Math.max(1e-9, ...colors.map(Math.abs)),
        opacity: 0.75,
        showscale: false,
        name: '小柱体',
        hovertemplate: 'x=%{x:.2f}<br>y=%{y:.2f}<br>z=%{z:.3f}<extra></extra>'
      })
    }
    // 曲面（半透明，作参照）
    const n = 28
    const xs = []
    const ys = []
    for (let i = 0; i < n; i += 1) xs.push(r.a + ((r.b - r.a) * i) / (n - 1))
    for (let j = 0; j < n; j += 1) ys.push(r.c + ((r.d - r.c) * j) / (n - 1))
    const z = ys.map((y) => xs.map((x) => {
      try {
        const v = p.f(x, y)
        return Number.isFinite(v) ? v : null
      } catch {
        return null
      }
    }))
    out.push({
      type: 'surface',
      x: xs,
      y: ys,
      z,
      colorscale: 'Greys',
      opacity: 0.28,
      showscale: false,
      name: '曲面 z = f(x, y)',
      hoverinfo: 'skip'
    })
    return out
  })

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    nx.value = 10
    ny.value = 10
  }
  function setNx(v) {
    const n = Math.round(Number(v))
    if (!Number.isFinite(n)) return
    nx.value = Math.min(40, Math.max(1, n))
  }
  function setNy(v) {
    const n = Math.round(Number(v))
    if (!Number.isFinite(n)) return
    ny.value = Math.min(40, Math.max(1, n))
  }

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, presetId: presetId.value, nx: nx.value, ny: ny.value }))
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
    if (Number.isFinite(Number(saved.nx))) nx.value = Math.min(40, Math.max(1, Number(saved.nx)))
    if (Number.isFinite(Number(saved.ny))) ny.value = Math.min(40, Math.max(1, Number(saved.ny)))
    suppress = false
    return true
  }
  function resetAll() {
    suppress = true
    presetId.value = 'paraboloid'
    nx.value = 10
    ny.value = 10
    suppress = false
  }

  return {
    META,
    MAX_CELLS,
    presets,
    presetId,
    preset,
    setPreset,
    nx,
    ny,
    setNx,
    setNy,
    cells,
    tooMany,
    approx,
    reference,
    error,
    halving,
    traces,
    persist,
    restore,
    resetAll,
    fmt
  }
}
