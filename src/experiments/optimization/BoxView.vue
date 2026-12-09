<script setup>
/**
 * 纸板剪裁 + 折成盒子的伪三维示意（等轴测投影，不引入三维框架）。
 * 只负责画，几何全部来自 buildBoxGeometry。
 */
import { computed } from 'vue'

import { buildBoxGeometry } from '@/graphics/optimizationPainter'

const props = defineProps({
  L: { type: Number, required: true },
  W: { type: Number, required: true },
  x: { type: Number, required: true },
  box: { type: Object, default: () => ({ width: 380, height: 250 }) },
  fold: { type: Number, default: 1 },
  highlight: { type: String, default: '' }
})

const geo = computed(() =>
  buildBoxGeometry({
    L: props.L,
    W: props.W,
    x: props.x,
    box: props.box,
    fold: props.fold
  })
)

const dim = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—')
</script>

<template>
  <div class="boxview">
    <svg
      class="boxview__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      role="img"
      :aria-label="`纸板 ${dim(L, 0)}×${dim(W, 0)} 厘米，四角剪去边长 ${dim(x)} 厘米的正方形`"
    >
      <!-- 纸板 -->
      <path :d="geo.board.path" class="boxview__board" />

      <!-- 剪去的四个角 -->
      <path
        v-for="(c, i) in geo.cuts"
        :key="`cut-${i}`"
        :d="c.path"
        class="boxview__cut"
        :class="{ 'is-highlight': highlight === 'cut' }"
      />

      <!-- 折起后的盒子：侧面从外到内排序，保证遮挡关系正确 -->
      <path
        v-for="f in geo.faces"
        :key="f.id"
        :d="f.path"
        class="boxview__face"
        :class="`boxview__face--${f.tone}`"
      />

      <!-- 底面边长的标注 -->
      <text v-if="!geo.degenerate" :x="geo.width - 8" :y="geo.height - 8" text-anchor="end" class="boxview__hint">
        底面 {{ dim(geo.dims.L) }} × {{ dim(geo.dims.W) }} cm，高 {{ dim(geo.dims.h) }} cm
      </text>
    </svg>
    <p v-if="geo.degenerate" class="boxview__warn">{{ geo.degenerateReason }}</p>
  </div>
</template>

<style scoped>
.boxview {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.boxview__svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.boxview__board {
  fill: rgba(47, 95, 224, 0.06);
  stroke: var(--accent-line);
  stroke-width: 1.4;
  stroke-dasharray: 5 4;
}

.boxview__cut {
  fill: rgba(232, 89, 12, 0.1);
  stroke: var(--curve-2);
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}

.boxview__cut.is-highlight {
  fill: rgba(232, 89, 12, 0.26);
}

.boxview__face {
  stroke: var(--accent-ink);
  stroke-width: 1.1;
  stroke-linejoin: round;
}

.boxview__face--bottom {
  fill: rgba(47, 95, 224, 0.2);
}

.boxview__face--side {
  fill: rgba(47, 95, 224, 0.13);
}

.boxview__face--side-light {
  fill: rgba(47, 95, 224, 0.17);
}

.boxview__face--side-dark {
  fill: rgba(47, 95, 224, 0.09);
}

.boxview__face--side-darker {
  fill: rgba(47, 95, 224, 0.06);
}

.boxview__hint {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-400);
}

.boxview__warn {
  margin: 4px 0 0;
  font-size: 10px;
  color: var(--warn);
  text-align: center;
}
</style>
