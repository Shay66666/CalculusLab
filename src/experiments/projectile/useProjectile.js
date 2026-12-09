/**
 * ============================================================
 * 二维抛体运动 · 实验控制器
 * ------------------------------------------------------------
 * 约定：
 *  1. 物理时间与动画倍速分离：读数一律由 t 重新求值。
 *  2. 轨迹、速度、读数、向量共享同一个模型实例。
 *  3. 累计路程用独立数值积分（复合 Simpson），不抄解析值。
 *  4. 落地之后模型结束，状态标 landed，不再穿透地面。
 * ============================================================
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'

import {
  createProjectile,
  numericOptimalAngle,
  optimalAngle,
  rangeAtAngle,
  slopeAt,
  trajectoryY
} from '../../core/projectile.js'

import { presets, presetById, presetParams } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:projectile:v1'

export const META = {
  title: '二维抛体运动：向量与微积分建模',
  subtitle: '水平匀速、竖直匀加速 —— 两个一维问题合成一条抛物线',
  speedOptions: [0.25, 0.5, 1, 2],
  defaultSpeed: 1,
  /** 图表分组：一次只显示一组，避免六张图挤在一起 */
  chartGroups: [
    { key: 'position', label: '位置', hint: 'x-t 与 y-t' },
    { key: 'velocity', label: '速度', hint: 'vx-t、vy-t 与 |v|-t' }
  ]
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useProjectile() {
  /* ---------------------------------------------------------- 参数 */

  const presetId = ref(presets[0].id)
  const currentPreset = computed(() => presetById(presetId.value) ?? presets[0])

  const params = reactive({ ...presetParams(presets[0]) })

  const model = shallowRef(createProjectile({ ...params }))
  const solution = computed(() => model.value.solution)

  /* ---------------------------------------------------------- 时间 */

  const t = ref(0)
  const playing = ref(false)
  const speed = ref(META.defaultSpeed)
  const loop = ref(false)

  /** 时间上限 = 落地时间（落地之后没有可展示的内容） */
  const tMax = computed(() => {
    const s = solution.value
    if (!s?.ok) return 1
    return s.flightTime > 0 ? s.flightTime : 1e-6
  })
  const tMin = computed(() => 0)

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
    // 倍速只改变「多久走完」，不改变任何读数
    stepBy(dt * speed.value * (tMax.value / 3 || 1))
    raf = requestAnimationFrame(tick)
  }

  function play() {
    if (playing.value) return
    if (t.value >= tMax.value - 1e-12) t.value = 0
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
    stepBy((dir * tMax.value) / 200)
  }

  function setSpeed(v) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) speed.value = n
  }

  function resetTime() {
    pause()
    t.value = 0
  }

  function toggleLoop() {
    loop.value = !loop.value
  }

  /* ---------------------------------------------------------- 状态 */

  const state = computed(() => model.value.stateAt(t.value))

  /** 累计路程（独立数值积分） */
  const path = computed(() => model.value.pathLength(t.value))

  /** 轨迹切线斜率 */
  const slope = computed(() => slopeAt(solution.value, t.value))

  /** 轨迹方程在当前位置的 y（与 y(t) 对照） */
  const trajectoryCheck = computed(() => {
    const s = state.value
    if (!s || !Number.isFinite(s.x)) return null
    return trajectoryY(solution.value, s.x)
  })

  /* ---------------------------------------------------------- 采样 */

  const trajectory = computed(() => model.value.sampleTrajectory(240))
  const velocitySeries = computed(() => model.value.sampleVelocity(240))

  /* ---------------------------------------------------------- 重建 */

  function rebuild() {
    model.value = createProjectile({ ...params })
    if (t.value > tMax.value) t.value = tMax.value
    scheduleSave()
  }

  function applyPreset(id) {
    const p = presetById(id)
    if (!p) return
    pause()
    presetId.value = p.id
    Object.assign(params, presetParams(p))
    model.value = createProjectile({ ...params })
    t.value = 0
    scheduleSave()
  }

  function setParam(key, value) {
    const n = Number(value)
    if (!Number.isFinite(n)) return
    const limits = {
      v0: [0, 60],
      angleDeg: [0, 90],
      h0: [0, 60],
      g: [0.5, 30]
    }
    const [lo, hi] = limits[key] ?? [-1e9, 1e9]
    params[key] = clamp(n, lo, hi)
    rebuild()
  }

  function resetParams() {
    Object.assign(params, presetParams(currentPreset.value))
    rebuild()
    t.value = 0
  }

  /* ---------------------------------------------------------- 最优化 */

  /** 固定 v0、h0、g，研究 R(θ) */
  const angleStudy = reactive({ v0: 20, h0: 0, g: 9.8, angleDeg: 45 })

  function setAngleStudy(key, value) {
    const n = Number(value)
    if (!Number.isFinite(n)) return
    const limits = { v0: [1, 60], h0: [0, 60], g: [0.5, 30], angleDeg: [0, 90] }
    const [lo, hi] = limits[key] ?? [-1e9, 1e9]
    angleStudy[key] = clamp(n, lo, hi)
  }

  const analyticOpt = computed(() => optimalAngle(angleStudy.v0, angleStudy.h0, angleStudy.g))
  /** 独立数值最优（不读 arctan 公式） */
  const numericOpt = computed(() => numericOptimalAngle(angleStudy.v0, angleStudy.h0, angleStudy.g))

  const optComparison = computed(() => {
    const a = analyticOpt.value
    const n = numericOpt.value
    if (!a?.ok || !n?.ok) return null
    const dAngle = Math.abs(a.angleDeg - n.angleDeg)
    const dRange = Math.abs(a.range - n.range)
    return {
      analytic: a,
      numeric: n,
      dAngle,
      dRange,
      ok: dAngle < 1e-4 && dRange < 1e-3 * Math.max(1, a.range),
      note:
        dAngle < 1e-4
          ? '解析公式与独立数值优化一致（两条路径不共享任何一步计算）。'
          : '解析最优角与数值优化不一致 —— 其中一侧可能有问题。'
    }
  })

  const rangeFn = computed(() => (deg) => rangeAtAngle(angleStudy.v0, deg, angleStudy.h0, angleStudy.g))

  const currentRange = computed(() => rangeAtAngle(angleStudy.v0, angleStudy.angleDeg, angleStudy.h0, angleStudy.g))

  /** 一键把当前抛体切到最优角 */
  function applyOptimalAngle() {
    const a = analyticOpt.value
    if (!a?.ok) return
    setParam('angleDeg', Number(a.angleDeg.toFixed(6)))
    setAngleStudy('angleDeg', Number(a.angleDeg.toFixed(6)))
  }

  /** 把「角度研究」的参数同步进当前抛体（便于对照） */
  function syncStudyToModel() {
    pause()
    Object.assign(params, {
      v0: angleStudy.v0,
      h0: angleStudy.h0,
      g: angleStudy.g,
      angleDeg: angleStudy.angleDeg
    })
    model.value = createProjectile({ ...params })
    t.value = 0
    scheduleSave()
  }

  /* ---------------------------------------------------------- 记录 */

  const records = ref([])

  function addRecord() {
    const s = state.value
    if (!s) return
    records.value = [
      ...records.value,
      {
        t: t.value,
        status: s.status,
        params: { ...params },
        presetId: presetId.value,
        x: s.x,
        y: s.y,
        vx: s.vx,
        vy: s.vy,
        speed: s.speed,
        path: path.value?.ok ? path.value.value : null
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
    const keys = new Set(records.value.map((r) => `${r.presetId}|${JSON.stringify(r.params)}`))
    return keys.size > 1
  })

  /* ---------------------------------------------------------- 持久化 */

  let saveTimer = 0
  let suppressSave = false

  function snap() {
    return {
      v: 1,
      presetId: presetId.value,
      params: { ...params },
      angleStudy: { ...angleStudy },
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
    const p = presetById(saved.presetId)
    if (!p) return false

    suppressSave = true
    presetId.value = p.id
    Object.assign(params, presetParams(p))
    for (const [k, lim] of Object.entries({ v0: [0, 60], angleDeg: [0, 90], h0: [0, 60], g: [0.5, 30] })) {
      const v = Number(saved.params?.[k])
      if (Number.isFinite(v)) params[k] = clamp(v, lim[0], lim[1])
    }
    if (saved.angleStudy) {
      for (const [k, lim] of Object.entries({ v0: [1, 60], h0: [0, 60], g: [0.5, 30], angleDeg: [0, 90] })) {
        const v = Number(saved.angleStudy[k])
        if (Number.isFinite(v)) angleStudy[k] = clamp(v, lim[0], lim[1])
      }
    }
    model.value = createProjectile({ ...params })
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
  watch(angleStudy, () => scheduleSave(), { deep: true })
  watch(params, () => scheduleSave(), { deep: true })

  function dispose() {
    pause()
    clearTimeout(saveTimer)
  }

  onBeforeUnmount(dispose)

  return {
    META,
    presets,
    presetId,
    currentPreset,
    applyPreset,
    params,
    setParam,
    resetParams,
    model,
    solution,
    t,
    tMin,
    tMax,
    setT,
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
    path,
    slope,
    trajectoryCheck,
    trajectory,
    velocitySeries,
    angleStudy,
    setAngleStudy,
    analyticOpt,
    numericOpt,
    optComparison,
    rangeFn,
    currentRange,
    applyOptimalAngle,
    syncStudyToModel,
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

export function analyzeProjectile(spec) {
  const m = createProjectile(spec)
  if (!m.ok) return { ok: false, note: m.note, solution: m.solution }
  const s = m.solution
  return {
    ok: true,
    solution: s,
    model: m,
    stateAt: (t) => m.stateAt(t),
    pathLength: (t) => m.pathLength(t)
  }
}
