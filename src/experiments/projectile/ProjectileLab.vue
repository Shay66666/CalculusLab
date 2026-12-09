<script setup>
/**
 * 二维抛体运动 · 工作台
 * 左：二维轨迹（等比例）；右：时间图（可切换「位置 / 速度」两组）
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import ProjectileInspector from './ProjectileInspector.vue'
import ProjectileScene from './ProjectileScene.vue'
import TimeCharts from './TimeCharts.vue'
import { sections, presets } from './presets.js'
import { theory } from './theory.js'
import { META, useProjectile } from './useProjectile.js'

const api = useProjectile()
const { state: ui } = useUiState()

const {
  presetId,
  currentPreset,
  params,
  solution,
  t,
  tMin,
  tMax,
  setT,
  stepBy,
  playing,
  togglePlay,
  stepOnce,
  resetTime,
  speed,
  setSpeed,
  loop,
  toggleLoop,
  state,
  path,
  trajectory,
  velocitySeries,
  restore
} = api

/* ---------------------------------------------------------- 尺寸 */

const sceneEl = ref(null)
const sceneSize = ref({ width: 460, height: 340 })
let ro = null

function measureScene() {
  const el = sceneEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 40 || r.height < 40) return
  sceneSize.value = { width: Math.round(r.width), height: Math.round(r.height) }
}

/* ---------------------------------------------------------- 图表分组 */

const chartGroup = ref('position')
function setChartGroup(g) {
  chartGroup.value = g
}

/* ---------------------------------------------------------- 理论 */

const tabs = [
  { key: 'sections', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('sections')
const selectedSection = ref('problem')
const sectionBlocks = computed(() => sections.find((s) => s.id === selectedSection.value)?.blocks ?? [])

/** 当前预设的「关注点」也拼进原理面板 */
const presetFocus = computed(() => {
  const p = currentPreset.value
  if (!p?.points) return []
  return [
    { type: 'h', text: `${p.name}：这一组要看什么` },
    { type: 'p', text: p.goal },
    { type: 'list', items: p.points }
  ]
})

/* ---------------------------------------------------------- 键盘 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.key === 'r' || e.key === 'R') {
    resetTime()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    stepBy(tMax.value / 120)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    stepBy(-tMax.value / 120)
  }
}

/* ---------------------------------------------------------- 全屏 */

const stageEl = ref(null)
const fullscreen = ref(false)

async function toggleFullscreen() {
  const el = stageEl.value
  if (!el) return
  try {
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.()
      fullscreen.value = true
    } else {
      await document.exitFullscreen?.()
      fullscreen.value = false
    }
  } catch {
    fullscreen.value = !fullscreen.value
  }
}

function onFsChange() {
  fullscreen.value = Boolean(document.fullscreenElement)
}

onMounted(() => {
  restore()
  measureScene()
  if (typeof ResizeObserver !== 'undefined' && sceneEl.value) {
    ro = new ResizeObserver(measureScene)
    ro.observe(sceneEl.value)
  }
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFsChange)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFsChange)
  api.dispose()
})

/* ---------------------------------------------------------- 读数 */

const tLabel = computed(() => `t = ${formatNumber(t.value, 2)} s / ${formatNumber(tMax.value, 2)} s`)
const shortLabel = computed(() => `${formatNumber(t.value, 2)} / ${formatNumber(tMax.value, 2)} s`)

const statusChip = computed(() => {
  const s = state.value?.status
  if (s === 'landed') return { text: '已落地', tone: 'warn' }
  if (s === 'undefined') return { text: '参数非法', tone: 'danger' }
  return { text: '飞行中', tone: 'ok' }
})

/** 当前速度向量的角度（用于提示抛射方向） */
const velocityAngle = computed(() => {
  const s = state.value
  if (!s || !Number.isFinite(s.vx) || !Number.isFinite(s.vy)) return null
  if (s.vx === 0 && s.vy === 0) return null
  return (Math.atan2(s.vy, s.vx) * 180) / Math.PI
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          二维抛体运动
        </span>
        <span class="chip chip--plain stage__range mono">{{ currentPreset.name }}</span>
        <span class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span class="stage__bar-spacer" />

        <div class="seg">
          <button
            v-for="g in META.chartGroups"
            :key="g.key"
            type="button"
            class="seg__btn"
            :class="{ 'is-on': chartGroup === g.key }"
            :title="g.hint"
            @click="setChartGroup(g.key)"
          >
            {{ g.label }}
          </button>
        </div>

        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          :title="fullscreen ? '退出课堂全屏' : '课堂全屏'"
          @click="toggleFullscreen()"
        >
          <Icon name="expand" :size="14" />
        </button>
      </div>

      <div class="stage__canvas">
        <div ref="sceneEl" class="pane pane--scene">
          <ProjectileScene
            :trajectory="trajectory"
            :solution="solution"
            :current="state"
            :box="sceneSize"
          />
        </div>

        <div class="pane pane--charts">
          <TimeCharts
            :group="chartGroup"
            :trajectory="trajectory"
            :velocity="velocitySeries"
            :solution="solution"
            :cursor="t"
            :t-max="tMax"
            :current="state"
            @update:cursor="setT($event)"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">{{ tLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            拖动 = 游标；空格 = 播放；← → = 单步。
            <template v-if="velocityAngle !== null">速度方向 {{ formatNumber(velocityAngle, 1) }}°。</template>
            <template v-if="solution?.vertical">竖直运动：水平速度精确为 0。</template>
          </span>
        </div>
      </div>

      <div class="transport">
        <button class="transport__btn" type="button" :title="playing ? '暂停' : '播放'" @click="togglePlay()">
          <Icon :name="playing ? 'pause' : 'play'" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="后退一步" @click="stepOnce(-1)">
          <Icon name="arrowLeft" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="前进一步" @click="stepOnce(1)">
          <Icon name="arrowRight" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="回到抛出时刻" @click="resetTime()">
          <Icon name="restart" :size="14" />
        </button>

        <input
          class="transport__range"
          type="range"
          step="any"
          :min="tMin"
          :max="tMax"
          :value="t"
          aria-label="时间游标"
          @input="setT(Number($event.target.value))"
        />

        <span class="transport__value mono">{{ shortLabel }}</span>

        <div class="transport__speeds">
          <button
            v-for="s in [0.5, 1, 2]"
            :key="s"
            type="button"
            class="transport__speed"
            :class="{ 'is-on': speed === s }"
            :title="`${s}× 播放速度（不改变任何读数）`"
            @click="setSpeed(s)"
          >
            {{ s }}×
          </button>
        </div>

        <button
          class="transport__btn"
          type="button"
          :class="{ 'is-on': loop }"
          :aria-pressed="loop"
          :title="loop ? '关闭循环' : '循环播放'"
          @click="toggleLoop()"
        >
          <Icon name="restart" :size="13" />
        </button>
      </div>
    </section>

    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <div v-else class="theory-scroll">
        <div class="theory-scroll__tabs">
          <button
            v-for="s in sections"
            :key="s.id"
            type="button"
            class="theory-scroll__tab"
            :class="{ 'is-active': selectedSection === s.id }"
            @click="selectedSection = s.id"
          >
            {{ s.title }}
          </button>
        </div>
        <TheoryBlocks :blocks="sectionBlocks" />
        <details class="theory-scroll__general">
          <summary>本组预设的关注点</summary>
          <TheoryBlocks :blocks="presetFocus" />
        </details>
        <details class="theory-scroll__general">
          <summary>通用原理：参数方程、轨迹方程与最优抛射角</summary>
          <TheoryBlocks :blocks="theory.sections.flatMap((s) => s.blocks)" />
        </details>
      </div>
    </TheoryPanel>
  </main>

  <ProjectileInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
</template>

<style scoped>
.stage__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-600);
}

.stage__label :deep(svg) {
  color: var(--accent);
}

.stage__range {
  font-size: 10.5px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seg {
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: #eef1f7;
  margin-right: 4px;
}

.seg__btn {
  height: 20px;
  padding: 0 9px;
  border-radius: 5px;
  font-size: 10.5px;
  color: var(--ink-400);
}

.seg__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}

.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 0;
}

.pane {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.pane--scene {
  border-right: 1px dashed var(--line);
  padding: 2px;
}

.transport__speeds {
  flex: 0 0 auto;
}

.transport__speed {
  min-width: 26px;
  padding: 0 4px;
}

@media (max-width: 1100px) {
  .stage__canvas {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(220px, 0.42fr) minmax(0, 1fr) auto;
  }

  .pane--scene {
    border-right: none;
    border-bottom: 1px dashed var(--line);
  }
}
</style>
