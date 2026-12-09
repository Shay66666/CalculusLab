<script setup>
/**
 * 双图联动：
 *  上：变化率 q(u)，正负填色
 *  下：累积量 A(u)，净变化量（实线）+ 累计总量（虚线）
 *
 * 两图共享横轴与游标；游标拖动同时更新两侧。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import {
  buildAmountChart,
  buildRateChart
} from '@/graphics/accumulatedQuantityPainter'

const props = defineProps({
  series: { type: Object, default: null },
  zeros: { type: Array, default: () => [] },
  cursor: { type: Number, required: true },
  uMin: { type: Number, required: true },
  uMax: { type: Number, required: true },
  caseDef: { type: Object, required: true },
  a0: { type: Number, default: 0 },
  uRoot: { type: Number, default: 0 },
  showArea: { type: Boolean, default: true },
  showGross: { type: Boolean, default: true }
})

const emit = defineEmits(['update:cursor'])

const host = ref(null)
const size = ref({ width: 640, height: 420 })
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

const halfBox = computed(() => ({
  width: size.value.width,
  height: Math.max(90, size.value.height / 2)
}))

const u = computed(() => props.caseDef.units ?? {})
const axisLabel = computed(() => u.value.axisLabel ?? '')
const rateLabel = computed(() => `${props.caseDef.rateLabel ?? 'q'} / ${u.value.rate ?? ''}`)
const amountLabel = computed(() => `${props.caseDef.symbolLabel ?? 'A'} / ${u.value.amount ?? ''}`)

const rateGeo = computed(() =>
  buildRateChart({
    us: props.series?.us ?? [],
    qs: props.series?.rates ?? [],
    breaks: props.zeros ?? [],
    uMin: props.uMin,
    uMax: props.uMax,
    box: halfBox.value,
    cursor: props.cursor,
    xLabel: axisLabel.value,
    yLabel: rateLabel.value
  })
)

const amountGeo = computed(() =>
  buildAmountChart({
    us: props.series?.us ?? [],
    nets: props.series?.nets ?? [],
    grosses: props.series?.grosses ?? [],
    a0: props.a0,
    uRoot: props.uRoot,
    uMin: props.uMin,
    uMax: props.uMax,
    box: halfBox.value,
    cursor: props.cursor,
    xLabel: axisLabel.value,
    yLabel: amountLabel.value
  })
)

let dragging = false

function uAt(clientX) {
  const el = host.value
  if (!el) return props.cursor
  const r = el.getBoundingClientRect()
  const px = ((clientX - r.left) / r.width) * size.value.width
  const g = rateGeo.value
  const inner = Math.max(1, g.width - g.padL - g.padR)
  const frac = Math.min(1, Math.max(0, (px - g.padL) / inner))
  return props.uMin + frac * (props.uMax - props.uMin)
}

function onDown(e) {
  if (e.button !== 0) return
  dragging = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  emit('update:cursor', uAt(e.clientX))
}
function onMove(e) {
  if (!dragging) return
  emit('update:cursor', uAt(e.clientX))
}
function onUp(e) {
  dragging = false
  e.currentTarget.releasePointerCapture?.(e.pointerId)
}
</script>

<template>
  <div ref="host" class="dual">
    <div class="dual__legend">
      <span class="dual__li"><i class="sw sw--pos" />{{ caseDef.positiveName ?? '正向' }}</span>
      <span class="dual__li"><i class="sw sw--neg" />{{ caseDef.negativeName ?? '反向' }}</span>
      <span class="dual__sep" />
      <span class="dual__li"><i class="sw sw--net" />{{ caseDef.netName ?? '净变化量' }}</span>
      <span class="dual__li"><i class="sw sw--gross" />{{ caseDef.grossName ?? '累计总量' }}</span>
    </div>

    <!-- 变化率图 -->
    <div class="dual__cell">
      <svg
        class="dual__svg"
        :viewBox="`0 0 ${rateGeo.width} ${rateGeo.height}`"
        role="img"
        :aria-label="`${caseDef.name} 的变化率 — 自变量图`"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <defs>
          <clipPath id="aq-rate-clip">
            <rect :x="rateGeo.padL" :y="rateGeo.padTop" :width="Math.max(1, rateGeo.plotW)" :height="Math.max(1, rateGeo.plotH)" />
          </clipPath>
        </defs>

        <g class="dual__grid">
          <g v-for="tk in rateGeo.yTicks" :key="`ry-${tk.v}`">
            <line :x1="rateGeo.padL" :x2="rateGeo.padL + rateGeo.plotW" :y1="tk.y" :y2="tk.y" />
            <text :x="rateGeo.padL - 6" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
          </g>
          <g v-for="tk in rateGeo.xTicks" :key="`rx-${tk.v}`">
            <line :x1="tk.x" :x2="tk.x" :y1="rateGeo.padTop + rateGeo.plotH" :y2="rateGeo.padTop + rateGeo.plotH + 3" />
            <text :x="tk.x" :y="rateGeo.padTop + rateGeo.plotH + 14" text-anchor="middle">{{ tk.label }}</text>
          </g>
        </g>

        <line
          :x1="rateGeo.padL"
          :x2="rateGeo.padL + rateGeo.plotW"
          :y1="rateGeo.zeroY"
          :y2="rateGeo.zeroY"
          class="dual__zero"
        />

        <g :clip-path="'url(#aq-rate-clip)'">
          <path
            v-for="(a, i) in (showArea ? rateGeo.areas : [])"
            :key="`ar-${i}`"
            :d="a.path"
            class="dual__area"
            :class="a.sign >= 0 ? 'is-pos' : 'is-neg'"
          />
          <polyline v-for="(l, i) in rateGeo.lines" :key="`rl-${i}`" :points="l" class="dual__rate" />
          <line
            v-if="rateGeo.cursorX !== null"
            :x1="rateGeo.cursorX"
            :x2="rateGeo.cursorX"
            :y1="rateGeo.padTop"
            :y2="rateGeo.padTop + rateGeo.plotH"
            class="dual__cursor"
          />
        </g>

        <!-- 分段点（零点）竖直虚线 -->
        <line
          v-for="(bx, i) in rateGeo.breaksX"
          :key="`bz-${i}`"
          :x1="bx"
          :x2="bx"
          :y1="rateGeo.padTop"
          :y2="rateGeo.padTop + rateGeo.plotH"
          class="dual__break"
        />

        <text :x="rateGeo.padL" :y="rateGeo.padTop - 4" class="dual__title">{{ rateGeo.yLabel }}</text>
        <text
          :x="rateGeo.padL + rateGeo.plotW"
          :y="rateGeo.padTop + rateGeo.plotH + 14"
          text-anchor="end"
          class="dual__xname"
        >{{ rateGeo.xLabel }}</text>
      </svg>
    </div>

    <!-- 累积量图 -->
    <div class="dual__cell">
      <svg
        class="dual__svg"
        :viewBox="`0 0 ${amountGeo.width} ${amountGeo.height}`"
        role="img"
        :aria-label="`${caseDef.name} 的累积量图`"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <defs>
          <clipPath id="aq-amount-clip">
            <rect :x="amountGeo.padL" :y="amountGeo.padTop" :width="Math.max(1, amountGeo.plotW)" :height="Math.max(1, amountGeo.plotH)" />
          </clipPath>
        </defs>

        <g class="dual__grid">
          <g v-for="tk in amountGeo.yTicks" :key="`ay-${tk.v}`">
            <line :x1="amountGeo.padL" :x2="amountGeo.padL + amountGeo.plotW" :y1="tk.y" :y2="tk.y" />
            <text :x="amountGeo.padL - 6" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
          </g>
          <g v-for="tk in amountGeo.xTicks" :key="`ax-${tk.v}`">
            <line :x1="tk.x" :x2="tk.x" :y1="amountGeo.padTop + amountGeo.plotH" :y2="amountGeo.padTop + amountGeo.plotH + 3" />
            <text :x="tk.x" :y="amountGeo.padTop + amountGeo.plotH + 14" text-anchor="middle">{{ tk.label }}</text>
          </g>
        </g>

        <!-- 初始量参考线 -->
        <line
          v-if="amountGeo.a0Y !== null"
          :x1="amountGeo.padL"
          :x2="amountGeo.padL + amountGeo.plotW"
          :y1="amountGeo.a0Y"
          :y2="amountGeo.a0Y"
          class="dual__a0"
        />
        <text v-if="amountGeo.a0Y !== null" :x="amountGeo.padL + 4" :y="amountGeo.a0Y - 3" class="dual__a0label">A₀</text>

        <g :clip-path="'url(#aq-amount-clip)'">
          <polyline v-for="(l, i) in amountGeo.netLines" :key="`nl-${i}`" :points="l" class="dual__net" />
          <polyline
            v-for="(l, i) in (showGross ? amountGeo.grossLines : [])"
            :key="`gl-${i}`"
            :points="l"
            class="dual__gross"
          />
          <line
            v-if="amountGeo.cursorX !== null"
            :x1="amountGeo.cursorX"
            :x2="amountGeo.cursorX"
            :y1="amountGeo.padTop"
            :y2="amountGeo.padTop + amountGeo.plotH"
            class="dual__cursor"
          />
        </g>

        <text :x="amountGeo.padL" :y="amountGeo.padTop - 4" class="dual__title">{{ amountGeo.yLabel }}</text>
        <text
          :x="amountGeo.padL + amountGeo.plotW"
          :y="amountGeo.padTop + amountGeo.plotH + 14"
          text-anchor="end"
          class="dual__xname"
        >{{ amountGeo.xLabel }}</text>
      </svg>
    </div>

  </div>
</template>

<style scoped>
.dual {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-rows: 16px minmax(0, 1fr) minmax(0, 1fr);
  background: var(--paper);
  touch-action: none;
  cursor: crosshair;
}

.dual__cell {
  position: relative;
  min-height: 0;
}

.dual__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.dual__grid line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.dual__grid text {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.dual__zero {
  stroke: var(--ink-300);
  stroke-width: 1.1;
}

.dual__area.is-pos {
  fill: rgba(47, 95, 224, 0.16);
}

.dual__area.is-neg {
  fill: rgba(232, 89, 12, 0.16);
}

.dual__rate {
  fill: none;
  stroke: var(--curve-1);
  stroke-width: 2.1;
  stroke-linejoin: round;
}

.dual__net {
  fill: none;
  stroke: var(--curve-3);
  stroke-width: 2.1;
  stroke-linejoin: round;
}

.dual__gross {
  fill: none;
  stroke: var(--curve-2);
  stroke-width: 1.8;
  stroke-dasharray: 6 4;
  stroke-linejoin: round;
}

.dual__cursor {
  stroke: var(--ink-700);
  stroke-width: 1.1;
  stroke-dasharray: 4 3;
  opacity: 0.7;
}

.dual__break {
  stroke: var(--curve-5);
  stroke-width: 1;
  stroke-dasharray: 3 4;
  opacity: 0.6;
}

.dual__a0 {
  stroke: var(--ink-400);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.dual__a0label {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.dual__title {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-500);
}

.dual__xname {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.dual__legend {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px 0 58px;
  height: 16px;
  font-size: 9.5px;
  color: var(--ink-500);
  overflow: hidden;
  white-space: nowrap;
}

.dual__li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dual__sep {
  width: 1px;
  height: 9px;
  background: var(--line);
}

.sw {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}

.sw--pos {
  background: rgba(47, 95, 224, 0.35);
}

.sw--neg {
  background: rgba(232, 89, 12, 0.35);
}

.sw--net {
  background: var(--curve-3);
}

.sw--gross {
  background: var(--curve-2);
}
</style>
