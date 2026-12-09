<script setup>
/**
 * 凹凸性与拐点 · 主图
 *
 * 与单调性实验同一套三层结构，只是第二层换成 f″：
 *   上：f，凹区间 / 凸区间用不同底色，拐点打标记；
 *   中：f″，穿零点与上图拐点用竖线对齐；
 *   下（可选）：f′，用来说明「f″ > 0 ⇔ f′ 递增」。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frames: { type: Object, required: true },
  segments: { type: Array, default: () => [] },
  inflections: { type: Array, default: () => [] },
  extrema: { type: Array, default: () => [] },
  showDf: { type: Boolean, default: false }
})

const top = computed(() => props.frames.top)
const mid = computed(() => props.frames.mid)
const bot = computed(() => props.frames.bottom)

const topBands = computed(() =>
  props.segments.map((s) => ({
    x: top.value.x.a.to(s.from),
    w: Math.max(0.5, top.value.x.a.to(s.to) - top.value.x.a.to(s.from)),
    tone: s.concavity === 'up' ? 'up' : s.concavity === 'down' ? 'down' : 'flat'
  }))
)

const accepted = computed(() => props.inflections.filter((i) => i.isInflection))
const rejected = computed(() => props.inflections.filter((i) => !i.isInflection))

const topMarkers = computed(() => [
  ...accepted.value
    .filter((i) => Number.isFinite(i.y))
    .map((i) => ({ px: top.value.x.a.to(i.x), py: top.value.y.a.to(i.y), tone: 'inflection', kind: 'ring', r: 4.6 })),
  ...rejected.value
    .filter((i) => Number.isFinite(i.y))
    .map((i) => ({ px: top.value.x.a.to(i.x), py: top.value.y.a.to(i.y), tone: 'crit', kind: 'cross', r: 4 }))
])

const topLabels = computed(() => [
  ...accepted.value
    .filter((i) => Number.isFinite(i.y))
    .map((i) => ({
      x: top.value.x.a.to(i.x) + 7,
      y: top.value.y.a.to(i.y) - 6,
      text: `拐点 ${fmtTick(i.x)}`,
      anchor: 'start',
      tone: 'inflection',
      size: 9.5
    })),
  ...rejected.value
    .filter((i) => Number.isFinite(i.y))
    .map((i) => ({
      x: top.value.x.a.to(i.x) + 7,
      y: top.value.y.a.to(i.y) + 14,
      text: `f″=0 但非拐点`,
      anchor: 'start',
      tone: 'crit',
      size: 9
    }))
])

/** 三段竖线对齐：上图拐点、中图 f″ 零点 */
const linkGuides = computed(() => {
  const out = []
  for (const c of props.inflections) {
    const px = top.value.x.a.to(c.x)
    const tone = c.isInflection ? 'inflection' : 'crit'
    out.push({ x1: px, x2: px, y1: props.frames.top.y0, y2: props.frames.top.y0 + props.frames.top.h, tone, dash: true, opacity: 0.45 })
    out.push({ x1: px, x2: px, y1: props.frames.mid.y0, y2: props.frames.mid.y0 + props.frames.mid.h, tone, dash: true, opacity: 0.45 })
  }
  return out
})

const zeroLines = computed(() => {
  const out = []
  const m = mid.value
  if (m.y.min < 0 && m.y.max > 0) {
    out.push({ x1: m.x.a.to(m.x.min), x2: m.x.a.to(m.x.max), y1: m.y.a.to(0), y2: m.y.a.to(0), tone: 'crit', width: 1.1, opacity: 0.6 })
  }
  const b = bot.value
  if (b && b.y.min < 0 && b.y.max > 0) {
    out.push({ x1: b.x.a.to(b.x.min), x2: b.x.a.to(b.x.max), y1: b.y.a.to(0), y2: b.y.a.to(0), tone: 'df', width: 1, opacity: 0.5 })
  }
  return out
})

const midMarkers = computed(() =>
  props.inflections.map((c) => ({ px: mid.value.x.a.to(c.x), py: mid.value.y.a.to(0), tone: c.isInflection ? 'inflection' : 'crit', kind: 'cross' }))
)
/** 子图的外框（top / height 等）由内核层一并给出，这里直接透传 */
const topFrame = computed(() => top.value)
const midFrame = computed(() => mid.value)
const botFrame = computed(() => bot.value)

</script>

<template>
  <div class="cv">
    <div class="cv__top">
      <span class="cv__tag">f</span>
      <DerivativeAppPlot
        :frame="topFrame"
        :curves="[{ points: top.line, tone: 'f' }]"
        :bands="topBands"
        :guides="linkGuides"
        :markers="topMarkers"
        :labels="topLabels"
        :show-x-axis="!showDf"
      />
    </div>
    <div class="cv__mid">
      <span class="cv__tag cv__tag--ddf">f″</span>
      <DerivativeAppPlot
        :frame="midFrame"
        :curves="[{ points: mid.line, tone: 'ddf' }]"
        :guides="zeroLines"
        :markers="midMarkers"
        :show-x-axis="!showDf"
      />
    </div>
    <div v-if="showDf && bot" class="cv__bot">
      <span class="cv__tag cv__tag--df">f′</span>
      <DerivativeAppPlot :frame="botFrame" :curves="[{ points: bot.line, tone: 'df' }]" :guides="zeroLines" x-label="x" />
    </div>
    <div class="cv__legend">
      <span class="cv__legend-item"><i class="is-up" />凹（∪）</span>
      <span class="cv__legend-item"><i class="is-down" />凸（∩）</span>
      <span class="cv__legend-item"><i class="is-inf" />拐点</span>
    </div>
  </div>
</template>

<style scoped>
.cv {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.cv__top {
  flex: 1.35;
  min-height: 0;
  position: relative;
}
.cv__mid {
  flex: 1;
  min-height: 0;
  position: relative;
  border-top: 1px solid var(--line-soft);
}
.cv__bot {
  flex: 1;
  min-height: 0;
  position: relative;
  border-top: 1px solid var(--line-soft);
}
.cv__tag {
  position: absolute;
  left: 8px;
  top: 5px;
  z-index: 3;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.8);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  pointer-events: none;
}
.cv__tag--ddf {
  color: var(--curve-4);
}
.cv__tag--df {
  color: var(--curve-2);
}
.cv__legend {
  position: absolute;
  right: 10px;
  bottom: 4px;
  display: flex;
  gap: 8px;
  padding: 3px 7px;
  border-radius: var(--r-xs);
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--line-soft);
  pointer-events: none;
}
.cv__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.cv__legend-item i {
  width: 10px;
  height: 8px;
  border-radius: 2px;
  border: 1px solid var(--line);
}
.cv__legend-item i.is-up {
  background: rgba(47, 95, 224, 0.16);
}
.cv__legend-item i.is-down {
  background: rgba(232, 89, 12, 0.18);
}
.cv__legend-item i.is-inf {
  background: transparent;
  border: 2px solid var(--curve-4);
  border-radius: 50%;
  width: 9px;
  height: 9px;
}
</style>
