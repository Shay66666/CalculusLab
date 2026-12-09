<script setup>
/**
 * 幂级数 · 主图：目标函数 + 当前部分和 + 上一步部分和 + 收敛区间底纹
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'

const props = defineProps({
  frame: { type: Object, required: true },
  preset: { type: Object, required: true },
  x0: { type: Number, required: true },
  atX: { type: Object, required: true }
})

const curves = computed(() => {
  const out = [{ points: props.frame.target, tone: 'f' }]
  if (props.frame.prev) out.push({ points: props.frame.prev, tone: 'ghost', dash: true, width: 1.2 })
  if (props.frame.partial) out.push({ points: props.frame.partial, tone: 'poly' })
  return out
})

/** 收敛区间：开区间用底纹，端点单独标 */
const bands = computed(() => {
  const f = props.frame
  const p = props.preset
  if (!Number.isFinite(p.radius)) {
    return [{ x: f.x.a.to(f.x.min), w: f.x.a.to(f.x.max) - f.x.a.to(f.x.min), tone: 'pos' }]
  }
  const lo = Math.max(p.center - p.radius, f.x.min)
  const hi = Math.min(p.center + p.radius, f.x.max)
  if (!(hi > lo)) return []
  return [{ x: f.x.a.to(lo), w: f.x.a.to(hi) - f.x.a.to(lo), tone: 'pos' }]
})

const markers = computed(() => {
  const f = props.frame
  const out = []
  // 考察点
  if (Number.isFinite(props.atX.partial)) {
    out.push({ px: f.x.a.to(props.x0), py: f.y.a.to(props.atX.partial), tone: 'crit', kind: 'point' })
  }
  // 端点
  for (const e of props.preset.endpoints ?? []) {
    if (e.x < f.x.min || e.x > f.x.max) continue
    out.push({ px: f.x.a.to(e.x), py: f.y.a.to(0), tone: 'inflection', kind: 'cross' })
  }
  return out
})

const labels = computed(() => {
  const f = props.frame
  const out = []
  for (const e of props.preset.endpoints ?? []) {
    if (e.x < f.x.min || e.x > f.x.max) continue
    out.push({
      x: f.x.a.to(e.x),
      y: f.height - f.bottom - 6,
      text: `${e.label}：${e.converge ? '收敛' : '发散'}`,
      anchor: 'middle',
      tone: e.converge ? 'min' : 'max',
      size: 9
    })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: '目标函数' },
  { tone: 'poly', label: `部分和 S_N` },
  { tone: 'ghost', label: '上一步 S_{N−1}', dash: true }
])
</script>

<template>
  <DerivativeAppPlot :frame="frame" :curves="curves" :bands="bands" :markers="markers" :labels="labels" :legend="legend" x-label="x" />
</template>
