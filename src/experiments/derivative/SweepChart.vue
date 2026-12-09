<script setup>
import { computed } from 'vue'

/**
 * 差商误差随 Δx 变化图（双对数）。
 * 三条线：前向 / 后向 / 中心。用来解释「Δx 不是越小越好」。
 */
const props = defineProps({
  rows: { type: Array, default: () => [] },
  currentH: { type: Number, default: 1 },
  reference: { type: Number, default: null },
  referenceSource: { type: String, default: '' },
  reason: { type: String, default: '' },
  reason: { type: String, default: '' }
})

const W = 286
const H = 150
const PAD = { left: 34, right: 10, top: 12, bottom: 24 }

// 注意：这里的 key 必须与 points 里的短字段（f / b / c）一致，
// 否则 pathFor 取到 undefined，曲线会「静默地」一条都画不出来。
const series = computed(() => [
  { key: 'f', color: '#d9480f', label: '前向' },
  { key: 'b', color: '#0b8a6a', label: '后向' },
  { key: 'c', color: '#2f5fe0', label: '中心' }
])

const points = computed(() =>
  props.rows
    .map((r) => ({
      h: r.h,
      f: r.errorForward,
      b: r.errorBackward,
      c: r.errorCentral
    }))
    .filter((r) => r.h > 0)
)

const domain = computed(() => {
  const hs = points.value.map((r) => r.h)
  if (!hs.length) return null
  const lo = Math.log10(Math.min(...hs))
  const hi = Math.log10(Math.max(...hs))
  return { lo, hi: hi > lo ? hi : lo + 1 }
})

const range = computed(() => {
  const vals = []
  for (const r of points.value) {
    for (const v of [r.f, r.b, r.c]) if (Number.isFinite(v) && v > 0) vals.push(Math.log10(v))
  }
  if (!vals.length) return null
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (!(hi > lo)) hi = lo + 1
  return { lo, hi }
})

const sx = (h) => {
  const d = domain.value
  if (!d) return PAD.left
  const t = (Math.log10(h) - d.lo) / (d.hi - d.lo)
  return PAD.left + t * (W - PAD.left - PAD.right)
}

const sy = (v) => {
  const r = range.value
  if (!r || !(v > 0)) return null
  const t = (Math.log10(v) - r.lo) / (r.hi - r.lo)
  return H - PAD.bottom - t * (H - PAD.top - PAD.bottom)
}

function pathFor(key) {
  const segs = []
  let cur = []
  for (const r of points.value) {
    const v = r[key]
    if (!Number.isFinite(v) || v <= 0) {
      if (cur.length >= 2) segs.push(cur)
      cur = []
      continue
    }
    cur.push([sx(r.h), sy(v)])
  }
  if (cur.length >= 2) segs.push(cur)
  return segs.map((seg) => seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')).join(' ')
}

const currentX = computed(() => {
  const d = domain.value
  if (!d || !(props.currentH > 0)) return null
  const l = Math.log10(props.currentH)
  if (l < d.lo || l > d.hi) return null
  return sx(props.currentH)
})

const xTicks = computed(() => {
  const d = domain.value
  if (!d) return []
  const e0 = Math.ceil(d.lo)
  const e1 = Math.floor(d.hi)
  const total = Math.max(1, e1 - e0 + 1)
  // 286px 宽放不下十几个标签，隔几个标一次，网格线仍然每个量级都画
  const step = Math.max(1, Math.ceil(total / 5))
  const out = []
  for (let e = e0; e <= e1; e++) {
    const major = (e - e0) % step === 0
    out.push({ x: sx(Math.pow(10, e)), label: major ? `1e${e}` : '' })
  }
  return out
})

const yTicks = computed(() => {
  const r = range.value
  if (!r) return []
  const out = []
  const step = Math.max(1, Math.ceil((r.hi - r.lo) / 3))
  for (let e = Math.ceil(r.lo); e <= Math.floor(r.hi); e += step) {
    out.push({ y: sy(Math.pow(10, e)), label: `1e${e}` })
  }
  return out
})

/** 有数据点但没有一条可画的误差曲线（例如该点本身没有参考导数） */
const noCurve = computed(
  () => points.value.length > 0 && series.value.every((s) => !pathFor(s.key))
)
</script>

<template>
  <div class="chart">
    <!-- 没有参照值时一条曲线都画不出来，这时不要留一个空坐标系 ——
         空图会被误读成「误差为零」，比不画更糟。 -->
    <svg
      v-if="!noCurve"
      :viewBox="`0 0 ${W} ${H}`"
      role="img"
      aria-label="差商误差随 Δx 变化图"
    >
      <line
        v-for="(t, i) in xTicks"
        :key="`gx${i}`"
        :x1="t.x"
        :x2="t.x"
        :y1="PAD.top"
        :y2="H - PAD.bottom"
        stroke="#eef1f7"
        stroke-width="1"
      />
      <line
        v-for="t in yTicks"
        :key="`gy${t.label}`"
        :x1="PAD.left"
        :x2="W - PAD.right"
        :y1="t.y"
        :y2="t.y"
        stroke="#eef1f7"
        stroke-width="1"
      />

      <line :x1="PAD.left" :x2="W - PAD.right" :y1="H - PAD.bottom" :y2="H - PAD.bottom" stroke="#c2ccda" />
      <line :x1="PAD.left" :x2="PAD.left" :y1="PAD.top" :y2="H - PAD.bottom" stroke="#c2ccda" />

      <line
        v-if="currentX !== null"
        :x1="currentX"
        :x2="currentX"
        :y1="PAD.top"
        :y2="H - PAD.bottom"
        stroke="#c2255c"
        stroke-width="1"
        stroke-dasharray="3 3"
      />

      <path
        v-for="s in series"
        :key="s.key"
        :d="pathFor(s.key)"
        fill="none"
        :stroke="s.color"
        stroke-width="1.5"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      <text
        v-for="(t, i) in xTicks"
        :key="`tx${i}`"
        :x="t.x"
        :y="H - 8"
        text-anchor="middle"
        font-size="7"
        fill="#7a8798"
      >
        {{ t.label }}
      </text>
      <text
        v-for="t in yTicks"
        :key="`ty${t.label}`"
        :x="PAD.left - 4"
        :y="t.y + 2.5"
        text-anchor="end"
        font-size="7"
        fill="#7a8798"
      >
        {{ t.label }}
      </text>
    </svg>

    <div v-if="!noCurve" class="legend">
      <span v-for="s in series" :key="s.key" class="legend__item">
        <i :style="{ background: s.color }" />
        {{ s.label }}
      </span>
    </div>

    <p v-if="!points.length" class="empty">暂无数据</p>
    <p v-else-if="noCurve" class="empty">
      {{ reason || '该点没有可用来比对的导数参考值（例如函数在此不可导），因此无法画误差曲线。' }}
    </p>
    <p v-else class="ref">
      参考值 {{ reference }}<template v-if="referenceSource === 'exact'">（解析导数）</template>
      <template v-else-if="referenceSource === 'adaptive'">（自适应数值差分，不是解析值）</template>
    </p>
  </div>
</template>

<style scoped>
.chart {
  position: relative;
  padding: 2px 0 0;
}

svg {
  width: 100%;
  height: auto;
  display: block;
}

.legend {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 3px;
}

.legend__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-400);
}

.legend__item i {
  width: 9px;
  height: 2px;
  border-radius: 1px;
}

.empty {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-400);
}

.ref {
  margin: 6px 0 0;
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--ink-400);
}
</style>
