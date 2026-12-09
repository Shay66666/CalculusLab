<script setup>
/**
 * 连续性 · 主图
 *
 * 除了函数曲线，还要画：空心圆（可去点）、实心圆（补定义后的值）、
 * 渐近线、左右极限的水平虚线。这些都用 buildLimitGeometry 的输出。
 */
import { computed } from 'vue'

import { fmt } from '@/core/continuity'
import { niceTicks } from '@/graphics/limitsPainter'

const props = defineProps({
  geometry: { type: Object, default: null },
  caseDef: { type: Object, required: true },
  state: { type: Object, default: null },
  patched: { type: Boolean, default: false },
  view: { type: String, default: 'continuity' }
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

/** f(x₀) 有定义 ⇒ 实心点 */
const solid = computed(() => {
  const geo = g.value
  const s = props.state
  if (!geo || !s || !s.defined || !Number.isFinite(s.at)) return null
  const py = geo.sy.to(s.at)
  if (py < geo.padTop - 6 || py > geo.padTop + geo.plotH + 6) return null
  return { px: geo.x0px, py }
})

/** 极限存在但 f(x₀) 无定义或与极限不等 ⇒ 空心圆 */
const hollow = computed(() => {
  const geo = g.value
  const s = props.state
  if (!geo || !s || !Number.isFinite(s.limitValue)) return null
  const same = s.defined && Math.abs((s.at ?? 0) - s.limitValue) <= 1e-6 * Math.max(1, Math.abs(s.limitValue))
  if (same) return null
  const py = geo.sy.to(s.limitValue)
  if (py < geo.padTop - 6 || py > geo.padTop + geo.plotH + 6) return null
  return { px: geo.x0px, py }
})

/** 跳跃间断：左右极限两条水平虚线 */
const jumpLines = computed(() => {
  const geo = g.value
  const s = props.state
  if (!geo || !s) return []
  const out = []
  const push = (v, tone) => {
    if (!Number.isFinite(v)) return
    const py = geo.sy.to(v)
    if (py < geo.padTop || py > geo.padTop + geo.plotH) return
    out.push({ py, v, tone })
  }
  if (s.left?.status === 'finite') push(s.left.value, 'left')
  if (s.right?.status === 'finite') push(s.right.value, 'right')
  return out
})
</script>

<template>
  <div class="cont">
    <svg v-if="g" class="cont__svg" :viewBox="`0 0 ${g.width} ${g.height}`" role="img">
      <defs>
        <clipPath id="cont-clip">
          <rect :x="g.padLeft" :y="g.padTop" :width="g.plotW" :height="g.plotH" />
        </clipPath>
      </defs>

      <!-- 跳跃的两侧水平虚线 -->
      <g v-if="view === 'continuity'">
        <line
          v-for="(l, i) in jumpLines"
          :key="`j-${i}`"
          class="cont__level"
          :class="`is-${l.tone}`"
          :x1="g.padLeft"
          :x2="g.padLeft + g.plotW"
          :y1="l.py"
          :y2="l.py"
        />
      </g>

      <!-- 坐标轴 -->
      <line class="cont__axis" :x1="g.padLeft" :x2="g.padLeft + g.plotW" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH" />
      <line class="cont__axis" :x1="g.padLeft" :x2="g.padLeft" :y1="g.padTop" :y2="g.padTop + g.plotH" />

      <g class="cont__ticks">
        <template v-for="t in xTicks" :key="`x-${t.v}`">
          <line :x1="t.px" :x2="t.px" :y1="g.padTop + g.plotH" :y2="g.padTop + g.plotH + 3" />
          <text :x="t.px" :y="g.padTop + g.plotH + 13" text-anchor="middle">{{ fmt(t.v, 3) }}</text>
        </template>
        <template v-for="t in yTicks" :key="`y-${t.v}`">
          <line :x1="g.padLeft - 3" :x2="g.padLeft" :y1="t.py" :y2="t.py" />
          <text :x="g.padLeft - 6" :y="t.py + 3" text-anchor="end">{{ fmt(t.v, 3) }}</text>
        </template>
      </g>

      <!-- 曲线（多段；在渐近线与间断处断开） -->
      <g clip-path="url(#cont-clip)">
        <path v-for="(pl, i) in g.polylines" :key="`c-${i}`" class="cont__curve" :d="pl.d" />

        <!-- 定理演示时标出零点 / 最值 -->
        <g v-if="view !== 'continuity'">
          <circle
            v-for="(r, i) in (state?.roots ?? [])"
            :key="`root-${i}`"
            class="cont__marker cont__marker--root"
            :cx="g.sx.to(r)"
            :cy="g.sy.to(0)"
            r="4.5"
          />
        </g>
      </g>

      <!-- f(x₀) 实心点 -->
      <circle v-if="solid" class="cont__solid" :cx="solid.px" :cy="solid.py" r="3.6" />
      <!-- 极限位置空心圆 -->
      <circle v-if="hollow" class="cont__hollow" :cx="hollow.px" :cy="hollow.py" r="4.4" />

      <!-- x₀ 标签 -->
      <text class="cont__x0" :x="g.x0px" :y="g.padTop + g.plotH + 22" text-anchor="middle">
        x₀ = {{ fmt(caseDef.x0, 3) }}
      </text>
      <line class="cont__x0-line" :x1="g.x0px" :x2="g.x0px" :y1="g.padTop" :y2="g.padTop + g.plotH" />

      <text v-if="patched" class="cont__badge" :x="g.padLeft + 6" :y="g.padTop + 12">已补定义（仅改 x₀ 一点）</text>
    </svg>
    <p v-else class="cont__empty">正在准备绘图…</p>
  </div>
</template>

<style scoped>
.cont {
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.cont__svg {
  width: 100%;
  height: 100%;
  display: block;
}
.cont__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-500);
  font-size: 11px;
}
.cont__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.cont__ticks text {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.cont__ticks line {
  stroke: var(--line-strong);
}
.cont__curve {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.cont__solid {
  fill: var(--accent);
  stroke: var(--paper);
  stroke-width: 1;
}
.cont__hollow {
  fill: var(--paper);
  stroke: var(--accent);
  stroke-width: 1.8;
}
.cont__level {
  stroke-width: 1;
  stroke-dasharray: 4 3;
  opacity: 0.75;
}
.cont__level.is-left {
  stroke: var(--curve-2);
}
.cont__level.is-right {
  stroke: var(--curve-3);
}
.cont__marker--root {
  fill: var(--curve-5);
  stroke: var(--paper);
  stroke-width: 1.2;
}
.cont__x0 {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.cont__x0-line {
  stroke: var(--ink-300);
  stroke-width: 0.8;
  stroke-dasharray: 2 4;
}
.cont__badge {
  fill: var(--ok);
  font-size: 9px;
  font-weight: 600;
}
</style>
