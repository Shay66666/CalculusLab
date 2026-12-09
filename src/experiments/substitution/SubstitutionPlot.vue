<script setup>
/**
 * 换元积分 · 双图（x 坐标 / t 坐标）
 *
 * 上图：f(x) 在 x 轴上；下图：f(φ(t))·φ′(t) 在 t 轴上。
 * 两张图的**面积应当相等** —— 这就是换元公式在说的事。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frames: { type: Object, required: true },
  preset: { type: Object, required: true },
  xEnds: { type: Object, required: true }
})

const top = computed(() => props.frames.top)
const bottom = computed(() => props.frames.bottom)

/** 上图：x 区间 [xLo, xHi] 的阴影（对应 t 区间映射过来的） */
const topBands = computed(() => {
  const f = props.frames.top
  if (!f || props.xEnds.lo === null || props.xEnds.hi === null) return []
  const x1 = f.x.a.to(props.xEnds.lo)
  const x2 = f.x.a.to(props.xEnds.hi)
  return [{ x: Math.min(x1, x2), w: Math.max(0.6, Math.abs(x2 - x1)), tone: 'up' }]
})

const bottomBands = computed(() => {
  const f = props.frames.bottom
  if (!f) return []
  return [{ x: f.x.a.to(f.x.min), w: f.x.a.to(f.x.max) - f.x.a.to(f.x.min), tone: 'pos' }]
})

/** 把 t 区间上的采样点按 φ 映到 x 轴，画成对应关系的“投影线” */
const linkGuides = computed(() => {
  const pairs = props.frames.pairs ?? []
  const t = props.frames.top
  const b = props.frames.bottom
  if (!t || !b) return []
  const out = []
  const step = Math.max(1, Math.round(pairs.length / 6))
  for (let i = 0; i < pairs.length; i += step) {
    const p = pairs[i]
    if (p.x === null || p.g === null) continue
    out.push({ x1: t.x.a.to(p.x), x2: b.x.a.to(p.t), y1: t.height - t.bottom, y2: 0, tone: 'ghost', dash: true, opacity: 0.28 })
  }
  return out
})

const topLegend = computed(() => [{ tone: 'f', label: 'f(x)' }])
const bottomLegend = computed(() => [{ tone: 'df', label: "f(φ(t))·φ′(t)" }])
</script>

<template>
  <div class="sub">
    <div class="sub__pane">
      <span class="sub__tag">x 坐标：f(x)</span>
      <DerivativeAppPlot :frame="top" :curves="[{ points: top.line, tone: 'f' }]" :bands="topBands" :legend="topLegend" />
    </div>
    <div class="sub__pane sub__pane--bottom">
      <span class="sub__tag sub__tag--t">t 坐标：f(φ(t))·φ′(t)</span>
      <DerivativeAppPlot
        :frame="bottom"
        :curves="[{ points: bottom.line, tone: 'df' }]"
        :bands="bottomBands"
        :guides="linkGuides"
        :legend="bottomLegend"
        x-label="t"
      />
    </div>
  </div>
</template>

<style scoped>
.sub {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.sub__pane {
  flex: 1;
  min-height: 0;
  position: relative;
}
.sub__pane--bottom {
  border-top: 1px solid var(--line-soft);
}
.sub__tag {
  position: absolute;
  left: 8px;
  top: 5px;
  z-index: 3;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.84);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  color: var(--accent-ink);
  pointer-events: none;
}
.sub__tag--t {
  color: var(--curve-2);
}
</style>
