/**
 * ============================================================
 * 相关变化率 · 实验控制器
 * ------------------------------------------------------------
 * 把「案例参数 → 数学模型 → 三张图 → 界面」串起来。
 *
 * 关键约定：
 *  1. **物理时间与动画倍速分离**：每秒推进的物理时间 = 真实秒数 × 倍速，
 *     任何读数都由 t 重新求值，倍速不改变结果。
 *  2. 仿真、三张图、读数共用同一个模型实例与同一个 t。
 *  3. 解析值来自手推公式，数值值来自中心差分（另一个函数），两者不共享计算。
 *  4. 模型边界（注满 / 空箱奇点 / 影子几何）由内核返回 status，界面必须显示。
 * ============================================================
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  createModel,
  numericRate,
  rateRows
} from '../../core/relatedRates.js'

import { buildRecordsCsv } from './csv.js'
import { caseById, cases, defaultParams } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:related-rates:v1'

export const META = {
  title: '相关变化率：两个量之间的传导',
  subtitle: '约束方程对时间求导，已知的变化率变成未知的变化率',
  speedOptions: [0.25, 0.5, 1, 2, 4],
  defaultSpeed: 1,
  sampleCount: 260
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useRelatedRates() {
  /* ---------------------------------------------------------- 案例与参数 */

  const caseId = ref(cases[0].id)
  const currentCase = computed(() => caseById(caseId.value) ?? cases[0])
  const params = reactive({ ...defaultParams(cases[0]) })

  /** 上一次参数调整触发的约束修正说明（空字符串表示没有修正） */
  const constraintNote = ref('')

  const model = shallowRef(createModel(cases[0].id, { ...params }))

  /* ---------------------------------------------------------- 时间与播放 */

  const t = ref(0)
  const playing = ref(false)
  const speed = ref(META.defaultSpeed)
  const loop = ref(false)

  /** 模型自身的适用时间域（注满 / 容量上限会截断） */
  const limitEnd = computed(() => {
    const lim = model.value?.limits
    if (!lim) return 10
    const d = lim.domain
    if (!Array.isArray(d) || !Number.isFinite(d[1])) return 20
    return Math.max(d[0] + 1e-6, d[1])
  })

  /** 动画可走到的时间上限 = 模型允许的最大时间（再往后就是「已注满」区） */
  const tMin = computed(() => 0)
  const tMax = computed(() => {
    const end = limitEnd.value
    // 给「刚刚注满」之后留一点时间，好让用户看到 capped 状态
    return Number.isFinite(end) ? end * 1.12 : 20
  })

  function setT(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    t.value = clamp(next, tMin.value, tMax.value)
  }

  function stepBy(dt) {
    let next = t.value + dt
    if (next >= tMax.value) {
      if (loop.value) next = tMin.value
      else {
        next = tMax.value
        pause()
      }
    }
    if (next < tMin.value) next = tMin.value
    t.value = next
  }

  let raf = 0
  let lastTs = 0

  function tick(ts) {
    if (!playing.value) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.2, (ts - lastTs) / 1000)
    lastTs = ts
    stepBy(dt * speed.value)
    raf = requestAnimationFrame(tick)
  }

  function play() {
    if (playing.value) return
    if (t.value >= tMax.value - 1e-12) t.value = tMin.value
    playing.value = true
    lastTs = 0
    if (typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(tick)
  }

  function pause() {
    playing.value = false
    if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf)
    raf = 0
    lastTs = 0
  }

  function togglePlay() {
    if (playing.value) pause()
    else play()
  }

  function stepOnce(dir = 1) {
    pause()
    stepBy((dir * (tMax.value - tMin.value)) / 200)
  }

  function setSpeed(v) {
    const next = Number(v)
    if (Number.isFinite(next) && next > 0) speed.value = next
  }

  function resetTime() {
    pause()
    t.value = tMin.value
  }

  function toggleLoop() {
    loop.value = !loop.value
  }

  /* ---------------------------------------------------------- 重建模型 */

  function rebuild() {
    model.value = createModel(currentCase.value.id, { ...params })
    if (t.value > tMax.value) t.value = tMax.value
    scheduleSave()
  }

  function applyCase(id) {
    const c = caseById(id)
    if (!c) return
    pause()
    caseId.value = c.id
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(c))
    model.value = createModel(c.id, { ...params })
    t.value = 0
    records.value = []
    scheduleSave()
  }

  /**
   * 设定参数，并维护模型之间的硬约束。
   *
   * v0.4.3：原来只处理了影子的 H > h 一条，其余约束（h₀ ≤ H、V₀ < Vmax）
   * 一旦被打破就会生成一个「参数非法、界面却还能点」的无效实验。
   * 现在统一把相关参数一起夹回合法范围，并记录被调整了什么，
   * 界面上会提示 —— 而不是悄悄生成一个算不出东西的实验。
   */
  function setParam(key, value) {
    const next = Number(value)
    if (!Number.isFinite(next)) return
    const c = currentCase.value
    const schema = c.paramSchema ?? []
    const item = schema.find((s) => s.key === key)
    params[key] = item ? clamp(next, item.min, item.max) : next

    const adjustments = []

    if (c.id === 'shadow') {
      // H > h > 0
      if (params.h >= params.H - 0.1) {
        const hItem = schema.find((s) => s.key === 'h')
        const newH = Math.max(hItem?.min ?? 0.5, params.H - 0.1)
        if (newH !== params.h) {
          adjustments.push(`行人高度 h 调为 ${newH.toFixed(1)} m（必须小于路灯高度 H）`)
          params.h = newH
        }
      }
    } else if (c.id === 'cylinder' || c.id === 'cone') {
      // 0 ≤ h₀ ≤ H
      if (params.h0 > params.H) {
        adjustments.push(`初始水位 h₀ 调到 ${params.H} cm（不能高于水箱高度 H）`)
        params.h0 = params.H
      }
    } else if (c.id === 'dilution') {
      // V₀ < Vmax
      if (params.V0 >= params.Vmax) {
        const vItem = schema.find((s) => s.key === 'Vmax')
        const newVmax = Math.min(vItem?.max ?? 200, Math.max(params.V0 + 10, 20))
        if (newVmax > params.V0) {
          adjustments.push(`容器容量上限调到 ${newVmax} L（必须大于初始体积 V₀）`)
          params.Vmax = newVmax
        } else {
          adjustments.push(`初始体积 V₀ 调到 ${newVmax - 10} L（不能超过容器容量）`)
          params.V0 = newVmax - 10
        }
      }
    }

    constraintNote.value = adjustments.join('；')
    rebuild()
  }



  function resetParams() {
    const c = currentCase.value
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(c))
    rebuild()
    t.value = 0
  }

  /* ---------------------------------------------------------- 当前状态 */

  const state = computed(() => model.value?.stateAt(t.value) ?? null)

  /** 解析变化率（来自手推公式） */
  const analytic = computed(() => {
    if (!model.value?.analytic) return null
    return model.value.analytic(t.value)
  })

  /**
   * 数值对照：对「主变化率对应的那个量」做中心差分。
   *
   * 注意它不知道解析公式 —— 只调 `stateAt` 拿函数值。
   * 这是独立性的保证。
   */
  const numeric = computed(() => {
    const c = currentCase.value
    const m = model.value
    if (!m) return null
    const pick = (s) => {
      if (!s) return NaN
      if (c.id === 'shadow') return s.y
      if (c.id === 'dilution') return s.C
      return s.h
    }
    const r = numericRate((x) => pick(m.stateAt(x)), t.value)
    return r
  })

  /** 影子案例额外对照「末端速度」 */
  const numericTip = computed(() => {
    if (currentCase.value.id !== 'shadow' || !model.value) return null
    return numericRate((x) => model.value.stateAt(x).tip, t.value)
  })

  /** 变化率的对照表：解析 / 数值 / 相对偏差 */
  const rateComparison = computed(() => {
    const c = currentCase.value
    const a = analytic.value
    const n = numeric.value
    const rows = []
    const push = (key, label, exact, num, unit) => {
      const diff = Number.isFinite(exact) && Number.isFinite(num) ? num - exact : null
      const rel =
        diff === null ? null : Math.abs(diff) / Math.max(Math.abs(exact), 1e-12)
      rows.push({ key, label, exact: Number.isFinite(exact) ? exact : null, numeric: Number.isFinite(num) ? num : null, diff, rel, unit })
    }
    if (c.id === 'cylinder' || c.id === 'cone') {
      push('dhdt', 'dh/dt', a?.dhdt, n?.value, `${c.units.length}/${c.units.time}`)
      push('dVdt', 'dV/dt', a?.dVdt, null, `${c.units.volume}/${c.units.time}`)
    } else if (c.id === 'shadow') {
      push('dydt', 'dy/dt', a?.dydt, n?.value, `${c.units.length}/${c.units.time}`)
      push('dtipdt', 'd(x+y)/dt', a?.dtipdt, numericTip.value?.value, `${c.units.length}/${c.units.time}`)
    } else {
      push('dCdt', 'dC/dt', a?.dCdt, n?.value, `g/(L·s)`)
    }
    return rows
  })

  /** 界面直接用的一行行变化率（带符号与单位） */
  const rates = computed(() => rateRows(state.value, currentCase.value.units))

  /* ---------------------------------------------------------- 三张图的数据 */

  const seriesCache = new Map()

  const series = computed(() => {
    const m = model.value
    const c = currentCase.value
    if (!m) return null
    const key = [c.id, JSON.stringify(params), tMax.value.toPrecision(12), META.sampleCount].join('|')
    if (seriesCache.has(key)) return seriesCache.get(key)
    const n = META.sampleCount
    const ts = []
    const primary = []
    const rate = []
    for (let i = 0; i < n; i += 1) {
      const x = i === n - 1 ? tMax.value : ((tMax.value - tMin.value) * i) / (n - 1)
      ts.push(x)
      const s = m.stateAt(x)
      let val = NaN
      let rt = NaN
      if (c.id === 'shadow') {
        val = s.y
        rt = s.dydt
      } else if (c.id === 'dilution') {
        val = s.C
        rt = s.dCdt
      } else {
        val = s.h
        rt = s.dhdt
      }
      primary.push(Number.isFinite(val) ? val : NaN)
      // 无界（Infinity）在曲线上没法画：留空，由界面标注
      rate.push(Number.isFinite(rt) ? rt : NaN)
    }
    const data = { ts, primary, rate }
    if (seriesCache.size > 16) seriesCache.clear()
    seriesCache.set(key, data)
    return data
  })

  /** 第三张图：变化率随「主量」变化的相图（消去 t） */
  const phasePoints = computed(() => {
    const s = series.value
    if (!s) return []
    const out = []
    for (let i = 0; i < s.ts.length; i += 1) {
      out.push({ x: s.primary[i], y: s.rate[i] })
    }
    return out
  })

  const primaryRange = computed(() => {
    const s = series.value
    if (!s) return [0, 1]
    const vals = s.primary.filter((v) => Number.isFinite(v))
    if (!vals.length) return [0, 1]
    return [Math.min(...vals), Math.max(...vals)]
  })

  const rateRange = computed(() => {
    const s = series.value
    if (!s) return [-1, 1]
    const vals = s.rate.filter((v) => Number.isFinite(v))
    if (!vals.length) return [-1, 1]
    return [Math.min(...vals), Math.max(...vals)]
  })

  /* ---------------------------------------------------------- 实验记录 */

  const records = ref([])

  function addRecord() {
    const s = state.value
    const a = analytic.value
    records.value = [
      ...records.value,
      {
        t: t.value,
        caseId: currentCase.value.id,
        caseName: currentCase.value.name,
        params: { ...params },
        primary: currentCase.value.id === 'shadow' ? s?.y : currentCase.value.id === 'dilution' ? s?.C : s?.h,
        rate: currentCase.value.id === 'shadow' ? s?.dydt : currentCase.value.id === 'dilution' ? s?.dCdt : s?.dhdt,
        status: s?.status ?? ''
      }
    ]
  }

  function clearRecords() {
    records.value = []
  }

  function removeRecord(i) {
    records.value = records.value.filter((_, k) => k !== i)
  }

  const recordsMixed = computed(() => {
    const keys = new Set(records.value.map((r) => `${r.caseId}|${JSON.stringify(r.params)}`))
    return keys.size > 1
  })

  function toCsv() {
    return buildRecordsCsv({ caseDef: currentCase.value, params: { ...params }, records: records.value })
  }

  function downloadCsv() {
    const csv = toCsv()
    if (typeof document === 'undefined') return csv
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `related-rates-${caseId.value}-${records.value.length}行.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return csv
  }

  /* ---------------------------------------------------------- 持久化 */

  let saveTimer = 0
  let suppressSave = false

  function snapshot() {
    return {
      v: 1,
      caseId: caseId.value,
      params: { ...params },
      t: t.value,
      speed: speed.value,
      loop: loop.value
    }
  }

  function scheduleSave() {
    if (suppressSave || !canStore()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* 静默失败 */
      }
    }, 320)
  }

  function restore() {
    if (!canStore()) return false
    let raw = null
    try {
      raw = localStorage.getItem(STORAGE_KEY)
    } catch {
      return false
    }
    if (!raw) return false
    let saved = null
    try {
      saved = JSON.parse(raw)
    } catch {
      return false
    }
    if (!saved || saved.v !== 1) return false
    const c = caseById(saved.caseId)
    if (!c) return false

    suppressSave = true
    caseId.value = c.id
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(c))
    for (const item of c.paramSchema ?? []) {
      const val = Number(saved.params?.[item.key])
      if (Number.isFinite(val)) params[item.key] = clamp(val, item.min, item.max)
    }
    model.value = createModel(c.id, { ...params })
    if (Number.isFinite(saved.t)) t.value = clamp(saved.t, tMin.value, tMax.value)
    if (Number.isFinite(saved.speed) && saved.speed > 0) speed.value = saved.speed
    loop.value = Boolean(saved.loop)
    suppressSave = false
    return true
  }

  function clearStorage() {
    if (!canStore()) return
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* 忽略 */
    }
  }

  watch([t, speed, loop], () => scheduleSave())

  function dispose() {
    pause()
    clearTimeout(saveTimer)
  }

  onBeforeUnmount(dispose)

  /* ---------------------------------------------------------- 导出 */

  return {
    META,
    cases,
    caseId,
    currentCase,
    applyCase,
    params,
    setParam,
    resetParams,
    constraintNote,
    model,
    t,
    tMin,
    tMax,
    limitEnd,
    setT,
    stepBy,
    playing,
    play,
    pause,
    togglePlay,
    stepOnce,
    speed,
    setSpeed,
    loop,
    toggleLoop,
    resetTime,
    state,
    analytic,
    numeric,
    numericTip,
    rateComparison,
    rates,
    series,
    phasePoints,
    primaryRange,
    rateRange,
    records,
    recordsMixed,
    addRecord,
    clearRecords,
    removeRecord,
    toCsv,
    downloadCsv,
    restore,
    clearStorage,
    dispose
  }
}
