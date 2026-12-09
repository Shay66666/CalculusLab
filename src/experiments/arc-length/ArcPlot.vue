<script setup>
/**
 * 弧长 · 主图（曲线 + 折线逼近 + 绕轴旋转的半径提示）
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'

const props = defineProps({
  frame: { type: Object, required: true },
  showPoly: { type: Boolean, default: true },
  showSurface: { type: Boolean, default: false }
})

const curves = computed(() => {
  const out = [{ points: props.frame.curve, tone: 'f' }]
  if (props.showPoly && props.frame.polyline) out.push({ points: props.frame.polyline, tone: 'poly', width: 1.3, dash: true })
  return out
})

/** 绕轴旋转：把每一段折线端点连到轴上，示意「半径」 */
const guides = computed(() => {
  const f = props.frame
  if (!props.showSurface) return []
  const out = []
  const axisY = f.y.min < 0 && f.y.max > 0 ? f.y.a.to(0) : f.height - f.bottom
  const pts = (props.frame.polyline || '').match(/[ML]([\d.]+),([\d.]+)/g) ?? []
  const step = Math.max(1, Math.round(pts.length / 10))
  for (let i = 0; i < pts.length; i += step) {
    const m = pts[i].match(/([\d.]+),([\d.]+)/)
    if (!m) continue
    out.push({ x1: Number(m[1]), x2: Number(m[1]), y1: Number(m[2]), y2: axisY, tone: 'ddf', width: 1, opacity: 0.55, dash: true })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: '曲线 y = f(x)' },
  ...(props.showPoly ? [{ tone: 'poly', label: '折线逼近', dash: true }] : []),
  ...(props.showSurface ? [{ tone: 'ddf', label: '旋转半径 |y|', dash: true }] : [])
])
</script>

<template>
  <DerivativeAppPlot :frame="frame" :curves="curves" :guides="guides" :legend="legend" x-label="x" />
</template>
