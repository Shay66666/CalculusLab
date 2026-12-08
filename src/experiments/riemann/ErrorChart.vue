<script setup>
/**
 * 误差收敛图（纯 SVG，不引第三方图表库）
 *
 * 两个容易踩的坑，这里都显式处理了：
 *  1. 误差可能恰好为 0（浮点已经算不出差别）。对数坐标画不出 0，
 *     所以统一夹到 floor 并在图例里注明「已到机器精度」，绝不假装是 1e-13 的真实误差。
 *  2. 误差**不是**单调下降的。粗分割时高阶项会让曲线抖动，
 *     图上不做任何「必然单调」的暗示。
 */
import { computed } from 'vue'

import { METHODS } from '@/core/integration'

const props = defineProps({
  series: { type: Object, default: null },
  currentN: { type: Number, default: 1 },
  logY: { type: Boolean, default: true },
  activeMethod: { type: String, default: 'left' },
  height: { type: Number, default: 150 }
})

const W = 320
const PAD = { left: 40, right: 10, top: 10, bottom: 24 }

const METHOD_COLORS = {
  left: '#d64545',
  right: '#e8590c',
  midpoint: '#0b8a6a',
  trapezoid: '#7048e8'
}

const innerW = computed(() => W - PAD.left - PAD.right)
const innerH = computed(() => props.height - PAD.top - PAD.bottom)

/** 只保留当前区间里有意义的 n */
const domain = computed(() => {
  const s = props.series
  if (!s || !s.ns?.length) return null
  const ns = s.ns
  return { x0: Math.log10(ns[0]), x1: Math.log10(ns[ns.length - 1]), nMin: ns[0], nMax: ns[ns.length - 1] }
})

const bounds = computed(() => {
  const s = props.series
  const d = domain.value
  if (!s || !d) return null

  let max = 0
  for (const id of Object.keys(s.methods)) {
    for (const v of s.methods[id]) {
      if (v === null || !Number.isFinite(v)) continue
      if (v > max) max = v
    }
  }
  const floor = s.floor ?? 1e-13
  if (max <= 0) return { lo: floor, hi: 1, floor }

  if (props.logY) {
    const lo = floor
    const hi = Math.max(max, lo * 10)
    return { lo, hi, floor }
  }
  return { lo: 0, hi: max * 1.08, floor }
})

function xOf(n) {
  const d = domain.value
  if (!d) return PAD.left
  if (d.x1 === d.x0) return PAD.left + innerW.value / 2
  return PAD.left + ((Math.log10(n) - d.x0) / (d.x1 - d.x0)) * innerW.value
}

function yOf(v) {
  const b = bounds.value
  if (!b) return PAD.top + innerH.value
  if (props.logY) {
    const lo = Math.log10(b.lo)
    const hi = Math.log10(b.hi)
    const t = (Math.log10(Math.max(v, b.lo)) - lo) / Math.max(1e-9, hi - lo)
    return PAD.top + (1 - t) * innerH.value
  }
  const t = (v - b.lo) / Math.max(1e-12, b.hi - b.lo)
  return PAD.top + (1 - t) * innerH.value
}

const paths = computed(() => {
  const s = props.series
  if (!s) return []
  return METHODS.map((m) => {
    const values = s.methods[m.id] ?? []
    const pts = []
    const zeros = []
    for (let i = 0; i < values.length; i++) {
      const v = values[i]
      if (v === null || !Number.isFinite(v)) continue
      const x = xOf(s.ns[i])
      if (v === 0) {
        // 0 在对数轴上无法表示：夹到 floor 并用空心点标出来
        zeros.push({ x, y: yOf(bounds.value.floor), n: s.ns[i] })
        pts.push({ x, y: yOf(bounds.value.floor) })
      } else {
        pts.push({ x, y: yOf(v) })
      }
    }
    const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    return { id: m.id, label: m.label, color: METHOD_COLORS[m.id], d, zeros, active: m.id === props.activeMethod }
  })
})

const ticksY = computed(() => {
  const b = bounds.value
  if (!b) return []
  if (!props.logY) {
    return [0, 0.5, 1].map((t) => {
      const v = b.lo + (b.hi - b.lo) * t
      return { y: yOf(v), label: fmtTick(v) }
    })
  }
  const lo = Math.ceil(Math.log10(b.lo))
  const hi = Math.floor(Math.log10(b.hi))
  const decades = hi - lo
  // 十进位太多时刻度会挤成一团，隔一个取一个
  const step = decades > 7 ? Math.ceil(decades / 5) : decades > 4 ? 2 : 1
  const out = []
  for (let e = lo; e <= hi; e += step) {
    out.push({ y: yOf(Math.pow(10, e)), label: `1e${e}` })
  }
  return out
})

const ticksX = computed(() => {
  const s = props.series
  if (!s) return []
  const marks = [1, 10, 100, 500].filter((v) => v >= s.ns[0] && v <= s.ns[s.ns.length - 1])
  return marks.map((v) => ({ x: xOf(v), label: String(v) }))
})

const cursor = computed(() => (domain.value ? xOf(props.currentN) : null))

function fmtTick(v) {
  if (v === 0) return '0'
  if (v >= 1) return v.toFixed(1)
  return v.toExponential(0).replace('e-', 'e-')
}

const hasZero = computed(() =>
  paths.value.some((p) => p.zeros.length > 0)
)

/** 所有方法在每个 n 上误差都是 0 —— 画出来是一条压在底部的线，没有信息量 */
const allZero = computed(() => {
  const s = props.series
  if (!s) return false
  for (const id of Object.keys(s.methods)) {
    for (const v of s.methods[id]) {
      if (v !== null && Number.isFinite(v) && v > 0) return false
    }
  }
  return true
})
</script>

<template>
  <div class="chart">
    <p v-if="series && allZero" class="chart__empty">
      四种方法在所有分割数下的误差都是 0 —— 这个函数恰好对每种取点方式都精确（例如常数函数，
      或区间对称且正负完全抵消的奇函数）。此时误差曲线没有可比较的信息。
    </p>
    <svg v-else-if="series && bounds" :viewBox="`0 0 ${W} ${height}`" class="chart__svg" role="img"
      aria-label="误差随分割数变化的曲线">
      <!-- 网格 -->
      <g class="chart__grid">
        <line
          v-for="(t, i) in ticksY"
          :key="`gy${i}`"
          :x1="PAD.left"
          :x2="W - PAD.right"
          :y1="t.y"
          :y2="t.y"
        />
        <line
          v-for="(t, i) in ticksX"
          :key="`gx${i}`"
          :x1="t.x"
          :x2="t.x"
          :y1="PAD.top"
          :y2="height - PAD.bottom"
        />
      </g>

      <!-- 坐标轴 -->
      <line
        class="chart__axis"
        :x1="PAD.left"
        :x2="PAD.left"
        :y1="PAD.top"
        :y2="height - PAD.bottom"
      />
      <line
        class="chart__axis"
        :x1="PAD.left"
        :x2="W - PAD.right"
        :y1="height - PAD.bottom"
        :y2="height - PAD.bottom"
      />

      <!-- 刻度 -->
      <text
        v-for="(t, i) in ticksY"
        :key="`ty${i}`"
        class="chart__tick"
        :x="PAD.left - 4"
        :y="t.y + 3"
        text-anchor="end"
      >
        {{ t.label }}
      </text>
      <text
        v-for="(t, i) in ticksX"
        :key="`tx${i}`"
        class="chart__tick"
        :x="t.x"
        :y="height - PAD.bottom + 11"
        text-anchor="middle"
      >
        {{ t.label }}
      </text>

      <!-- 当前 n 的位置 -->
      <line
        v-if="cursor !== null"
        class="chart__cursor"
        :x1="cursor"
        :x2="cursor"
        :y1="PAD.top"
        :y2="height - PAD.bottom"
      />

      <!-- 误差曲线 -->
      <path
        v-for="p in paths"
        :key="p.id"
        :d="p.d"
        fill="none"
        :stroke="p.color"
        :stroke-width="p.active ? 2.1 : 1.2"
        :stroke-opacity="p.active ? 1 : 0.42"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      <!-- 恰好为 0 的点：空心圈，表示「已到机器精度」 -->
      <template v-for="p in paths" :key="`z${p.id}`">
        <circle
          v-for="(z, i) in p.zeros"
          :key="i"
          :cx="z.x"
          :cy="z.y"
          r="2.6"
          fill="#ffffff"
          :stroke="p.color"
          stroke-width="1.4"
        />
      </template>
    </svg>

    <p v-else class="chart__empty">暂无可比较的参考值（当前区间无法给出数值参考值）。</p>

    <ul v-if="series && bounds && !allZero" class="legend">
      <li v-for="p in paths" :key="p.id" class="legend__item" :class="{ 'is-active': p.active }">
        <i :style="{ background: p.color }" />
        {{ p.label }}
      </li>
    </ul>

    <p v-if="hasZero" class="chart__note">
      空心圈表示误差已降到 0（参考值本身的精度只有 1e-12 量级，再小已经分辨不出）。
    </p>
    <p class="chart__note chart__note--dim">
      曲线不是单调的：粗分割时高阶项会让误差上下抖动，只有趋势是下降的。
    </p>
  </div>
</template>

<style scoped>
.chart {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chart__svg {
  width: 100%;
  height: auto;
  display: block;
}

.chart__grid line {
  stroke: var(--line-soft);
  stroke-width: 0.7;
}

.chart__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}

.chart__tick {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-400);
}

.chart__cursor {
  stroke: var(--accent);
  stroke-width: 1;
  stroke-dasharray: 3 3;
  opacity: 0.75;
}

.chart__empty {
  margin: 0;
  padding: 14px 10px;
  font-size: 11.5px;
  color: var(--ink-400);
  text-align: center;
  border: 1px dashed var(--line);
  border-radius: var(--r-sm);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.legend__item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: var(--ink-400);
}

.legend__item.is-active {
  color: var(--ink-700);
  font-weight: 600;
}

.legend__item i {
  width: 9px;
  height: 2.5px;
  border-radius: 2px;
}

.chart__note {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--ink-400);
}

.chart__note--dim {
  opacity: 0.8;
}
</style>
