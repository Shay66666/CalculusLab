/**
 * ============================================================
 * 连续性与间断点分类 · 实验控制器
 * ------------------------------------------------------------
 * 约定：
 *  1. 三个连续条件分别存，界面上逐条显示通过 / 不通过。
 *  2. 补定义只改一个点 —— 由 `redefinedAt` 保证，并由 `verifySinglePointChange` 验证。
 *  3. 间断点的「类型」是候选分类（数值），不是严格证明全部间断点。
 * ============================================================
 */

import { computed, reactive, ref, shallowRef } from 'vue'

import {
  analyzeContinuity,
  classifyDiscontinuity,
  continuityById,
  continuityCases,
  extremeValueDemo,
  intermediateValueDemo,
  redefinedAt,
  scanDiscontinuities,
  verifySinglePointChange
} from '../../core/continuity.js'
import { buildLimitGeometry } from '../../core/functionLimit.js'

export const STORAGE_KEY = 'calculus-lab:continuity:v1'

export const META = {
  title: '连续性与间断点分类',
  subtitle: '三个条件、四类间断、两个定理',
  /** 顶部切换：主视图 / 介值定理 / 最值定理 */
  views: [
    { key: 'continuity', label: '连续与间断' },
    { key: 'ivt', label: '介值定理' },
    { key: 'evt', label: '最值定理' }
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

/**
 * 纯函数分析入口（测试与控制器共用）。
 */
export function analyzeCase(id, opts = {}) {
  const c = continuityById(id)
  if (!c) return null
  const spec = { f: c.f, x0: c.x0 }
  const cont = analyzeContinuity(spec, opts)
  const disc = classifyDiscontinuity(spec, opts)
  return {
    id: c.id,
    name: c.name,
    expectStatus: c.expectStatus,
    expectKind: c.expectKind,
    continuity: cont,
    discontinuity: disc,
    agree: cont.status === c.expectStatus && (disc ? disc.kind : null) === c.expectKind
  }
}

export function useContinuity() {
  /* ---------------------------------------------------------- 选择 */

  const caseId = ref('hole')
  const caseDef = computed(() => continuityById(caseId.value) ?? continuityCases[0])

  const view = ref('continuity')
  function setView(v) {
    if (META.views.some((x) => x.key === v)) view.value = v
    rebuild()
  }

  /* ---------------------------------------------------------- 补定义 */

  /** 是否启用补定义 */
  const patched = ref(false)
  /** 补的值（字符串，便于输入中途状态） */
  const patchInput = ref('')

  /** 实际参与判定的函数 */
  const f = computed(() => {
    const c = caseDef.value
    if (!patched.value) return c.f
    const v = patchInput.value === '' ? NaN : Number(patchInput.value)
    return redefinedAt(c.f, c.x0, Number.isFinite(v) ? v : null)
  })

  /** 当前状态（可能带补定义） */
  const state = computed(() => analyzeContinuity({ f: f.value, x0: caseDef.value.x0 }))
  const disc = computed(() => classifyDiscontinuity({ f: f.value, x0: caseDef.value.x0 }))

  /** 原始（未补定义）状态，用于对照 */
  const originalState = computed(() => analyzeContinuity({ f: caseDef.value.f, x0: caseDef.value.x0 }))

  /** 补定义是否确实只改了一个点 */
  const singlePointCheck = computed(() => {
    if (!patched.value) return null
    return verifySinglePointChange(caseDef.value.f, f.value, caseDef.value.x0, { radius: 1e-3 })
  })

  function enablePatch(value) {
    patched.value = true
    patchInput.value = value === null || value === undefined ? '' : String(value)
  }
  function disablePatch() {
    patched.value = false
  }
  function applySuggestedPatch() {
    const lim = originalState.value.limitValue
    if (Number.isFinite(lim)) enablePatch(Number(lim.toPrecision(10)))
  }

  /* ---------------------------------------------------------- 几何 */

  const radius = ref(1)
  const viewX = computed(() => {
    const x0 = caseDef.value.x0
    const r = radius.value
    return [x0 - r, x0 + r]
  })

  const box = reactive({ width: 640, height: 360 })
  const geometry = shallowRef(null)

  function rebuild() {
    geometry.value = buildLimitGeometry({
      f: f.value,
      x0: caseDef.value.x0,
      view: viewX.value,
      eps: null,
      delta: null,
      L: Number.isFinite(state.value.limitValue) ? state.value.limitValue : null,
      box: { width: box.width, height: box.height }
    })
  }

  function resize(w, h) {
    if (w > 60) box.width = Math.round(w)
    if (h > 60) box.height = Math.round(h)
    rebuild()
  }

  function setRadius(v) {
    const next = Number(v)
    if (!Number.isFinite(next) || next <= 0) return
    radius.value = clamp(next, 1e-4, 20)
    rebuild()
  }

  function setCase(id) {
    if (!continuityById(id)) return
    caseId.value = id
    patched.value = false
    patchInput.value = ''
    // 端点类预设（√x）需要更小的视窗才看得清
    const c = continuityById(id)
    radius.value = c.domain ? 0.5 : 1
    rebuild()
  }

  /* ---------------------------------------------------------- 间断点扫描（教学用） */

  const scan = computed(() => {
    const c = caseDef.value
    const lo = c.x0 - radius.value
    const hi = c.x0 + radius.value
    return scanDiscontinuities(f.value, lo, hi, { samples: 400 })
  })

  /* ---------------------------------------------------------- 定理演示 */

  /* --- 介值定理 --- */
  const ivtPreset = ref('cubic')
  const ivtPresets = [
    {
      id: 'cubic',
      name: 'x³ − x − 1（在 [1,2]）',
      f: (x) => x * x * x - x - 1,
      a: 1,
      b: 2,
      c: 0,
      note: 'f(1) = −1 < 0、f(2) = 5 > 0，所以 [1,2] 内必有零点。'
    },
    {
      id: 'nonmono',
      name: 'x³ − 3x + 1（不单调，在 [0,2]）',
      f: (x) => x * x * x - 3 * x + 1,
      a: 0,
      b: 2,
      c: 0,
      note: '这段上函数先增后减，不单调 —— 介值定理**不要求**单调，零点仍然存在（而且有两个）。'
    },
    {
      id: 'sin',
      name: 'sin x（在 [0, 2π]）',
      f: Math.sin,
      a: 0,
      b: 2 * Math.PI,
      c: 0,
      note: 'sin 在 [0,2π] 上的两个端点都为 0；取 c = 0.5 也可看到两个交点。'
    },
    {
      id: 'noncont',
      name: '不连续的例子（sign(x) 在 [−1,1]）',
      f: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0),
      a: -1,
      b: 1,
      c: 0.5,
      note: '这个函数在 [−1,1] 上不连续，而 0.5 在值域内却**取不到** —— 说明连续性不能省。'
    }
  ]
  const ivtCur = computed(() => ivtPresets.find((p) => p.id === ivtPreset.value) ?? ivtPresets[0])
  const ivtC = ref(0)
  const ivtResult = computed(() => intermediateValueDemo(ivtCur.value.f, ivtCur.value.a, ivtCur.value.b, ivtC.value))
  const ivtGeometry = computed(() =>
    buildLimitGeometry({
      f: ivtCur.value.f,
      x0: (ivtCur.value.a + ivtCur.value.b) / 2,
      view: [ivtCur.value.a, ivtCur.value.b],
      eps: null,
      delta: null,
      L: ivtC.value,
      box: { width: box.width, height: box.height }
    })
  )

  function setIvtPreset(id) {
    const p = ivtPresets.find((x) => x.id === id)
    if (!p) return
    ivtPreset.value = id
    ivtC.value = p.c
  }

  /* --- 最值定理 --- */
  const evtPreset = ref('quad')
  const evtPresets = [
    { id: 'quad', name: 'x² 在 [−1, 2]', f: (x) => x * x, a: -1, b: 2, note: '最小值在内部（x = 0），最大值在端点（x = 2）。' },
    {
      id: 'disc',
      name: '不连续：1/x 在 [−1, 1]',
      f: (x) => (x === 0 ? NaN : 1 / x),
      a: -1,
      b: 1,
      note: '不连续、且无界 —— 没有最值。这说明定理里的「连续」与「闭区间」两个条件都不能省。'
    },
    {
      id: 'openIsWrong',
      name: 'x 在开区间 (0,1) 上（无最值）',
      f: (x) => x,
      a: 0,
      b: 1,
      open: true,
      note: '把区间改成开区间，即使是连续函数也可能取不到最值 —— 这里只能无限接近 0 与 1。'
    }
  ]
  const evtCur = computed(() => evtPresets.find((p) => p.id === evtPreset.value) ?? evtPresets[0])
  const evtResult = computed(() => extremeValueDemo(evtCur.value.f, evtCur.value.a, evtCur.value.b))
  const evtGeometry = computed(() =>
    buildLimitGeometry({
      f: evtCur.value.f,
      x0: (evtCur.value.a + evtCur.value.b) / 2,
      view: [evtCur.value.a, evtCur.value.b],
      eps: null,
      delta: null,
      L: null,
      box: { width: box.width, height: box.height }
    })
  )

  /* ---------------------------------------------------------- 持久化 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, caseId: caseId.value, view: view.value, radius: radius.value, patched: patched.value, patchInput: patchInput.value })
      )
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
    if (continuityById(saved.caseId)) caseId.value = saved.caseId
    if (META.views.some((v) => v.key === saved.view)) view.value = saved.view
    if (Number.isFinite(Number(saved.radius))) radius.value = clamp(Number(saved.radius), 1e-4, 20)
    if (typeof saved.patched === 'boolean') patched.value = saved.patched
    if (typeof saved.patchInput === 'string') patchInput.value = saved.patchInput
    rebuild()
    suppress = false
    return true
  }

  function resetAll() {
    suppress = true
    caseId.value = 'hole'
    view.value = 'continuity'
    radius.value = 1
    patched.value = false
    patchInput.value = ''
    ivtPreset.value = 'cubic'
    ivtC.value = 0
    evtPreset.value = 'quad'
    suppress = false
    rebuild()
  }

  rebuild()

  return {
    META,
    cases: continuityCases,
    caseId,
    caseDef,
    setCase,
    view,
    setView,
    f,
    state,
    originalState,
    disc,
    patched,
    patchInput,
    enablePatch,
    disablePatch,
    applySuggestedPatch,
    singlePointCheck,
    radius,
    setRadius,
    geometry,
    box,
    resize,
    rebuild,
    scan,
    ivtPresets,
    ivtPreset,
    setIvtPreset,
    ivtCur,
    ivtC,
    ivtResult,
    ivtGeometry,
    evtPresets,
    evtPreset,
    evtCur,
    evtResult,
    evtGeometry,
    setEvtPreset(id) {
      if (evtPresets.some((p) => p.id === id)) evtPreset.value = id
    },
    persist,
    restore,
    resetAll
  }
}
