<script setup>
/**
 * 导数应用 · 共享主图
 *
 * 五个实验（原函数/导函数、泰勒、中值定理、单调性、凹凸性）的图形语义不同，
 * 但“坐标轴 + 曲线 + 标记 + 阴影 + 切线”这套骨架完全一样 —— 这里只做一次。
 *
 * 传给本组件的 layers 是**已经算好的几何**（数学 ↔ 像素映射在 calculusGeometry.js 里完成），
 * 组件本身不做任何数学判定。
 *
 * 图层顺序（从下到上）：
 *   bands（区间底色） → 曲线 → 辅助线（割线 / 渐近） → 切线 → 标记 → 标注
 */
import { computed } from 'vue'

import { fmtTick, ticksOf } from '@/graphics/calculusGeometry'

const props = defineProps({
  /** { width, height, x: {min,max}, y: {min,max}, left, right, top, bottom } */
  frame: { type: Object, required: true },
  /** [{ points: 'x,y x,y', tone: 'f'|'df'|'ddf'|'poly'|'ghost', dash: boolean }] */
  curves: { type: Array, default: () => [] },
  /** [{ x, w, tone: 'pos'|'neg'|'flat'|'up'|'down', label }] 像素坐标 */
  bands: { type: Array, default: () => [] },
  /** [{ x1,y1,x2,y2, tone, dash }] 像素坐标 */
  guides: { type: Array, default: () => [] },
  /** [{ px,py, kind: 'point'|'ring'|'cross', tone, label, dx, dy }] */
  markers: { type: Array, default: () => [] },
  /** [{ x, y, text, anchor, tone, size }] 像素坐标的文字 */
  labels: { type: Array, default: () => [] },
  /** 上下两图时合用一个横轴：下图不画 x 刻度 */
  showXAxis: { type: Boolean, default: true },
  showYAxis: { type: Boolean, default: true },
  xLabel: { type: String, default: '' },
  yLabel: { type: String, default: '' },
  /** 图例 [{ tone, label, dash }]（HTML 覆盖层渲染，不占 SVG） */
  legend: { type: Array, default: () => [] },
  /** 左下角一行读数 */
  readout: { type: String, default: '' }
})

const f = computed(() => props.frame)

/**
 * 面板绘图区（像素）。子图可以是整张画布的下半部分，
 * 所以这里按 frame.top / bottom 算，不假设从 0 开始。
 */
/**
 * 每张图都是**自己的局部画布**（左上角 0,0），
 * 这样一帧里叠几个面板时，块的纵向偏移由外层容器负责，不会互相污染坐标。
 */
const rect = computed(() => {
  const fr = f.value
  if (!fr) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: fr.left, y: fr.top ?? 0, w: fr.width - fr.left - fr.right, h: fr.height - (fr.top ?? 0) - (fr.bottom ?? 0) }
})

const canvas = computed(() => ({ w: f.value?.width ?? 0, h: f.value?.height ?? 0 }))

const xTicks = computed(() => {
  const fr = f.value
  if (!fr) return []
  const target = fr.width > 620 ? 8 : 5
  return ticksOf(fr.x.min, fr.x.max, target).map((v) => ({ v, px: fr.x.a.to(v) }))
})

const yTicks = computed(() => {
  const fr = f.value
  if (!fr) return []
  const target = fr.height > 260 ? 5 : 4
  return ticksOf(fr.y.min, fr.y.max, target).map((v) => ({ v, py: fr.y.a.to(v) }))
})

/**
 * 同一页面上可能并排几张同类图，clipPath 的 id 必须唯一，
 * 否则后插入的那张会覆盖前者，导致曲线被别的面板裁掉。
 */
let clipSeq = 0
const instanceId = nextInstanceId()
const clipId = computed(() => `dap-clip-${instanceId}`)

function nextInstanceId() {
  clipSeq += 1
  return clipSeq
}

/** 零线（数学坐标 0 若在视窗内） */
const zeroY = computed(() => {
  const fr = f.value
  if (!fr) return null
  if (fr.y.min > 0 || fr.y.max < 0) return null
  return fr.y.a.to(0)
})
const zeroX = computed(() => {
  const fr = f.value
  if (!fr) return null
  if (fr.x.min > 0 || fr.x.max < 0) return null
  return fr.x.a.to(0)
})

const bandFill = (tone) =>
  ({
    pos: 'var(--ok-soft)',
    neg: 'rgba(192, 47, 66, 0.07)',
    flat: 'rgba(139, 154, 172, 0.10)',
    up: 'rgba(47, 95, 224, 0.07)',
    down: 'rgba(232, 89, 12, 0.09)',
    err: 'rgba(156, 54, 181, 0.10)'
  })[tone] ?? 'transparent'

const markerTone = (tone) =>
  ({
    max: 'var(--curve-5)',
    min: 'var(--curve-3)',
    crit: 'var(--curve-6)',
    inflection: 'var(--curve-4)',
    root: 'var(--ink-600)',
    xi: 'var(--curve-2)',
    point: 'var(--accent)'
  })[tone] ?? 'var(--ink-600)'

const strokeTone = (tone) =>
  ({
    f: 'var(--accent)',
    df: 'var(--curve-2)',
    ddf: 'var(--curve-4)',
    poly: 'var(--curve-5)',
    ghost: 'var(--ink-300)',
    err: 'var(--curve-4)'
  })[tone] ?? 'var(--ink-600)'

</script>

<template>
  <div class="dap">
    <svg v-if="f" class="dap__svg" :viewBox="`0 0 ${canvas.w} ${canvas.h}`" role="img">
      <defs>
        <clipPath :id="clipId">
          <rect :x="rect.x" :y="rect.y" :width="rect.w" :height="rect.h" />
        </clipPath>
      </defs>

      <!-- 区间底色 -->
      <g :clip-path="`url(#${clipId})`">
        <rect
          v-for="(b, i) in bands"
          :key="`b-${i}`"
          :x="b.x"
          :y="b.y ?? rect.y"
          :width="Math.max(0.5, b.w)"
          :height="b.h ?? rect.h"
          :fill="bandFill(b.tone)"
        />
      </g>

      <!-- 网格线 -->
      <g class="dap__grid">
        <line
          v-for="t in yTicks"
          :key="`gy-${t.v}`"
          :x1="f.left"
          :x2="f.width - f.right"
          :y1="t.py"
          :y2="t.py"
        />
        <line
          v-for="t in xTicks"
          :key="`gx-${t.v}`"
          :y1="rect.y"
          :y2="rect.y + rect.h"
          :x1="t.px"
          :x2="t.px"
        />
      </g>

      <!-- 坐标轴 -->
      <line v-if="zeroY !== null" class="dap__axis dap__axis--strong" :x1="f.left" :x2="f.width - f.right" :y1="zeroY" :y2="zeroY" />
      <line class="dap__axis" :x1="f.left" :x2="f.left" :y1="rect.y" :y2="rect.y + rect.h" />
      <line class="dap__axis" :x1="f.left" :x2="f.width - f.right" :y1="rect.y + rect.h" :y2="rect.y + rect.h" />

      <!-- 刻度 -->
      <g class="dap__ticks">
        <template v-if="showXAxis">
          <template v-for="t in xTicks" :key="`x-${t.v}`">
            <line :x1="t.px" :x2="t.px" :y1="rect.y + rect.h" :y2="rect.y + rect.h + 3" />
            <text :x="t.px" :y="rect.y + rect.h + 13" text-anchor="middle">{{ fmtTick(t.v) }}</text>
          </template>
        </template>
        <template v-if="showYAxis">
          <template v-for="t in yTicks" :key="`y-${t.v}`">
            <line :x1="f.left - 3" :x2="f.left" :y1="t.py" :y2="t.py" />
            <text :x="f.left - 6" :y="t.py + 3" text-anchor="end">{{ fmtTick(t.v) }}</text>
          </template>
        </template>
      </g>

      <!-- 曲线 -->
      <g :clip-path="`url(#${clipId})`">
        <path
          v-for="(c, i) in curves"
          :key="`c-${i}`"
          class="dap__curve"
          :class="[`tone-${c.tone}`, { 'is-dash': c.dash }]"
          :d="c.points"
          :stroke-width="c.width ?? 1.9"
        />

        <!-- 辅助线（割线、水平线、误差竖条等） -->
        <line
          v-for="(g, i) in guides"
          :key="`g-${i}`"
          :x1="g.x1"
          :y1="g.y1"
          :x2="g.x2"
          :y2="g.y2"
          :stroke="strokeTone(g.tone)"
          :stroke-opacity="g.opacity ?? 0.9"
          :stroke-width="g.width ?? 1.3"
          :stroke-dasharray="g.dash ? '5 4' : null"
        />
        <rect
          v-for="(r, i) in (guides || []).filter((g) => g.rect)"
          :key="`gr-${i}`"
          :x="r.x"
          :y="r.y"
          :width="Math.max(0.6, r.w)"
          :height="Math.max(0.6, r.h)"
          :fill="strokeTone(r.tone)"
          :fill-opacity="r.opacity ?? 0.5"
        />
      </g>

      <!-- 标记点 -->
      <g :clip-path="`url(#${clipId})`">
        <template v-for="(m, i) in markers" :key="`m-${i}`">
          <circle v-if="m.kind !== 'cross'" :cx="m.px" :cy="m.py" :r="m.r ?? 4.2" :fill="m.kind === 'ring' ? 'var(--paper)' : markerTone(m.tone)" :stroke="markerTone(m.tone)" stroke-width="1.9" />
          <g v-else :stroke="markerTone(m.tone)" stroke-width="1.8">
            <line :x1="m.px - 4" :x2="m.px + 4" :y1="m.py - 4" :y2="m.py + 4" />
            <line :x1="m.px - 4" :x2="m.px + 4" :y1="m.py + 4" :y2="m.py - 4" />
          </g>
        </template>
      </g>

      <!-- 文字标注（不裁剪，允许贴边） -->
      <g class="dap__labels">
        <template v-for="(l, i) in labels" :key="`l-${i}`">
          <text
            :x="l.x"
            :y="l.y"
            :text-anchor="l.anchor ?? 'middle'"
            :class="['dap__label', l.tone ? `is-${l.tone}` : '']"
            :font-size="l.size ?? 9.5"
          >
            {{ l.text }}
          </text>
        </template>
      </g>

      <text v-if="xLabel" class="dap__axis-name" :x="f.width - f.right - 2" :y="f.height - 4" text-anchor="end">{{ xLabel }}</text>
      <text v-if="yLabel" class="dap__axis-name" :x="4" :y="rect.y + 10">{{ yLabel }}</text>
    </svg>

    <div v-if="legend.length" class="dap__legend">
      <span v-for="(it, i) in legend" :key="i" class="dap__legend-item">
        <i :style="{ background: strokeTone(it.tone), opacity: it.dash ? 0.55 : 1 }" />
        {{ it.label }}
      </span>
    </div>

    <div v-if="readout" class="dap__readout mono">{{ readout }}</div>
  </div>
</template>

<style scoped>
.dap {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.dap__svg {
  display: block;
  width: 100%;
  height: 100%;
}
.dap__grid line {
  stroke: var(--line-soft);
  stroke-width: 0.8;
}
.dap__axis {
  stroke: var(--line-strong);
  stroke-width: 1;
}
.dap__axis--strong {
  stroke: var(--ink-400);
  stroke-width: 1.1;
}
.dap__ticks text {
  fill: var(--ink-500);
  font-size: 8.5px;
  font-family: var(--font-mono);
}
.dap__ticks line {
  stroke: var(--line-strong);
}
.dap__curve {
  fill: none;
  stroke: var(--ink-600);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dap__curve.tone-f {
  stroke: var(--accent);
}
.dap__curve.tone-df {
  stroke: var(--curve-2);
}
.dap__curve.tone-ddf {
  stroke: var(--curve-4);
}
.dap__curve.tone-poly {
  stroke: var(--curve-5);
}
.dap__curve.tone-ghost {
  stroke: var(--ink-300);
}
.dap__curve.tone-err {
  stroke: var(--curve-4);
}
.dap__curve.is-dash {
  stroke-dasharray: 5 4;
  opacity: 0.85;
}
.dap__label {
  fill: var(--ink-600);
  font-family: var(--font-mono);
  font-weight: 600;
}
.dap__label.is-max {
  fill: var(--curve-5);
}
.dap__label.is-min {
  fill: var(--curve-3);
}
.dap__label.is-crit {
  fill: var(--curve-6);
}
.dap__label.is-inflection {
  fill: var(--curve-4);
}
.dap__label.is-muted {
  fill: var(--ink-400);
  font-weight: 500;
}
.dap__axis-name {
  fill: var(--ink-400);
  font-size: 9.5px;
  font-family: var(--font-mono);
}
.dap__legend {
  position: absolute;
  left: 8px;
  bottom: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  background: rgba(255, 255, 255, 0.84);
  border: 1px solid var(--line-soft);
  pointer-events: none;
  max-width: calc(100% - 16px);
}
.dap__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.dap__legend-item i {
  width: 9px;
  height: 3px;
  border-radius: 2px;
}
.dap__readout {
  position: absolute;
  right: 8px;
  top: 6px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--line-soft);
  font-size: 9.5px;
  color: var(--ink-500);
  pointer-events: none;
}
</style>
