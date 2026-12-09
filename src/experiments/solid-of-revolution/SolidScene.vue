<script setup>
/**
 * 旋转体体积 · 伪三维示意
 *
 * 左边：平面区域（截面视图）；右边：绕轴旋转得到的立体，用一组椭圆柱片表示。
 * 椭圆柱片的数量由「切片数」滑块控制，体积不会随切片数改变 —— 那只是示意精度。
 */
import { computed } from 'vue'

const props = defineProps({
  solid: { type: Object, required: true },
  region: { type: Object, required: true }
})

const shells = computed(() => props.solid.shells ?? [])
const outline = computed(() => props.solid.outline ?? [])

/** 立体外轮廓（上半侧母线） */
const outlinePath = computed(() => {
  const pts = outline.value
  if (pts.length < 2) return ''
  return `M${pts.map((p) => `${p.px.toFixed(1)},${p.pyOut.toFixed(1)}`).join(' L')}`
})

/** 内轮廓（圆环法的内壁） */
const innerPath = computed(() => {
  const pts = outline.value.filter((p) => p.pyIn !== p.pyOut)
  if (pts.length < 2) return ''
  return `M${pts.map((p) => `${p.px.toFixed(1)},${p.pyIn.toFixed(1)}`).join(' L')}`
})
</script>

<template>
  <div class="sol">
    <div class="sol__pane">
      <span class="sol__tag">截面（绕 x 轴旋转）</span>
      <svg v-if="region" class="sol__svg" :viewBox="`0 0 ${region.width} ${region.height}`" role="img">
        <line class="sol__axis" :x1="region.left" :x2="region.width - region.right" :y1="region.axisY" :y2="region.axisY" />
        <path class="sol__region" :d="region.path" />
      </svg>
    </div>
    <div class="sol__pane sol__pane--solid">
      <span class="sol__tag" v-if="solid">立体（{{
        shells.length
      }} 片）</span>
      <svg v-if="solid" class="sol__svg" :viewBox="`0 0 ${solid.width} ${solid.height}`" role="img">
        <!-- 旋转轴 -->
        <line class="sol__axis" :x1="solid.left - 10" :x2="solid.width - solid.right + 10" :y1="solid.axisY" :y2="solid.axisY" />
        <!-- 柱片：从后往前画（远端先画），营造层次 -->
        <g v-for="(s, i) in shells" :key="i" class="sol__shell">
          <ellipse
            v-if="s.rIn > 1e-6"
            class="sol__ellipse sol__ellipse--in"
            :cx="s.px1"
            :cy="s.cy"
            :rx="Math.max(0.4, s.rxIn)"
            :ry="Math.max(0.3, s.ryIn)"
          />
          <ellipse
            class="sol__ellipse"
            :cx="s.px1"
            :cy="s.cy"
            :rx="Math.max(0.4, s.rxOut)"
            :ry="Math.max(0.3, s.ryOut)"
            :class="{ 'is-bad': !s.valid }"
          />
          <line class="sol__rail" :x1="s.px0" :x2="s.px1" :y1="s.cy - s.ryOut" :y2="s.cy - s.ryOut" />
          <line class="sol__rail" :x1="s.px0" :x2="s.px1" :y1="s.cy + s.ryOut" :y2="s.cy + s.ryOut" />
        </g>
        <path class="sol__outline" :d="outlinePath" />
        <path v-if="innerPath" class="sol__inner" :d="innerPath" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.sol {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.sol__pane {
  position: relative;
  flex: 0 0 34%;
  min-height: 0;
  border-bottom: 1px solid var(--line-soft);
}
.sol__pane--solid {
  flex: 1;
}
.sol__svg {
  display: block;
  width: 100%;
  height: 100%;
}
.sol__tag {
  position: absolute;
  left: 8px;
  top: 5px;
  z-index: 2;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.82);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  color: var(--ink-500);
  pointer-events: none;
}
.sol__axis {
  stroke: var(--ink-300);
  stroke-width: 1;
  stroke-dasharray: 4 3;
}
.sol__region {
  fill: rgba(47, 95, 224, 0.16);
  stroke: var(--accent);
  stroke-width: 1.6;
}
.sol__ellipse {
  fill: rgba(232, 89, 12, 0.07);
  stroke: rgba(232, 89, 12, 0.55);
  stroke-width: 0.8;
}
.sol__ellipse--in {
  fill: var(--paper);
  stroke: rgba(232, 89, 12, 0.45);
}
.sol__ellipse.is-bad {
  fill: rgba(192, 47, 66, 0.16);
  stroke: var(--danger);
}
.sol__rail {
  stroke: rgba(232, 89, 12, 0.35);
  stroke-width: 0.7;
}
.sol__outline {
  fill: none;
  stroke: var(--curve-2);
  stroke-width: 1.8;
}
.sol__inner {
  fill: none;
  stroke: var(--curve-5);
  stroke-width: 1.5;
  stroke-dasharray: 5 3;
}
</style>
