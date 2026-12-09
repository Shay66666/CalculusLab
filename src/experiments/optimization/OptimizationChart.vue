<script setup>
/**
 * 目标函数主图：曲线 + 可行域阴影 + 候选点 + 游标 + 切线。
 *
 * 坐标约定（与 kinematicsPainter 一致）：
 *  - 数学值 → 像素只经过一次映射；
 *  - 裁剪交给 SVG clipPath，不在几何层做像素裁剪。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { buildMainGeometry, sampleCurve } from '@/graphics/optimizationPainter'

const props = defineProps({
  problem: { type: Object, required: true },
  candidates: { type: Array, default: () => [] },
  best: { type: Object, default: null },
  cursorX: { type: Number, required: true },
  view: { type: Object, required: true },
  show: { type: Object, default: () => ({}) },
  variable: { type: String, default: 'x' },
  valueUnit: { type: String, default: '' }
})

const emit = defineEmits(['update:cursor', 'zoom', 'pan'])

const host = ref(null)
const size = ref({ width: 720, height: 420 })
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

const curve = computed(() => {
  const pr = props.problem
  return sampleCurve(pr.f, pr.df, props.view.xmin, props.view.xmax, 420)
})

const geo = computed(() =>
  buildMainGeometry({
    curve: curve.value,
    feasible: props.problem.feasible,
    candidates: props.candidates,
    currentX: props.cursorX,
    view: props.view,
    box: size.value,
    showFeasible: props.show.feasible !== false,
    showCandidates: props.show.candidates !== false,
    showDerivative: props.show.derivative === true
  })
)

/** 切线：斜率 = f′(x) */
const tangent = computed(() => {
  if (props.show.tangent === false) return null
  const cur = geo.value.current
  if (!cur || !Number.isFinite(cur.y)) return null
  const d = props.problem.df(cur.x)
  if (!Number.isFinite(d)) return null
  const dx = (props.view.xmax - props.view.xmin) * 0.14
  const x1 = Math.max(props.view.xmin, cur.x - dx)
  const x2 = Math.min(props.view.xmax, cur.x + dx)
  const [lo, hi] = geo.value.yRange
  const clampY = (v) => Math.min(hi, Math.max(lo, v))
  return {
    x1: geo.value.sx.to(x1),
    y1: geo.value.sy.to(clampY(cur.y + d * (x1 - cur.x))),
    x2: geo.value.sx.to(x2),
    y2: geo.value.sy.to(clampY(cur.y + d * (x2 - cur.x)))
  }
})

function xAt(clientX) {
  const el = host.value
  if (!el) return props.cursorX
  const rect = el.getBoundingClientRect()
  const px = ((clientX - rect.left) / rect.width) * size.value.width
  const g = geo.value
  const inner = Math.max(1, g.width - g.padL - g.padR)
  const frac = Math.min(1, Math.max(0, (px - g.padL) / inner))
  return props.view.xmin + frac * (props.view.xmax - props.view.xmin)
}

let dragging = false

function onDown(e) {
  if (e.button !== 0) return
  if (e.shiftKey) {
    // Shift + 拖动 = 平移
    const startX = e.clientX
    const startMin = props.view.xmin
    const rect = host.value?.getBoundingClientRect()
    const move = (ev) => {
      if (!rect) return
      const dx = (-(ev.clientX - startX) / rect.width) * (props.view.xmax - props.view.xmin)
      emit('pan', startMin + dx)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return
  }
  dragging = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
  emit('update:cursor', xAt(e.clientX))
}

function onMove(e) {
  if (!dragging) return
  emit('update:cursor', xAt(e.clientX))
}

function onUp(e) {
  dragging = false
  e.currentTarget.releasePointerCapture?.(e.pointerId)
}

function onWheel(e) {
  e.preventDefault()
  const center = xAt(e.clientX)
  emit('zoom', { factor: e.deltaY > 0 ? 1.2 : 0.83, center })
}
</script>

<template>
  <div ref="host" class="optchart">
    <svg
      class="optchart__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      role="img"
      :aria-label="`目标函数 ${problem.name} 的图像，带可行域与候选点`"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @wheel="onWheel"
    >
      <defs>
        <clipPath :id="geo.clipId">
          <rect :x="geo.padL" :y="geo.padTop" :width="Math.max(1, geo.plotW)" :height="Math.max(1, geo.plotH)" />
        </clipPath>
        <pattern id="opt-feasible-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(47,95,224,0.16)" stroke-width="2.2" />
        </pattern>
      </defs>

      <!-- 可行域阴影 -->
      <rect
        v-for="(b, i) in geo.bands"
        :key="`band-${i}`"
        :x="b.x"
        :y="b.y"
        :width="b.width"
        :height="b.height"
        fill="url(#opt-feasible-hatch)"
        class="optchart__band"
      />

      <!-- 网格与刻度 -->
      <g class="optchart__grid">
        <g v-for="tk in geo.yTicks" :key="`y-${tk.v}`">
          <line :x1="geo.padL" :x2="geo.padL + geo.plotW" :y1="tk.y" :y2="tk.y" />
          <text :x="geo.padL - 7" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
        </g>
        <g v-for="tk in geo.xTicks" :key="`x-${tk.v}`">
          <line :x1="tk.x" :x2="tk.x" :y1="geo.padTop + geo.plotH" :y2="geo.padTop + geo.plotH + 4" />
          <text :x="tk.x" :y="geo.padTop + geo.plotH + 17" text-anchor="middle">{{ tk.label }}</text>
        </g>
      </g>

      <!-- 坐标轴 -->
      <line :x1="geo.padL" :x2="geo.padL + geo.plotW" :y1="geo.zeroY" :y2="geo.zeroY" class="optchart__axis" />
      <line :x1="geo.padL" :x2="geo.padL" :y1="geo.padTop" :y2="geo.padTop + geo.plotH" class="optchart__axis" />

      <g :clip-path="`url(#${geo.clipId})`">
        <!-- 导函数（可选叠加） -->
        <polyline
          v-for="(line, i) in geo.derivativeLines"
          :key="`dline-${i}`"
          :points="line"
          class="optchart__derivative"
        />

        <!-- 目标函数 -->
        <polyline v-for="(line, i) in geo.lines" :key="`line-${i}`" :points="line" class="optchart__curve" />

        <!-- 切线 -->
        <line
          v-if="tangent"
          :x1="tangent.x1"
          :y1="tangent.y1"
          :x2="tangent.x2"
          :y2="tangent.y2"
          class="optchart__tangent"
        />
      </g>

      <!-- 候选点 -->
      <g v-for="(p, i) in geo.points" :key="`pt-${i}`" class="optchart__pt">
        <circle
          :cx="p.px"
          :cy="p.py"
          :r="p.isBest ? 6 : 4.6"
          class="optchart__dot"
          :class="[`is-${p.kind || 'critical'}`, { 'is-best': p.isBest }]"
        />
        <text v-if="show.labels !== false && (p.isBest || p.kind === 'singular' || p.kind === 'neither')" :x="p.px" :y="p.py - 10" text-anchor="middle" class="optchart__ptlabel">
          {{ p.label }}
        </text>
      </g>

      <!-- 游标 -->
      <g v-if="geo.current" class="optchart__cursor">
        <line
          :x1="geo.current.px"
          :x2="geo.current.px"
          :y1="geo.padTop"
          :y2="geo.padTop + geo.plotH"
          class="optchart__cursor-line"
        />
        <circle :cx="geo.current.px" :cy="geo.current.py" r="4.4" class="optchart__cursor-dot" />
      </g>

      <!-- 轴名 -->
      <text :x="geo.padL + geo.plotW" :y="geo.padTop + geo.plotH + 31" text-anchor="end" class="optchart__axisname">
        {{ variable }}{{ problem.unit ? ` / ${problem.unit}` : '' }}
      </text>
      <text :x="geo.padL - 44" :y="geo.padTop - 10" class="optchart__axisname">
        {{ problem.scaleLabel || 'f' }}{{ valueUnit ? ` / ${valueUnit}` : '' }}
      </text>
    </svg>
  </div>
</template>

<style scoped>
.optchart {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 260px;
  background: var(--paper);
  touch-action: none;
  cursor: crosshair;
}

.optchart__svg {
  display: block;
  width: 100%;
  height: 100%;
}

.optchart__band {
  pointer-events: none;
}

.optchart__grid line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.optchart__grid text {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-400);
}

.optchart__axis {
  stroke: var(--ink-300);
  stroke-width: 1.2;
}

.optchart__curve {
  fill: none;
  stroke: var(--curve-1);
  stroke-width: 2.4;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.optchart__derivative {
  fill: none;
  stroke: var(--curve-2);
  stroke-width: 1.6;
  stroke-dasharray: 6 4;
  opacity: 0.85;
}

.optchart__tangent {
  stroke: var(--curve-4);
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
}

.optchart__dot {
  fill: var(--paper);
  stroke: var(--ink-400);
  stroke-width: 1.8;
}

.optchart__dot.is-min {
  stroke: var(--curve-1);
}

.optchart__dot.is-max {
  stroke: var(--curve-2);
}

.optchart__dot.is-neither {
  stroke: var(--ink-400);
  stroke-dasharray: 2 2;
}

.optchart__dot.is-singular {
  stroke: var(--curve-4);
}

.optchart__dot.is-endpoint {
  stroke: var(--curve-5);
}

.optchart__dot.is-best {
  fill: var(--ok);
  stroke: var(--ok);
  stroke-width: 2.2;
}

.optchart__ptlabel {
  font-size: 9.5px;
  font-weight: 600;
  fill: var(--ink-600);
}

.optchart__cursor-line {
  stroke: var(--ink-700);
  stroke-width: 1.1;
  stroke-dasharray: 4 3;
  opacity: 0.75;
}

.optchart__cursor-dot {
  fill: var(--ink-800);
}

.optchart__axisname {
  font-family: var(--font-mono);
  font-size: 10px;
  fill: var(--ink-500);
}
</style>
