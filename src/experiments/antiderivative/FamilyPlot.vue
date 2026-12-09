<script setup>
/**
 * 原函数族与积分曲线 · 主图
 *
 * 两条淡色曲线是族的两端（C 取范围的上下限），中间那条是当前 C 对应的曲线。
 * 1/x 这类预设分两支画：左支用 C_b，右支用 C，**两支之间不连线**。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frame: { type: Object, required: true },
  preset: { type: Object, required: true },
  x0: { type: Number, required: true },
  /** 当前曲线在 x₀ 处的函数值（F(x₀) + C） */
  fValueUpper: { type: Number, default: null },
  fValue: { type: Number, default: null }
})

const curves = computed(() => [
  ...props.frame.ghost.map((g) => ({ points: g.path, tone: 'ghost', width: 1.2, dash: true })),
  ...props.frame.main.map((g) => ({ points: g.path, tone: g.kind === 'left' ? 'df' : 'f' }))
])

/** 当前点与其切线：斜率 = f(x₀) */
const guides = computed(() => {
  const f = props.frame
  if (!Number.isFinite(props.fValue) || !Number.isFinite(props.fValueUpper)) return []
  const k = props.fValue
  const y = props.fValueUpper
  const x1 = Math.max(f.x.min, props.x0 - (f.x.max - f.x.min) * 0.18)
  const x2 = Math.min(f.x.max, props.x0 + (f.x.max - f.x.min) * 0.18)
  return [
    {
      x1: f.x.a.to(x1),
      y1: f.y.a.to(y + k * (x1 - props.x0)),
      x2: f.x.a.to(x2),
      y2: f.y.a.to(y + k * (x2 - props.x0)),
      tone: 'poly',
      width: 1.6
    },
    { x1: f.x.a.to(props.x0), x2: f.x.a.to(props.x0), y1: f.top, y2: f.height - f.bottom, tone: 'ghost', dash: true, opacity: 0.5 }
  ]
})

const markers = computed(() => {
  const f = props.frame
  if (!Number.isFinite(props.fValueUpper)) return []
  return [{ px: f.x.a.to(props.x0), py: f.y.a.to(props.fValueUpper), tone: 'point' }]
})

const labels = computed(() => {
  const f = props.frame
  const out = []
  if (Number.isFinite(props.fValueUpper)) {
    out.push({
      x: f.x.a.to(props.x0) + 6,
      y: f.y.a.to(props.fValueUpper) - 8,
      text: `斜率 f(x₀) = ${Number(props.fValue).toFixed(3)}`,
      anchor: 'start',
      tone: 'crit',
      size: 9.5
    })
  }
  return out
})
</script>

<template>
  <DerivativeAppPlot
    :frame="frame"
    :curves="curves"
    :guides="guides"
    :markers="markers"
    :labels="labels"
    :legend="[
      { tone: 'f', label: 'F(x) + C（当前）' },
      { tone: 'df', label: '另一支（C_b）' },
      { tone: 'ghost', label: '族的边界 C_min / C_max', dash: true }
    ]"
    x-label="x"
  />
</template>
