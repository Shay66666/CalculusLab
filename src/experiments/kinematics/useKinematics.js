/**
 * ============================================================
 * 一维运动学 · 实验控制器
 * ------------------------------------------------------------
 * 把「预设参数 → 数学模型 → 三图数据 → 界面」串起来。
 *
 * 几个关键约定：
 *  1. **物理时间与播放时间分离**：每帧只是按真实经过的时间推进 t，
 *     再由 t 重新求值。位置不是「每帧累加一点」，所以帧率、倍速、
 *     切后台都不会改变任何一个物理量。
 *  2. 仿真、三图、读数共用同一个模型实例与同一个 t，不存在第二份状态。
 *  3. 数值分析面板里的差分步长只是**分析工具**，不参与物理计算。
 * ============================================================
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  createKinematics,
  integrateAdaptive,
  motionLabelAt,
  numericFirstDerivative,
  secondDerivative,
  stationaryKindAt
} from '@/core/kinematics'

import { buildRecordsCsv } from './csv'
import { buildModel, defaultParams, presetById, presets } from './presets'

export const STORAGE_KEY = 'calculus-lab:kinematics:v1'

export const META = {
  title: '一维运动学：位置、速度与加速度',
  subtitle: '求导往下走，积分往上走',
  speedOptions: [0.25, 0.5, 1, 2, 4],
  defaultSpeed: 1,
  sampleCount: 420
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useKinematics() {
  /* ---------------------------------------------------------- 预设与参数 */

  const presetId = ref(presets[0].id)
  const preset = computed(() => presetById(presetId.value) ?? presets[0])
  const params = reactive({ ...defaultParams(presets[0]) })

  const model = shallowRef(buildModel(presets[0], { ...params }))

  const domain = computed(() => model.value.domain)

  /* ---------------------------------------------------------- 时间与播放 */

  const t = ref(0)
  const playing = ref(false)
  const speed = ref(META.defaultSpeed)
  const loop = ref(false)

  const tMin = computed(() => model.value.domain[0])
  const tMax = computed(() => model.value.domain[1])

  /** 横轴显示范围：默认等于定义域，可缩放平移 */
  const view = reactive({ tmin: 0, tmax: 10 })

  function syncViewToDomain() {
    view.tmin = tMin.value
    view.tmax = tMax.value
  }

  function setT(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    t.value = clamp(next, tMin.value, tMax.value)
  }

  function stepBy(dt) {
    const next = t.value + dt
    if (next > tMax.value) {
      if (loop.value) {
        t.value = tMin.value
      } else {
        t.value = tMax.value
        pause()
      }
      return
    }
    if (next < tMin.value) {
      t.value = tMin.value
      return
    }
    t.value = next
  }

  let raf = 0
  let lastTs = 0

  /**
   * 动画循环。
   *
   * 注意 dt 只用来推进**物理时间**，任何物理量都由 t 重新求值：
   * 因此帧率高低、倍速大小都不会改变「t 时刻的运动状态」，
   * 只会改变「多久走到那个 t」。
   */
  function tick(ts) {
    if (!playing.value) return
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.25, (ts - lastTs) / 1000) // 切后台回来时不要一次跳很远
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

  /** 单步：按「一帧的物理时间」前进，与倍速无关 */
  function stepOnce(dir = 1) {
    pause()
    const dt = (tMax.value - tMin.value) / 200
    stepBy(dir * dt)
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

  function rebuild({ keepTime = true } = {}) {
    model.value = buildModel(preset.value, { ...params })
    if (!keepTime) t.value = tMin.value
    t.value = clamp(t.value, tMin.value, tMax.value)
    if (view.tmin < tMin.value - 1e-9 || view.tmax > tMax.value + 1e-9) syncViewToDomain()
    scheduleSave()
  }

  function applyPreset(id) {
    const p = presetById(id)
    if (!p) return
    pause()
    presetId.value = p.id
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(p))
    syncViewToDomain()
    model.value = buildModel(p, { ...params })
    t.value = p.domain[0]
    records.value = []
    scheduleSave()
  }

  function setParam(key, value) {
    const next = Number(value)
    if (!Number.isFinite(next)) return
    const schema = preset.value.paramSchema ?? []
    const item = schema.find((s) => s.key === key)
    params[key] = item ? clamp(next, item.min, item.max) : next
    rebuild({ keepTime: true })
  }

  function resetParams() {
    const p = preset.value
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(p))
    rebuild({ keepTime: true })
  }

  /* ---------------------------------------------------------- 当前状态 */

  const state = computed(() => model.value.stateAt(t.value))
  const motion = computed(() => motionLabelAt(model.value, t.value))
  const stationary = computed(() => stationaryKindAt(model.value, t.value))

  const displacement = computed(() => model.value.displacementTo(t.value))
  const pathLength = computed(() => model.value.pathTo(t.value))
  const integralV = computed(() => model.value.integralVTo(t.value))
  const integralA = computed(() => model.value.integralATo(t.value))

  /** 微积分闭环的四行独立验证 */
  const closure = computed(() => model.value.verifyClosure(t.value))

  /* ---------------------------------------------------------- 三图数据 */

  const seriesCache = new Map()

  const series = computed(() => {
    const key = [
      presetId.value,
      JSON.stringify(params),
      view.tmin.toPrecision(12),
      view.tmax.toPrecision(12),
      META.sampleCount
    ].join('|')
    const hit = seriesCache.get(key)
    if (hit) return hit
    const data = model.value.sampleSeries(view.tmin, view.tmax, META.sampleCount)
    if (seriesCache.size > 24) seriesCache.clear()
    seriesCache.set(key, data)
    return data
  })

  /* ---------------------------------------------------------- 视图缩放 */

  function zoomTime(factor, center = null) {
    const c = Number.isFinite(center) ? center : (view.tmin + view.tmax) / 2
    const half = ((view.tmax - view.tmin) / 2) * factor
    const minHalf = (tMax.value - tMin.value) / 400
    const h = Math.max(minHalf, half)
    let lo = c - h
    let hi = c + h
    if (lo < tMin.value) {
      lo = tMin.value
      hi = Math.min(tMax.value, lo + 2 * h)
    }
    if (hi > tMax.value) {
      hi = tMax.value
      lo = Math.max(tMin.value, hi - 2 * h)
    }
    view.tmin = lo
    view.tmax = hi
  }

  function panTime(dt) {
    const span = view.tmax - view.tmin
    const nextLo = clamp(view.tmin + dt, tMin.value, tMax.value - span)
    view.tmin = nextLo
    view.tmax = nextLo + span
  }

  function resetView() {
    syncViewToDomain()
  }

  /* ---------------------------------------------------------- 显示开关 */

  const show = reactive({
    tangent: true, // 位置图 / 速度图的切线
    area: true, // 积分区域
    cursor: true, // 时间游标
    labels: true // 关键点标注（折返点等）
  })

  function toggleShow(key) {
    if (key in show) show[key] = !show[key]
  }

  /* ---------------------------------------------------------- 数值分析 */

  const numeric = reactive({
    h1: 1e-3, // 一阶差分步长
    h2: 1e-2, // 二阶差分步长
    open: false
  })

  /**
   * 数值分析面板的数据。
   *
   * 这里只报告「在当前步长下」的数值与误差，**不宣称**误差随步长
   * 单调变化，也不宣称一定先降后升 —— 那取决于截断误差与舍入误差
   * 谁占主导，不同函数、不同位置结论可以完全不同。
   */
  const numericRows = computed(() => {
    const m = model.value
    const x = t.value
    const st = m.stateAt(x)
    const sFn = (u) => m.stateAt(u).s

    const rows = []
    const steps = [1, 0.5, 0.2, 0.1].map((k) => numeric.h1 * k)
    for (const h of steps) {
      const d1 = numericFirstDerivative(sFn, x, { h })
      const d2 = secondDerivative(sFn, x, { h: h })
      rows.push({
        h,
        vNum: d1.ok ? d1.value : null,
        vErr: d1.ok && Number.isFinite(st.v) ? Math.abs(d1.value - st.v) : null,
        aNum: d2.ok ? d2.value : null,
        aErr: d2.ok && Number.isFinite(st.a) ? Math.abs(d2.value - st.a) : null
      })
    }
    return rows
  })

  /** 一阶差分的步长对精度的影响（当前步长与相邻两档） */
  const numericSummary = computed(() => {
    const rows = numericRows.value
    const first = rows[0]
    const last = rows[rows.length - 1]
    const shrinking = first.vErr !== null && last.vErr !== null && last.vErr < first.vErr
    return {
      first,
      last,
      shrinking,
      note: shrinking
        ? '在这几档步长上，一阶差分的误差确实随步长减小而下降 —— 但这只是当前这组步长的观察，不是定理。'
        : '在这几档步长上，误差并没有随步长减小而下降 —— 说明舍入误差已经开始主导。继续减小步长只会更糟。'
    }
  })

  /* ---------------------------------------------------------- 数据记录 */

  const records = ref([])

  function addRecord() {
    const st = state.value
    const mv = motion.value
    records.value = [
      ...records.value,
      {
        t: t.value,
        s: st.s,
        v: st.v,
        a: st.a,
        path: pathLength.value,
        displacement: displacement.value,
        motion: mv.label,
        status: st.status
      }
    ]
  }

  function clearRecords() {
    records.value = []
  }

  function removeRecord(index) {
    records.value = records.value.filter((_, i) => i !== index)
  }

  /** CSV 导出：表头注释里带上单位、模型参数与数值状态 */
  function toCsv() {
    return buildRecordsCsv({ preset: preset.value, params: { ...params }, records: records.value })
  }

  function downloadCsv() {
    const csv = toCsv()
    if (typeof document === 'undefined') return csv
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kinematics-${presetId.value}-${records.value.length}行.csv`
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
      presetId: presetId.value,
      params: { ...params },
      t: t.value,
      speed: speed.value,
      loop: loop.value,
      view: { tmin: view.tmin, tmax: view.tmax }
    }
  }

  function scheduleSave() {
    if (suppressSave || !canStore()) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot()))
      } catch {
        /* 隐私模式或配额满：静默失败，不影响使用 */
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
    const p = presetById(saved.presetId)
    if (!p) return false

    suppressSave = true
    presetId.value = p.id
    for (const key of Object.keys(params)) delete params[key]
    Object.assign(params, defaultParams(p))
    for (const item of p.paramSchema ?? []) {
      const val = Number(saved.params?.[item.key])
      if (Number.isFinite(val)) params[item.key] = clamp(val, item.min, item.max)
    }
    model.value = buildModel(p, { ...params })
    syncViewToDomain()
    if (Number.isFinite(saved.t)) t.value = clamp(saved.t, tMin.value, tMax.value)
    if (Number.isFinite(saved.speed) && saved.speed > 0) speed.value = saved.speed
    loop.value = Boolean(saved.loop)
    if (Number.isFinite(saved.view?.tmin) && Number.isFinite(saved.view?.tmax)) {
      const lo = clamp(saved.view.tmin, tMin.value, tMax.value)
      const hi = clamp(saved.view.tmax, tMin.value, tMax.value)
      if (hi - lo > 1e-9) {
        view.tmin = lo
        view.tmax = hi
      }
    }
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

  // t / 参数变化都落盘（防抖）
  watch([t, speed, loop], () => scheduleSave())
  watch(() => ({ ...view }), () => scheduleSave(), { deep: true })

  function dispose() {
    pause()
    clearTimeout(saveTimer)
  }

  onBeforeUnmount(dispose)

  /* ---------------------------------------------------------- 导出 */

  const canLoop = computed(() => true)

  return {
    // 预设
    presets,
    presetId,
    preset,
    params,
    applyPreset,
    setParam,
    resetParams,
    // 时间
    t,
    tMin,
    tMax,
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
    canLoop,
    toggleLoop,
    resetTime,
    // 视图
    view,
    zoomTime,
    panTime,
    resetView,
    syncViewToDomain,
    // 模型与数据
    model,
    domain,
    state,
    motion,
    stationary,
    displacement,
    pathLength,
    integralV,
    integralA,
    closure,
    series,
    // 显示
    show,
    toggleShow,
    // 数值分析
    numeric,
    numericRows,
    numericSummary,
    // 记录
    records,
    addRecord,
    clearRecords,
    removeRecord,
    toCsv,
    downloadCsv,
    // 存档
    restore,
    clearStorage,
    dispose
  }
}

/** 供测试与脚本使用的纯函数式入口（不依赖 Vue 响应式） */
export function createModelForPreset(id, params = {}) {
  const p = presetById(id)
  if (!p) return null
  return buildModel(p, params)
}

export { createKinematics, integrateAdaptive }
