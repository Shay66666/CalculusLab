/**
 * 二重积分的分割求和 · 控制器
 */
import { computed, ref } from 'vue'

import { doubleIntegral, fmt, riemann2D } from '../../core/multivariable.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:double-integral:v2'
/**
 * 网格上限与控制器、状态恢复、计算、界面**共用这几个常量**。
 *
 * 早期版本声明 1200，但滑块允许 40×40 = 1600，实际计算也是 1600 ——
 * 声明与实现不一致。现在统一成：
 *   每方向最多 MAX_PER_AXIS = 34（34² = 1156 ≤ MAX_CELLS = 1200）。
 */
export const MAX_CELLS = 1200
export const MAX_PER_AXIS = 34
/** 抽样绘制上限（只影响画面，不影响计算） */
export const MAX_DRAWN = 400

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

  /** 网格总数：控制器保证 ≤ MAX_CELLS */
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

  /**
   * 网格细化一倍的误差比。
   *
   * **不能在触到上限时假装细化过**：n 已经顶格时，2n 会被截到上限，
   * 实际仍是同一套网格，再报一个「缩小 4 倍」就是编出来的。
   * 所以这里显式返回 capped，界面据此不显示倍数。
   */
  const halving = computed(() => {
    const r = preset.value.region
    const capped = nx.value * 2 > MAX_PER_AXIS || ny.value * 2 > MAX_PER_AXIS
    if (capped) return { ratio: null, capped: true, note: '已到网格上限，无法再细化一倍' }
    const a = riemann2D(preset.value.f, r.a, r.b, r.c, r.d, nx.value, ny.value)
    const b = riemann2D(preset.value.f, r.a, r.b, r.c, r.d, nx.value * 2, ny.value * 2)
    const ref = reference.value.signed
    if (!a.ok || !b.ok || ref === null) return null
    const e1 = Math.abs(a.sum - ref)
    const e2 = Math.abs(b.sum - ref)
    if (e1 < 1e-13) return { ratio: null, capped: false, note: '已到浮点精度' }
    return { ratio: e1 / Math.max(e2, 1e-300), capped: false, note: '' }
  })

  /** 抽样绘制了多少块（画面上的柱体数可能少于实际计算数） */
  const drawnCells = ref(0)

  /* ---------------------------------------------------------- Plotly traces */

  const traces = computed(() => {
    const p = preset.value
    const r = p.region
    const out = []
    const cellsList = approx.value.cells
    // 每块小柱体：底面 + 四个侧面（用 mesh3d 太贵，这里用 scatter3d 的多边形）
    // 为了控量，只在 cells ≤ 400 时逐个画；否则只画表面 + 抽样柱体
    const step = Math.max(1, Math.ceil(cellsList.length / MAX_DRAWN))
    const verts = []
    const I = []
    const J = []
    const K = []
    const colors = []
    let drawn = 0
    for (let idx = 0; idx < cellsList.length; idx += step) {
      const c = cellsList[idx]
      const x0 = c.x - c.dx / 2
      const x1 = c.x + c.dx / 2
      const y0 = c.y - c.dy / 2
      const y1 = c.y + c.dy / 2
      const z = c.v
      const base = verts.length
      drawn += 1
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
      // intensity 必须**每个顶点一个值**（8 个顶点），只 push 一个会让 Plotly 报错或错位
      for (let k = 0; k < 8; k += 1) colors.push(z)
    }
    drawnCells.value = drawn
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
    nx.value = Math.min(MAX_PER_AXIS, Math.max(1, n))
  }
  function setNy(v) {
    const n = Math.round(Number(v))
    if (!Number.isFinite(n)) return
    ny.value = Math.min(MAX_PER_AXIS, Math.max(1, n))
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
    if (Number.isFinite(Number(saved.nx))) nx.value = Math.min(MAX_PER_AXIS, Math.max(1, Number(saved.nx)))
    if (Number.isFinite(Number(saved.ny))) ny.value = Math.min(MAX_PER_AXIS, Math.max(1, Number(saved.ny)))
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
    MAX_PER_AXIS,
    MAX_DRAWN,
    setNx,
    setNy,
    cells,
    tooMany,
    drawnCells,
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
