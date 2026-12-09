/**
 * ============================================================
 * 无穷小的阶与等价替换 · 实验控制器
 * ------------------------------------------------------------
 * 约定：
 *  1. 比较方向统一为 f/g（见 core/infinitesimal.js 的头部说明）。
 *  2. 阶的判定（解析结论 vs 数值观察）分开存。
 *  3. 逼近距离 h 用**对数刻度**调（1e-1 … 1e-10），这才是看阶的正确尺度。
 * ============================================================
 */

import { computed, reactive, ref, shallowRef } from 'vue'

import {
  ALPHA_PAIR_ID,
  buildInfinitesimalGeometry,
  classifyOrder,
  evalPair,
  infinitesimalPairs,
  pairById,
  productReplaceCheck,
  subtractionCounterExample
} from '../../core/infinitesimal.js'

export const STORAGE_KEY = 'calculus-lab:infinitesimal:v1'

export const META = {
  title: '无穷小的阶与等价替换',
  subtitle: 'f/g 趋于 0、非零常数还是 ∞ —— 这就是「阶」的全部内容',
  /** 对数刻度的逼近距离档位（10 的幂） */
  hExpRange: [-10, -1]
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
export function analyzePair(id, opts = {}) {
  const pair = pairById(id)
  if (!pair) return null
  const order = classifyOrder(pair, {
    x0: pair.x0,
    side: opts.side ?? pair.side,
    hStart: opts.hStart ?? 0.5
  })
  return {
    id: pair.id,
    name: pair.name,
    expected: pair.expected,
    /** 手推结论与数值判定是否一致（教学用；不一致不是「数值错了」，而是需要解释） */
    agree: order.status === pair.expected,
    order
  }
}

export function useInfinitesimal() {
  /* ---------------------------------------------------------- 选择 */

  const pairId = ref('sin-vs-x')
  const pair = computed(() => pairById(pairId.value) ?? infinitesimalPairs[0])

  const side = ref('both')

  /** 逼近距离：用 10 的幂表示，h = 10^hExp */
  const hExp = ref(-2)
  const h = computed(() => Math.pow(10, hExp.value))

  /* ---------------------------------------------------------- 阶的判定 */

  const order = computed(() =>
    classifyOrder(pair.value, {
      x0: pair.value.x0,
      side: side.value === 'both' ? pair.value.side === 'right' ? 'right' : 'right' : side.value,
      hStart: Math.max(0.5, Math.pow(10, META.hExpRange[1]))
    })
  )

  /* ---------------------------------------------------------- 当前点读数 */

  const current = computed(() => {
    const p = pair.value
    const s = side.value === 'both' ? 'right' : side.value
    const e = evalPair(p, p.x0, h.value, s)
    return {
      ...e,
      /** 偏离 x₀ 的量（带符号） */
      offset: s === 'left' ? -h.value : h.value,
      /** 原始写法与稳定写法的差异（体现了抵消误差） */
      cancellation:
        e.rawRatio !== null && e.ratio !== null ? Math.abs(e.rawRatio - e.ratio) : null
    }
  })

  /* ---------------------------------------------------------- 双对数图 */

  /** 是否用双对数坐标（看幂律） */
  const logMode = ref(false)

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 420 })
  const geometry = shallowRef(null)

  const view = computed(() => {
    const p = pair.value
    const r = Math.max(0.5, Math.pow(10, -1))
    if (side.value === 'left') return [p.x0 - r, p.x0 + r * 0.02]
    if (side.value === 'right') return [p.x0 - r * 0.02, p.x0 + r]
    return [p.x0 - r, p.x0 + r]
  })

  function rebuild() {
    geometry.value = buildInfinitesimalGeometry({
      pair: pair.value,
      view: view.value,
      h: h.value,
      side: side.value === 'both' ? 'right' : side.value,
      box: { width: box.width, height: box.height }
    })
  }

  function resize(w, hh) {
    if (w > 60) box.width = Math.round(w)
    if (hh > 60) box.height = Math.round(hh)
    rebuild()
  }

  function setPair(id) {
    if (!pairById(id)) return
    pairId.value = id
    const p = pairById(id)
    if (p.side === 'right') side.value = 'right'
    else if (side.value === 'both') side.value = 'right'
    rebuild()
  }

  function setH(v) {
    const next = Number(v)
    if (!Number.isFinite(next)) return
    hExp.value = clamp(next, META.hExpRange[0], META.hExpRange[1])
  }

  function setSide(s) {
    if (!['left', 'right', 'both'].includes(s)) return
    side.value = s
    rebuild()
  }

  /* ---------------------------------------------------------- 逐步逼近 */

  const playing = ref(false)
  let timer = null

  function play() {
    if (playing.value) return
    playing.value = true
    hExp.value = -1
    const step = () => {
      if (!playing.value) return
      hExp.value = Math.max(META.hExpRange[0], hExp.value - 0.5)
      if (hExp.value <= META.hExpRange[0]) {
        pause()
        return
      }
      timer = setTimeout(step, 260)
    }
    step()
  }

  function pause() {
    playing.value = false
    if (timer) clearTimeout(timer)
    timer = null
  }

  function step() {
    pause()
    hExp.value = Math.max(META.hExpRange[0], hExp.value - 0.5)
  }

  function reset() {
    pause()
    hExp.value = -2
  }

  /* ---------------------------------------------------------- 等价替换专项 */

  /** 乘除结构：sin x · tan x 除以 x² */
  const productRows = computed(() =>
    productReplaceCheck({
      original: (x) => (Math.sin(x) * Math.tan(x)) / (x * x),
      replaced: () => 1,
      hStart: 0.5
    })
  )

  /** 加减结构反例：sin x − x */
  const subtractRows = computed(() => subtractionCounterExample())

  /* ---------------------------------------------------------- 持久化 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, pairId: pairId.value, hExp: hExp.value, side: side.value, logMode: logMode.value })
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
    if (pairById(saved.pairId)) pairId.value = saved.pairId
    if (Number.isFinite(Number(saved.hExp))) hExp.value = clamp(Number(saved.hExp), META.hExpRange[0], META.hExpRange[1])
    if (['left', 'right', 'both'].includes(saved.side)) side.value = saved.side
    if (typeof saved.logMode === 'boolean') logMode.value = saved.logMode
    rebuild()
    suppress = false
    return true
  }

  function resetAll() {
    suppress = true
    pairId.value = 'sin-vs-x'
    hExp.value = -2
    side.value = 'both'
    logMode.value = false
    suppress = false
    rebuild()
  }

  rebuild()

  return {
    META,
    pairs: infinitesimalPairs,
    pairId,
    pair,
    setPair,
    side,
    setSide,
    hExp,
    h,
    setH,
    order,
    current,
    logMode,
    geometry,
    box,
    resize,
    rebuild,
    playing,
    play,
    pause,
    step,
    reset,
    productRows,
    subtractRows,
    alphaPairId: ALPHA_PAIR_ID,
    persist,
    restore,
    resetAll
  }
}
