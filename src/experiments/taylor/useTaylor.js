/**
 * 泰勒多项式 · 控制器
 *
 * 与其它实验一样，控制器只做「把用户操作翻译成内核调用」。
 * 数学部分全部在 core/taylor.js。
 */
import { computed, reactive, ref } from 'vue'

import {
  compileFn,
  errorAt,
  errorProfile,
  evalPolyAt,
  factorial,
  fmt,
  lagrangeEstimate,
  symbolicTaylor,
  truncate
} from '../../core/taylor.js'
import {
  makeScale,
  padRange,
  robustRange,
  sampleCurves,
  ticksOf,
  toPolylines
} from '../../graphics/calculusGeometry.js'

import { presetById, presets } from './presets.js'

export const STORAGE_KEY = 'calculus-lab:taylor:v1'
export const MAX_ORDER = 12

export const META = {
  title: '高阶逼近与泰勒多项式',
  subtitle: '从一个点出发，用多项式把曲线贴出来'
}

function canStore() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null
  } catch {
    return false
  }
}

export function useTaylor() {
  const presetId = ref('sin')
  const preset = computed(() => presetById(presetId.value))
  const order = ref(1)
  const x0Model = ref(0)
  const probeX = ref(1)

  /* ---------------------------------------------------------- 表达式模式 */

  /**
   * 精简模式下只支持「预设 + 调阶数 + 拖动考察点」。
   * 保留一个极简的手输入口：用 math.js 符号求导，失败就如实报错，不猜。
   */
  const customRaw = ref('')
  const custom = computed(() => {
    const raw = customRaw.value.trim()
    if (!raw) return null
    const c = compileFn(raw)
    if (c.f === null) return { ok: false, message: c.error }
    const t = symbolicTaylor(raw, MAX_ORDER, { x0: x0Model.value })
    if (t.reason === 'parse') return { ok: false, message: t.message }
    return {
      ok: t.ok,
      message: t.message,
      coefs: t.coefs,
      f: c.f,
      raw
    }
  })

  /** 当前生效的「函数 + 系数 + 余项来源」 */
  const model = computed(() => {
    if (custom.value) {
      const c = custom.value
      return {
        kind: 'custom',
        f: c.f,
        coefsOf: (n) => c.coefs.slice(0, n + 1).map((v) => (Number.isFinite(v) ? v : 0)),
        nextDeriv: null,
        partial: c.ok ? null : c.message
      }
    }
    const p = preset.value
    return {
      kind: 'preset',
      f: p.f,
      coefsOf: (n) => p.coefs(n),
      nextDeriv: p.nextDeriv,
      partial: null
    }
  })

  const coefs = computed(() => model.value.coefsOf(order.value))
  const poly = (x) => evalPolyAt(coefs.value, x, x0Model.value)

  /* ---------------------------------------------------------- 数值 */

  const probe = computed(() => {
    const e = errorAt(model.value.f, coefs.value, probeX.value, x0Model.value)
    return e
  })

  /** 余项估计：只在预设（有解析的 n+1 阶导数）时给出 */
  const remainder = computed(() => {
    const nd = model.value.nextDeriv
    if (typeof nd !== 'function') return null
    const fn = nd(order.value)
    if (typeof fn !== 'function') return null
    return lagrangeEstimate(fn, probeX.value, x0Model.value, order.value, { count: 401 })
  })

  /** 误差随阶数的表：用于「加阶到底有没有用」 */
  const orderTable = computed(() => {
    const out = []
    const f = model.value.f
    for (let n = 0; n <= MAX_ORDER; n += 1) {
      const c = model.value.coefsOf(n)
      const e = errorAt(f, c, probeX.value, x0Model.value)
      out.push({ n, err: e.err, t: e.t })
    }
    return out
  })

  /** 误差是否随阶数单调下降 —— 收敛半径的直接体现 */
  const convergence = computed(() => {
    const rows = orderTable.value.filter((r) => Number.isFinite(r.err))
    if (rows.length < 3) return { verdict: 'unknown', note: '样本不足' }
    const tail = rows.slice(-4)
    const rising = tail.every((r, i) => i === 0 || r.err >= tail[i - 1].err * 0.999)
    const falling = tail.every((r, i) => i === 0 || r.err <= tail[i - 1].err * 1.0001)
    if (rising && tail[tail.length - 1].err > tail[0].err * 1.5) {
      return { verdict: 'diverge', note: '误差随阶数增大而增大：该点不在收敛区间内，加阶会更差。' }
    }
    if (falling) return { verdict: 'converge', note: '误差随阶数单调下降：该点在收敛区间内。' }
    return { verdict: 'mixed', note: '误差不再单调（已到浮点精度或接近收敛边界）。' }
  })

  /* ---------------------------------------------------------- 几何 */

  const box = reactive({ width: 640, height: 380 })
  const frame = computed(() => buildFrame(box.width, box.height))

  function buildFrame(width, height) {
    const W = Math.max(280, width)
    const H = Math.max(200, height)
    const padL = 46
    const padR = 14
    const padT = 16
    const padB = 34
    const vp = preset.value.view
    const xmin = vp.xmin
    const xmax = vp.xmax

    // 同时采样 f、Tₙ、误差 —— 纵轴要把三条都装下
    const { xs, series } = sampleCurves(
      [
        { fn: model.value.f },
        { fn: (x) => evalPolyAt(coefs.value, x, x0Model.value) }
      ],
      { xmin, xmax, count: 481 }
    )
    const all = [...series[0], ...series[1]]
    const rr = robustRange(all, 0.01, 0.99) ?? { min: vp.ymin, max: vp.ymax }
    let lo = Math.min(vp.ymin, rr.min)
    let hi = Math.max(vp.ymax, rr.max)
    // 误差曲线（正值）也要在视窗内 —— 否则 D 视图是一条平线
    const prof = errorProfile(model.value.f, coefs.value, {
      xmin,
      xmax,
      x0: x0Model.value,
      count: 281
    })
    const emax = prof.maxErr
    if (Number.isFinite(emax) && emax > 0) hi = Math.max(hi, emax)
    const padded = padRange(lo, hi, 0.08)

    const sx = makeScale(xmin, xmax, padL, W - padR)
    const sy = makeScale(padded.min, padded.max, H - padB, padT)
    // 误差视图单独一个纵轴（0 → maxErr）
    const ey = makeScale(0, Number.isFinite(emax) && emax > 0 ? emax * 1.15 : 1, H - padB, padT)

    return {
      width: W,
      height: H,
      left: padL,
      right: padR,
      top: padT,
      bottom: padB,
      x: { min: xmin, max: xmax, a: sx },
      y: { min: padded.min, max: padded.max, a: sy },
      ey: { min: 0, max: ey ? ey.span : 1, a: ey },
      fLine: toPolylines(xs, series[0], sx, sy, padded.min, padded.max)[0] ?? '',
      tLine: toPolylines(xs, series[1], sx, sy, padded.min, padded.max)[0] ?? '',
      errLine: toPolylines(prof.xs, prof.errs, sx, ey, 0, ey.span)[0] ?? '',
      /** 误差剖面第一个「完全贴合」（误差 < 1e-12 相对量级）的位置，用于标出展开点附近的贴紧区 */
      errTop: prof.maxErr,
      axesList: {
        x: ticksOf(xmin, xmax, 8).map((v) => ({ v, px: sx.to(v) })),
        y: ticksOf(padded.min, padded.max, 5).map((v) => ({ v, py: sy.to(v) })),
        ey: ticksOf(0, ey.span, 4).map((v) => ({ v, py: ey.to(v) }))
      },
      padding: padded
    }
  }

  function resize(w, h) {
    if (w > 160) box.width = Math.round(w)
    if (h > 140) box.height = Math.round(h)
  }

  /* ---------------------------------------------------------- 操作 */

  function setPreset(id) {
    const p = presetById(id)
    if (!p) return
    presetId.value = p.id
    customRaw.value = ''
    order.value = Math.min(MAX_ORDER, Math.max(1, order.value))
    const m = probeX.value
    probeX.value = Math.min(p.view.xmax, Math.max(p.view.xmin, m))
  }
  function setOrder(n) {
    const k = Math.round(Number(n))
    if (!Number.isFinite(k)) return
    order.value = Math.min(MAX_ORDER, Math.max(0, k))
  }
  function setProbe(x) {
    const n = Number(x)
    if (!Number.isFinite(n)) return
    probeX.value = Math.min(preset.value.view.xmax, Math.max(preset.value.view.xmin, n))
  }

  const coefRows = computed(() =>
    coefs.value.map((c, k) => ({
      k,
      c,
      fact: factorial(k),
      tex: Number.isFinite(c) ? fmt(c, 6) : '—'
    }))
  )

  /* ---------------------------------------------------------- 存档 */

  let suppress = false
  function persist() {
    if (suppress || !canStore()) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, presetId: presetId.value, order: order.value, probeX: probeX.value })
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
    if (presets.some((p) => p.id === saved.presetId)) presetId.value = saved.presetId
    if (Number.isFinite(Number(saved.order))) order.value = Math.min(MAX_ORDER, Math.max(0, Number(saved.order)))
    if (Number.isFinite(Number(saved.probeX))) probeX.value = Number(saved.probeX)
    suppress = false
    return true
  }

  function resetAll() {
    suppress = true
    presetId.value = 'sin'
    customRaw.value = ''
    order.value = 1
    probeX.value = 1
    suppress = false
  }

  return {
    META,
    MAX_ORDER,
    presets,
    presetId,
    preset,
    setPreset,
    order,
    setOrder,
    probeX,
    setProbe,
    customRaw,
    custom,
    model,
    coefs,
    coefRows,
    poly,
    probe,
    remainder,
    orderTable,
    convergence,
    box,
    frame,
    resize,
    persist,
    restore,
    resetAll
  }
}
