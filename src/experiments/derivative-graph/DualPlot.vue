<script setup>
/**
 * 原函数与导函数联动 · 主图
 *
 * 上下两块面板共用同一条横轴，但**纵轴各自独立**：
 * f 的量级和 f′ 的量级往往差好几个数量级（x² 与 2x），
 * 共用纵轴会让其中一条变成直线。
 *
 * 联动点的两条竖虚线、切点、切线、导数值的横线都画在同一组几何里。
 */
import { computed } from 'vue'

import { fmtTick, ticksOf, toPolylines } from '@/graphics/calculusGeometry'
import { fmt } from '@/core/derivativeGraph'

const props = defineProps({
  panels: { type: Object, required: true },
  x0: { type: Number, required: true },
  show: { type: Object, required: true },
  legend: { type: Array, default: () => [] }
})

const top = computed(() => props.panels.top)
const bottom = computed(() => props.panels.bottom)

const clipId = (p) => `dg-clip-${p}-${Math.round(props.panels.width)}`

const topTicks = computed(() => {
  const p = top.value
  if (!p) return []
  return ticksOf(p.y.min, p.y.max, 4).map((v) => ({ v, py: p.y.a.to(v) }))
})
const bottomTicks = computed(() => {
  const p = bottom.value
  if (!p) return []
  return ticksOf(p.y.min, p.y.max, 4).map((v) => ({ v, py: p.y.a.to(v) }))
})
const xTicks = computed(() => {
  const p = top.value
  if (!p) return []
  return ticksOf(p.x.min, p.x.max, 8).map((v) => ({ v, px: p.x.a.to(v) }))
})

/** x₀ 处的两条竖线（上下图各一条） */
const x0Px = computed(() => top.value?.x.a.to(props.x0) ?? 0)

/** 切点坐标（上图） */
const tangent = computed(() => {
  const p = top.value
  if (!p || !p.point) return null
  if (!Number.isFinite(p.point.y)) return null
  return { px: p.x.a.to(p.point.x), py: p.y.a.to(p.point.y) }
})

/** 下图：导数值的水平虚线 + 落在曲线上的点 */
const derivMark = computed(() => {
  const p = bottom.value
  if (!p || !p.point) return null
  const { slope } = p.point
  if (!Number.isFinite(slope)) return null
  return { py: p.y.a.to(slope), px: p.x.a.to(props.x0), value: slope }
})

const zeroTop = computed(() => {
  const p = top.value
  if (!p || p.y.min > 0 || p.y.max < 0) return null
  return p.y.a.to(0)
})
const zeroBottom = computed(() => {
  const p = bottom.value
  if (!p || p.y.min > 0 || p.y.max < 0) return null
  return p.y.a.to(0)
})

/** 下图：f′ < 0 的区间用浅红底色（与单调性一一对应） */
const negBands = computed(() => {
  const p = bottom.value
  if (!p || !props.show.sign) return []
  return (p.negSegments ?? []).map((s) => ({
    x: p.x.a.to(s.from),
    w: Math.max(0.6, p.x.a.to(s.to) - p.x.a.to(s.from))
  }))
})

const fmtNum = (v, d = 4) => fmt(v, d)
</script>

<template>
  <div class="dg">
    <svg
      v-if="top && bottom"
      class="dg__svg"
      :viewBox="`0 0 ${panels.width} ${panels.height}`"
      role="img"
    >
      <defs>
        <clipPath :id="clipId('t')">
          <rect :x="top.x.a.to(top.x.min)" :y="top.y0" :width="top.w" :height="top.h" />
        </clipPath>
        <clipPath :id="clipId('b')">
          <rect :x="bottom.x.a.to(bottom.x.min)" :y="bottom.y0" :width="bottom.w" :height="bottom.h" />
        </clipPath>
      </defs>

      <!-- ============ 上图：f ============ -->
      <text class="dg__tag" :x="top.x.a.to(top.x.min) + 6" :y="top.y0 + 12">f(x)</text>

      <g class="dg__grid">
        <line v-for="t in topTicks" :key="`ty-${t.v}`" :x1="top.x.a.to(top.x.min)" :x2="top.x.a.to(top.x.max)" :y1="t.py" :y2="t.py" />
        <line v-for="t in xTicks" :key="`tx-${t.v}`" :y1="top.y0" :y2="top.y0 + top.h" :x1="t.px" :x2="t.px" />
      </g>
      <line v-if="zeroTop !== null" class="dg__axis dg__axis--strong" :x1="top.x.a.to(top.x.min)" :x2="top.x.a.to(top.x.max)" :y1="zeroTop" :y2="zeroTop" />
      <line class="dg__axis" :x1="top.x.a.to(top.x.min)" :x2="top.x.a.to(top.x.min)" :y1="top.y0" :y2="top.y0 + top.h" />
      <line class="dg__axis" :x1="top.x.a.to(top.x.min)" :x2="top.x.a.to(top.x.max)" :y1="top.y0 + top.h" :y2="top.y0 + top.h" />

      <g class="dg__ticks">
        <template v-for="t in topTicks" :key="`tl-${t.v}`">
          <text :x="top.x.a.to(top.x.min) - 5" :y="t.py + 3" text-anchor="end">{{ fmtTick(t.v) }}</text>
        </template>
      </g>

      <g :clip-path="`url(#${clipId('t')})`">
        <path v-if="show.f" class="dg__curve dg__curve--f" :d="top.polyline" />
        <line
          v-if="show.tangent && top.point"
          class="dg__tangent"
          :x1="top.x.a.to(top.x.min)"
          :y1="top.y.a.to(top.point.y + top.point.slope * (top.x.min - top.point.x))"
          :x2="top.x.a.to(top.x.max)"
          :y2="top.y.a.to(top.point.y + top.point.slope * (top.x.max - top.point.x))"
        />
      </g>

      <!-- 联动竖线 -->
      <line class="dg__link" :x1="x0Px" :x2="x0Px" :y1="top.y0" :y2="top.y0 + top.h" />
      <circle v-if="top.point && Number.isFinite(top.point.y)" class="dg__point" :cx="x0Px" :cy="top.y.a.to(top.point.y)" r="4" />

      <!-- ============ 下图：f′ ============ -->
      <text class="dg__tag" :x="bottom.x.a.to(bottom.x.min) + 6" :y="bottom.y0 + 12">f′(x)</text>

      <!-- 负值区间底色 -->
      <g :clip-path="`url(#${clipId('b')})`">
        <rect
          v-for="(b, i) in negBands"
          :key="`nb-${i}`"
          :x="b.x"
          :y="zeroBottom ?? bottom.y0"
          :width="b.w"
          :height="zeroBottom === null ? bottom.h : Math.abs(bottom.y.a.to(bottom.y.min) - zeroBottom)"
          fill="rgba(192, 47, 66, 0.07)"
        />
      </g>

      <g class="dg__grid">
        <line v-for="t in bottomTicks" :key="`by-${t.v}`" :x1="bottom.x.a.to(bottom.x.min)" :x2="bottom.x.a.to(bottom.x.max)" :y1="t.py" :y2="t.py" />
        <line v-for="t in xTicks" :key="`bx-${t.v}`" :y1="bottom.y0" :y2="bottom.y0 + bottom.h" :x1="t.px" :x2="t.px" />
      </g>
      <line v-if="zeroBottom !== null" class="dg__axis dg__axis--strong" :x1="bottom.x.a.to(bottom.x.min)" :x2="bottom.x.a.to(bottom.x.max)" :y1="zeroBottom" :y2="zeroBottom" />
      <line class="dg__axis" :x1="bottom.x.a.to(bottom.x.min)" :x2="bottom.x.a.to(bottom.x.min)" :y1="bottom.y0" :y2="bottom.y0 + bottom.h" />
      <line class="dg__axis" :x1="bottom.x.a.to(bottom.x.min)" :x2="bottom.x.a.to(bottom.x.max)" :y1="bottom.y0 + bottom.h" :y2="bottom.y0 + bottom.h" />

      <g class="dg__ticks">
        <template v-for="t in bottomTicks" :key="`bl-${t.v}`">
          <text :x="bottom.x.a.to(bottom.x.min) - 5" :y="t.py + 3" text-anchor="end">{{ fmtTick(t.v) }}</text>
        </template>
        <template v-for="t in xTicks" :key="`bxl-${t.v}`">
          <line :x1="t.px" :x2="t.px" :y1="bottom.y0 + bottom.h" :y2="bottom.y0 + bottom.h + 3" />
          <text :x="t.px" :y="bottom.y0 + bottom.h - 5" text-anchor="middle">{{ fmtTick(t.v) }}</text>
        </template>
      </g>

      <g :clip-path="`url(#${clipId('b')})`">
        <path v-if="show.df" class="dg__curve dg__curve--df" :d="bottom.polyline" />
        <line
          v-if="derivMark"
          class="dg__level"
          :x1="bottom.x.a.to(bottom.x.min)"
          :x2="bottom.x.a.to(bottom.x.max)"
          :y1="derivMark.py"
          :y2="derivMark.py"
        />
      </g>

      <line class="dg__link" :x1="x0Px" :x2="x0Px" :y1="bottom.y0" :y2="bottom.y0 + bottom.h" />
      <circle v-if="derivMark" class="dg__point dg__point--df" :cx="derivMark.px" :cy="derivMark.py" r="4" />

      <!-- 读数 -->
      <text v-if="top.point && Number.isFinite(top.point.y)" class="dg__read" :x="x0Px + 8" :y="top.y.a.to(top.point.y) - 8">
        (x₀, f(x₀))
      </text>
      <text v-if="derivMark" class="dg__read dg__read--df" :x="derivMark.px + 8" :y="derivMark.py - 8">
        f′(x₀) = {{ fmtNum(derivMark.value, 5) }}
      </text>
    </svg>

    <div v-if="legend.length" class="dg__legend">
      <span v-for="(it, i) in legend" :key="i" class="dg__legend-item">
        <i :style="{ background: it.color }" />{{ it.label }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.dg {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.dg__svg {
  display: block;
  width: 100%;
  height: 100%;
}
.dg__grid line {
  stroke: var(--line-soft);
  stroke-width: 0.8;
}
.dg__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.dg__axis--strong {
  stroke: var(--ink-300);
}
.dg__ticks text {
  fill: var(--ink-500);
  font-size: 8.5px;
  font-family: var(--font-mono);
}
.dg__ticks line {
  stroke: var(--line-strong);
}
.dg__curve {
  fill: none;
  stroke-width: 1.9;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dg__curve--f {
  stroke: var(--accent);
}
.dg__curve--df {
  stroke: var(--curve-2);
}
.dg__tangent {
  stroke: var(--curve-5);
  stroke-width: 1.5;
  stroke-dasharray: 6 4;
}
.dg__level {
  stroke: var(--curve-2);
  stroke-width: 1;
  stroke-dasharray: 3 3;
  opacity: 0.7;
}
.dg__link {
  stroke: var(--ink-300);
  stroke-width: 0.9;
  stroke-dasharray: 2 4;
}
.dg__point {
  fill: var(--accent);
  stroke: var(--paper);
  stroke-width: 1.4;
}
.dg__point--df {
  fill: var(--curve-2);
}
.dg__tag {
  fill: var(--ink-500);
  font-size: 10px;
  font-family: var(--font-mono);
  font-weight: 600;
}
.dg__read {
  fill: var(--accent-ink);
  font-size: 9px;
  font-family: var(--font-mono);
}
.dg__read--df {
  fill: var(--curve-2);
}
.dg__legend {
  position: absolute;
  right: 8px;
  bottom: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid var(--line-soft);
  pointer-events: none;
}
.dg__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.dg__legend-item i {
  width: 9px;
  height: 3px;
  border-radius: 2px;
}
</style>
