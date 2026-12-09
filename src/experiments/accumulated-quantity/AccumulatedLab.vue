<script setup>
/**
 * 累积量与总量 · 工作台
 * 左：情景示意（上）+ 双图（下）；底：播放条
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import AccumulatedInspector from './AccumulatedInspector.vue'
import QuantityCharts from './QuantityCharts.vue'
import SceneView from './SceneView.vue'
import { theory } from './theory.js'
import { META, useAccumulatedQuantity } from './useAccumulatedQuantity.js'

const api = useAccumulatedQuantity()
const { state: ui } = useUiState()
const router = useRouter()

const {
  currentCase,
  currentPreset,
  caseId,
  built,
  cursor,
  uMin,
  uMax,
  effectiveMax,
  tankLimit,
  setCursor,
  stepBy,
  playing,
  togglePlay,
  stepOnce,
  resetCursor,
  speed,
  setSpeed,
  loop,
  toggleLoop,
  snapshot,
  rateNow,
  series,
  zeros,
  boundary,
  params,
  restore
} = api

const isLinkOnly = computed(() => Boolean(currentCase.value.isLinkOnly))

/* ---------------------------------------------------------- 示意尺寸 */

const sceneEl = ref(null)
const sceneSize = ref({ width: 280, height: 160 })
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

/* ---------------------------------------------------------- 交互 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.key === 'r' || e.key === 'R') {
    resetCursor()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    stepBy((uMax.value - uMin.value) / 120)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    stepBy(-(uMax.value - uMin.value) / 120)
  }
}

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

function gotoKinematics() {
  router.push('/lab/kinematics')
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

const axisSymbol = computed(() => (currentCase.value.units?.axis === 'm' ? 'x' : 't'))
const cursorLabel = computed(() => `${axisSymbol.value} = ${formatNumber(cursor.value, 3)} ${currentCase.value.units?.axis ?? ''}`)

/** 净变化量 / 累计总量的比值提示：两者何时相等 */
const sameWhenSignStable = computed(() => {
  const s = snapshot.value
  if (!s || !Number.isFinite(s.net) || !Number.isFinite(s.gross)) return null
  const equal = Math.abs(Math.abs(s.net) - s.gross) <= 1e-9 * Math.max(1, s.gross)
  return { equal }
})

/** 水箱容量（示意用） */
const capacity = computed(() => built.value?.capacity ?? null)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          累积量与总量
        </span>
        <span class="chip chip--plain stage__range mono">{{ currentCase.name }}</span>
        <span v-if="currentPreset && !isLinkOnly" class="chip chip--plain stage__range mono">{{ currentPreset.name }}</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>

      <div class="stage__canvas">
        <div ref="sceneEl" class="pane pane--scene">
          <SceneView
            :case-id="caseId"
            :snapshot="snapshot"
            :rate="rateNow?.ok ? rateNow.value : NaN"
            :capacity="capacity"
            :box="sceneSize"
            :capacity-hint="boundary?.note ?? ''"
            @goto-kinematics="gotoKinematics"
          />
        </div>

        <div class="pane pane--charts">
          <QuantityCharts
            v-if="!isLinkOnly && series"
            :series="series"
            :zeros="zeros"
            :cursor="cursor"
            :u-min="uMin"
            :u-max="uMax"
            :case-def="currentCase"
            :a0="built?.model?.A0 ?? 0"
            :u-root="built?.model?.u0 ?? 0"
            @update:cursor="setCursor($event)"
          />
          <div v-else class="placeholder">
            <p>这个案例只做累积量视角的对照，图形请看左侧的完整运动学实验。</p>
            <button class="btn btn--sm btn--primary" type="button" @click="gotoKinematics">
              打开一维运动学实验 →
            </button>
          </div>
        </div>

        <div class="stage__hint">
          <span class="mono">{{ cursorLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            拖动 = 游标；空格 = 播放。{{ sameWhenSignStable?.equal ? '当前两量相等（未变号）' : '当前两量不等（变过号）' }}
            <template v-if="tankLimit?.note">　⚠ {{ tankLimit.note }}</template>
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
        <button class="transport__btn" type="button" title="回到起点" @click="resetCursor()">
          <Icon name="restart" :size="14" />
        </button>

        <input
          class="transport__range"
          type="range"
          :min="uMin"
          :max="effectiveMax"
          step="any"
          :value="cursor"
          :aria-label="`${axisSymbol} 游标`"
          @input="setCursor(Number($event.target.value))"
        />

        <span class="transport__value mono">{{ cursorLabel }}</span>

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
          <summary>通用原理：为什么变化率的积分等于总变化量</summary>
          <TheoryBlocks :blocks="theory.sections.flatMap((s) => s.blocks)" />
        </details>
      </div>
    </TheoryPanel>
  </main>

  <AccumulatedInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(112px, 0.23fr) minmax(0, 1fr);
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

.placeholder {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  text-align: center;
  font-size: 11px;
  color: var(--ink-500);
}

.stage__hint {
  flex: none;
  font-size: 9.5px;
}

.transport__speeds {
  flex: 0 0 auto;
}

.transport__speed {
  min-width: 26px;
  padding: 0 4px;
}
</style>
