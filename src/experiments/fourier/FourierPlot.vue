<script setup>
/**
 * 傅里叶 · 主图：目标方波（断开画）+ 部分和 + 跳变点标记
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'

const props = defineProps({
  frame: { type: Object, required: true },
  x0: { type: Number, required: true },
  atX: { type: Object, required: true },
  gibbs: { type: Object, required: true }
})

const curves = computed(() => [
  ...props.frame.targets.map((d) => ({ points: d, tone: 'f' })),
  { points: props.frame.partial, tone: 'poly' }
])

/** 跳变点：x = kπ（在视窗内的那些） */
const guides = computed(() => {
  const f = props.frame
  const out = []
  const kMin = Math.ceil(f.x.min / Math.PI)
  const kMax = Math.floor(f.x.max / Math.PI)
  for (let k = kMin; k <= kMax; k += 1) {
    const x = k * Math.PI
    out.push({ x1: f.x.a.to(x), x2: f.x.a.to(x), y1: f.top, y2: f.height - f.bottom, tone: 'ghost', dash: true, opacity: 0.45 })
  }
  return out
})

const markers = computed(() => {
  const f = props.frame
  const out = []
  // 第一个正跳变点上的吉布斯峰值（如果落在视窗内）
  const g = props.gibbs
  if (Number.isFinite(g.peak) && Number.isFinite(g.x) && g.x >= f.x.min && g.x <= f.x.max) {
    out.push({ px: f.x.a.to(g.x), py: f.y.a.to(g.peak), tone: 'inflection', kind: 'ring', r: 3.6 })
  }
  if (Number.isFinite(props.atX.partial)) {
    out.push({ px: f.x.a.to(props.x0), py: f.y.a.to(props.atX.partial), tone: 'crit' })
  }
  return out
})

const labels = computed(() => {
  const f = props.frame
  const out = []
  if (Number.isFinite(props.gibbs.peak) && props.gibbs.x >= f.x.min && props.gibbs.x <= f.x.max) {
    out.push({
      x: f.x.a.to(props.gibbs.x) + 6,
      y: f.y.a.to(props.gibbs.peak) - 6,
      text: `峰值 ${props.gibbs.peak.toFixed(3)}`,
      anchor: 'start',
      tone: 'inflection',
      size: 9
    })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: '目标方波' },
  { tone: 'poly', label: '部分和 S_N' }
])
</script>

<template>
  <DerivativeAppPlot :frame="frame" :curves="curves" :guides="guides" :markers="markers" :labels="labels" :legend="legend" x-label="x" />
</template>
