<script setup>
/**
 * 数列极限 · ε-N 主图
 *
 * 只有这一个 SVG 负责「数列点 + 误差带 + 尾部区域」。
 * 数列点**画成离散圆点**，绝不连成曲线 —— 数列的定义域是离散的。
 */
import { computed } from 'vue'

import { fmtNum, niceTicks } from '@/graphics/limitsPainter'

const props = defineProps({
  geometry: { type: Object, default: null },
  points: { type: Array, default: () => [] },
  seq: { type: Object, required: true },
  eps: { type: Number, required: true },
  nThreshold: { type: Number, default: null },
  revealProgress: { type: Number, default: 0 }
})

const g = computed(() => props.geometry)

const yTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [lo, hi] = geo.yRange
  return niceTicks(lo, hi, 5).map((v) => ({ v, py: geo.sy.to(v) }))
})

const xTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [n0, n1] = geo.nRange
  const step = Math.max(1, Math.round((n1 - n0) / 8))
  const out = []
  for (let n = n0; n <= n1; n += step) out.push({ n, px: geo.sx.to(n) })
  return out
})

/** 尾部区域：n > N 的那一段 */
const tailBand = computed(() => {
  const geo = g.value
  const N = props.nThreshold
  if (!geo || !Number.isFinite(N)) return null
  const px = geo.sx.to(N)
  if (px < geo.padLeft - 1 || px > geo.padLeft + geo.plotW + 1) return null
  return { px, width: Math.max(0, geo.padLeft + geo.plotW - px) }
})

/** 哪些点落在误差带里 */
const pointViews = computed(() => {
  const geo = g.value
  if (!geo) return []
  const src = props.points.length ? props.points : geo.points
  const N = Number.isFinite(props.nThreshold) ? props.nThreshold : null
  return src.map((p) => ({
    ...p,
    inTail: N !== null ? p.n > N : null,
    // 视觉上区分：带内 / 带外
    tone: p.py === null ? 'bad' : p.inBand ? 'in' : 'out'
  }))
})
</script>

<template>
  <div class="seqplot">
    <svg v-if="g" class="seqplot__svg" :viewBox="`0 0 ${g.width} ${g.height}`" role="img">
      <defs>
        <clipPath id="seqplot-clip">
          <rect :x="g.padLeft" :y="g.padTop" :width="g.plotW" :height="g.plotH" />
        </clipPath>
      </defs>

      <!-- 尾部区域（n > N）-->
      <rect
        v-if="tailBand"
        class="seqplot__tail"
        :x="tailBand.px"
        :y="g.padTop"
        :width="tailBand.width"
        :height="g.plotH"
      />

      <!-- ε 误差带 -->
      <rect
        v-if="g.band"
        class="seqplot__band"
        :x="g.padLeft"
        :y="g.band.pyHi"
        :width="g.plotW"
        :height="Math.max(0, g.band.pyLo - g.band.pyHi)"
      />
      <line
        v-if="g.band"
        class="seqplot__band-edge"
        :x1="g.padLeft"
        :x2="g.padLeft + g.plotW"
        :y1="g.band.pyHi"
        :y2="g.band.pyHi"
      />
      <line
        v-if="g.band"
        class="seqplot__band-edge"
        :x1="g.padLeft"
        :x2="g.padLeft + g.plotW"
        :y1="g.band.pyLo"
        :y2="g.band.pyLo"
      />

      <!-- 极限水平线 -->
      <line
        v-if="g.limitY !== null"
        class="seqplot__limit"
        :x1="g.padLeft"
        :x2="g.padLeft + g.plotW"
        :y1="g.limitY"
        :y2="g.limitY"
      />

      <!-- 坐标轴 -->
      <line class="seqplot__axis" :x1="g.padLeft" :x2="g.padLeft + g.plotW" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH" />
      <line class="seqplot__axis" :x1="g.padLeft" :x2="g.padLeft" :y1="g.padTop" :y2="g.padTop + g.plotH" />

      <g class="seqplot__ticks">
        <template v-for="t in xTicks" :key="`x-${t.n}`">
          <line :x1="t.px" :x2="t.px" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH + 3" />
          <text :x="t.px" :y="g.padTop + g.plotH + 13" text-anchor="middle">{{ t.n }}</text>
        </template>
        <template v-for="t in yTicks" :key="`y-${t.v}`">
          <line :x1="g.padLeft - 3" :x2="g.padLeft" :y1="t.py" :y2="t.py" />
          <text :x="g.padLeft - 6" :y="t.py + 3" text-anchor="end">{{ fmtNum(t.v, 3) }}</text>
        </template>
      </g>

      <!-- N 竖线 -->
      <line
        v-if="tailBand"
        class="seqplot__n-line"
        :x1="tailBand.px"
        :x2="tailBand.px"
        :y1="g.padTop"
        :y2="g.padTop + g.plotH"
      />
      <text v-if="tailBand" class="seqplot__n-label" :x="tailBand.px + 3" :y="g.padTop + 11">N = {{ nThreshold }}</text>

      <!-- 数列点（离散，不连线）-->
      <g clip-path="url(#seqplot-clip)">
        <circle
          v-for="p in pointViews"
          :key="`p-${p.n}`"
          class="seqplot__dot"
          :class="[`is-${p.tone}`, { 'is-tail': p.inTail }]"
          :cx="p.px"
          :cy="p.py === null ? g.padTop + g.plotH : p.py"
          :r="p.inTail ? 2.6 : 3.2"
        />
      </g>

      <!-- 带标签 -->
      <text v-if="g.band" class="seqplot__tag" :x="g.padLeft + g.plotW - 4" :y="g.band.pyHi - 4" text-anchor="end">
        L + ε = {{ fmtNum(g.band.hi, 4) }}
      </text>
      <text v-if="g.band" class="seqplot__tag" :x="g.padLeft + g.plotW - 4" :y="g.band.pyLo + 12" text-anchor="end">
        L − ε = {{ fmtNum(g.band.lo, 4) }}
      </text>
      <text v-if="g.limitY !== null" class="seqplot__tag seqplot__tag--limit" :x="g.padLeft + 4" :y="g.limitY - 4">
        L = {{ fmtNum(seq.limit, 4) }}
      </text>
    </svg>
    <p v-else class="seqplot__empty">正在准备绘图…</p>
  </div>
</template>

<style scoped>
.seqplot {
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.seqplot__svg {
  width: 100%;
  height: 100%;
  display: block;
}
.seqplot__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-500);
  font-size: 11px;
}
.seqplot__tail {
  fill: var(--accent-soft);
  opacity: 0.45;
}
.seqplot__band {
  fill: var(--ok-soft);
  opacity: 0.55;
}
.seqplot__band-edge {
  stroke: var(--ok);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  opacity: 0.8;
}
.seqplot__limit {
  stroke: var(--ink-700);
  stroke-width: 1.2;
  stroke-dasharray: 6 4;
}
.seqplot__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.seqplot__ticks text {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.seqplot__ticks line {
  stroke: var(--line-strong);
}
.seqplot__n-line {
  stroke: var(--accent);
  stroke-width: 1.4;
}
.seqplot__n-label {
  fill: var(--accent);
  font-size: 9.5px;
  font-weight: 600;
  font-family: var(--font-mono);
}
.seqplot__dot {
  stroke: var(--paper);
  stroke-width: 0.8;
}
.seqplot__dot.is-in {
  fill: var(--ok);
}
.seqplot__dot.is-out {
  fill: var(--danger);
}
.seqplot__dot.is-bad {
  fill: var(--ink-500);
}
.seqplot__dot.is-tail {
  opacity: 0.9;
}
.seqplot__tag {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.seqplot__tag--limit {
  fill: var(--ink-700);
  font-weight: 600;
}
</style>
