<script setup>
/**
 * 场景示意：四个案例各画一种正视图。
 * 只负责画，几何全部来自 relatedRatesPainter。
 */
import { computed } from 'vue'

import {
  buildConeSketch,
  buildCylinderSketch,
  buildDilutionSketch,
  buildShadowSketch
} from '@/graphics/relatedRatesPainter'

const props = defineProps({
  caseId: { type: String, required: true },
  params: { type: Object, required: true },
  state: { type: Object, default: null },
  box: { type: Object, default: () => ({ width: 300, height: 200 }) }
})

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—')

const cylinder = computed(() =>
  props.caseId === 'cylinder'
    ? buildCylinderSketch({ R: props.params.R, H: props.params.H, h: props.state?.h ?? 0, box: props.box })
    : null
)

const cone = computed(() =>
  props.caseId === 'cone'
    ? buildConeSketch({ R: props.params.R, H: props.params.H, h: props.state?.h ?? 0, box: props.box })
    : null
)

const shadow = computed(() =>
  props.caseId === 'shadow'
    ? buildShadowSketch({
        H: props.params.H,
        h: props.params.h,
        x: props.state?.x ?? 0,
        y: props.state?.y ?? 0,
        box: props.box
      })
    : null
)

const dilution = computed(() =>
  props.caseId === 'dilution'
    ? buildDilutionSketch({
        V: props.state?.V ?? 0,
        Vmax: props.params.Vmax,
        M: props.state?.M ?? 0,
        M0: props.params.M0,
        box: props.box
      })
    : null
)

const full = computed(() => props.state?.status === 'capped')
</script>

<template>
  <div class="scene">
    <!-- 圆柱水箱 -->
    <svg v-if="caseId === 'cylinder'" class="scene__svg" :viewBox="`0 0 ${cylinder.width} ${cylinder.height}`" role="img" aria-label="圆柱水箱正视图">
      <path :d="cylinder.water.path" class="scene__water" />
      <path :d="cylinder.tankPath" class="scene__tank" />
      <line :x1="cylinder.cx - cylinder.halfW - 6" :x2="cylinder.cx + cylinder.halfW + 6" :y1="cylinder.tankBottom" :y2="cylinder.tankBottom" class="scene__ground" />
      <g class="scene__ticks">
        <g v-for="tk in cylinder.ticks" :key="`ct-${tk.v}`">
          <line :x1="cylinder.cx + cylinder.halfW" :x2="cylinder.cx + cylinder.halfW + 4" :y1="tk.y" :y2="tk.y" />
          <text :x="cylinder.cx + cylinder.halfW + 7" :y="tk.y + 3">{{ tk.label }}</text>
        </g>
      </g>
      <line :x1="cylinder.radius.x1" :x2="cylinder.radius.x2" :y1="cylinder.radius.y" :y2="cylinder.radius.y" class="scene__dim" />
      <text :x="(cylinder.radius.x1 + cylinder.radius.x2) / 2" :y="cylinder.radius.y + 12" text-anchor="middle" class="scene__label">R</text>
      <text :x="cylinder.cx - cylinder.halfW - 8" :y="cylinder.water.y - 4" text-anchor="end" class="scene__value">h = {{ fmt(state?.h) }}</text>
      <text v-if="full" :x="cylinder.cx" :y="cylinder.tankTop - 6" text-anchor="middle" class="scene__warn">已注满</text>
    </svg>

    <!-- 倒圆锥水箱 -->
    <svg v-else-if="caseId === 'cone'" class="scene__svg" :viewBox="`0 0 ${cone.width} ${cone.height}`" role="img" aria-label="倒圆锥水箱正视图">
      <path :d="cone.water.path" class="scene__water" />
      <path :d="cone.conePath" class="scene__tank" />
      <line v-if="cone.surface" :x1="cone.surface.x1" :x2="cone.surface.x2" :y1="cone.surface.y" :y2="cone.surface.y" class="scene__surface" />
      <!-- 相似三角形的两条对应边 -->
      <line :x1="cone.similar.full.x1" :y1="cone.similar.full.y1" :x2="cone.similar.full.x2" :y2="cone.similar.full.y2" class="scene__similar" />
      <line
        v-if="cone.similar.partial"
        :x1="cone.similar.partial.x1"
        :y1="cone.similar.partial.y1"
        :x2="cone.similar.partial.x2"
        :y2="cone.similar.partial.y2"
        class="scene__similar scene__similar--part"
      />
      <g class="scene__ticks">
        <g v-for="tk in cone.ticks" :key="`kt-${tk.v}`">
          <line :x1="cone.cx + cone.halfW + 2" :x2="cone.cx + cone.halfW + 6" :y1="tk.y" :y2="tk.y" />
          <text :x="cone.cx + cone.halfW + 9" :y="tk.y + 3">{{ tk.label }}</text>
        </g>
      </g>
      <text :x="cone.cx + 8" :y="cone.apexY - 4" class="scene__value">h = {{ fmt(state?.h) }}</text>
      <text v-if="full" :x="cone.cx" :y="cone.topY - 6" text-anchor="middle" class="scene__warn">已注满</text>
    </svg>

    <!-- 路灯影子 -->
    <svg v-else-if="caseId === 'shadow'" class="scene__svg" :viewBox="`0 0 ${shadow.width} ${shadow.height}`" role="img" aria-label="路灯与行人的影子侧视图">
      <line :x1="8" :x2="shadow.width - 8" :y1="shadow.groundY" :y2="shadow.groundY" class="scene__ground" />
      <!-- 光线 -->
      <line :x1="shadow.ray.x1" :y1="shadow.ray.y1" :x2="shadow.ray.x2" :y2="shadow.ray.y2" class="scene__ray" />
      <!-- 灯柱 -->
      <rect :x="shadow.lamp.x - 3" :y="shadow.lamp.topY" width="6" :height="shadow.lamp.height" class="scene__pole" />
      <circle :cx="shadow.lamp.x" :cy="shadow.lamp.topY" r="5" class="scene__lamp" />
      <!-- 行人 -->
      <rect
        :x="shadow.person.x - 4"
        :y="shadow.person.topY"
        width="8"
        :height="shadow.person.height"
        class="scene__person"
      />
      <!-- 影子 -->
      <line :x1="shadow.shadow.x1" :x2="shadow.shadow.x2" :y1="shadow.shadow.y" :y2="shadow.shadow.y" class="scene__shadow" />
      <!-- 距离标注 -->
      <line :x1="shadow.dims.x.x1" :x2="shadow.dims.x.x2" :y1="shadow.dims.x.y" :y2="shadow.dims.x.y" class="scene__dim" />
      <text :x="(shadow.dims.x.x1 + shadow.dims.x.x2) / 2" :y="shadow.dims.x.y + 12" text-anchor="middle" class="scene__label">x</text>
      <line :x1="shadow.dims.y.x1" :x2="shadow.dims.y.x2" :y1="shadow.dims.y.y" :y2="shadow.dims.y.y" class="scene__dim scene__dim--y" />
      <text :x="(shadow.dims.y.x1 + shadow.dims.y.x2) / 2" :y="shadow.dims.y.y + 12" text-anchor="middle" class="scene__label">y</text>
      <text :x="10" :y="shadow.lamp.topY - 8" class="scene__value">H = {{ fmt(params.H, 1) }}</text>
      <text :x="shadow.person.x + 8" :y="shadow.person.topY - 6" class="scene__value">h = {{ fmt(params.h, 1) }}</text>
    </svg>

    <!-- 溶液稀释 -->
    <svg v-else-if="caseId === 'dilution'" class="scene__svg" :viewBox="`0 0 ${dilution.width} ${dilution.height}`" role="img" aria-label="溶液箱与溶质质量示意">
      <path :d="dilution.water.path" class="scene__water" />
      <path :d="dilution.tank.path" class="scene__tank" />
      <line
        :x1="dilution.tank.x - 4"
        :x2="dilution.tank.x + dilution.tank.w + 4"
        :y1="dilution.tank.y + dilution.tank.h"
        :y2="dilution.tank.y + dilution.tank.h"
        class="scene__ground"
      />
      <!-- 溶质质量条：长度按 M/M0 比例，质量守恒时保持满格 -->
      <rect
        :x="dilution.massBar.x"
        :y="dilution.massBar.y"
        :width="dilution.massBar.w"
        :height="dilution.massBar.h"
        class="scene__massbar-bg"
      />
      <rect
        :x="dilution.massBar.x"
        :y="dilution.massBar.y"
        :width="dilution.massBar.w * dilution.massBar.frac"
        :height="dilution.massBar.h"
        class="scene__massbar"
      />
      <text :x="dilution.massBar.x" :y="dilution.massBar.y - 5" class="scene__label">溶质 M（守恒）</text>
      <text :x="dilution.tank.x + dilution.tank.w / 2" :y="dilution.tank.y - 6" text-anchor="middle" class="scene__value">V = {{ fmt(state?.V, 1) }}</text>
      <text :x="dilution.tank.x + dilution.tank.w / 2" :y="dilution.tank.y + dilution.tank.h + 14" text-anchor="middle" class="scene__label">溶液箱</text>
      <text v-if="full" :x="dilution.tank.x + dilution.tank.w / 2" :y="dilution.tank.y + dilution.tank.h - 8" text-anchor="middle" class="scene__warn">已满</text>
    </svg>
  </div>
</template>

<style scoped>
.scene {
  width: 100%;
  height: 100%;
  min-height: 130px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.scene__svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.scene__water {
  fill: rgba(47, 95, 224, 0.22);
}

.scene__tank {
  fill: none;
  stroke: var(--ink-500);
  stroke-width: 1.6;
  stroke-linejoin: round;
}

.scene__ground {
  stroke: var(--ink-400);
  stroke-width: 1.4;
}

.scene__surface {
  stroke: var(--curve-1);
  stroke-width: 2.2;
  stroke-linecap: round;
}

.scene__similar {
  stroke: var(--curve-4);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  opacity: 0.7;
}

.scene__similar--part {
  stroke: var(--curve-2);
  opacity: 0.9;
}

.scene__ticks line {
  stroke: var(--ink-300);
  stroke-width: 1;
}

.scene__ticks text {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.scene__dim {
  stroke: var(--ink-400);
  stroke-width: 1;
  stroke-dasharray: 3 2;
}

.scene__dim--y {
  stroke: var(--curve-2);
}

.scene__label {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-500);
}

.scene__value {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-700);
  font-weight: 600;
}

.scene__warn {
  font-size: 9.5px;
  fill: var(--warn);
  font-weight: 600;
}

.scene__pole {
  fill: var(--ink-600);
}

.scene__lamp {
  fill: #ffd166;
  stroke: var(--ink-500);
  stroke-width: 1;
}

.scene__person {
  fill: rgba(16, 30, 54, 0.5);
}

.scene__shadow {
  stroke: var(--curve-2);
  stroke-width: 3;
  stroke-linecap: round;
}

.scene__ray {
  stroke: rgba(255, 209, 102, 0.9);
  stroke-width: 1.6;
  stroke-dasharray: 6 3;
}

.scene__massbar-bg {
  fill: var(--paper-3);
  stroke: var(--line);
  stroke-width: 1;
  rx: 3;
}

.scene__massbar {
  fill: rgba(232, 89, 12, 0.5);
  rx: 3;
}
</style>
