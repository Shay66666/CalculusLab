<script setup>
/**
 * 圆柱容器示意：侧视图 + 上下底面椭圆。
 * 有盖 / 无盖用不同画法（无盖时顶面画成虚线开口）。
 */
import { computed } from 'vue'

import { buildCylinderGeometry } from '@/graphics/optimizationPainter'

const props = defineProps({
  r: { type: Number, required: true },
  h: { type: Number, required: true },
  lid: { type: Boolean, default: true },
  box: { type: Object, default: () => ({ width: 300, height: 260 }) }
})

const geo = computed(() =>
  buildCylinderGeometry({ r: props.r, h: props.h, box: props.box, lid: props.lid })
)

const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—')
</script>

<template>
  <div class="cylview">
    <svg
      class="cylview__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      role="img"
      :aria-label="`半径 ${fmt(r)}、高 ${fmt(h)} 的圆柱，${lid ? '有盖' : '无盖'}`"
    >
      <template v-if="!geo.degenerate">
        <!-- 侧壁 -->
        <path :d="geo.sidePath" class="cylview__side" />

        <!-- 底面椭圆（后半可见） -->
        <ellipse
          :cx="geo.bottomEllipse.cx"
          :cy="geo.bottomEllipse.cy"
          :rx="geo.bottomEllipse.rx"
          :ry="geo.bottomEllipse.ry"
          class="cylview__cap"
        />

        <!-- 顶面：有盖实线椭圆（标示一个圆面），无盖虚线椭圆（标示开口） -->
        <ellipse
          :cx="geo.topEllipse.cx"
          :cy="geo.topEllipse.cy"
          :rx="geo.topEllipse.rx"
          :ry="geo.topEllipse.ry"
          class="cylview__top"
          :class="{ 'is-open': !geo.lid }"
        />

        <!-- 半径标注 -->
        <line
          :x1="geo.cx"
          :x2="geo.cx + geo.rx"
          :y1="geo.bottomEllipse.cy"
          :y2="geo.bottomEllipse.cy"
          class="cylview__dim"
        />
        <text :x="geo.cx + geo.rx / 2" :y="geo.bottomEllipse.cy - 6" text-anchor="middle" class="cylview__label">r</text>

        <!-- 高度标注 -->
        <line
          :x1="geo.cx + geo.rx + 14"
          :x2="geo.cx + geo.rx + 14"
          :y1="geo.topEllipse.cy"
          :y2="geo.bottomEllipse.cy"
          class="cylview__dim"
        />
        <text :x="geo.cx + geo.rx + 20" :y="(geo.topEllipse.cy + geo.bottomEllipse.cy) / 2" class="cylview__label">h</text>

        <text :x="geo.width - 8" :y="geo.height - 8" text-anchor="end" class="cylview__hint">
          h / r = {{ geo.dims.ratio.toFixed(3) }}
        </text>
      </template>
    </svg>
    <p v-if="geo.degenerate" class="cylview__warn">{{ geo.reason }}</p>
  </div>
</template>

<style scoped>
.cylview {
  width: 100%;
  height: 100%;
  min-height: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.cylview__svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.cylview__side {
  fill: rgba(47, 95, 224, 0.1);
  stroke: var(--accent-ink);
  stroke-width: 1.4;
}

.cylview__cap {
  fill: rgba(47, 95, 224, 0.16);
  stroke: var(--accent-ink);
  stroke-width: 1.2;
}

.cylview__top {
  fill: rgba(47, 95, 224, 0.22);
  stroke: var(--accent-ink);
  stroke-width: 1.3;
}

.cylview__top.is-open {
  fill: none;
  stroke-dasharray: 5 4;
  stroke: var(--curve-2);
}

.cylview__dim {
  stroke: var(--ink-400);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.cylview__label {
  font-family: var(--font-mono);
  font-size: 10px;
  fill: var(--ink-500);
}

.cylview__hint {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-400);
}

.cylview__warn {
  margin: 4px 0 0;
  font-size: 10px;
  color: var(--warn);
}
</style>
