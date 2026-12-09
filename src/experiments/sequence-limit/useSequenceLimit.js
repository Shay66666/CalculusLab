/**
 * ============================================================
 * 数列极限 · 实验控制器
 * ------------------------------------------------------------
 * 约定：
 *  1. 一条数列只有一个 `seq(n)`，点列、读数、ε-N 判定全部由它求值。
 *  2. 严格 N（解析）与数值候选 N（扫描）分开存，绝不互相覆盖。
 *  3. 大 N 不生成百万个点：`sampleSequence` 在对数刻度上抽样，
 *     并如实返回「当前可见范围」。
 * ============================================================
 */

import { computed, reactive, ref, shallowRef } from 'vue'

import {
  buildENGeometry,
  compareRates,
  rateComparisonIds,
  sampleSequence,
  sequenceById,
  sequencePresets,
  verifyN
} from '../../core/sequenceLimit.js'

export const STORAGE_KEY = 'calculus-lab:sequence-limit:v1'

export const META = {
  title: '数列极限：ε-N 语言',
  subtitle: '对任意 ε > 0，存在 N，使得 n > N 时 |aₙ − L| < ε',
  /** 教学用的 ε 档位（对数刻度更自然） */
  epsOptions: [0.5, 0.2, 0.1, 0.05, 0.01, 0.001, 1e-4]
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
 * 纯函数：分析一条数列在给定 ε 下的全部结论（供测试与控制器共用）。
 */
export function analyzeSequence(seqId, eps = 0.1, opts = {}) {
  const seq = sequenceById(seqId)
  if (!seq) return null
  const strict = seq.strictN(eps)
  const candidate = seq.hasLimit ? seq.candidateN(eps, opts.nMax ?? 100000) : null
  const chosenN = opts.N ?? (strict.ok ? strict.N : candidate)
  const check = Number.isFinite(chosenN) ? verifyN(seq.seq, seq.limit, eps, chosenN, { count: opts.checkCount ?? 120 }) : null
  return {
    id: seq.id,
    name: seq.name,
    kind: seq.kind,
    hasLimit: seq.hasLimit,
    limit: seq.limit,
    eps,
    strict,
    candidate,
    chosenN,
    check,
    /** 解析与数值的关系：一致 / 数值更小（说明解析式偏保守）/ 数值更大（说明解析式有问题） */
    agreement:
      strict.ok && Number.isFinite(candidate)
        ? candidate === strict.N
          ? 'equal'
          : candidate < strict.N
            ? 'numeric-smaller'
            : 'numeric-larger'
        : null
  }
}

export function useSequenceLimit() {
  /* ---------------------------------------------------------- 选择 */

  const seqId = ref(sequencePresets[0].id)
  const current = computed(() => sequenceById(seqId.value) ?? sequencePresets[0])

  const eps = ref(0.1)

  /* ---------------------------------------------------------- 视窗与 N */

  const nMax = ref(60)
  const N = ref(10)
  const autoN = ref(true)

  const strict = computed(() => current.value.strictN(eps.value))
  const candidate = computed(() =>
    current.value.hasLimit ? current.value.candidateN(eps.value, 200000) : null
  )

  /** 自动模式下 N 跟随严格值（没有严格值时用数值候选） */
  const effectiveN = computed(() => {
    if (!autoN.value) return N.value
    if (strict.value.ok) return strict.value.N
    if (Number.isFinite(candidate.value)) return candidate.value
    return null
  })

  const check = computed(() => {
    const n0 = effectiveN.value
    if (!Number.isFinite(n0)) return null
    return verifyN(current.value.seq, current.value.limit, eps.value, n0, { count: 160 })
  })

  /* ---------------------------------------------------------- 点列 */

  const series = computed(() => sampleSequence(current.value.seq, nMax.value, { denseUpTo: Math.min(nMax.value, 60) }))

  /* ---------------------------------------------------------- 几何 */

  const geometry = shallowRef(null)
  const box = reactive({ width: 640, height: 320 })

  function rebuild() {
    const s = series.value
    geometry.value = buildENGeometry({
      ns: s.ns,
      as: s.as,
      nMax: nMax.value,
      eps: eps.value,
      L: current.value.limit,
      box: { width: box.width, height: box.height }
    })
  }

  function resize(w, h) {
    if (w > 40) box.width = Math.round(w)
    if (h > 40) box.height = Math.round(h)
    rebuild()
  }

  function setEps(v) {
    const next = Number(v)
    if (!Number.isFinite(next) || next <= 0) return
    eps.value = next
    rebuild()
  }

  function setSeq(id) {
    const s = sequenceById(id)
    if (!s) return
    seqId.value = id
    // 发散数列没有 N 可言
    autoN.value = true
    if (!Number.isFinite(strict.value.N) && !Number.isFinite(candidate.value)) {
      N.value = 10
    }
    rebuild()
  }

  function setNMax(v) {
    const next = Math.floor(Number(v))
    if (!Number.isFinite(next)) return
    nMax.value = clamp(next, 10, 5000)
    // N 不能超过视窗
    if (N.value > nMax.value) N.value = nMax.value
    rebuild()
  }

  function setN(v) {
    const next = Math.floor(Number(v))
    if (!Number.isFinite(next)) return
    autoN.value = false
    N.value = clamp(next, 1, nMax.value)
  }

  function useStrictN() {
    autoN.value = true
    if (Number.isFinite(strict.value.N)) N.value = clamp(strict.value.N, 1, nMax.value)
    else if (Number.isFinite(candidate.value)) N.value = clamp(candidate.value, 1, nMax.value)
  }

  /* ---------------------------------------------------------- 收敛速度对比 */

  const compareOpen = ref(false)
  const rateRows = computed(() =>
    compareRates(
      rateComparisonIds.map((id) => sequenceById(id)).filter(Boolean),
      eps.value
    )
  )

  /* ---------------------------------------------------------- 动画（逐项出现） */

  const reveal = ref(0) // 已显示的项数（0 = 全部显示）
  const revealing = ref(false)

  function startReveal() {
    revealing.value = true
    reveal.value = 0
    const total = series.value.ns.length
    const tick = () => {
      if (!revealing.value) return
      reveal.value += 1
      if (reveal.value >= total) {
        revealing.value = false
        reveal.value = 0
        return
      }
      setTimeout(tick, 45)
    }
    tick()
  }

  function stopReveal() {
    revealing.value = false
    reveal.value = 0
  }

  /** 实际用于绘制的点数（动画期间截断） */
  const visiblePoints = computed(() => {
    const g = geometry.value
    if (!g) return []
    if (revealing.value && reveal.value > 0) return g.points.slice(0, reveal.value)
    return g.points
  })

  /* ---------------------------------------------------------- 持久化 */

  let suppressSave = false

  function persist() {
    if (suppressSave || !canStore()) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, seqId: seqId.value, eps: eps.value, nMax: nMax.value, autoN: autoN.value, N: N.value })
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
    suppressSave = true
    if (sequenceById(saved.seqId)) seqId.value = saved.seqId
    if (Number.isFinite(Number(saved.eps)) && Number(saved.eps) > 0) eps.value = Number(saved.eps)
    if (Number.isFinite(Number(saved.nMax))) nMax.value = clamp(Math.floor(Number(saved.nMax)), 10, 5000)
    if (typeof saved.autoN === 'boolean') autoN.value = saved.autoN
    if (Number.isFinite(Number(saved.N))) N.value = clamp(Math.floor(Number(saved.N)), 1, nMax.value)
    rebuild()
    suppressSave = false
    return true
  }

  function reset() {
    suppressSave = true
    seqId.value = sequencePresets[0].id
    eps.value = 0.1
    nMax.value = 60
    N.value = 10
    autoN.value = true
    suppressSave = false
    rebuild()
  }

  rebuild()

  return {
    META,
    seqId,
    current,
    eps,
    nMax,
    N,
    autoN,
    strict,
    candidate,
    effectiveN,
    check,
    series,
    geometry,
    box,
    visiblePoints,
    reveal,
    revealing,
    startReveal,
    stopReveal,
    rebuild,
    resize,
    setEps,
    setSeq,
    setNMax,
    setN,
    useStrictN,
    compareOpen,
    rateRows,
    persist,
    restore,
    reset
  }
}
