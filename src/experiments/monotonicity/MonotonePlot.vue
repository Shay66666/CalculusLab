<script setup>
/**
 * 单调性与极值 · 主图
 *
 * 上图：f，单调区间底色 + 极值标记；
 * 中图：f′，零线清晰可见，符号切换处直接对齐上图；
 * 下图（可选）：f″，用来说明「f′ 递增 ⇒ f 凹」。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frames: { type: Object, required: true },
  preset: { type: Object, required: true },
  criticals: { type: Array, default: () => [] },
  intervals: { type: Array, default: () => [] },
  showDdf: { type: Boolean, default: false }
})

const top = computed(() => props.frames.top)
const mid = computed(() => props.frames.mid)
const bot = computed(() => props.frames.bottom)

const topBands = computed(() =>
  props.intervals.map((i) => ({
    x: top.value.x.a.to(i.from),
    w: Math.max(0.5, top.value.x.a.to(i.to) - top.value.x.a.to(i.from)),
    tone: i.kind === 'inc' ? 'pos' : i.kind === 'dec' ? 'neg' : 'flat'
  }))
)

const topMarkers = computed(() =>
  props.criticals.map((c) => ({
    px: top.value.x.a.to(c.x),
    py: Number.isFinite(c.y) ? top.value.y.a.to(c.y) : null,
    tone: c.kind === 'max' ? 'max' : c.kind === 'min' ? 'min' : 'crit',
    kind: c.kind === 'flat' ? 'ring' : 'point'
  })).filter((m) => m.py !== null)
)

const topLabels = computed(() =>
  props.criticals
    .map((c) => {
      if (!Number.isFinite(c.y)) return null
      return {
        x: top.value.x.a.to(c.x) + 5,
        y: top.value.y.a.to(c.y) + (c.kind === 'min' ? 16 : -8),
        text: `${c.kind === 'max' ? '极大' : c.kind === 'min' ? '极小' : '驻点'} ${fmtTick(c.x)}`,
        anchor: 'start',
        tone: c.kind === 'max' ? 'max' : c.kind === 'min' ? 'min' : 'crit',
        size: 9.5
      }
    })
    .filter(Boolean)
)

const midMarkers = computed(() =>
  props.criticals.map((c) => ({ px: mid.value.x.a.to(c.x), py: mid.value.y.a.to(0), tone: 'crit', kind: 'cross' }))
)

/** 上图与中图的联动竖线：每个临界点一条 */
const linkGuides = computed(() => {
  const out = []
  for (const c of props.criticals) {
    const px = top.value.x.a.to(c.x)
    out.push({ x1: px, x2: px, y1: props.frames.top.y0, y2: props.frames.top.y0 + props.frames.top.h, tone: 'ghost', dash: true, opacity: 0.5 })
    out.push({ x1: px, x2: px, y1: props.frames.mid.y0, y2: props.frames.mid.y0 + props.frames.mid.h, tone: 'ghost', dash: true, opacity: 0.5 })
  }
  return out
})

const zeroGuides = computed(() => {
  const out = []
  const m = mid.value
  if (m.y.min < 0 && m.y.max > 0) {
    out.push({ x1: m.x.a.to(m.x.min), x2: m.x.a.to(m.x.max), y1: m.y.a.to(0), y2: m.y.a.to(0), tone: 'crit', width: 1.1, opacity: 0.6 })
  }
  const b = bot.value
  if (b && b.y.min < 0 && b.y.max > 0) {
    out.push({ x1: b.x.a.to(b.x.min), x2: b.x.a.to(b.x.max), y1: b.y.a.to(0), y2: b.y.a.to(0), tone: 'inflection', width: 1.1, opacity: 0.6 })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: 'f(x)' },
  { tone: 'df', label: 'f′(x)' },
  ...(props.showDdf ? [{ tone: 'ddf', label: 'f″(x)' }] : [])
])
/** 子图的外框（top / height 等）由内核层一并给出，这里直接透传 */
const topFrame = computed(() => top.value)
const midFrame = computed(() => mid.value)
const botFrame = computed(() => bot.value)

</script>

<template>
  <div class="mono">
    <div class="mono__top">
      <span class="mono__tag">f</span>
      <DerivativeAppPlot
        :frame="topFrame"
        :curves="[{ points: top.line, tone: 'f' }]"
        :bands="topBands"
        :guides="linkGuides"
        :markers="topMarkers"
        :labels="topLabels"
        :show-x-axis="!showDdf"
      />
    </div>
    <div class="mono__mid">
      <span class="mono__tag mono__tag--df">f′</span>
      <DerivativeAppPlot
        :frame="midFrame"
        :curves="[{ points: mid.line, tone: 'df' }]"
        :guides="zeroGuides"
        :markers="midMarkers"
        :show-x-axis="!showDdf"
      />
    </div>
    <div v-if="showDdf && bot && bot.line" class="mono__bot">
      <span class="mono__tag mono__tag--ddf">f″</span>
      <DerivativeAppPlot :frame="botFrame" :curves="[{ points: bot.line, tone: 'ddf' }]" :guides="zeroGuides" x-label="x" />
    </div>
    <div class="mono__legend">
      <span v-for="(it, i) in legend" :key="i" class="mono__legend-item">
        <i :class="`is-${it.tone}`" />{{ it.label }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.mono {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.mono__top {
  flex: 1.35;
  min-height: 0;
  position: relative;
}
.mono__mid {
  flex: 1;
  min-height: 0;
  position: relative;
  border-top: 1px solid var(--line-soft);
}
.mono__bot {
  flex: 1;
  min-height: 0;
  position: relative;
  border-top: 1px solid var(--line-soft);
}
.mono__tag {
  position: absolute;
  left: 8px;
  top: 5px;
  z-index: 3;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  background: rgba(255, 255, 255, 0.8);
  padding: 0 4px;
  border-radius: 3px;
  pointer-events: none;
}
.mono__tag--df {
  color: var(--curve-2);
}
.mono__tag--ddf {
  color: var(--curve-4);
}
.mono__legend {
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
.mono__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.mono__legend-item i {
  width: 9px;
  height: 3px;
  border-radius: 2px;
}
.mono__legend-item i.is-f {
  background: #2f5fe0;
}
.mono__legend-item i.is-df {
  background: #e8590c;
}
.mono__legend-item i.is-ddf {
  background: #9c36b5;
}
</style>
