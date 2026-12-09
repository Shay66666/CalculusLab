<script setup>
/**
 * 二维抛体场景（等比例）。
 *
 * **必须等比例**：横纵比例不一致会把抛物线拉扁，学生看到的抛射角和切线方向全是错的。
 * 几何全部来自 projectilePainter.buildTrajectoryScene。
 */
import { computed } from 'vue'

import { buildTrajectoryScene } from '@/graphics/projectilePainter'

const props = defineProps({
  trajectory: { type: Object, required: true },
  solution: { type: Object, required: true },
  current: { type: Object, default: null },
  box: { type: Object, default: () => ({ width: 420, height: 300 }) },
  showVectors: { type: Boolean, default: true },
  showComponents: { type: Boolean, default: true }
})

const geo = computed(() =>
  buildTrajectoryScene({
    trajectory: props.trajectory,
    solution: props.solution,
    box: props.box,
    current: props.current,
    showVectors: props.showVectors
  })
)

const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—')
</script>

<template>
  <div class="pscene">
    <svg
      class="pscene__svg"
      :viewBox="`0 0 ${geo.width} ${geo.height}`"
      role="img"
      :aria-label="`抛体轨迹：水平射程 ${fmt(solution.range)} 米，最高 ${fmt(solution.apexHeight)} 米`"
    >
      <defs>
        <clipPath id="proj-scene-clip">
          <rect :x="geo.padL - 4" :y="geo.padTop - 4" :width="geo.plotW + 8" :height="geo.plotH + 8" />
        </clipPath>
        <marker id="proj-arrow-v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--curve-1)" />
        </marker>
        <marker id="proj-arrow-g" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--curve-2)" />
        </marker>
      </defs>

      <!-- 网格 -->
      <g class="pscene__grid">
        <g v-for="tk in geo.yTicks" :key="`y-${tk.v}`">
          <line :x1="geo.originX" :x2="geo.padL + geo.plotW" :y1="tk.y" :y2="tk.y" />
          <text :x="geo.originX - 6" :y="tk.y + 3" text-anchor="end">{{ tk.label }}</text>
        </g>
        <g v-for="tk in geo.xTicks" :key="`x-${tk.v}`">
          <line :x1="tk.x" :x2="tk.x" :y1="geo.plotTop ?? geo.padTop" :y2="geo.groundY" />
          <text :x="tk.x" :y="geo.groundY + 15" text-anchor="middle">{{ tk.label }}</text>
        </g>
      </g>

      <!-- 地面 -->
      <line :x1="geo.originX" :x2="geo.padL + geo.plotW" :y1="geo.groundY" :y2="geo.groundY" class="pscene__ground" />
      <line :x1="geo.originX" :x2="geo.originX" :y1="geo.padTop" :y2="geo.groundY" class="pscene__axis" />

      <g clip-path="url(#proj-scene-clip)">
        <!-- 完整预测轨迹 -->
        <polyline :points="geo.path" class="pscene__path-predict" />
        <!-- 已经走过的轨迹 -->
        <polyline v-if="geo.traveled" :points="geo.traveled" class="pscene__path-traveled" />

        <!-- 关键点 -->
        <g v-for="(lm, i) in geo.landmarks" :key="`lm-${i}`">
          <circle v-if="lm.kind === 'apex'" :cx="lm.px" :cy="lm.py" r="3.6" class="pscene__apex" />
          <rect v-if="lm.kind === 'landing'" :x="lm.px - 3" :y="lm.py - 3" width="6" height="6" class="pscene__landing" />
          <circle v-if="lm.kind === 'launch'" :cx="lm.px" :cy="lm.py" r="4" class="pscene__launch" />
        </g>

        <!-- 分量矩形 -->
        <path v-if="showComponents && geo.components" :d="geo.components.boxPath" class="pscene__comp" />

        <!-- 速度向量 -->
        <line
          v-if="geo.velocityArrow"
          :x1="geo.velocityArrow.x1"
          :y1="geo.velocityArrow.y1"
          :x2="geo.velocityArrow.x2"
          :y2="geo.velocityArrow.y2"
          class="pscene__v"
          marker-end="url(#proj-arrow-v)"
        />
        <!-- 重力加速度向量 -->
        <line
          v-if="geo.gravityArrow"
          :x1="geo.gravityArrow.x1"
          :y1="geo.gravityArrow.y1"
          :x2="geo.gravityArrow.x2"
          :y2="geo.gravityArrow.y2"
          class="pscene__g"
          marker-end="url(#proj-arrow-g)"
        />

        <!-- 质点 -->
        <circle v-if="geo.dot" :cx="geo.dot.px" :cy="geo.dot.py" r="5.2" class="pscene__dot" />
      </g>

      <!-- 标注 -->
      <text
        v-for="(lm, i) in geo.landmarks.filter((l) => l.label)"
        :key="`lbl-${i}`"
        :x="lm.px"
        :y="lm.py - 8"
        text-anchor="middle"
        class="pscene__label"
      >{{ lm.label }}</text>

      <text :x="geo.originX - 34" :y="geo.padTop + 4" class="pscene__axisname">y / m</text>
      <text :x="geo.padL + geo.plotW" :y="geo.groundY + 30" text-anchor="end" class="pscene__axisname">x / m</text>
      <text :x="geo.originX + 4" :y="geo.groundY - 5" class="pscene__axisname">O</text>
    </svg>

    <div class="pscene__legend">
      <span class="li"><i class="sw sw--predict" />预测轨迹</span>
      <span class="li"><i class="sw sw--traveled" />已走过</span>
      <span class="li"><i class="sw sw--v" />速度 v</span>
      <span class="li"><i class="sw sw--g" />重力 g</span>
      <span class="li pscene__ratio">{{ geo.equalAspect ? '横纵等比例' : '⚠ 比例不一致' }}</span>
    </div>
  </div>
</template>

<style scoped>
.pscene {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.pscene__svg {
  display: block;
  flex: 1;
  width: 100%;
  min-height: 0;
}

.pscene__grid line {
  stroke: var(--line-soft);
  stroke-width: 1;
  stroke-dasharray: 3 5;
}

.pscene__grid text {
  font-family: var(--font-mono);
  font-size: 8.5px;
  fill: var(--ink-400);
}

.pscene__ground {
  stroke: var(--ink-500);
  stroke-width: 1.8;
}

.pscene__axis {
  stroke: var(--ink-400);
  stroke-width: 1.2;
}

.pscene__path-predict {
  fill: none;
  stroke: var(--ink-300);
  stroke-width: 1.6;
  stroke-dasharray: 5 4;
}

.pscene__path-traveled {
  fill: none;
  stroke: var(--curve-1);
  stroke-width: 2.6;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.pscene__apex {
  fill: var(--curve-2);
}

.pscene__landing {
  fill: var(--curve-5);
}

.pscene__launch {
  fill: var(--paper);
  stroke: var(--ink-600);
  stroke-width: 1.6;
}

.pscene__comp {
  fill: rgba(47, 95, 224, 0.07);
  stroke: var(--accent-line);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.pscene__v {
  stroke: var(--curve-1);
  stroke-width: 2.2;
}

.pscene__g {
  stroke: var(--curve-2);
  stroke-width: 1.8;
}

.pscene__dot {
  fill: var(--ink-900);
  stroke: var(--paper);
  stroke-width: 1.6;
}

.pscene__label {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-500);
}

.pscene__axisname {
  font-family: var(--font-mono);
  font-size: 9px;
  fill: var(--ink-500);
}

.pscene__legend {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px 2px 52px;
  font-size: 9px;
  color: var(--ink-400);
  white-space: nowrap;
  overflow: hidden;
}

.li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.pscene__ratio {
  margin-left: auto;
  color: var(--ink-500);
}

.sw {
  width: 9px;
  height: 9px;
  border-radius: 2px;
}

.sw--predict {
  background: var(--ink-300);
}

.sw--traveled {
  background: var(--curve-1);
}

.sw--v {
  background: var(--curve-1);
}

.sw--g {
  background: var(--curve-2);
}
</style>
