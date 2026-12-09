<script setup>
/**
 * 函数极限 · 主图
 *
 * 三种视觉元素各管一件事：
 *  - 函数曲线（在渐近线 / 间断点处断开，不画竖直实线）；
 *  - 左右逼近点（逼近模式下）；
 *  - ε 带 + δ 竖带（ε-δ 模式下），δ 带明确画成**去心**的。
 */
import { computed } from 'vue'

import { fmtNum, niceTicks } from '@/graphics/limitsPainter'

const props = defineProps({
  geometry: { type: Object, default: null },
  preset: { type: Object, required: true },
  approach: { type: Object, default: () => ({ left: [], right: [] }) },
  mode: { type: String, default: 'approach' },
  eps: { type: Number, required: true },
  delta: { type: Number, default: null },
  limitValue: { type: Number, default: null },
  counter: { type: Object, default: null }
})

const g = computed(() => props.geometry)

const xTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [lo, hi] = geo.xRange
  return niceTicks(lo, hi, 7).map((v) => ({ v, px: geo.sx.to(v) }))
})
const yTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [lo, hi] = geo.yRange
  return niceTicks(lo, hi, 6).map((v) => ({ v, py: geo.sy.to(v) }))
})

/** 去心邻域的「挖掉的竖条」：x = x₀ 处一条窄缝 */
const holeStrip = computed(() => {
  const geo = g.value
  if (!geo) return null
  return { px: geo.x0px }
})

/** f(x₀) 的实心点（补定义时） */
const solidPoint = computed(() => {
  const geo = g.value
  const p = props.preset
  if (!geo || !Number.isFinite(p.at)) return null
  return { px: geo.x0px, py: geo.sy.to(p.at) }
})

/** 空心圆：极限值所在的位置（若 f(x₀) 无定义，或与极限值不同） */
const hollowPoint = computed(() => {
  const geo = g.value
  const p = props.preset
  if (!geo || !Number.isFinite(props.limitValue)) return null
  // 只有当「这个位置确实被挖掉」时才画空心圆
  const shouldShow = !Number.isFinite(p.at) || Math.abs(p.at - props.limitValue) > 1e-9
  if (!shouldShow) return null
  const py = geo.sy.to(props.limitValue)
  if (py < geo.padTop - 4 || py > geo.padTop + geo.plotH + 4) return null
  return { px: geo.x0px, py }
})
</script>

<template>
  <div class="flim">
    <svg v-if="g" class="flim__svg" :viewBox="`0 0 ${g.width} ${g.height}`" role="img">
      <defs>
        <clipPath id="flim-clip">
          <rect :x="g.padLeft" :y="g.padTop" :width="g.plotW" :height="g.plotH" />
        </clipPath>
      </defs>

      <!-- ε 带 -->
      <rect
        v-if="g.epsBand"
        class="flim__eps"
        :x="g.padLeft"
        :y="g.epsBand.pyHi"
        :width="g.plotW"
        :height="Math.max(0, g.epsBand.pyLo - g.epsBand.pyHi)"
      />
      <line v-if="g.epsBand" class="flim__eps-edge" :x1="g.padLeft" :x2="g.padLeft + g.plotW" :y1="g.epsBand.pyHi" :y2="g.epsBand.pyHi" />
      <line v-if="g.epsBand" class="flim__eps-edge" :x1="g.padLeft" :x2="g.padLeft + g.plotW" :y1="g.epsBand.pyLo" :y2="g.epsBand.pyLo" />

      <!-- δ 竖带（去心） -->
      <g v-if="g.deltaBand && mode === 'epsilon'">
        <rect
          class="flim__delta"
          :x="g.deltaBand.pxLo"
          :y="g.padTop"
          :width="Math.max(1, g.deltaBand.px0 - g.deltaBand.pxLo)"
          :height="g.plotH"
        />
        <rect
          class="flim__delta"
          :x="g.deltaBand.px0"
          :y="g.padTop"
          :width="Math.max(1, g.deltaBand.pxHi - g.deltaBand.px0)"
          :height="g.plotH"
        />
        <line class="flim__delta-edge" :x1="g.deltaBand.pxLo" :x2="g.deltaBand.pxLo" :y1="g.padTop" :y2="g.padTop + g.plotH" />
        <line class="flim__delta-edge" :x1="g.deltaBand.pxHi" :x2="g.deltaBand.pxHi" :y1="g.padTop" :y2="g.padTop + g.plotH" />
      </g>

      <!-- 渐近线 / 极限水平线 -->
      <line
        v-if="L !== null && Number.isFinite(L)"
        class="flim__limit"
        :x1="g.padLeft"
        :x2="g.padLeft + g.plotW"
        :y1="g.sy.to(limitValue)"
        :y2="g.sy.to(limitValue)"
      />
      <line
        v-if="preset.asymptoteAt !== undefined && preset.asymptoteAt !== null"
        class="flim__asymptote"
        :x1="holeStrip.px"
        :x2="holeStrip.px"
        :y1="g.padTop"
        :y2="g.padTop + g.plotH"
      />
      <line
        v-if="preset.jumpAt !== undefined && preset.jumpAt !== null"
        class="flim__asymptote"
        :x1="holeStrip.px"
        :x2="holeStrip.px"
        :y1="g.padTop"
        :y2="g.padTop + g.plotH"
        style="stroke-dasharray: 3 3"
      />

      <!-- 坐标轴 -->
      <line class="flim__axis" :x1="g.padLeft" :x2="g.padLeft + g.plotW" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH" />
      <line class="flim__axis" :x1="g.padLeft" :x2="g.padLeft" :y1="g.padTop" :y2="g.padTop + g.plotH" />

      <g class="flim__ticks">
        <template v-for="t in xTicks" :key="`x-${t.v}`">
          <line :x1="t.px" :x2="t.px" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH + 3" />
          <text :x="t.px" :y="g.padTop + g.plotH + 13" text-anchor="middle">{{ fmtNum(t.v, 3) }}</text>
        </template>
        <template v-for="t in yTicks" :key="`y-${t.v}`">
          <line :x1="g.padLeft - 3" :x2="g.padLeft" :y1="t.py" :y2="t.py" />
          <text :x="g.padLeft - 6" :y="t.py + 3" text-anchor="end">{{ fmtNum(t.v, 3) }}</text>
        </template>
      </g>

      <!-- 函数曲线（可能多段） -->
      <g clip-path="url(#flim-clip)">
        <path v-for="(pl, i) in g.polylines" :key="`pl-${i}`" class="flim__curve" :d="pl.d" />

        <!-- 左右逼近点 -->
        <g v-if="mode === 'approach'">
          <circle
            v-for="(pt, i) in approach.left"
            :key="`L-${i}`"
            class="flim__app"
            :class="{ 'is-null': pt.py === null }"
            :cx="pt.px"
            :cy="pt.py === null ? g.padTop + g.plotH : pt.py"
            :r="3.6 - i * 0.3"
          />
          <circle
            v-for="(pt, i) in approach.right"
            :key="`R-${i}`"
            class="flim__app flim__app--r"
            :class="{ 'is-null': pt.py === null }"
            :cx="pt.px"
            :cy="pt.py === null ? g.padTop + g.plotH : pt.py"
            :r="3.6 - i * 0.3"
          />
          <!-- 逼近轨迹的引导线（从最远点指向 x₀）-->
          <line
            v-if="approach.left.length && approach.left[0].py !== null"
            class="flim__app-line"
            :x1="approach.left[0].px"
            :y1="approach.left[0].py"
            :x2="holeStrip.px"
            :y2="limitValue !== null && Number.isFinite(limitValue) ? g.sy.to(limitValue) : g.padTop + g.plotH"
          />
          <line
            v-if="approach.right.length && approach.right[0].py !== null"
            class="flim__app-line"
            :x1="approach.right[0].px"
            :y1="approach.right[0].py"
            :x2="holeStrip.px"
            :y2="limitValue !== null && Number.isFinite(limitValue) ? g.sy.to(limitValue) : g.padTop + g.plotH"
          />
        </g>

        <!-- 反例点（ε-δ 模式）-->
        <g v-if="mode === 'epsilon' && counter">
          <circle
            v-for="(c, i) in counter.counterexamples.filter((v) => v.value !== null)"
            :key="`ce-${i}`"
            class="flim__ce"
            :cx="g.sx.to(c.x)"
            :cy="g.sy.to(c.value)"
            r="3.4"
          />
        </g>
      </g>

      <!-- 空心圆 / 实心圆 -->
      <circle v-if="hollowPoint" class="flim__hollow" :cx="hollowPoint.px" :cy="hollowPoint.py" r="4" />
      <circle v-if="solidPoint" class="flim__solid" :cx="solidPoint.px" :cy="solidPoint.py" r="3.2" />

      <!-- x₀ 标签 -->
      <text class="flim__x0" :x="holeStrip.px" :y="g.padTop + g.plotH + 21" text-anchor="middle">
        x₀ = {{ fmtNum(preset.x0, 3) }}
      </text>

      <!-- ε 带标签 -->
      <template v-if="g.epsBand">
        <text class="flim__tag" :x="g.padLeft + 4" :y="g.epsBand.pyHi - 4">L + ε</text>
        <text class="flim__tag" :x="g.padLeft + 4" :y="g.epsBand.pyLo + 12">L − ε</text>
      </template>
      <text v-if="g.deltaBand && mode === 'epsilon'" class="flim__tag flim__tag--d" :x="g.deltaBand.pxHi + 3" :y="g.padTop + 11">
        δ
      </text>
    </svg>
    <p v-else class="flim__empty">正在准备绘图…</p>
  </div>
</template>

<style scoped>
.flim {
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.flim__svg {
  width: 100%;
  height: 100%;
  display: block;
}
.flim__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-500);
  font-size: 11px;
}
.flim__eps {
  fill: var(--ok-soft);
  opacity: 0.6;
}
.flim__eps-edge {
  stroke: var(--ok);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  opacity: 0.75;
}
.flim__delta {
  fill: var(--accent-soft);
  opacity: 0.4;
}
.flim__delta-edge {
  stroke: var(--accent);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.flim__limit {
  stroke: var(--ink-500);
  stroke-width: 1;
  stroke-dasharray: 7 4;
  opacity: 0.7;
}
.flim__asymptote {
  stroke: var(--warn);
  stroke-width: 1;
  stroke-dasharray: 5 4;
  opacity: 0.75;
}
.flim__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.flim__ticks text {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.flim__ticks line {
  stroke: var(--line-strong);
}
.flim__curve {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.7;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.flim__app {
  fill: var(--curve-2);
  stroke: var(--paper);
  stroke-width: 0.8;
}
.flim__app--r {
  fill: var(--curve-3);
}
.flim__app.is-null {
  fill: var(--ink-300);
}
.flim__app-line {
  stroke: var(--ink-300);
  stroke-width: 0.8;
  stroke-dasharray: 2 3;
}
.flim__ce {
  fill: var(--danger);
  stroke: var(--paper);
  stroke-width: 0.7;
}
.flim__hollow {
  fill: var(--paper);
  stroke: var(--accent);
  stroke-width: 1.6;
}
.flim__solid {
  fill: var(--accent);
  stroke: var(--paper);
  stroke-width: 0.8;
}
.flim__x0 {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.flim__tag {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.flim__tag--d {
  fill: var(--accent);
  font-weight: 600;
}
</style>
