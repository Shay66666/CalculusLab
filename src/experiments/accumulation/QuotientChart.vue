<script setup>
import { computed } from 'vue'

/**
 * 差商误差随 h 的变化（双对数）。
 *
 * 横轴 h 从大到小（左 → 右），纵轴是 |差商 − f(x)|。
 * 典型形状：先随 h 减小而下降（截断误差），到某个 h 之后又上升（浮点相消）。
 * 这条「先降后升」的曲线本身就是本实验要讲的内容，所以单独画出来。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  currentH: { type: Number, default: 1e-3 },
  fx: { type: Number, default: null },
  /**
   * f 在该点不连续时为 true。
   * 此时差商收敛到左右极限的平均值，而不是 f(x)，误差不会趋于 0 ——
   * 扫描曲线上的「最低点」只是浮点相消的噪声，不能标成「最优 h」。
   */
  discontinuous: { type: Boolean, default: false }
})

// 视窗按右侧面板的实际内容宽度（约 286px）定，避免 viewBox 被缩小后刻度字看不清
const W = 286
const H = 150
const PAD = { l: 34, r: 10, t: 14, b: 24 }

const data = computed(() =>
  props.rows.filter((r) => r && r.ok && Number.isFinite(r.h) && Number.isFinite(r.error) && r.h > 0)
)

const bounds = computed(() => {
  const list = data.value
  if (list.length === 0) return null
  const hs = list.map((r) => Math.log10(r.h))
  const es = list.map((r) => Math.log10(Math.max(r.error, 1e-17)))
  const x0 = Math.min(...hs)
  const x1 = Math.max(...hs)
  let y0 = Math.min(...es)
  let y1 = Math.max(...es)
  // 纵轴至少跨一个数量级，否则曲线会贴着边框
  if (y1 - y0 < 1) {
    const mid = (y0 + y1) / 2
    y0 = mid - 0.5
    y1 = mid + 0.5
  }
  const padY = (y1 - y0) * 0.12
  return { x0, x1, y0: y0 - padY, y1: y1 + padY }
})

const px = (h) => {
  const b = bounds.value
  if (!b) return 0
  const t = (Math.log10(h) - b.x0) / (b.x1 - b.x0 || 1)
  return PAD.l + t * (W - PAD.l - PAD.r)
}

const py = (e) => {
  const b = bounds.value
  if (!b) return 0
  const v = Math.log10(Math.max(e, 1e-17))
  const t = (v - b.y0) / (b.y1 - b.y0 || 1)
  return H - PAD.b - t * (H - PAD.t - PAD.b)
}

const path = computed(() => {
  const list = data.value
  if (list.length < 2) return ''
  return list.map((r, i) => `${i === 0 ? 'M' : 'L'}${px(r.h).toFixed(1)},${py(r.error).toFixed(1)}`).join(' ')
})

const dots = computed(() => data.value.map((r) => ({ cx: px(r.h), cy: py(r.error), h: r.h })))

/** 误差最小的那一档 —— 就是「最优 h」；不连续时这个最低点没有意义，不给 */
const best = computed(() => {
  const list = data.value
  if (list.length === 0) return null
  if (props.discontinuous) return null
  let bi = 0
  for (let i = 1; i < list.length; i++) if (list[i].error < list[bi].error) bi = i
  return list[bi]
})

const currentX = computed(() => {
  const b = bounds.value
  if (!b || !Number.isFinite(props.currentH) || props.currentH <= 0) return null
  const lh = Math.log10(props.currentH)
  if (lh < b.x0 - 1e-9 || lh > b.x1 + 1e-9) return null
  return px(props.currentH)
})

const xTicks = computed(() => {
  const b = bounds.value
  if (!b) return []
  const out = []
  for (let e = Math.ceil(b.x0); e <= Math.floor(b.x1); e++) {
    // 每个数量级都画网格线，但隔一个标一次字，否则 286px 宽放不下
    out.push({ x: px(Math.pow(10, e)), label: `1e${e}`, show: (e - Math.ceil(b.x0)) % 2 === 0 })
  }
  return out
})

const yTicks = computed(() => {
  const b = bounds.value
  if (!b) return []
  const out = []
  const span = Math.max(1, Math.floor(b.y1) - Math.ceil(b.y0))
  const step = span > 7 ? 2 : 1
  for (let e = Math.ceil(b.y0); e <= Math.floor(b.y1); e++) {
    out.push({ y: py(Math.pow(10, e)), label: `1e${e}`, show: (e - Math.ceil(b.y0)) % step === 0 })
  }
  return out
})
</script>

<template>
  <div class="qc">
    <div class="qc__head">
      <span class="qc__title">差商误差随 h 的变化</span>
      <span v-if="best" class="qc__best mono">
        误差最小：h ≈ {{ best.h.toExponential(0) }}，|差商 − f| = {{ best.error.toExponential(1) }}
      </span>
      <span v-else-if="discontinuous && data.length >= 2" class="qc__best qc__best--warn">
        误差不趋于 0：f 在这里不连续
      </span>
    </div>

    <svg v-if="data.length >= 2" :viewBox="`0 0 ${W} ${H}`" class="qc__svg" role="img"
         aria-label="差商误差随步长 h 的变化曲线">
      <!-- 网格 -->
      <g class="qc__grid">
        <line v-for="t in xTicks" :key="`gx${t.label}`" :x1="t.x" :y1="PAD.t" :x2="t.x" :y2="H - PAD.b" />
        <line v-for="t in yTicks" :key="`gy${t.label}`" :x1="PAD.l" :y1="t.y" :x2="W - PAD.r" :y2="t.y" />
      </g>

      <!-- 当前 h -->
      <line
        v-if="currentX !== null"
        class="qc__current"
        :x1="currentX"
        :y1="PAD.t"
        :x2="currentX"
        :y2="H - PAD.b"
      />

      <!-- 误差曲线 -->
      <path :d="path" class="qc__line" />

      <!-- 数据点 -->
      <circle v-for="(d, i) in dots" :key="`d${i}`" :cx="d.cx" :cy="d.cy" r="2.1" class="qc__dot" />

      <!-- 最优 h -->
      <circle
        v-if="best"
        :cx="px(best.h)"
        :cy="py(best.error)"
        r="3.4"
        class="qc__best-dot"
      />

      <!-- 坐标轴 -->
      <line :x1="PAD.l" :y1="H - PAD.b" :x2="W - PAD.r" :y2="H - PAD.b" class="qc__axis" />
      <line :x1="PAD.l" :y1="PAD.t" :x2="PAD.l" :y2="H - PAD.b" class="qc__axis" />

      <text
        v-for="t in xTicks"
        v-show="t.show"
        :key="`tx${t.label}`"
        :x="t.x"
        :y="H - PAD.b + 13"
        class="qc__tick"
        text-anchor="middle"
      >
        {{ t.label }}
      </text>
      <text
        v-for="t in yTicks"
        v-show="t.show"
        :key="`ty${t.label}`"
        :x="PAD.l - 5"
        :y="t.y + 3"
        class="qc__tick"
        text-anchor="end"
      >
        {{ t.label }}
      </text>
    </svg>

    <p v-else class="qc__empty">暂无数据（当前点的 F 无法计算）</p>

    <p class="qc__note">
      左 → 右表示 h 越来越小。误差先降（截断误差在减小）后升（两个几乎相等的 F 相减，浮点相消），
      竖线是当前 h。
    </p>
  </div>
</template>

<style scoped>
.qc {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.qc__head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.qc__title {
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-600);
}

.qc__best {
  font-size: 10px;
  color: var(--ink-400);
}

.qc__best--warn {
  color: #b45309;
  font-weight: 600;
}

.qc__svg {
  width: 100%;
  height: auto;
  display: block;
}

.qc__grid line {
  stroke: var(--line-soft, #e8edf5);
  stroke-width: 1;
}

.qc__axis {
  stroke: var(--line-strong, #c8d2e0);
  stroke-width: 1;
}

.qc__line {
  fill: none;
  stroke: var(--accent, #2f5fe0);
  stroke-width: 1.8;
  stroke-linejoin: round;
}

.qc__dot {
  fill: var(--accent, #2f5fe0);
  opacity: 0.75;
}

.qc__best-dot {
  fill: #d9480f;
  stroke: #ffffff;
  stroke-width: 1.2;
}

.qc__current {
  stroke: #c2255c;
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}

.qc__tick {
  font-family: var(--font-mono);
  font-size: 8px;
  fill: var(--ink-400, #8b9aac);
}

.qc__empty {
  padding: 18px 0;
  font-size: 11.5px;
  color: var(--ink-400);
  text-align: center;
}

.qc__note {
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-400);
}
</style>
