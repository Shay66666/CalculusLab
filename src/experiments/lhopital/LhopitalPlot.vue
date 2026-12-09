<script setup>
/**
 * 洛必达法则 · 主图
 *
 * 两条比值曲线 + 理论极限的水平虚线（明确标注「解析结果」）。
 * 逼近轨迹在图上用一串小点画出：越靠近 x₀ 越密。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frame: { type: Object, required: true },
  preset: { type: Object, required: true },
  rows: { type: Array, default: () => [] }
})

const curves = computed(() => [
  { points: props.frame.ratioLine, tone: 'f' },
  { points: props.frame.derivLine, tone: 'df', dash: true }
])

const guides = computed(() => {
  const f = props.frame
  const out = []
  const L = props.preset.limit
  if (Number.isFinite(L)) {
    out.push({ x1: f.x.a.to(f.x.min), x2: f.x.a.to(f.x.max), y1: f.y.a.to(L), y2: f.y.a.to(L), tone: 'ghost', dash: true, width: 1.2, opacity: 0.8 })
  }
  const x0 = props.preset.x0
  if (x0 >= f.x.min && x0 <= f.x.max) {
    out.push({ x1: f.x.a.to(x0), x2: f.x.a.to(x0), y1: f.top, y2: f.height - f.bottom, tone: 'ghost', dash: true, opacity: 0.6 })
  }
  return out
})

const markers = computed(() => {
  const f = props.frame
  const out = []
  for (const r of props.rows) {
    const inView = r.x >= f.x.min && r.x <= f.x.max
    if (!inView) continue
    if (Number.isFinite(r.ratio)) {
      out.push({ px: f.x.a.to(r.x), py: f.y.a.to(r.ratio), tone: 'point', r: 2.1 })
    }
    if (Number.isFinite(r.ratioDeriv)) {
      out.push({ px: f.x.a.to(r.x), py: f.y.a.to(r.ratioDeriv), tone: 'crit', r: 2.1 })
    }
  }
  return out
})

const labels = computed(() => {
  const f = props.frame
  const out = []
  const L = props.preset.limit
  if (Number.isFinite(L)) {
    out.push({ x: f.width - f.right - 4, y: f.y.a.to(L) - 4, text: `解析极限 ${fmtTick(L)}`, anchor: 'end', tone: 'muted', size: 9 })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: 'f(x)/g(x)' },
  { tone: 'df', label: 'f′(x)/g′(x)', dash: true }
])
</script>

<template>
  <div class="lhp">
    <DerivativeAppPlot
      :frame="frame"
      :curves="curves"
      :guides="guides"
      :markers="markers"
      :labels="labels"
      :legend="legend"
      x-label="x"
    />
  </div>
</template>

<style scoped>
.lhp {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
</style>
