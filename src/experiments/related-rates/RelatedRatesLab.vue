<script setup>
/**
 * 相关变化率 · 工作台
 * 左：场景示意（上）+ 三张联动图（下）；底：播放条
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import RateCharts from './RateCharts.vue'
import RelatedRatesInspector from './RelatedRatesInspector.vue'
import SceneView from './SceneView.vue'
import { theory } from './theory.js'
import { META, useRelatedRates } from './useRelatedRates.js'

const api = useRelatedRates()
const { state: ui } = useUiState()

const {
  caseId,
  currentCase,
  params,
  t,
  tMin,
  tMax,
  limitEnd,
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
  analytic,
  series,
  phasePoints,
  restore
} = api

/* ---------------------------------------------------------- 示意尺寸 */

const sceneEl = ref(null)
const sceneSize = ref({ width: 320, height: 190 })
let ro = null

function measureScene() {
  const el = sceneEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 30 || r.height < 30) return
  sceneSize.value = { width: Math.round(r.width), height: Math.round(r.height) }
}

/* ---------------------------------------------------------- 理论面板 */

const tabs = [
  { key: 'sections', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('sections')

const sections = computed(() => currentCase.value.sections ?? [])
const selectedSection = ref('problem')
const sectionBlocks = computed(() => sections.value.find((s) => s.id === selectedSection.value)?.blocks ?? [])

watch(caseId, () => {
  selectedSection.value = 'problem'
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
    stepBy((tMax.value - tMin.value) / 120)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    stepBy(-(tMax.value - tMin.value) / 120)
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

const timeLabel = computed(() => `t = ${formatNumber(t.value, 2)} s / ${formatNumber(tMax.value, 2)} s`)
/** 播放条上的紧凑版，避免窄屏换行 */
const shortTimeLabel = computed(() => `${formatNumber(t.value, 2)} / ${formatNumber(tMax.value, 2)} s`)

const statusChip = computed(() => {
  const s = state.value?.status
  if (s === 'capped') return { text: '已达边界', tone: 'warn' }
  if (s === 'kink') return { text: '边界点（无导数）', tone: 'warn' }
  if (s === 'singular') return { text: '变化率无界', tone: 'danger' }
  if (s === 'out-of-range') return { text: '超出范围', tone: 'danger' }
  return { text: '模型有效', tone: 'ok' }
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          相关变化率
        </span>
        <span class="chip chip--plain stage__range mono">{{ currentCase.name }}</span>
        <span class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span class="stage__bar-spacer" />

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
          <SceneView :case-id="caseId" :params="params" :state="state" :box="sceneSize" />
        </div>

        <div class="pane pane--charts">
          <RateCharts
            :series="series"
            :phase-points="phasePoints"
            :t="t"
            :state="state"
            :case-def="currentCase"
            @update:t="setT($event)"
          />
        </div>

        <div class="stage__hint stage__hint--overlay">
          <span class="mono">{{ timeLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">拖动 = 移动游标；空格 = 播放；← → = 单步</span>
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

        <span class="transport__value mono">{{ shortTimeLabel }}</span>

        <div class="transport__speeds">
          <button
            v-for="s in META.speedOptions.slice(1, 4)"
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
          <summary>通用原理：相关变化率的一般套路</summary>
          <TheoryBlocks :blocks="theory.sections.flatMap((s) => s.blocks)" />
        </details>
      </div>
    </TheoryPanel>
  </main>

  <RelatedRatesInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(112px, 0.26fr) minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}

.pane {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.pane--scene {
  border-bottom: 1px dashed var(--line);
  padding: 2px;
}

/* 提示条不占布局空间，压在画布底部 */
.stage__hint--overlay {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 2px;
  pointer-events: none;
  background: linear-gradient(to top, rgba(252, 253, 255, 0.96), rgba(252, 253, 255, 0));
  padding: 3px 4px 2px;
  border-radius: 0 0 4px 4px;
}
</style>
