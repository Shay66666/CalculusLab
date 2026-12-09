<script setup>
/**
 * 泰勒多项式 · 主图
 *
 * 上图：f(x) 与 Tₙ(x) 叠加，画考察点的误差竖条；
 * 下图：误差曲线 |f − Tₙ|（只画 f 有定义的地方）。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick, ticksOf } from '@/graphics/calculusGeometry'

const props = defineProps({
  frame: { type: Object, required: true },
  probeX: { type: Number, required: true },
  probe: { type: Object, required: true },
  order: { type: Number, required: true },
  x0: { type: Number, default: 0 },
  mode: { type: String, default: 'both' }
})

const topFrame = computed(() => props.frame)

/* ---------------------------------------------------------- 上图 */

const topCurves = computed(() => {
  const f = props.frame
  if (!f) return []
  const out = [{ points: f.fLine, tone: 'f' }]
  if (props.mode !== 'error') out.push({ points: f.tLine, tone: 'poly' })
  return out.filter((c) => c.points)
})

const topMarkers = computed(() => {
  const f = props.frame
  const p = props.probe
  if (!f || !p || !Number.isFinite(p.f)) return []
  return [
    { px: f.x.a.to(props.probeX), py: f.y.a.to(p.f), tone: 'point' },
    ...(Number.isFinite(p.t) ? [{ px: f.x.a.to(props.probeX), py: f.y.a.to(p.t), tone: 'inflection', kind: 'ring', r: 3.6 }] : [])
  ]
})

const topGuides = computed(() => {
  const f = props.frame
  const p = props.probe
  if (!f || !p || !Number.isFinite(p.f) || !Number.isFinite(p.t)) return []
  const px = f.x.a.to(props.probeX)
  return [
    { x1: px, x2: px, y1: f.y.a.to(p.f), y2: f.y.a.to(p.t), tone: 'err', width: 2.4, opacity: 0.75 }
  ]
})

const topLabels = computed(() => {
  const f = props.frame
  const p = props.probe
  if (!f || !p || !Number.isFinite(p.f) || !Number.isFinite(p.t)) return []
  const px = f.x.a.to(props.probeX)
  const y1 = f.y.a.to(p.f)
  const y2 = f.y.a.to(p.t)
  return [
    { x: px + 6, y: (y1 + y2) / 2, text: `误差 ${p.err?.toExponential?.(1) ?? '—'}`, anchor: 'start', tone: 'inflection', size: 9 },
    { x: f.x.a.to(props.x0), y: f.y.min < 0 && f.y.max > 0 ? f.y.a.to(0) - 5 : f.height - f.bottom - 16, text: 'x₀（展开点）', anchor: 'middle', tone: 'muted', size: 9 }
  ]
})

/** 展开点的竖线 */
const x0Guide = computed(() => {
  const f = props.frame
  if (!f) return []
  return [{ x1: f.x.a.to(props.x0), x2: f.x.a.to(props.x0), y1: f.top, y2: f.height - f.bottom, tone: 'ghost', dash: true, opacity: 0.55 }]
})

const topLegend = computed(() => [
  { tone: 'f', label: 'f(x)' },
  { tone: 'poly', label: `T${props.order}(x)` }
])

/* ---------------------------------------------------------- 下图 */

const errFrame = computed(() => {
  const f = props.frame
  if (!f) return null
  return {
    width: f.width,
    height: Math.max(110, Math.round(f.height * 0.34)),
    left: f.left,
    right: f.right,
    top: 14,
    bottom: 26,
    x: f.x,
    y: f.ey
  }
})

const errTicks = computed(() => {
  const f = props.frame
  if (!f) return []
  return ticksOf(f.ey.min, f.ey.max, 4).map((v) => ({ v, py: f.ey.a.to(v) }))
})

const xTicks = computed(() => {
  const f = props.frame
  if (!f) return []
  return ticksOf(f.x.min, f.x.max, 8).map((v) => ({ v, px: f.x.a.to(v) }))
})
</script>

<template>
  <div class="tl">
    <div class="tl__top">
      <DerivativeAppPlot
        :frame="topFrame"
        :curves="topCurves"
        :markers="topMarkers"
        :guides="[...x0Guide, ...topGuides]"
        :labels="topLabels"
        :legend="topLegend"
        show-x-axis
        x-label="x"
      />
    </div>

    <div v-if="mode !== 'compare'" class="tl__bottom">
      <span class="tl__tag">|f(x) − T{{ order }}(x)|</span>
      <svg v-if="frame" class="tl__svg" :viewBox="`0 0 ${frame.width} ${errFrame.height}`" role="img">
        <rect :x="frame.left" :y="0" :width="frame.width - frame.left - frame.right" :height="errFrame.height" fill="rgba(156, 54, 181, 0.03)" />
        <template v-for="t in errTicks" :key="`e-${t.v}`">
          <line class="tl__gridline" :x1="frame.left" :x2="frame.width - frame.right" :y1="t.py" :y2="t.py" />
          <text class="tl__tick" :x="frame.left - 5" :y="t.py + 3" text-anchor="end">{{ fmtTick(t.v) }}</text>
        </template>
        <template v-for="t in xTicks" :key="`x-${t.v}`">
          <line class="tl__gridline" :x1="t.px" :x2="t.px" :y1="0" :y2="errFrame.height - errFrame.bottom" />
          <text class="tl__tick" :x="t.px" :y="errFrame.height - 8" text-anchor="middle">{{ fmtTick(t.v) }}</text>
        </template>
        <line class="tl__axis" :x1="frame.left" :x2="frame.width - frame.right" :y1="frame.ey.a.to(0)" :y2="frame.ey.a.to(0)" />
        <path class="tl__err" :d="frame.errLine" />
        <line
          v-if="Number.isFinite(probe.err)"
          class="tl__probe"
          :x1="frame.x.a.to(probeX)"
          :x2="frame.x.a.to(probeX)"
          :y1="frame.ey.a.to(0)"
          :y2="frame.ey.a.to(probe.err)"
        />
        <circle
          v-if="Number.isFinite(probe.err)"
          class="tl__dot"
          :cx="frame.x.a.to(probeX)"
          :cy="frame.ey.a.to(probe.err)"
          r="3.4"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.tl {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.tl__top {
  flex: 1;
  min-height: 0;
  position: relative;
}
.tl__bottom {
  position: relative;
  flex: none;
  height: 34%;
  min-height: 110px;
  border-top: 1px solid var(--line-soft);
  background: rgba(156, 54, 181, 0.02);
}
.tl__svg {
  display: block;
  width: 100%;
  height: 100%;
}
.tl__tag {
  position: absolute;
  left: 52px;
  top: 4px;
  z-index: 2;
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--curve-4);
  font-weight: 600;
  pointer-events: none;
}
.tl__gridline {
  stroke: var(--line-soft);
  stroke-width: 0.8;
}
.tl__tick {
  fill: var(--ink-400);
  font-size: 8px;
  font-family: var(--font-mono);
}
.tl__axis {
  stroke: var(--line-strong);
}
.tl__err {
  fill: none;
  stroke: var(--curve-4);
  stroke-width: 1.7;
  stroke-linejoin: round;
}
.tl__probe {
  stroke: var(--curve-4);
  stroke-width: 1;
  stroke-dasharray: 3 3;
  opacity: 0.7;
}
.tl__dot {
  fill: var(--curve-4);
  stroke: var(--paper);
  stroke-width: 1.2;
}
</style>
