<script setup>
/**
 * 微分方程 · 共享主图（方向场 + 解曲线 + 平衡解）
 *
 * 方向场实验与欧拉法实验共用这一个组件：
 *  - 方向场：一堆短线段，斜率等于 f(x, y)；
 *  - 解曲线：一条或多条折线（数值解 / 解析解 / 参考解）。
 *
 * 「线段画多长」由视窗纵横比决定（画成等长的小线段，方向才是重点），
 * 但**斜率本身不做任何截断**：陡的地方线段就是陡的。
 */
import { computed } from 'vue'

import { fmtTick, niceStep } from '@/graphics/calculusGeometry'

const props = defineProps({
  /** { width, height, left, right, top, bottom, x:{min,max,a}, y:{min,max,a} } */
  frame: { type: Object, required: true },
  /** [{ x, y, k }] 方向场（数学坐标） */
  field: { type: Array, default: () => [] },
  /** [{ points: 'M..', tone, width, dash }] */
  curves: { type: Array, default: () => [] },
  /** [{ px, py, tone, label, lx, ly }] */
  markers: { type: Array, default: () => [] },
  /** [{ v, label }] 水平线（平衡解） */
  hlines: { type: Array, default: () => [] },
  /** [{ x1,y1,x2,y2, tone, dash, opacity }] 像素坐标的辅助线（奇点等） */
  guides: { type: Array, default: () => [] },
  legend: { type: Array, default: () => [] },
  readout: { type: String, default: '' },
  xLabel: { type: String, default: 'x' },
  yLabel: { type: String, default: 'y' }
})

const f = computed(() => props.frame)

/**
 * clipPath 的 id 必须每实例唯一：同页多张图共用同一个 id 时，
 * 后插入的那张会覆盖前者，曲线会被别的视窗裁掉。
 */
let clipSeq = 0
clipSeq += 1
const clipId = `ode-clip-${clipSeq}`

const xTicks = computed(() => {
  const fr = f.value
  if (!fr) return []
  const step = niceStep(fr.x.max - fr.x.min, 8)
  const out = []
  for (let v = Math.ceil(fr.x.min / step) * step; v <= fr.x.max + step * 1e-9; v += step) {
    out.push({ v: Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(10)), px: fr.x.a.to(v) })
  }
  return out
})
const yTicks = computed(() => {
  const fr = f.value
  if (!fr) return []
  const step = niceStep(fr.y.max - fr.y.min, 6)
  const out = []
  for (let v = Math.ceil(fr.y.min / step) * step; v <= fr.y.max + step * 1e-9; v += step) {
    out.push({ v: Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(10)), py: fr.y.a.to(v) })
  }
  return out
})

/**
 * 方向线段：以网格点为中心，长度固定为像素 len，方向由斜率决定。
 * 像素空间里「斜率 k」对应的方向向量是 (1, −k·(dy/dx 像素比))：
 * 这里直接用数学坐标算两个端点，再各自映射，纵横比自动正确。
 */
const segments = computed(() => {
  const fr = f.value
  if (!fr) return []
  const half = Math.min(fr.width, fr.height) * 0.022 // 半长（像素）
  const ux = (fr.x.max - fr.x.min) / Math.max(1, fr.width - fr.left - fr.right)
  const uy = (fr.y.max - fr.y.min) / Math.max(1, fr.height - fr.top - fr.bottom)
  const out = []
  for (const p of props.field) {
    const k = p.k
    // 单位方向向量（数学坐标）：(1, k)/√(1+k²)；再换算成像素位移
    const norm = Math.hypot(1, k)
    const dxMath = (1 / norm) * half * ux
    const dyMath = (k / norm) * half * uy
    const x1 = p.x - dxMath
    const x2 = p.x + dxMath
    const y1 = p.y - dyMath
    const y2 = p.y + dyMath
    out.push({
      x1: fr.x.a.to(x1),
      y1: fr.y.a.to(y1),
      x2: fr.x.a.to(x2),
      y2: fr.y.a.to(y2),
      steep: Math.abs(k) > 8
    })
  }
  return out
})

const zeroY = computed(() => {
  const fr = f.value
  if (!fr || fr.y.min > 0 || fr.y.max < 0) return null
  return fr.y.a.to(0)
})

const toneOf = (t) =>
  ({
    num: 'var(--curve-2)',
    exact: 'var(--accent)',
    ref: 'var(--curve-3)',
    sol: 'var(--curve-5)',
    eq: 'var(--curve-4)'
  })[t] ?? 'var(--ink-500)'
</script>

<template>
  <div class="ode">
    <svg v-if="f" class="ode__svg" :viewBox="`0 0 ${f.width} ${f.height}`" role="img">
      <defs>
        <clipPath :id="clipId">
          <rect :x="f.left" :y="f.top" :width="f.width - f.left - f.right" :height="f.height - f.top - f.bottom" />
        </clipPath>
      </defs>

      <!-- 网格 -->
      <g class="ode__grid">
        <line v-for="t in yTicks" :key="`gy-${t.v}`" :x1="f.left" :x2="f.width - f.right" :y1="t.py" :y2="t.py" />
        <line v-for="t in xTicks" :key="`gx-${t.v}`" :y1="f.top" :y2="f.height - f.bottom" :x1="t.px" :x2="t.px" />
      </g>

      <!-- 坐标轴 -->
      <line v-if="zeroY !== null" class="ode__axis ode__axis--strong" :x1="f.left" :x2="f.width - f.right" :y1="zeroY" :y2="zeroY" />
      <line class="ode__axis" :x1="f.left" :x2="f.left" :y1="f.top" :y2="f.height - f.bottom" />
      <line class="ode__axis" :x1="f.left" :x2="f.width - f.right" :y1="f.height - f.bottom" :y2="f.height - f.bottom" />

      <g class="ode__ticks">
        <template v-for="t in xTicks" :key="`tx-${t.v}`">
          <text :x="t.px" :y="f.height - f.bottom + 13" text-anchor="middle">{{ fmtTick(t.v) }}</text>
        </template>
        <template v-for="t in yTicks" :key="`ty-${t.v}`">
          <text :x="f.left - 6" :y="t.py + 3" text-anchor="end">{{ fmtTick(t.v) }}</text>
        </template>
      </g>

      <g :clip-path="`url(#${clipId})`">
        <!-- 方向场 -->
        <line
          v-for="(s, i) in segments"
          :key="`s-${i}`"
          class="ode__seg"
          :class="{ 'is-steep': s.steep }"
          :x1="s.x1"
          :y1="s.y1"
          :x2="s.x2"
          :y2="s.y2"
        />

        <!-- 平衡解（水平线） -->
        <line
          v-for="(h, i) in hlines"
          :key="`h-${i}`"
          class="ode__eq"
          :x1="f.left"
          :x2="f.width - f.right"
          :y1="f.y.a.to(h.v)"
          :y2="f.y.a.to(h.v)"
        />

        <!-- 辅助线（奇点等） -->
        <line
          v-for="(g, i) in guides"
          :key="`g-${i}`"
          class="ode__guide"
          :class="{ 'is-dash': g.dash }"
          :x1="g.x1"
          :y1="g.y1"
          :x2="g.x2"
          :y2="g.y2"
          :stroke="toneOf(g.tone)"
          :opacity="g.opacity ?? 0.7"
        />

        <!-- 解曲线 -->
        <path
          v-for="(c, i) in curves"
          :key="`c-${i}`"
          class="ode__curve"
          :d="c.points"
          :stroke="toneOf(c.tone)"
          :stroke-width="c.width ?? 1.9"
          :stroke-dasharray="c.dash ? '5 4' : null"
        />

        <!-- 标记 -->
        <g v-for="(m, i) in markers" :key="`m-${i}`">
          <circle :cx="m.px" :cy="m.py" r="4" :fill="toneOf(m.tone)" stroke="var(--paper)" stroke-width="1.4" />
          <text v-if="m.label" class="ode__marker-label" :x="m.px + (m.lx ?? 7)" :y="m.py + (m.ly ?? -7)" :fill="toneOf(m.tone)">
            {{ m.label }}
          </text>
        </g>
      </g>

      <text class="ode__axis-name" :x="f.width - f.right - 2" :y="f.height - 4" text-anchor="end">{{ xLabel }}</text>
      <text class="ode__axis-name" :x="4" :y="f.top + 10">{{ yLabel }}</text>
    </svg>

    <div v-if="legend.length" class="ode__legend">
      <span v-for="(it, i) in legend" :key="i" class="ode__legend-item">
        <i :style="{ background: toneOf(it.tone) }" />{{ it.label }}
      </span>
    </div>
    <div v-if="readout" class="ode__readout mono">{{ readout }}</div>
  </div>
</template>

<style scoped>
.ode {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.ode__svg {
  display: block;
  width: 100%;
  height: 100%;
}
.ode__grid line {
  stroke: var(--line-soft);
  stroke-width: 0.8;
}
.ode__axis {
  stroke: var(--line-strong);
}
.ode__axis--strong {
  stroke: var(--ink-400);
}
.ode__ticks text {
  fill: var(--ink-500);
  font-size: 8.5px;
  font-family: var(--font-mono);
}
.ode__seg {
  stroke: rgba(47, 95, 224, 0.55);
  stroke-width: 1.1;
  stroke-linecap: round;
}
.ode__seg.is-steep {
  stroke: rgba(47, 95, 224, 0.35);
}
.ode__eq {
  stroke: var(--curve-4);
  stroke-width: 1.2;
  stroke-dasharray: 6 4;
  opacity: 0.8;
}
.ode__guide {
  stroke-width: 1.3;
}
.ode__guide.is-dash {
  stroke-dasharray: 5 4;
}
.ode__curve {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.ode__marker-label {
  font-size: 9px;
  font-family: var(--font-mono);
  font-weight: 600;
}
.ode__axis-name {
  fill: var(--ink-400);
  font-size: 9.5px;
  font-family: var(--font-mono);
}
.ode__legend {
  position: absolute;
  left: 8px;
  bottom: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--line-soft);
  pointer-events: none;
}
.ode__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.ode__legend-item i {
  width: 9px;
  height: 3px;
  border-radius: 2px;
}
.ode__readout {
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
