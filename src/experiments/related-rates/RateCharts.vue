<script setup>
/**
 * 三张联动的图：
 *  ① 主量–时间（h(t) / y(t) / C(t)）
 *  ② 变化率–时间（dh/dt、dy/dt、dC/dt）
 *  ③ 变化率–主量（消去 t 的相图，最能看清「谁随谁变」）
 *
 * 三张图共享同一个时间游标，但只有 ①② 是时间轴。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { buildCurveGeometry } from '@/graphics/relatedRatesPainter'

const props = defineProps({
  series: { type: Object, default: null },
  phasePoints: { type: Array, default: () => [] },
  t: { type: Number, required: true },
  state: { type: Object, default: null },
  caseDef: { type: Object, required: true }
})

const emit = defineEmits(['update:t'])

const host = ref(null)
const size = ref({ width: 640, height: 460 })
let observer = null

function measure() {
  const el = host.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width < 40 || rect.height < 40) return
  size.value = { width: Math.round(rect.width), height: Math.round(rect.height) }
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && host.value) {
    observer = new ResizeObserver(measure)
    observer.observe(host.value)
  } else {
    window.addEventListener('resize', measure)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  window.removeEventListener('resize', measure)
})

/** 每张图的高度：三等分（留出图例空间） */
const chartBox = computed(() => ({
  width: size.value.width,
  height: Math.max(80, (size.value.height - 22) / 3)
}))

const tMaxSeries = computed(() => {
  const ts = props.series?.ts
  if (!ts?.length) return 1
  return ts[ts.length - 1]
})

const primaryPoints = computed(() => {
  const s = props.series
  if (!s) return []
  return s.ts.map((x, i) => ({ x, y: s.primary[i] }))
})

const ratePoints = computed(() => {
  const s = props.series
  if (!s) return []
  return s.ts.map((x, i) => ({ x, y: s.rate[i] }))
})

const primaryLabel = computed(() => props.caseDef.symbolLabel?.split(' ')[0] ?? '量')
const rateLabel = computed(() => props.caseDef.primaryRateLabel ?? '变化率')
const vUnit = computed(() => {
  const u = props.caseDef.units ?? {}
  return props.caseDef.symbol === 'C' ? `${u.volume || 'L'}` : `${u.length || 'm'}`
})

const chartPrimary = computed(() =>
  buildCurveGeometry({
    points: primaryPoints.value,
    xMin: 0,
    xMax: tMaxSeries.value,
    box: chartBox.value,
    cursorX: props.t,
    xLabel: 't / s',
    yLabel: `${primaryLabel.value} / ${vUnit.value}`
  })
)

const chartRate = computed(() =>
  buildCurveGeometry({
    points: ratePoints.value,
    xMin: 0,
    xMax: tMaxSeries.value,
    box: chartBox.value,
    cursorX: props.t,
    xLabel: 't / s',
    yLabel: props.caseDef.primaryRateUnit ?? ''
  })
)

const phaseXRange = computed(() => {
  const xs = props.phasePoints.map((p) => p.x).filter((v) => Number.isFinite(v))
  if (!xs.length) return [0, 1]
  const lo = Math.min(...xs)
  const hi = Math.max(...xs)
  return hi > lo ? [lo, hi] : [lo, lo + 1]
})

const chartPhase = computed(() =>
  buildCurveGeometry({
    points: props.phasePoints,
    xMin: phaseXRange.value[0],
    xMax: phaseXRange.value[1],
    box: chartBox.value,
    cursorX: null,
    xLabel: `${primaryLabel.value} / ${vUnit.value}`,
    yLabel: props.caseDef.primaryRateUnit ?? ''
  })
)

/** 相图上当前状态的点（把 t 映射到主量） */
const phaseDot = computed(() => {
  const s = props.state
  if (!s) return null
  const g = chartPhase.value
  let px = null
  if (props.caseDef.id === 'shadow') px = s.y
  else if (props.caseDef.id === 'dilution') px = s.C
  else px = s.h
  let py = null
  if (props.caseDef.id === 'shadow') py = s.dydt
  else if (props.caseDef.id === 'dilution') py = s.dCdt
  else py = s.dhdt
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null
  if (px < g.xRange[0] - 1e-9 || px > g.xRange[1] + 1e-9) return null
  return { x: g.sx.to(px), y: g.sy.to(Math.min(g.yRange[1], Math.max(g.yRange[0], py))) }
})

let dragging = false

function tAt(clientX) {
  const el = host.value
  if (!el) return props.t
  const rect = el.getBoundingClientRect()
  const px = ((clientX - rect.left) / rect.width) * size.value.width
  const g = chartPrimary.value
  const inner = Math.max(1, g.width - g.padL - g.padR)
  const frac = Math.min(1, Math.max(0, (px - g.padL) / inner))
  return g.xRange[0] + frac * (g.xRange[1] - g.xRange[0])
}

function onDown(e) {
  if (e.button !== 0) return
  dragging = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  emit('update:t', tAt(e.clientX))
}

function onMove(e) {
  if (!dragging) return
  emit('update:t', tAt(e.clientX))
}

function onUp(e) {
  dragging = false
  e.currentTarget.releasePointerCapture?.(e.pointerId)
}

const CHART_IDS = ['primary', 'rate', 'phase']
const charts = computed(() => ({ primary: chartPrimary.value, rate: chartRate.value, phase: chartPhase.value }))
</script>

<template>
  <div ref="host" class="charts">
    <div v-for="id in CHART_IDS" :key="id" class="charts__cell">
      <svg
        class="charts__svg"
        :viewBox="`0 0 ${charts[id].width} ${charts[id].height}`"
        role="img"
        :aria-label="`${caseDef.name} 的 ${id} 图`"
        @pointerdown="id !== 'phase' ? onDown($event) : null"
        @pointermove="id !== 'phase' ? onMove($event) : null"
        @pointerup="id !== 'phase' ? onUp($event) : null"
        @pointercancel="id !== 'phase' ? onUp($event) : null"
      >
        <defs>
          <clipPath :id="`rr-clip-${id}`">
            <rect :x="charts[id].padL" :y="charts[id].padTop" :width="Math.max(1, charts[id].plotW)" :height="Math.max(1, charts[id].plotH)" />
          </clipPath>
        </defs>

        <!-- 网格 -->
        <g class="charts__grid">
          <g v-for="tk in charts[id].yTicks" :key="`y-${id}-${tk.v}`">
            <line :x1="charts[id].padL" :x2="charts[id].padL + charts[id].plotW" :y1="tk.y" :y2="tk.y" />
            <text :x="charts[id].padL - 6" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
          </g>
          <g v-for="tk in charts[id].xTicks" :key="`x-${id}-${tk.v}`">
            <line :x1="tk.x" :x2="tk.x" :y1="charts[id].padTop + charts[id].plotH" :y2="charts[id].padTop + charts[id].plotH + 3" />
            <text :x="tk.x" :y="charts[id].padTop + charts[id].plotH + 14" text-anchor="middle">{{ tk.label }}</text>
          </g>
        </g>

        <!-- 零线 -->
        <line
          :x1="charts[id].padL"
          :x2="charts[id].padL + charts[id].plotW"
          :y1="charts[id].zeroY"
          :y2="charts[id].zeroY"
          class="charts__zero"
        />

        <g :clip-path="`url(#rr-clip-${id})`">
          <polyline
            v-for="(line, i) in charts[id].lines"
            :key="`l-${id}-${i}`"
            :points="line"
            class="charts__curve"
            :class="`charts__curve--${id}`"
          />
          <!-- 相图上的当前点 -->
          <circle
            v-if="id === 'phase' && phaseDot"
            :cx="phaseDot.x"
            :cy="phaseDot.y"
            r="4"
            class="charts__dot"
          />
          <!-- 时间游标（只在时间轴上） -->
          <line
            v-if="id !== 'phase' && charts[id].cursor"
            :x1="charts[id].cursor.x"
            :x2="charts[id].cursor.x"
            :y1="charts[id].padTop"
            :y2="charts[id].padTop + charts[id].plotH"
            class="charts__cursor"
          />
        </g>

        <text :x="charts[id].padL" :y="charts[id].padTop - 4" class="charts__title">{{ charts[id].yLabel }}</text>
        <text
          :x="charts[id].padL + charts[id].plotW"
          :y="charts[id].padTop + charts[id].plotH + 14"
          text-anchor="end"
          class="charts__xname"
        >
          {{ charts[id].xLabel }}
        </text>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.charts {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: 2px;
  background: var(--paper);
  touch-action: none;
  cursor: crosshair;
}

.charts__cell {
  position: relative;
  min-height: 0;
}

.charts__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.charts__grid line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.charts__grid text {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.charts__zero {
  stroke: var(--ink-300);
  stroke-width: 1.1;
}

.charts__curve {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.charts__curve--primary {
  stroke: var(--curve-1);
}

.charts__curve--rate {
  stroke: var(--curve-2);
}

.charts__curve--phase {
  stroke: var(--curve-4);
  stroke-width: 1.8;
}

.charts__cursor {
  stroke: var(--ink-700);
  stroke-width: 1.1;
  stroke-dasharray: 4 3;
  opacity: 0.7;
}

.charts__dot {
  fill: var(--curve-4);
  stroke: var(--paper);
  stroke-width: 1.5;
}

.charts__title {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-500);
}

.charts__xname {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}
</style>
