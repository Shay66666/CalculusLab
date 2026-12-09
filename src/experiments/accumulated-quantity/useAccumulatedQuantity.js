/**
 * ============================================================
 * 累积量与总量 · 实验控制器
 * ------------------------------------------------------------
 * 统一模型：A(u) = A₀ + ∫_{u₀}^{u} q(s) ds
 *
 * 约定：
 *  1. **累计量以物理初始点 u₀ 为基准**，不随视窗缩放重新归零。
 *  2. 图像、示意、读数共用同一个模型实例与同一个游标。
 *  3. 解析原函数与数值积分是两条路径，只在最后对照。
 *  4. 播放只推进游标，任何读数都由 u 重新求值 —— 倍速不改变物理状态。
 * ============================================================
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  accumulate,
  createAccumulationModel,
  findRateZeros,
  integrate1D
} from '../../core/accumulatedQuantity.js'

import {
  caseById,
  cases,
  defaultParams,
  presetById
} from './presets.js'

export const STORAGE_KEY = 'calculus-lab:accumulated-quantity:v1'

export const META = {
  title: '累积量与总量：定积分的物理应用',
  subtitle: '变化率积分得到累积量，但「净」与「总」是两个量',
  speedOptions: [0.25, 0.5, 1, 2, 4],
  defaultSpeed: 1,
  sampleCount: 300
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useAccumulatedQuantity() {
  /* ---------------------------------------------------------- 案例与预设 */

  const caseId = ref(cases[0].id)
  const currentCase = computed(() => caseById(caseId.value) ?? cases[0])

  const presetId = ref(cases[0].presets[0].id)
  const currentPreset = computed(
    () => presetById(currentCase.value, presetId.value) ?? currentCase.value.presets?.[0] ?? null
  )

  const params = reactive({ ...defaultParams(cases[0], cases[0].presets[0]) })

  /** 由案例 + 预设 + 参数构造出「q(u) + 解析原函数」 */
  const built = shallowRef(buildModel(cases[0], cases[0].presets[0], { ...params }))

  function buildModel(caseDef, preset, p) {
    if (!caseDef || !preset || caseDef.isLinkOnly) return null
    const raw = caseDef.build(preset, p)
    const model = createAccumulationModel({
      kind: caseDef.id,
      q: raw.q,
      u0: raw.u0,
      A0: raw.A0,
      breakAt: raw.breakAt ?? [],
      symbol: caseDef.units.axis,
      rateSymbol: caseDef.rateSymbol,
      name: caseDef.amountName,
      units: { rate: caseDef.units.rate, amount: caseDef.units.amount, axis: caseDef.units.axis }
    })
    return {
      model,
      analytic: raw.analytic,
      capacity: raw.capacity ?? null,
      preset,
      caseDef
    }
  }

  /* ---------------------------------------------------------- 视窗与游标 */

  const view = reactive({ lo: 0, hi: 10 })
  const cursor = ref(0)
  const playing = ref(false)
  const speed = ref(META.defaultSpeed)
  const loop = ref(false)

  function syncView() {
    const d = currentPreset.value?.domain
    const u0 = built.value?.model?.u0 ?? 0
    if (Array.isArray(d)) {
      view.lo = d[0]
      view.hi = d[1]
    } else {
      view.lo = u0
      view.hi = u0 + 10
    }
  }

  const uMin = computed(() => view.lo)
  const uMax = computed(() => view.hi)

  function setCursor(u) {
    const next = Number(u)
    if (!Number.isFinite(next)) return
    cursor.value = clamp(next, uMin.value, uMax.value)
  }

  function stepBy(du) {
    const span = uMax.value - uMin.value
    let next = cursor.value + du
    if (next >= uMax.value) {
      if (loop.value) next = uMin.value
      else {
        next = uMax.value
        pause()
      }
    }
    if (next < uMin.value) next = uMin.value
    cursor.value = next
    return span
  }

  /* ---------------------------------------------------------- 播放 */

  let raf = 0
  let lastTs = 0

  function tick(ts) {
    if (!playing.value) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.2, (ts - lastTs) / 1000)
    lastTs = ts
    stepBy(((uMax.value - uMin.value) * dt * speed.value) / 6)
    raf = requestAnimationFrame(tick)
  }

  function play() {
    if (playing.value) return
    if (cursor.value >= uMax.value - 1e-12) cursor.value = uMin.value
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
    stepBy((dir * (uMax.value - uMin.value)) / 200)
  }

  function setSpeed(v) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) speed.value = n
  }

  function resetCursor() {
    pause()
    cursor.value = built.value?.model?.u0 ?? uMin.value
  }

  function toggleLoop() {
    loop.value = !loop.value
  }

  /* ---------------------------------------------------------- 案例 / 预设切换 */

  function applyCase(id) {
    const c = caseById(id)
    if (!c) return
    pause()
    caseId.value = c.id
    presetId.value = c.presets?.[0]?.id ?? ''
    for (const k of Object.keys(params)) delete params[k]
    Object.assign(params, defaultParams(c, c.presets?.[0]))
    built.value = buildModel(c, c.presets?.[0], { ...params })
    syncView()
    cursor.value = built.value?.model?.u0 ?? 0
    scheduleSave()
  }

  function applyPreset(id) {
    const c = currentCase.value
    const pr = presetById(c, id)
    if (!pr) return
    pause()
    presetId.value = pr.id
    for (const k of Object.keys(params)) delete params[k]
    Object.assign(params, defaultParams(c, pr))
    built.value = buildModel(c, pr, { ...params })
    syncView()
    cursor.value = built.value?.model?.u0 ?? 0
    scheduleSave()
  }

  function setParam(key, value) {
    const n = Number(value)
    if (!Number.isFinite(n)) return
    const schema = currentCase.value.paramSchemaFor?.(currentPreset.value) ?? []
    const item = schema.find((s) => s.key === key)
    params[key] = item ? clamp(n, item.min, item.max) : n
    built.value = buildModel(currentCase.value, currentPreset.value, { ...params })
    scheduleSave()
  }

  function resetParams() {
    const c = currentCase.value
    for (const k of Object.keys(params)) delete params[k]
    Object.assign(params, defaultParams(c, currentPreset.value))
    built.value = buildModel(c, currentPreset.value, { ...params })
    scheduleSave()
  }

  function resetView() {
    syncView()
  }

  /* ---------------------------------------------------------- 当前快照 */

  const snapshot = computed(() => {
    const b = built.value
    if (!b) return null
    return b.model.at(cursor.value)
  })

  const rateNow = computed(() => {
    const b = built.value
    if (!b) return null
    return b.model.rateAt(cursor.value)
  })

  /** 解析累积量（若预设提供了原函数） */
  const analyticAmount = computed(() => {
    const b = built.value
    if (!b?.analytic) return null
    return b.analytic(cursor.value)
  })

  /** 独立数值：直接对 q 积分，与解析原函数无关 */
  const numericAmount = computed(() => {
    const b = built.value
    if (!b) return null
    return b.model.numericAt(cursor.value)
  })

  /** 对照表 */
  const comparison = computed(() => {
    const b = built.value
    if (!b) return null
    const an = analyticAmount.value
    const num = numericAmount.value
    const rows = []
    if (Number.isFinite(an)) {
      rows.push({
        key: 'amount',
        label: `${b.caseDef.symbolLabel}`,
        exact: an,
        numeric: num?.ok ? num.value : null,
        unit: b.caseDef.units.amount
      })
    }
    // 净变化量
    const net = snapshot.value?.net
    if (Number.isFinite(net) && Number.isFinite(an)) {
      const exactNet = an - (b.model.A0 ?? 0)
      rows.push({
        key: 'net',
        label: b.caseDef.netName,
        exact: exactNet,
        numeric: num?.ok ? num.value - b.model.A0 : null,
        unit: b.caseDef.units.amount
      })
    }
    return rows.map((r) => {
      const diff = Number.isFinite(r.exact) && Number.isFinite(r.numeric) ? r.numeric - r.exact : null
      const rel =
        diff === null
          ? null
          : Math.abs(diff) / Math.max(Math.abs(r.exact), Number.isFinite(r.exact) ? 1e-12 : 1)
      return { ...r, diff, rel }
    })
  })

  /* ---------------------------------------------------------- 采样曲线 */

  const seriesCache = new Map()

  const series = computed(() => {
    const b = built.value
    if (!b) return null
    const key = [
      currentCase.value.id,
      currentPreset.value?.id ?? '',
      JSON.stringify(params),
      uMin.value.toPrecision(12),
      uMax.value.toPrecision(12)
    ].join('|')
    if (seriesCache.has(key)) return seriesCache.get(key)
    const data = b.model.sample(uMin.value, uMax.value, META.sampleCount)
    if (seriesCache.size > 12) seriesCache.clear()
    seriesCache.set(key, data)
    return data
  })

  /** 变化率的零点（画分段虚线、也是正负分界） */
  const zeros = computed(() => {
    const b = built.value
    if (!b) return []
    return findRateZeros(b.model.q, uMin.value, uMax.value).zeros
  })

  /* ---------------------------------------------------------- 边界事件 */

  /**
   * 水箱案例：检查是否会注满 / 抽空。
   * 这里只做「提示」，不裁剪数据 —— 是否裁剪由界面决定并说明。
   */
  const boundary = computed(() => {
    const b = built.value
    const s = snapshot.value
    if (!b || b.caseDef.id !== 'tank' || !b.capacity) return null
    const V = s?.current
    if (!Number.isFinite(V)) return null
    if (V >= b.capacity - 1e-9) {
      return { kind: 'full', note: `储水已达到容量上限 ${b.capacity} cm³。模型没有溢流项，之后的状态不再可信。` }
    }
    if (V <= 1e-9) {
      return { kind: 'empty', note: '水箱已抽空。模型没有「抽空气」这一段物理，之后的状态不再可信。' }
    }
    return null
  })

  /* ---------------------------------------------------------- 记录 */

  const records = ref([])

  function addRecord() {
    const b = built.value
    const s = snapshot.value
    if (!b) return
    records.value = [
      ...records.value,
      {
        u: cursor.value,
        caseId: b.caseDef.id,
        caseName: b.caseDef.name,
        presetId: b.preset.id,
        params: { ...params },
        rate: rateNow.value?.value ?? null,
        net: s?.net ?? null,
        gross: s?.gross ?? null,
        current: s?.current ?? null,
        status: s?.status ?? 'ok'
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
    const keys = new Set(records.value.map((r) => `${r.caseId}|${r.presetId}|${JSON.stringify(r.params)}`))
    return keys.size > 1
  })

  /* ---------------------------------------------------------- 持久化 */

  let saveTimer = 0
  let suppressSave = false

  function snap() {
    return {
      v: 1,
      caseId: caseId.value,
      presetId: presetId.value,
      params: { ...params },
      cursor: cursor.value,
      speed: speed.value,
      loop: loop.value
    }
  }

  function scheduleSave() {
    if (suppressSave || !canStore()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snap()))
      } catch {
        /* 静默 */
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
    if (!c || c.isLinkOnly) return false
    const pr = presetById(c, saved.presetId) ?? c.presets?.[0]
    if (!pr) return false

    suppressSave = true
    caseId.value = c.id
    presetId.value = pr.id
    for (const k of Object.keys(params)) delete params[k]
    Object.assign(params, defaultParams(c, pr))
    for (const item of c.paramSchemaFor?.(pr) ?? []) {
      const v = Number(saved.params?.[item.key])
      if (Number.isFinite(v)) params[item.key] = clamp(v, item.min, item.max)
    }
    built.value = buildModel(c, pr, { ...params })
    syncView()
    if (Number.isFinite(saved.cursor)) cursor.value = clamp(saved.cursor, uMin.value, uMax.value)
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

  watch([cursor, speed, loop], () => scheduleSave())

  function dispose() {
    pause()
    clearTimeout(saveTimer)
  }

  onBeforeUnmount(dispose)

  syncView()

  /* ---------------------------------------------------------- 导出 */

  return {
    META,
    cases,
    caseId,
    currentCase,
    applyCase,
    presetId,
    currentPreset,
    applyPreset,
    params,
    setParam,
    resetParams,
    built,
    view,
    uMin,
    uMax,
    resetView,
    cursor,
    setCursor,
    playing,
    play,
    pause,
    togglePlay,
    stepOnce,
    speed,
    setSpeed,
    loop,
    toggleLoop,
    resetCursor,
    snapshot,
    rateNow,
    analyticAmount,
    numericAmount,
    comparison,
    series,
    zeros,
    boundary,
    records,
    recordsMixed,
    addRecord,
    clearRecords,
    removeRecord,
    restore,
    clearStorage,
    dispose
  }
}

/* ================================================================== */
/* 供测试使用的纯函数入口                                              */
/* ================================================================== */

/** 直接对某个案例 + 预设求累积量快照（不依赖 Vue） */
export function analyzePreset(caseId_, presetId_, paramsOverride = {}, u1 = null) {
  const c = caseById(caseId_)
  if (!c || c.isLinkOnly) return null
  const pr = presetById(c, presetId_)
  if (!pr) return null
  const p = { ...defaultParams(c, pr), ...paramsOverride }
  const raw = c.build(pr, p)
  const m = createAccumulationModel({
    kind: c.id,
    q: raw.q,
    u0: raw.u0,
    A0: raw.A0,
    breakAt: raw.breakAt ?? []
  })
  const target = u1 === null ? pr.domain[1] : u1
  return {
    caseDef: c,
    preset: pr,
    params: p,
    model: m,
    snapshot: m.at(target),
    analytic: raw.analytic ? raw.analytic(target) : null,
    numeric: m.numericAt(target),
    zeros: findRateZeros(raw.q, pr.domain[0], pr.domain[1]).zeros
  }
}

export { accumulate, integrate1D }
