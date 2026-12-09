<script setup>
/**
 * 仿真区：理想一维质点沿道路运动。
 * 只负责画，所有物理量都来自父组件传进来的 state / model。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { buildSimulationGeometry } from '@/graphics/kinematicsPainter'

const props = defineProps({
  state: { type: Object, required: true },
  model: { type: Object, required: true },
  motion: { type: Object, default: null },
  showArrows: { type: Boolean, default: true }
})

const host = ref(null)
const size = ref({ width: 720, height: 220 })

let observer = null

function measure() {
  const el = host.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width < 40 || rect.height < 40) return
  size.value = { width: rect.width, height: rect.height }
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

const geo = computed(() =>
  buildSimulationGeometry({
    state: props.state,
    model: props.model,
    box: size.value,
    showArrows: props.showArrows
  })
)

const vArrow = computed(() => geo.value.velocityArrow)
const aArrow = computed(() => geo.value.accelerationArrow)
const car = computed(() => geo.value.car)
const statusTone = computed(() => {
  const s = props.state?.status
  if (s === 'singular') return 'warn'
  if (s === 'undefined') return 'danger'
  if (s === 'uncertain') return 'warn'
  return 'ok'
})
</script>

<template>
  <div ref="host" class="sim">
    <svg
      class="sim__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      preserveAspectRatio="none"
      role="img"
      :aria-label="`t = ${state.t?.toFixed(2)} s 时的位置 ${geo.positionLabel}`"
    >
      <defs>
        <marker id="kin-arrow-v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--curve-1)" />
        </marker>
        <marker id="kin-arrow-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--curve-2)" />
        </marker>
      </defs>

      <!-- 地面 -->
      <line
        :x1="geo.road.x1"
        :x2="geo.road.x2"
        :y1="geo.roadY"
        :y2="geo.roadY"
        class="sim__road"
      />
      <line
        :x1="geo.road.x1"
        :x2="geo.road.x2"
        :y1="geo.roadY + 12"
        :y2="geo.roadY + 12"
        class="sim__road-dash"
      />

      <!-- 刻度 -->
      <g class="sim__ticks">
        <g v-for="tk in geo.ticks" :key="`t-${tk.v}`">
          <line :x1="tk.x" :x2="tk.x" :y1="geo.roadY - 4" :y2="geo.roadY + 16" :class="{ 'is-zero': tk.isZero }" />
          <text :x="tk.x" :y="geo.roadY + 32" :class="{ 'is-zero': tk.isZero }">{{ tk.label }}</text>
          <text v-if="tk.isZero" :x="tk.x" :y="geo.roadY + 46" class="sim__origin">O</text>
        </g>
      </g>

      <!-- 小车 -->
      <g v-if="car.x !== null" :transform="`translate(${car.x - car.w / 2}, ${car.y - car.h - car.wheelR})`">
        <rect :width="car.w" :height="car.h" rx="7" class="sim__car" />
        <rect :x="car.w * 0.22" y="4" :width="car.w * 0.36" :height="car.h * 0.42" rx="3" class="sim__car-glass" />
        <circle :cx="car.w * 0.24" :cy="car.h + car.wheelR" :r="car.wheelR" class="sim__wheel" />
        <circle :cx="car.w * 0.76" :cy="car.h + car.wheelR" :r="car.wheelR" class="sim__wheel" />
      </g>
      <text v-if="car.outOfRange" :x="geo.width - 14" :y="geo.roadY - 96" class="sim__oob" text-anchor="end">
        超出画面范围
      </text>

      <!-- 速度箭头 -->
      <g v-if="vArrow">
        <line
          :x1="vArrow.x1"
          :x2="vArrow.x2"
          :y1="vArrow.y"
          :y2="vArrow.y"
          class="sim__arrow sim__arrow--v"
          marker-end="url(#kin-arrow-v)"
        />
        <text
          :x="vArrow.x2 + (vArrow.dir > 0 ? 8 : -8)"
          :y="vArrow.y + 4"
          class="sim__arrow-label"
          :text-anchor="vArrow.dir > 0 ? 'start' : 'end'"
        >
          v = {{ geo.velocityLabel }}
        </text>
      </g>
      <text v-else :x="car.x ?? 0" :y="geo.roadY - 48" class="sim__arrow-label sim__arrow-label--muted" text-anchor="middle">
        v = 0
      </text>

      <!-- 加速度箭头 -->
      <g v-if="aArrow">
        <line
          :x1="aArrow.x1"
          :x2="aArrow.x2"
          :y1="aArrow.y"
          :y2="aArrow.y"
          class="sim__arrow sim__arrow--a"
          marker-end="url(#kin-arrow-a)"
        />
        <text
          :x="aArrow.x2 + (aArrow.dir > 0 ? 8 : -8)"
          :y="aArrow.y + 4"
          class="sim__arrow-label sim__arrow-label--a"
          :text-anchor="aArrow.dir > 0 ? 'start' : 'end'"
        >
          a = {{ geo.accelerationLabel }}
        </text>
      </g>
      <text
        v-else-if="state.a === null || !Number.isFinite(state.a)"
        :x="car.x ?? 0"
        :y="geo.roadY - 80"
        class="sim__arrow-label sim__arrow-label--muted"
        text-anchor="middle"
      >
        a 不存在（速度在这里换段）
      </text>
      <text v-else :x="car.x ?? 0" :y="geo.roadY - 80" class="sim__arrow-label sim__arrow-label--muted" text-anchor="middle">
        a = 0
      </text>

      <!-- 左上角读数 -->
      <g class="sim__hud">
        <text x="14" y="22" class="sim__hud-time">t = {{ Number(state.t ?? 0).toFixed(2) }} s</text>
        <text x="14" y="40" class="sim__hud-pos">s = {{ geo.positionLabel }}</text>
        <text v-if="motion" x="14" y="58" class="sim__hud-motion" :class="`is-${statusTone}`">
          {{ motion.label }}
        </text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.sim {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 150px;
  background: linear-gradient(180deg, #fbfdff 0%, #f2f6fc 100%);
}

.sim__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sim__road {
  stroke: #cfd8e5;
  stroke-width: 3;
  stroke-linecap: round;
}

.sim__road-dash {
  stroke: #e3e8f0;
  stroke-width: 2;
  stroke-dasharray: 8 8;
}

.sim__ticks line {
  stroke: #b3bfcd;
  stroke-width: 1;
}

.sim__ticks line.is-zero {
  stroke: var(--ink-600);
  stroke-width: 2;
}

.sim__ticks text {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-400);
  text-anchor: middle;
}

.sim__ticks text.is-zero {
  fill: var(--ink-700);
  font-weight: 600;
}

.sim__origin {
  font-size: 9px;
  fill: var(--ink-500);
}

.sim__car {
  fill: var(--accent);
  stroke: #1b3eb0;
  stroke-width: 1;
}

.sim__car-glass {
  fill: #ffffff;
  opacity: 0.82;
}

.sim__wheel {
  fill: #2a3746;
}

.sim__arrow {
  stroke-width: 2.6;
  stroke-linecap: round;
}

.sim__arrow--v {
  stroke: var(--curve-1);
}

.sim__arrow--a {
  stroke: var(--curve-2);
  stroke-dasharray: 6 4;
}

.sim__arrow-label {
  font-family: var(--font-mono);
  font-size: 10.5px;
  fill: var(--curve-1);
}

.sim__arrow-label--a {
  fill: var(--curve-2);
}

.sim__arrow-label--muted {
  fill: var(--ink-400);
  font-size: 10px;
}

.sim__hud-time,
.sim__hud-pos {
  font-family: var(--font-mono);
  font-size: 11px;
  fill: var(--ink-600);
}

.sim__hud-motion {
  font-size: 11px;
  font-weight: 600;
  fill: var(--ink-500);
}

.sim__hud-motion.is-ok {
  fill: var(--ok);
}

.sim__hud-motion.is-warn {
  fill: var(--warn);
}

.sim__hud-motion.is-danger {
  fill: var(--danger);
}

.sim__oob {
  font-size: 10px;
  fill: var(--warn);
}
</style>
