<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import KinematicsInspector from './KinematicsInspector.vue'
import SimulationStage from './SimulationStage.vue'
import TripleChart from './TripleChart.vue'
import { theory } from './theory'
import { META, useKinematics } from './useKinematics'

const api = useKinematics()
const { state } = useUiState()

const {
  preset,
  presetId,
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
  view,
  zoomTime,
  panTime,
  resetView,
  model,
  state: current,
  motion,
  series,
  show,
  restore
} = api

const tabs = [
  { key: 'sections', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('sections')

const stageEl = ref(null)
const fullscreen = ref(false)

const timeLabel = computed(() => `t = ${formatNumber(t.value, 2)} s / ${formatNumber(tMax.value, 2)} s`)

const rangeLabel = computed(
  () => `${formatNumber(view.tmin, 2)} ~ ${formatNumber(view.tmax, 2)} s`
)

const presetSections = computed(() => [
  {
    id: 'preset',
    index: '★',
    title: `${preset.value.name} · 物理背景`,
    blocks: [{ type: 'p', text: preset.value.background }]
  },
  {
    id: 'assume',
    index: '①',
    title: '模型假设',
    blocks: [{ type: 'list', items: preset.value.assumptions }]
  },
  {
    id: 'derive',
    index: '②',
    title: '公式推导',
    blocks: preset.value.derivation
  },
  {
    id: 'params',
    index: '③',
    title: '参数说明',
    blocks: [{ type: 'list', items: preset.value.paramNotes }]
  },
  {
    id: 'tasks',
    index: '④',
    title: '探究任务',
    blocks: [{ type: 'list', items: preset.value.tasks }]
  }
])

const selectedSection = ref('preset')
const sectionBlocks = computed(() => {
  const hit = presetSections.value.find((s) => s.id === selectedSection.value)
  return hit?.blocks ?? []
})

watch(presetId, () => {
  selectedSection.value = 'preset'
})

function onKeydown(event) {
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
  if (event.code === 'Space') {
    event.preventDefault()
    togglePlay()
  } else if (event.key === 'r' || event.key === 'R') {
    resetTime()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    stepBy((tMax.value - tMin.value) / 120)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    stepBy(-(tMax.value - tMin.value) / 120)
  }
}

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
    // 浏览器拒绝全屏：退化为「加宽画布」的 CSS 模式，功能不受影响
    fullscreen.value = !fullscreen.value
  }
}

function onFullscreenChange() {
  fullscreen.value = Boolean(document.fullscreenElement)
}

onMounted(() => {
  restore()
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  api.dispose()
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <!-- 工具条 -->
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          一维运动学
        </span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="stage__bar-spacer" />

        <div class="toggles">
          <button
            v-for="item in [
              { key: 'tangent', label: '切线' },
              { key: 'area', label: '积分区域' },
              { key: 'cursor', label: '游标' },
              { key: 'labels', label: '关键点' }
            ]"
            :key="item.key"
            type="button"
            class="toggles__btn"
            :class="{ 'is-on': show[item.key] }"
            :aria-pressed="show[item.key]"
            :title="`显示 / 隐藏${item.label}`"
            @click="api.toggleShow(item.key)"
          >
            {{ item.label }}
          </button>
        </div>

        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="缩小横轴" @click="zoomTime(1.35)">
          <Icon name="zoomOut" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="放大横轴" @click="zoomTime(0.74)">
          <Icon name="zoomIn" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="重置横轴" @click="resetView()">
          <Icon name="restart" :size="14" />
        </button>
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          :title="fullscreen ? '退出课堂全屏' : '课堂全屏'"
          @click="toggleFullscreen()"
        >
          <Icon name="expand" :size="14" />
        </button>
      </div>

      <!-- 仿真 + 三图 -->
      <div class="stage__canvas stage__canvas--kin">
        <div class="pane pane--sim">
          <SimulationStage :state="current" :model="model" :motion="motion" />
        </div>

        <div class="pane pane--charts">
          <TripleChart
            :series="series"
            :t="t"
            :view="view"
            :model="model"
            :show="show"
            @update:t="setT($event)"
            @zoom="zoomTime($event.factor, $event.center)"
            @pan="panTime($event - view.tmin)"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">{{ timeLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">拖动任意一张图 = 移动时间游标；滚轮 = 缩放横轴；Shift + 拖动 = 平移</span>
        </div>
      </div>

      <!-- 播放控制 -->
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
        <button class="transport__btn" type="button" title="回到起点" @click="resetTime()">
          <Icon name="restart" :size="14" />
        </button>

        <input
          class="transport__range"
          type="range"
          :min="tMin"
          :max="tMax"
          :step="(tMax - tMin) / 2000"
          :value="t"
          aria-label="时间游标"
          @input="setT(Number($event.target.value))"
        />

        <span class="transport__value mono">{{ timeLabel }}</span>

        <div class="transport__speeds">
          <button
            v-for="s in META.speedOptions"
            :key="s"
            type="button"
            class="transport__speed"
            :class="{ 'is-on': speed === s }"
            :title="`${s}× 播放速度（不改变物理结果）`"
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
          :title="loop ? '关闭循环播放' : '循环播放'"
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
            v-for="s in presetSections"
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
          <summary>通用原理：位置、速度、加速度的一般关系</summary>
          <TheoryBlocks :blocks="theory.sections.flatMap((s) => s.blocks)" />
        </details>
      </div>
    </TheoryPanel>
  </main>

  <KinematicsInspector :api="api" :class="{ 'is-open': state.focusPanel }" />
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
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.toggles {
  display: flex;
  align-items: center;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: #eef1f7;
  margin-right: 4px;
}

.toggles__btn {
  height: 20px;
  padding: 0 7px;
  border-radius: 5px;
  font-size: 10.5px;
  color: var(--ink-400);
  white-space: nowrap;
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}

.toggles__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}

/* 上：仿真区；下：三图 */
.stage__canvas--kin {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(120px, 0.42fr) minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  padding: 0;
}

.pane {
  position: relative;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

.pane--sim {
  border-bottom: 1px solid var(--line-soft);
}

.stage__hint {
  position: absolute;
  left: 12px;
  bottom: 4px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 8px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.86);
  font-size: 10px;
  color: var(--ink-500);
  pointer-events: none;
}

.stage__hint-sep {
  width: 1px;
  height: 9px;
  background: var(--line-strong);
}

.stage__hint-dim {
  color: var(--ink-400);
}

/* 播放控制条 */
.transport {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px 8px;
  border-top: 1px solid var(--line-soft);
  background: var(--paper-2);
}

.transport__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 24px;
  border-radius: var(--r-sm);
  color: var(--ink-500);
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}

.transport__btn:hover {
  background: var(--paper-3);
  color: var(--ink-800);
}

.transport__btn.is-on {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.transport__range {
  flex: 1;
  min-width: 80px;
  accent-color: var(--accent);
}

.transport__value {
  font-size: 10.5px;
  color: var(--ink-500);
  white-space: nowrap;
}

.transport__speeds {
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: #eef1f7;
}

.transport__speed {
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 10px;
  color: var(--ink-400);
  font-family: var(--font-mono);
}

.transport__speed.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
}

/* 理论区：预设分段 + 通用原理 */
.theory-scroll {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.theory-scroll__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.theory-scroll__tab {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 10.5px;
  color: var(--ink-500);
  background: var(--paper);
}

.theory-scroll__tab.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-line);
  color: var(--accent-ink);
  font-weight: 600;
}

.theory-scroll__general {
  margin-top: 6px;
  border-top: 1px dashed var(--line);
  padding-top: 6px;
}

.theory-scroll__general summary {
  cursor: pointer;
  font-size: 10.5px;
  color: var(--ink-500);
  padding: 3px 0;
}

.stage.is-wide {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: var(--paper);
}
</style>
