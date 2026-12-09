<script setup>
/**
 * 中值定理 · 主图
 *
 * 四层：曲线 → 割线 → 平行切线（每个 ξ 一条）→ 标记。
 * 条件不满足时，割线与切线用灰色虚线画，并在图上明确写「定理不适用」。
 */
import { computed } from 'vue'

import DerivativeAppPlot from '@/components/ui/DerivativeAppPlot.vue'
import { fmtTick } from '@/graphics/calculusGeometry'

const props = defineProps({
  frame: { type: Object, required: true },
  preset: { type: Object, required: true },
  a: { type: Number, required: true },
  b: { type: Number, required: true },
  result: { type: Object, required: true },
  condition: { type: Object, required: true },
  endpoints: { type: Object, required: true },
  picked: { type: Number, default: null }
})

const ok = computed(() => props.condition.ok && props.result.ok)

const curves = computed(() => [{ points: props.frame.line, tone: 'f' }])

const guides = computed(() => {
  const f = props.frame
  if (!f) return []
  const out = []
  const e = props.endpoints
  const xs = [f.x.min, f.x.max]
  const tone = ok.value ? 'xi' : 'ghost'

  // 割线
  if (e.ok) {
    const k = e.slope
    out.push({
      x1: f.x.a.to(xs[0]),
      y1: f.y.a.to(e.fa + k * (xs[0] - props.a)),
      x2: f.x.a.to(xs[1]),
      y2: f.y.a.to(e.fa + k * (xs[1] - props.a)),
      tone: 'xi',
      dash: true,
      width: 1.5
    })
  }

  // 每个 ξ 一条平行切线（只画该点附近一小段，避免全屏都是线）
  const span = (f.x.max - f.x.min) * 0.16
  for (const p of props.result.points ?? []) {
    let y = null
    let k = null
    try {
      y = props.preset.f(p.x)
      k = props.preset.df(p.x)
    } catch {
      y = null
    }
    if (!Number.isFinite(y) || !Number.isFinite(k)) continue
    const x1 = Math.max(f.x.min, p.x - span)
    const x2 = Math.min(f.x.max, p.x + span)
    out.push({
      x1: f.x.a.to(x1),
      y1: f.y.a.to(y + k * (x1 - p.x)),
      x2: f.x.a.to(x2),
      y2: f.y.a.to(y + k * (x2 - p.x)),
      tone,
      width: 2,
      dash: false
    })
  }
  return out
})

const markers = computed(() => {
  const f = props.frame
  if (!f) return []
  const out = []
  for (const p of props.result.points ?? []) {
    let y = null
    try {
      y = props.preset.f(p.x)
    } catch {
      y = null
    }
    if (!Number.isFinite(y)) continue
    out.push({
      px: f.x.a.to(p.x),
      py: f.y.a.to(y),
      tone: 'xi',
      kind: p.n ? 'cross' : 'point'
    })
  }
  return out
})

const bands = computed(() => {
  const f = props.frame
  if (!f) return []
  return [
    {
      x: f.x.a.to(Math.min(props.a, props.b)),
      w: Math.abs(f.x.a.to(props.b) - f.x.a.to(props.a)),
      tone: 'up'
    }
  ]
})

const labels = computed(() => {
  const f = props.frame
  if (!f) return []
  const out = []
  const ya = f.height - f.bottom + 16
  out.push({ x: f.x.a.to(props.a), y: ya, text: `a = ${fmtTick(props.a)}`, tone: 'muted', size: 9 })
  out.push({ x: f.x.a.to(props.b), y: ya, text: `b = ${fmtTick(props.b)}`, tone: 'muted', size: 9 })
  for (const p of props.result.points ?? []) {
    let y = null
    try {
      y = props.preset.f(p.x)
    } catch {
      y = null
    }
    if (!Number.isFinite(y)) continue
    out.push({
      x: f.x.a.to(p.x) + 4,
      y: f.y.a.to(y) - 10,
      text: `ξ ≈ ${fmtTick(p.x)}`,
      anchor: 'start',
      tone: 'xi',
      size: 9.5
    })
  }
  return out
})

const legend = computed(() => [
  { tone: 'f', label: 'f(x)' },
  { tone: 'xi', label: '割线 / 平行切线', dash: true }
])
</script>

<template>
  <div class="mvt">
    <DerivativeAppPlot
      :frame="frame"
      :curves="curves"
      :bands="bands"
      :guides="guides"
      :markers="markers"
      :labels="labels"
      :legend="legend"
      x-label="x"
    />
    <div v-if="!ok" class="mvt__flag">
      {{ result.reason === 'none-sampled' ? '网格上没找到 ξ' : '定理条件不满足：结论不保证成立' }}
    </div>
  </div>
</template>

<style scoped>
.mvt {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.mvt__flag {
  position: absolute;
  right: 12px;
  top: 8px;
  padding: 3px 9px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
  color: var(--warn);
  font-size: 10px;
  font-weight: 600;
  pointer-events: none;
}
</style>
