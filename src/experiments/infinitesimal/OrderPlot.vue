<script setup>
/**
 * 无穷小 · 双图：上 f(x) 与 g(x)，下 f/g。
 *
 * 下面这张图是重点 —— 阶的判定全部发生在它上面。
 */
import { computed } from 'vue'

import { fmt } from '@/core/infinitesimal'

const props = defineProps({
  geometry: { type: Object, default: null },
  pair: { type: Object, required: true },
  h: { type: Number, required: true },
  side: { type: String, default: 'right' }
})

const g = computed(() => props.geometry)

const topXTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [lo, hi] = geo.xRange
  const out = []
  for (let i = 0; i <= 4; i += 1) {
    const v = lo + ((hi - lo) * i) / 4
    out.push({ v, px: geo.top.sx.to(v) })
  }
  return out
})

const botTicks = computed(() => {
  const geo = g.value
  if (!geo) return []
  const [lo, hi] = geo.bot.yRange
  const out = []
  for (let i = 0; i <= 4; i += 1) {
    const v = lo + ((hi - lo) * i) / 4
    out.push({ v, py: geo.bot.sy.to(v) })
  }
  return out
})
</script>

<template>
  <div class="inf">
    <svg v-if="g" class="inf__svg" :viewBox="`0 0 ${g.width} ${g.height}`" role="img">
      <defs>
        <clipPath id="inf-top-clip">
          <rect :x="g.top.padLeft ?? 56" :y="g.top.y0" width="100%" :height="g.top.h" />
        </clipPath>
      </defs>

      <!-- ============ 上图：f 与 g ============ -->
      <rect class="inf__panel" :x="4" :y="g.top.y0 - 6" :width="g.width - 8" :height="g.top.h + 12" />

      <line class="inf__axis" :x1="g.top.padLeft ?? 56" :x2="g.width - 18" :y1="g.top.y0 + g.top.h" :y2="g.top.y0 + g.top.h" />

      <g class="inf__ticks">
        <template v-for="t in topXTicks" :key="`tx-${t.v}`">
          <line :x1="t.px" :x2="t.px" :y1="g.top.y0 + g.top.h" :y2="g.top.y0 + g.top.h + 3" />
          <text :x="t.px" :y="g.top.y0 + g.top.h + 12" text-anchor="middle">{{ fmt(t.v, 3) }}</text>
        </template>
      </g>

      <path v-for="(s, i) in g.top.gSegs" :key="`gs-${i}`" class="inf__curve inf__curve--g" :d="s.d" />
      <path v-for="(s, i) in g.top.fSegs" :key="`fs-${i}`" class="inf__curve inf__curve--f" :d="s.d" />

      <!-- 当前逼近点 -->
      <circle v-if="g.point && g.point.pyG !== null" class="inf__dot inf__dot--g" :cx="g.point.px" :cy="g.point.pyG" r="3.4" />
      <circle v-if="g.point" class="inf__dot inf__dot--f" :cx="g.point.px" :cy="g.point.pyF" r="3.4" />
      <line v-if="g.point" class="inf__marker" :x1="g.point.px" :x2="g.point.px" :y1="g.top.y0" :y2="g.top.y0 + g.top.h" />

      <text class="inf__label" :x="(g.top.padLeft ?? 56) + 6" :y="g.top.y0 + 12">f(x)</text>
      <text class="inf__label inf__label--g" :x="(g.top.padLeft ?? 56) + 46" :y="g.top.y0 + 12">g(x)</text>

      <!-- ============ 下图：比值 f/g ============ -->
      <text class="inf__title" :x="g.width - 24" :y="g.bot.y0 + 13" text-anchor="end">比值 f(x)/g(x)</text>

      <rect class="inf__panel" :x="4" :y="g.bot.y0 - 4" :width="g.width - 8" :height="g.bot.h + 8" />
      <line class="inf__axis" :x1="g.bot.padLeft ?? 56" :x2="g.width - 18" :y1="g.bot.y0 + g.bot.h" :y2="g.bot.y0 + g.bot.h" />

      <!-- 参考线：比值 = 1 与 = 0 -->
      <line class="inf__ref inf__ref--one" :x1="g.bot.padLeft ?? 56" :x2="g.width - 18" :y1="g.refLines.one" :y2="g.refLines.one" />
      <line class="inf__ref" :x1="g.bot.padLeft ?? 56" :x2="g.width - 18" :y1="g.refLines.zero" :y2="g.refLines.zero" />
      <text class="inf__tag" :x="g.width - 22" :y="g.refLines.one - 4" text-anchor="end">1</text>
      <text class="inf__tag" :x="g.width - 22" :y="g.refLines.zero - 4" text-anchor="end">0</text>

      <g class="inf__ticks">
        <template v-for="t in botTicks" :key="`bt-${t.v}`">
          <text :x="(g.bot.padLeft ?? 56) - 6" :y="t.py + 3" text-anchor="end">{{ fmt(t.v, 3) }}</text>
        </template>
      </g>

      <path v-for="(s, i) in g.bot.rSegs" :key="`rs-${i}`" class="inf__curve inf__curve--r" :d="s.d" />

      <circle v-if="g.ratioPoint" class="inf__dot inf__dot--r" :cx="g.ratioPoint.px" :cy="g.ratioPoint.py" r="4" />
      <line v-if="g.ratioPoint" class="inf__marker" :x1="g.ratioPoint.px" :x2="g.ratioPoint.px" :y1="g.bot.y0" :y2="g.bot.y0 + g.bot.h" />
    </svg>
    <p v-else class="inf__empty">正在准备绘图…</p>
  </div>
</template>

<style scoped>
.inf {
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}
.inf__svg {
  width: 100%;
  height: 100%;
  display: block;
}
.inf__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-500);
  font-size: 11px;
}
.inf__panel {
  fill: var(--paper-3);
  opacity: 0.5;
}
.inf__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.inf__ticks text {
  fill: var(--ink-500);
  font-size: 9px;
  font-family: var(--font-mono);
}
.inf__ticks line {
  stroke: var(--line-strong);
}
.inf__curve {
  fill: none;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.inf__curve--f {
  stroke: var(--curve-1);
}
.inf__curve--g {
  stroke: var(--curve-2);
  stroke-dasharray: 5 3;
}
.inf__curve--r {
  stroke: var(--curve-3);
  stroke-width: 1.8;
}
.inf__ref {
  stroke: var(--ink-300);
  stroke-width: 0.9;
  stroke-dasharray: 2 4;
}
.inf__ref--one {
  stroke: var(--curve-3);
  stroke-dasharray: 4 3;
  opacity: 0.7;
}
.inf__dot {
  stroke: var(--paper);
  stroke-width: 1;
}
.inf__dot--f {
  fill: var(--curve-1);
}
.inf__dot--g {
  fill: var(--curve-2);
}
.inf__dot--r {
  fill: var(--curve-3);
}
.inf__marker {
  stroke: var(--ink-300);
  stroke-width: 0.8;
  stroke-dasharray: 2 3;
}
.inf__label {
  fill: var(--curve-1);
  font-size: 9.5px;
  font-weight: 600;
  font-family: var(--font-mono);
}
.inf__label--g {
  fill: var(--curve-2);
}
.inf__title {
  fill: var(--ink-600);
  font-size: 9.5px;
  font-weight: 600;
}
.inf__tag {
  fill: var(--ink-400);
  font-size: 8.5px;
  font-family: var(--font-mono);
}
</style>
