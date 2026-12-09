<script setup>
/**
 * 时间序列图：x-t / y-t / vx-t / vy-t / |v|-t。
 *
 * 按分组显示（位置组与速度组），避免六张图挤在一起。
 * 所有时间图共享同一个游标。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { buildSeriesChart } from '@/graphics/projectilePainter'

const props = defineProps({
  group: { type: String, default: 'position' },
  trajectory: { type: Object, required: true },
  velocity: { type: Object, required: true },
  solution: { type: Object, required: true },
  cursor: { type: Number, required: true },
  tMax: { type: Number, required: true },
  current: { type: Object, default: null },
  showTangent: { type: Boolean, default: true },
  showIntegral: { type: Boolean, default: true }
})

const emit = defineEmits(['update:cursor'])

const host = ref(null)
const size = ref({ width: 420, height: 320 })
let observer = null

function measure() {
  const el = host.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 40 || r.height < 40) return
  size.value = { width: Math.round(r.width), height: Math.round(r.height) }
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

const cells = computed(() => (props.group === 'position' ? 2 : 3))
const cellBox = computed(() => ({
  width: size.value.width,
  height: Math.max(80, size.value.height / cells.value)
}))

const tMaxEff = computed(() => (props.tMax > 0 ? props.tMax : 1e-6))

/** y-t 上的切线（用当前状态的速度分量作斜率） */
const tangentSeries = computed(() => {
  if (!props.showTangent || !props.current) return []
  const ts = props.trajectory.ts ?? []
  const ys = props.trajectory.ys ?? []
  const tNow = props.current.t
  const vy = props.current.vy
  if (!Number.isFinite(vy) || !Number.isFinite(tNow)) return []
  const y0 = props.solution.h0 + props.solution.vy0 * tNow - 0.5 * props.solution.g * tNow * tNow
  const half = tMaxEff.value * 0.18
  const a = Math.max(0, tNow - half)
  const b = Math.min(tMaxEff.value, tNow + half)
  return [{ ts: [a, b], ys: [y0 + vy * (a - tNow), y0 + vy * (b - tNow)], kind: 'tangent' }]
})

const charts = computed(() => {
  const tMin = 0
  const tMax = tMaxEff.value
  const traj = props.trajectory
  const vel = props.velocity
  if (props.group === 'position') {
    return [
      {
        id: 'x',
        label: 'x / m',
        geo: buildSeriesChart({
          ts: traj.ts,
          ys: traj.xs,
          yLabel: 'x / m',
          tMin,
          tMax,
          box: cellBox.value,
          cursor: props.cursor
        })
      },
      {
        id: 'y',
        label: 'y / m',
        geo: buildSeriesChart({
          ts: traj.ts,
          ys: traj.ys,
          yLabel: 'y / m',
          tMin,
          tMax,
          box: cellBox.value,
          cursor: props.cursor,
          extraSeries: tangentSeries.value
        })
      }
    ]
  }
  return [
    {
      id: 'vx',
      label: 'vx / (m/s)',
      geo: buildSeriesChart({
        ts: vel.ts,
        ys: vel.vxs,
        yLabel: 'vx / (m/s)',
        tMin,
        tMax,
        box: cellBox.value,
        cursor: props.cursor,
        shadeToCursor: props.showIntegral
      })
    },
    {
      id: 'vy',
      label: 'vy / (m/s)',
      geo: buildSeriesChart({
        ts: vel.ts,
        ys: vel.vys,
        yLabel: 'vy / (m/s)',
        tMin,
        tMax,
        box: cellBox.value,
        cursor: props.cursor,
        shadeToCursor: props.showIntegral
      })
    },
    {
      id: 'speed',
      label: '|v| / (m/s)',
      geo: buildSeriesChart({
        ts: vel.ts,
        ys: vel.speeds,
        yLabel: '|v| / (m/s)',
        tMin,
        tMax,
        box: cellBox.value,
        cursor: props.cursor,
        shadeToCursor: props.showIntegral,
        includeZero: false
      })
    }
  ]
})

let dragging = false

function tAt(clientX) {
  const el = host.value
  if (!el) return props.cursor
  const r = el.getBoundingClientRect()
  const px = ((clientX - r.left) / r.width) * size.value.width
  const g = charts.value[0].geo
  const inner = Math.max(1, g.width - g.padL - g.padR)
  const frac = Math.min(1, Math.max(0, (px - g.padL) / inner))
  return g.xRange[0] + frac * (g.xRange[1] - g.xRange[0])
}

function onDown(e) {
  if (e.button !== 0) return
  dragging = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  emit('update:cursor', tAt(e.clientX))
}
function onMove(e) {
  if (!dragging) return
  emit('update:cursor', tAt(e.clientX))
}
function onUp(e) {
  dragging = false
  e.currentTarget.releasePointerCapture?.(e.pointerId)
}
</script>

<template>
  <div ref="host" class="tcharts">
    <div v-for="c in charts" :key="c.id" class="tcharts__cell">
      <svg
        class="tcharts__svg"
        :viewBox="`0 0 ${c.geo.width} ${c.geo.height}`"
        role="img"
        :aria-label="`${c.label} 随时间的变化`"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <defs>
          <clipPath :id="`proj-clip-${c.id}`">
            <rect :x="c.geo.padL" :y="c.geo.padTop" :width="Math.max(1, c.geo.plotW)" :height="Math.max(1, c.geo.plotH)" />
          </clipPath>
        </defs>

        <g class="tcharts__grid">
          <g v-for="tk in c.geo.yTicks" :key="`y-${c.id}-${tk.v}`">
            <line :x1="c.geo.padL" :x2="c.geo.padL + c.geo.plotW" :y1="tk.y" :y2="tk.y" />
            <text :x="c.geo.padL - 5" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
          </g>
          <g v-for="tk in c.geo.xTicks" :key="`x-${c.id}-${tk.v}`">
            <line :x1="tk.x" :x2="tk.x" :y1="c.geo.padTop + c.geo.plotH" :y2="c.geo.padTop + c.geo.plotH + 3" />
            <text :x="tk.x" :y="c.geo.padTop + c.geo.plotH + 13" text-anchor="middle">{{ tk.label }}</text>
          </g>
        </g>

        <line :x1="c.geo.padL" :x2="c.geo.padL + c.geo.plotW" :y1="c.geo.zeroY" :y2="c.geo.zeroY" class="tcharts__zero" />

        <g :clip-path="`url(#proj-clip-${c.id})`">
          <path v-if="c.geo.shade" :d="c.geo.shade" class="tcharts__shade" />
          <polyline v-if="c.geo.main" :points="c.geo.main" class="tcharts__line" />
          <polyline
            v-for="(ex, i) in c.geo.extras"
            :key="`ex-${c.id}-${i}`"
            :points="ex.poly"
            class="tcharts__extra"
            :class="`is-${ex.kind}`"
          />
          <line
            v-if="c.geo.cursorX !== null"
            :x1="c.geo.cursorX"
            :x2="c.geo.cursorX"
            :y1="c.geo.padTop"
            :y2="c.geo.padTop + c.geo.plotH"
            class="tcharts__cursor"
          />
        </g>

        <text :x="c.geo.padL" :y="c.geo.padTop - 3" class="tcharts__title">{{ c.geo.yLabel }}</text>
        <text :x="c.geo.padL + c.geo.plotW" :y="c.geo.padTop + c.geo.plotH + 13" text-anchor="end" class="tcharts__xname">
          t / s
        </text>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.tcharts {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--paper);
  touch-action: none;
  cursor: crosshair;
}

.tcharts__cell {
  flex: 1 1 0;
  min-height: 0;
  position: relative;
}

.tcharts__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.tcharts__grid line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.tcharts__grid text {
  font-family: var(--font-mono);
  font-size: 8px;
  fill: var(--ink-400);
}

.tcharts__zero {
  stroke: var(--ink-300);
  stroke-width: 1;
}

.tcharts__shade {
  fill: rgba(47, 95, 224, 0.12);
}

.tcharts__line {
  fill: none;
  stroke: var(--curve-1);
  stroke-width: 2;
  stroke-linejoin: round;
}

.tcharts__extra.is-tangent {
  stroke: var(--curve-2);
  stroke-width: 1.5;
  stroke-dasharray: 5 3;
}

.tcharts__cursor {
  stroke: var(--ink-700);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  opacity: 0.7;
}

.tcharts__title {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-500);
}

.tcharts__xname {
  font-family: var(--font-mono);
  font-size: 8px;
  fill: var(--ink-400);
}
</style>
