<script setup>
/**
 * 三图联动：s(t) / v(t) / a(t) 同屏，共享时间游标与横轴范围。
 *
 * 拖动任意一张图上的游标，三张图同时更新；位置图与速度图各画一条切线，
 * 斜率分别就是速度与加速度 —— 这是「导数 = 斜率」在物理里的样子。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { areaLegend, buildTripleGeometry } from '@/graphics/kinematicsPainter'

const props = defineProps({
  series: { type: Object, required: true },
  t: { type: Number, required: true },
  view: { type: Object, required: true },
  model: { type: Object, required: true },
  show: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['update:t', 'zoom', 'pan'])

const host = ref(null)
const size = ref({ width: 720, height: 540 })
const dragging = ref(false)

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

const geo = computed(() =>
  buildTripleGeometry({
    series: props.series,
    t: props.t,
    view: props.view,
    model: props.model,
    box: size.value,
    show: props.show
  })
)

/** 像素 → 时间 */
function timeAt(clientX) {
  const el = host.value
  if (!el) return props.t
  const rect = el.getBoundingClientRect()
  const x = ((clientX - rect.left) / rect.width) * size.value.width
  const { padL, padR } = geo.value
  const inner = Math.max(1, size.value.width - padL - padR)
  const frac = Math.min(1, Math.max(0, (x - padL) / inner))
  return props.view.tmin + frac * (props.view.tmax - props.view.tmin)
}

function onPointerDown(e) {
  if (e.button !== 0) return
  if (e.shiftKey) {
    // Shift + 拖动 = 平移横轴
    dragging.value = false
    const startX = e.clientX
    const startMin = props.view.tmin
    const rect = host.value?.getBoundingClientRect()
    const move = (ev) => {
      if (!rect) return
      const dt = (-(ev.clientX - startX) / rect.width) * (props.view.tmax - props.view.tmin)
      emit('pan', startMin + dt)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return
  }
  dragging.value = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  emit('update:t', timeAt(e.clientX))
}

function onPointerMove(e) {
  if (!dragging.value) return
  emit('update:t', timeAt(e.clientX))
}

function onPointerUp(e) {
  dragging.value = false
  e.currentTarget.releasePointerCapture?.(e.pointerId)
}

function onWheel(e) {
  e.preventDefault()
  const center = timeAt(e.clientX)
  const factor = e.deltaY > 0 ? 1.18 : 0.85
  emit('zoom', { factor, center })
}

const tangentNote = computed(() => {
  const sPanel = geo.value.panels.find((p) => p.id === 's')
  const vPanel = geo.value.panels.find((p) => p.id === 'v')
  const st = geo.value.readouts
  const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : '—')
  return {
    s: sPanel?.tangent ? `切线斜率 = v = ${f(st.v)} m/s` : '切线不可用',
    v: vPanel?.tangent ? `切线斜率 = a = ${f(st.a)} m/s²` : '切线不可用'
  }
})

const vLegend = computed(() => areaLegend('v'))
const aLegend = computed(() => areaLegend('a'))
</script>

<template>
  <div ref="host" class="triple" :class="{ 'is-dragging': dragging }">
    <svg
      class="triple__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      role="img"
      aria-label="位置、速度、加速度三图联动"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel="onWheel"
    >
      <!--
        逐面板的裁剪区域。
        <b>裁剪只影响可见性，不改变任何坐标</b> —— 之所以不在几何层做「像素裁剪」，
        是因为把像素值当作数学值再去映射一次，会把整条曲线推飞（v0.4.0 的真实 bug）。
      -->
      <defs>
        <clipPath v-for="panel in geo.panels" :id="panel.clipId" :key="`clip-${panel.id}`">
          <rect
            :x="geo.padL"
            :y="panel.top"
            :width="Math.max(1, geo.width - geo.padL - geo.padR)"
            :height="Math.max(1, panel.height)"
          />
        </clipPath>
      </defs>

      <g v-for="panel in geo.panels" :key="panel.id">
        <!-- 面板底 -->
        <rect
          :x="geo.padL"
          :y="panel.top"
          :width="Math.max(1, geo.width - geo.padL - geo.padR)"
          :height="panel.height"
          class="triple__panel"
        />

        <!-- 纵轴刻度 -->
        <g class="triple__ytick">
          <g v-for="tk in panel.yTicks" :key="`y-${panel.id}-${tk.v}`">
            <line :x1="geo.padL" :x2="geo.width - geo.padR" :y1="tk.y" :y2="tk.y" />
            <text :x="geo.padL - 6" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
          </g>
        </g>

        <!-- 零线 -->
        <line
          :x1="geo.padL"
          :x2="geo.width - geo.padR"
          :y1="panel.zeroY"
          :y2="panel.zeroY"
          class="triple__zero"
        />

        <!-- 分段点：竖直虚线，提示曲线在这里真的断开 -->
        <line
          v-for="(gx, i) in panel.gaps"
          :key="`gap-${panel.id}-${i}`"
          :x1="gx"
          :x2="gx"
          :y1="panel.top"
          :y2="panel.top + panel.height"
          class="triple__gap"
        />

        <!-- 下面三组都裁到面板内 -->
        <g :clip-path="`url(#${panel.clipId})`">
          <!-- 积分区域：正负不同色 -->
          <path
            v-for="(a, i) in panel.areas"
            :key="`a-${panel.id}-${i}`"
            :d="a.path"
            class="triple__area"
            :class="a.sign >= 0 ? 'is-positive' : 'is-negative'"
          />

          <!-- 曲线 -->
          <polyline
            v-for="(line, i) in panel.lines"
            :key="`l-${panel.id}-${i}`"
            :points="line"
            class="triple__curve"
            :class="`triple__curve--${panel.id}`"
          />

          <!-- 切线 -->
          <line
            v-if="panel.tangent"
            :x1="panel.tangent.x1"
            :y1="panel.tangent.y1"
            :x2="panel.tangent.x2"
            :y2="panel.tangent.y2"
            class="triple__tangent"
          />
        </g>

        <!-- 关键点（速度为 0 的时刻）与分段点标记 -->
        <circle
          v-for="(m, i) in panel.marks"
          :key="`m-${panel.id}-${i}`"
          :cx="m.x"
          :cy="m.y"
          :r="m.kind === 'break' ? 3.6 : 3.2"
          class="triple__mark"
          :class="{ 'triple__mark--break': m.kind === 'break' }"
        />

        <!-- 标题 -->
        <text :x="geo.padL" :y="panel.top - 6" class="triple__title">{{ panel.title }}</text>

        <!-- 面板右上角读数 -->
        <text :x="geo.width - geo.padR" :y="panel.top - 6" text-anchor="end" class="triple__value">
          <template v-if="panel.id === 's'">{{ Number.isFinite(geo.readouts.s) ? geo.readouts.s.toFixed(3) : '—' }}</template>
          <template v-else-if="panel.id === 'v'">{{ Number.isFinite(geo.readouts.v) ? geo.readouts.v.toFixed(3) : '—' }}</template>
          <template v-else>{{ Number.isFinite(geo.readouts.a) ? geo.readouts.a.toFixed(3) : '不存在' }}</template>
        </text>
      </g>

      <!-- 共享时间游标 -->
      <g v-if="show.cursor !== false && geo.cursorInRange">
        <line
          :x1="geo.cursorX"
          :x2="geo.cursorX"
          :y1="geo.panels[0].top"
          :y2="geo.panels[2].top + geo.panels[2].height"
          class="triple__cursor"
        />
        <circle
          v-for="panel in geo.panels"
          :key="`c-${panel.id}`"
          :cx="geo.cursorX"
          :cy="panel.zeroY"
          r="0"
          class="triple__cursor-dot"
        />
      </g>

      <!-- 横轴 -->
      <g class="triple__xtick">
        <g v-for="tk in geo.xTicks" :key="`x-${tk.v}`">
          <line
            :x1="tk.x"
            :x2="tk.x"
            :y1="geo.panels[2].top + geo.panels[2].height"
            :y2="geo.panels[2].top + geo.panels[2].height + 5"
          />
          <text :x="tk.x" :y="geo.panels[2].top + geo.panels[2].height + 17" text-anchor="middle">
            {{ tk.label }}
          </text>
        </g>
        <text :x="geo.width - geo.padR" :y="geo.panels[2].top + geo.panels[2].height + 17" text-anchor="end" class="triple__axis-name">
          t / s
        </text>
      </g>
    </svg>

    <div class="triple__legend">
      <span class="triple__legend-item">
        <i class="swatch swatch--pos" />
        {{ vLegend[0].label }}
      </span>
      <span class="triple__legend-item">
        <i class="swatch swatch--neg" />
        {{ vLegend[1].label }}
      </span>
      <span class="triple__legend-sep" />
      <span class="triple__legend-item triple__legend-item--note">{{ aLegend[0].label }} / {{ aLegend[1].label }}</span>
    </div>

    <div class="triple__slopes">
      <span class="triple__slope">位置图：{{ tangentNote.s }}</span>
      <span class="triple__slope">速度图：{{ tangentNote.v }}</span>
    </div>
  </div>
</template>

<style scoped>
.triple {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
  background: var(--paper);
  touch-action: none;
  cursor: crosshair;
}

.triple.is-dragging {
  cursor: ew-resize;
}

.triple__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.triple__panel {
  fill: #fcfdff;
  stroke: var(--line-soft);
  stroke-width: 1;
  rx: 4;
}

.triple__ytick line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.triple__ytick text {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-400);
}

.triple__zero {
  stroke: var(--ink-300);
  stroke-width: 1.2;
}

.triple__area.is-positive {
  fill: rgba(47, 95, 224, 0.16);
}

.triple__area.is-negative {
  fill: rgba(232, 89, 12, 0.16);
}

.triple__curve {
  fill: none;
  stroke-width: 2.1;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.triple__curve--s {
  stroke: var(--curve-3);
}

.triple__curve--v {
  stroke: var(--curve-1);
}

.triple__curve--a {
  stroke: var(--curve-2);
}

.triple__tangent {
  stroke: var(--curve-5);
  stroke-width: 1.6;
  stroke-dasharray: 6 4;
}

.triple__mark {
  fill: var(--paper);
  stroke: var(--curve-1);
  stroke-width: 1.6;
}

.triple__mark--break {
  fill: var(--paper);
  stroke: var(--curve-2);
  stroke-width: 1.8;
  stroke-dasharray: 2 2;
}

.triple__gap {
  stroke: var(--curve-2);
  stroke-width: 1;
  stroke-dasharray: 3 4;
  opacity: 0.55;
}

.triple__title {
  font-size: 10.5px;
  font-weight: 600;
  fill: var(--ink-600);
}

.triple__value {
  font-family: var(--font-mono);
  font-size: 10.5px;
  fill: var(--ink-500);
}

.triple__cursor {
  stroke: var(--ink-700);
  stroke-width: 1.2;
  stroke-dasharray: 4 3;
  pointer-events: none;
}

.triple__cursor-dot {
  fill: var(--ink-700);
}

.triple__xtick line {
  stroke: var(--ink-300);
  stroke-width: 1;
}

.triple__xtick text {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-400);
}

.triple__axis-name {
  fill: var(--ink-500);
}

.triple__legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 4px 12px 0;
  font-size: 10px;
  color: var(--ink-500);
}

.triple__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.triple__legend-item--note {
  color: var(--ink-400);
}

.triple__legend-sep {
  width: 1px;
  height: 10px;
  background: var(--line);
}

.swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.swatch--pos {
  background: rgba(47, 95, 224, 0.35);
}

.swatch--neg {
  background: rgba(232, 89, 12, 0.35);
}

.triple__slopes {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding: 2px 12px 6px;
  font-size: 10px;
  color: var(--ink-500);
  font-family: var(--font-mono);
}
</style>
