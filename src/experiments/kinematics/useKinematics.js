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
    h1: 1e-3, // 一阶差分步长（固定步长实验用）
    h2: 1e-2, // 二阶差分步长（固定步长实验用）
    open: false
  })

  /**
   * 数值分析面板的数据。
   *
   * **两栏是两个不同的实验，不能混为一谈：**
   *  - 左栏「固定步长」：严格用 h₁ / h₂ 直接算中心差商。这是让学生看
   *    「步长一变，读数就变」的实验，它算出来的数**不是导数**；
   *  - 右栏「自适应算法」：内核自己挑步长、做 Richardson 外推并校验一致性，
   *    这个数才拿去和解析值比。
   *
   * 面板会明确标出每一列用的是什么方法、实际采用的步长是多少。
   * **不宣称**误差随步长单调变化，也不宣称一定先降后升。
   */
  const numericRows = computed(() => {
    const m = model.value
    const x = t.value
    const st = m.stateAt(x)
    const sFn = (u) => m.stateAt(u).s

    const tol = Math.max(1e-12, (m.scales.sMax - m.scales.sMin) * 1e-12)
    const rows = []
    const atBreak = (m.breakTimes ?? []).some((b) => Math.abs(x - b) < 1e-9 * Math.max(1, Math.abs(b)))

    // ① 固定步长：h 由滑杆指定，直接算
    const d1f = numericFirstDerivative(sFn, x, { h: numeric.h1 })
    const d2f = secondDerivative(sFn, x, { h: numeric.h2, fixed: true })
    rows.push({
      key: 'fixed',
      label: '固定步长',
      h1: numeric.h1,
      h2: numeric.h2,
      vNum: d1f.ok ? d1f.value : null,
      vErr: d1f.ok && Number.isFinite(st.v) ? Math.abs(d1f.value - st.v) : null,
      aNum: d2f.ok ? d2f.value : null,
      aErr: d2f.ok && Number.isFinite(st.a) ? Math.abs(d2f.value - st.a) : null,
      vMethod: d1f.method || '',
      aMethod: d2f.method || '',
      vNote: d1f.ok ? '' : d1f.note,
      aNote: d2f.ok ? '' : d2f.note
    })

    // ② 自适应：内核自选步长 + Richardson + 一致性校验
    const d1a = numericFirstDerivative(sFn, x)
    const d2a = secondDerivative(sFn, x)
    rows.push({
      key: 'adaptive',
      label: '自适应',
      h1: d1a.h,
      h2: d2a.h,
      vNum: d1a.ok ? d1a.value : null,
      vErr: d1a.ok && Number.isFinite(st.v) ? Math.abs(d1a.value - st.v) : null,
      aNum: d2a.ok ? d2a.value : null,
      aErr: d2a.ok && Number.isFinite(st.a) ? Math.abs(d2a.value - st.a) : null,
      vMethod: d1a.method || '',
      aMethod: d2a.method || '',
      vNote: d1a.ok ? '' : d1a.note,
      aNote: d2a.ok ? '' : d2a.note
    })

    return { rows, atBreak, tol }
  })

  /** 数值分析的结论文字 —— 只描述观察到的现象，不下定理式断言 */
  const numericSummary = computed(() => {
    const { rows, atBreak } = numericRows.value
    const fixed = rows.find((r) => r.key === 'fixed')
    const adaptive = rows.find((r) => r.key === 'adaptive')
    const notes = []

    if (atBreak) {
      notes.push(
        '当前时刻是分段点：数值差商在这里把左右两侧混在一起，得到的既不是左导数也不是右导数，' +
          '**它不是该点的导数**。自适应算法对你给的函数同样无能为力 —— 这不是精度问题。'
      )
    }

    if (fixed && fixed.vNum === null) {
      notes.push(`一阶差分：${fixed.vNote}（步长 ${formatH(numeric.h1)} 在该点不可用）。`)
    }
    if (fixed && fixed.aNum === null) {
      notes.push(`二阶差分：${fixed.aNote}（步长 ${formatH(numeric.h2)} 在该点不可用）。`)
    }

    // 观察：同样的 h₁ 与 h₂，固定步长 vs 自适应，谁的偏差小 —— 只陈述事实
    if (fixed && adaptive && Number.isFinite(fixed.vErr) && Number.isFinite(adaptive.vErr)) {
      if (adaptive.vErr < fixed.vErr * 0.5) {
        notes.push('在这一点上，自适应算法（自动挑步长 + 外推）比当前固定步长更接近解析值。')
      } else if (fixed.vErr < adaptive.vErr * 0.5) {
        notes.push(
          '在这一点上，当前固定步长反而比自适应算法更接近解析值 —— 这说明「自动挑步长」不等于「一定更准」，' +
            '步长的好坏与函数、位置都有关。'
        )
      } else {
        notes.push('两种做法在这一点上的偏差处于同一量级。')
      }
    }

    notes.push(
      '这只是当前这几组步长的观察，不是定理：误差随步长的变化同时受截断误差与舍入误差影响，' +
        '哪一边占主导取决于函数尺度与高阶导数的量级。'
    )
    return { rows, notes, atBreak }
  })

  function formatH(h) {
    if (!Number.isFinite(h) || h === 0) return '—'
    return h.toExponential(1)
  }

  /** 一阶 / 二阶差分在「当前函数与当前点」上是否可用（给面板做禁用提示） */
  const numericAvailable = computed(() => {
    const bad = (h) => !Number.isFinite(h) || h === 0
    return { h1: !bad(numeric.h1), h2: !bad(numeric.h2) }
  })

  /* ---------------------------------------------------------- 数据记录 */

  const records = ref([])

  /**
   * 记录行必须自带「当时的预设与参数快照」。
   *
   * v0.4.0 的错误：记录只存数值，导出的 CSV 用**最新的**参数去注解所有旧记录，
   * 于是改过参数之后，旧记录被一个它根本不属于的模型解释了。
   * 现在每行都带 `presetId` + `params`，CSV 按行分组输出并标注各自的参数。
   */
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
        status: st.status,
        // 快照：这一行属于哪个预设、哪组参数
        presetId: presetId.value,
        presetName: preset.value.name,
        params: { ...params }
      }
    ]
  }

  function clearRecords() {
    records.value = []
  }

  function removeRecord(index) {
    records.value = records.value.filter((_, i) => i !== index)
  }

  /** 当前记录里是否混着不同参数的行（界面据此提示） */
  const recordsMixed = computed(() => {
    const keys = new Set(records.value.map((r) => `${r.presetId}|${JSON.stringify(r.params)}`))
    return keys.size > 1
  })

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
    numericAvailable,
    // 记录
    records,
    recordsMixed,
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
