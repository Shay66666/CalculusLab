<script setup>
/**
 * 情景示意：水箱 / 电路 / 电器 / 滑块弹簧 / 跳转卡片。
 * 只负责画，几何全部来自 accumulatedQuantityPainter。
 */
import { computed } from 'vue'

import {
  buildApplianceSketch,
  buildCircuitSketch,
  buildTankSketch,
  buildWorkSketch
} from '@/graphics/accumulatedQuantityPainter'

const props = defineProps({
  caseId: { type: String, required: true },
  snapshot: { type: Object, default: null },
  rate: { type: Number, default: NaN },
  capacity: { type: Number, default: null },
  box: { type: Object, default: () => ({ width: 260, height: 170 }) },
  capacityHint: { type: String, default: '' }
})

const emit = defineEmits(['goto-kinematics'])

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—')

const tank = computed(() =>
  props.caseId === 'tank'
    ? buildTankSketch({
        amount: props.snapshot?.current ?? 0,
        capacity: props.capacity ?? 100,
        flow: props.rate,
        box: props.box
      })
    : null
)

const circuit = computed(() =>
  props.caseId === 'current'
    ? buildCircuitSketch({ current: props.rate, charge: props.snapshot?.net ?? 0, box: props.box })
    : null
)

const appliance = computed(() =>
  props.caseId === 'power'
    ? buildApplianceSketch({
        power: props.rate,
        energy: props.snapshot?.gross ?? 0,
        maxEnergy: (props.snapshot?.gross ?? 0) * 1.05 || 1,
        box: props.box
      })
    : null
)

const work = computed(() =>
  props.caseId === 'work'
    ? buildWorkSketch({
        x: props.snapshot?.u1 ?? 0,
        xMax: props.box.workXMax ?? 1,
        force: props.rate,
        box: props.box
      })
    : null
)
</script>

<template>
  <div class="scene">
    <!-- 水箱 -->
    <svg v-if="caseId === 'tank'" class="scene__svg" :viewBox="`0 0 ${tank.width} ${tank.height}`" role="img" aria-label="水箱与水位示意">
      <path :d="tank.water.path" class="scene__water" />
      <path :d="tank.tank.path" class="scene__tank" />
      <line :x1="tank.tank.x - 6" :x2="tank.tank.x + tank.tank.w + 6" :y1="tank.bottom" :y2="tank.bottom" class="scene__ground" />
      <!-- 进 / 排水箭头 -->
      <g v-if="tank.flowArrow" class="scene__flow">
        <line :x1="tank.flowArrow.x" :x2="tank.flowArrow.x" :y1="tank.flowArrow.y1" :y2="tank.flowArrow.y2" />
        <polygon
          :points="
            tank.flowArrow.dir > 0
              ? `${tank.flowArrow.x},${tank.flowArrow.y2} ${tank.flowArrow.x - 4},${tank.flowArrow.y2 + 7} ${tank.flowArrow.x + 4},${tank.flowArrow.y2 + 7}`
              : `${tank.flowArrow.x},${tank.flowArrow.y2} ${tank.flowArrow.x - 4},${tank.flowArrow.y2 - 7} ${tank.flowArrow.x + 4},${tank.flowArrow.y2 - 7}`
          "
        />
      </g>
      <text :x="tank.tank.x + tank.tank.w / 2" :y="tank.tank.y - 20" text-anchor="middle" class="scene__label">
        {{ tank.flowArrow ? (rate > 0 ? '进水' : '排水') : '静止' }} q = {{ fmt(rate) }}
      </text>
      <text :x="tank.tank.x + tank.tank.w / 2" :y="tank.tank.y + tank.tank.h + 16" text-anchor="middle" class="scene__label">
        V = {{ fmt(snapshot?.current, 1) }} / {{ fmt(capacity, 0) }} cm³
      </text>
      <text v-if="tank.fill.full" :x="tank.tank.x + tank.tank.w / 2" :y="tank.tank.y + 14" text-anchor="middle" class="scene__warn">已满</text>
      <text v-if="tank.fill.empty" :x="tank.tank.x + tank.tank.w / 2" :y="tank.tank.y + 14" text-anchor="middle" class="scene__warn">已空</text>
    </svg>

    <!-- 电路 -->
    <svg v-else-if="caseId === 'current'" class="scene__svg" :viewBox="`0 0 ${circuit.width} ${circuit.height}`" role="img" aria-label="电路与电流方向">
      <path :d="circuit.path" class="scene__wire" />
      <rect :x="circuit.source.x - 8" :y="circuit.source.y - 12" width="16" height="24" class="scene__source" />
      <circle :cx="circuit.load.x" :cy="circuit.load.y" r="9" class="scene__load" />
      <g v-for="(a, i) in circuit.arrows" :key="`ar-${i}`" class="scene__arrow">
        <polygon
          :points="`${a.x},${a.y} ${a.x - 6 * a.dir},${a.y - 4} ${a.x - 6 * a.dir},${a.y + 4}`"
        />
      </g>
      <text :x="circuit.load.x + 16" :y="circuit.load.y + 4" class="scene__label">R</text>
      <text :x="circuit.source.x - 14" :y="circuit.source.y + 4" text-anchor="end" class="scene__label">E</text>
      <text :x="circuit.width / 2" :y="circuit.height - 6" text-anchor="middle" class="scene__label">
        I = {{ fmt(rate, 3) }} A　　Q = {{ fmt(snapshot?.net, 3) }} C
      </text>
    </svg>

    <!-- 电器 -->
    <svg v-else-if="caseId === 'power'" class="scene__svg" :viewBox="`0 0 ${appliance.width} ${appliance.height}`" role="img" aria-label="功率仪表与累计电能">
      <rect :x="appliance.meter.x" :y="appliance.meter.y" :width="appliance.meter.w" :height="appliance.meter.h" class="scene__meter" />
      <path
        :d="`M ${appliance.needle.cx - appliance.needle.r} ${appliance.needle.cy} A ${appliance.needle.r} ${appliance.needle.r} 0 0 1 ${appliance.needle.cx + appliance.needle.r} ${appliance.needle.cy}`"
        class="scene__arc"
      />
      <line
        :x1="appliance.needle.cx"
        :y1="appliance.needle.cy"
        :x2="appliance.needle.cx - appliance.needle.r * appliance.needle.frac"
        :y2="appliance.needle.cy - appliance.needle.r * 0.85 * appliance.needle.frac"
        class="scene__needle"
      />
      <text :x="appliance.needle.cx" :y="appliance.meter.y + 14" text-anchor="middle" class="scene__label">P</text>
      <text :x="appliance.meter.x + appliance.meter.w / 2" :y="appliance.meter.y + appliance.meter.h + 14" text-anchor="middle" class="scene__label">
        {{ fmt(rate, 0) }} W
      </text>
      <rect :x="appliance.energyBar.x" :y="appliance.energyBar.y" :width="appliance.energyBar.w" :height="appliance.energyBar.h" class="scene__bar-bg" />
      <rect
        :x="appliance.energyBar.x"
        :y="appliance.energyBar.y"
        :width="appliance.energyBar.w * appliance.energyBar.frac"
        :height="appliance.energyBar.h"
        class="scene__bar"
      />
      <text :x="appliance.energyBar.x" :y="appliance.energyBar.y + 30" class="scene__label">累计电能</text>
    </svg>

    <!-- 变力做功 -->
    <svg v-else-if="caseId === 'work'" class="scene__svg" :viewBox="`0 0 ${work.width} ${work.height}`" role="img" aria-label="滑块、弹簧与力的方向">
      <line :x1="work.track.x1" :x2="work.track.x2" :y1="work.track.y" :y2="work.track.y" class="scene__ground" />
      <line :x1="work.wall.x" :x2="work.wall.x" :y1="work.wall.y1" :y2="work.wall.y2" class="scene__wall" />
      <path v-if="work.springPath" :d="work.springPath" class="scene__spring" />
      <rect :x="work.block.x" :y="work.block.y" :width="work.block.w" :height="work.block.h" class="scene__block" />
      <g v-if="work.forceArrow" class="scene__force">
        <line :x1="work.forceArrow.x1" :x2="work.forceArrow.x2" :y1="work.forceArrow.y" :y2="work.forceArrow.y" />
        <polygon
          :points="`${work.forceArrow.x2},${work.forceArrow.y} ${work.forceArrow.x2 - 6 * work.forceArrow.dir},${work.forceArrow.y - 4} ${work.forceArrow.x2 - 6 * work.forceArrow.dir},${work.forceArrow.y + 4}`"
        />
      </g>
      <text :x="work.block.x + work.block.w / 2" :y="work.block.y - 22" text-anchor="middle" class="scene__label">
        F = {{ fmt(rate, 2) }} N
      </text>
      <text :x="work.width - 10" :y="work.track.y + 28" text-anchor="end" class="scene__label">
        x = {{ fmt(snapshot?.u1, 3) }} m
      </text>
    </svg>

    <!-- 运动学：跳转卡片 -->
    <div v-else-if="caseId === 'kinematics'" class="goto">
      <p class="goto__title">这个案例不重复实现运动学</p>
      <p class="goto__text">
        完整的运动学实验（八组预设、三图联动、分段不可导、微积分闭环验证）在左侧课程地图的
        「一维运动学」里。这里只做「累积量视角」的对照。
      </p>
      <button class="btn btn--sm btn--primary" type="button" @click="emit('goto-kinematics')">
        打开一维运动学实验 →
      </button>
    </div>

    <p v-if="capacityHint" class="scene__hint">{{ capacityHint }}</p>
  </div>
</template>

<style scoped>
.scene {
  width: 100%;
  height: 100%;
  min-height: 120px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
}

.scene__svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.scene__water {
  fill: rgba(47, 95, 224, 0.24);
}

.scene__tank {
  fill: none;
  stroke: var(--ink-500);
  stroke-width: 1.6;
}

.scene__ground {
  stroke: var(--ink-400);
  stroke-width: 1.4;
}

.scene__flow line {
  stroke: var(--curve-1);
  stroke-width: 2;
}

.scene__flow polygon {
  fill: var(--curve-1);
}

.scene__label {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--ink-600);
}

.scene__warn {
  font-size: 9.5px;
  font-weight: 600;
  fill: var(--warn);
}

.scene__wire {
  fill: none;
  stroke: var(--ink-500);
  stroke-width: 1.6;
}

.scene__source {
  fill: var(--paper);
  stroke: var(--ink-600);
  stroke-width: 1.6;
}

.scene__load {
  fill: var(--paper);
  stroke: var(--ink-600);
  stroke-width: 1.4;
}

.scene__arrow polygon {
  fill: var(--curve-1);
}

.scene__meter {
  fill: var(--paper-3);
  stroke: var(--line);
  stroke-width: 1;
  rx: 4;
}

.scene__arc {
  fill: none;
  stroke: var(--ink-300);
  stroke-width: 3;
}

.scene__needle {
  stroke: var(--curve-2);
  stroke-width: 2;
  stroke-linecap: round;
}

.scene__bar-bg {
  fill: var(--paper-3);
  stroke: var(--line);
  stroke-width: 1;
  rx: 3;
}

.scene__bar {
  fill: rgba(232, 89, 12, 0.6);
  rx: 3;
}

.scene__wall {
  stroke: var(--ink-500);
  stroke-width: 3;
}

.scene__spring {
  fill: none;
  stroke: var(--curve-4);
  stroke-width: 1.6;
}

.scene__block {
  fill: rgba(47, 95, 224, 0.3);
  stroke: var(--accent-ink);
  stroke-width: 1.4;
  rx: 3;
}

.scene__force line {
  stroke: var(--curve-2);
  stroke-width: 2;
}

.scene__force polygon {
  fill: var(--curve-2);
}

.goto {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  max-width: 420px;
  text-align: center;
}

.goto__title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-700);
}

.goto__text {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.65;
  color: var(--ink-500);
}

.scene__hint {
  margin: 0;
  font-size: 9.5px;
  color: var(--warn);
  text-align: center;
}
</style>
