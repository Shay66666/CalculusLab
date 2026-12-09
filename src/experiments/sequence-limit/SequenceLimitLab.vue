<script setup>
/**
 * 数列极限 · 工作台
 * 主图：ε-N 图（数列点 / 误差带 / 尾部区域）
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmtNum } from '@/graphics/limitsPainter'

import SequenceInspector from './SequenceInspector.vue'
import SequencePlot from './SequencePlot.vue'
import { theory } from './theory.js'
import { META, useSequenceLimit } from './useSequenceLimit.js'

const api = useSequenceLimit()
const { state: ui } = useUiState()

const {
  current,
  eps,
  nMax,
  effectiveN,
  strict,
  check,
  series,
  geometry,
  visiblePoints,
  revealing,
  startReveal,
  stopReveal,
  resize,
  setNMax,
  persist,
  restore
} = api

/* ---------------------------------------------------------- 尺寸 */

const plotEl = ref(null)
let ro = null

function measure() {
  const el = plotEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 40 || r.height < 40) return
  resize(r.width, r.height)
}

/* ---------------------------------------------------------- 理论 */

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selectedSection = ref('definition')
const sectionBlocks = computed(() => theory.sections.find((s) => s.id === selectedSection.value)?.blocks ?? [])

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
function onFs() {
  fullscreen.value = Boolean(document.fullscreenElement)
  setTimeout(measure, 60)
}

/* ---------------------------------------------------------- 键盘 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (revealing.value) stopReveal()
    else startReveal()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    setNMax(nMax.value + Math.max(5, Math.round(nMax.value * 0.25)))
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    setNMax(nMax.value - Math.max(5, Math.round(nMax.value * 0.25)))
  }
}

onMounted(() => {
  restore()
  measure()
  if (typeof ResizeObserver !== 'undefined' && plotEl.value) {
    ro = new ResizeObserver(measure)
    ro.observe(plotEl.value)
  }
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFs)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFs)
})

watch([eps, nMax, () => api.seqId.value], () => persist())

/* ---------------------------------------------------------- 头部 */

const statusChip = computed(() => {
  const k = current.value.kind
  if (k === 'infinite') return { text: '趋于 +∞', tone: 'warn' }
  if (k === 'oscillate') return { text: '不收敛', tone: 'danger' }
  return { text: `L = ${fmtNum(current.value.limit, 4)}`, tone: 'ok' }
})

const verdict = computed(() => {
  if (!check.value) return null
  return check.value.sufficient
    ? { text: `N = ${effectiveN.value} 在这批采样里无例外`, tone: 'ok' }
    : { text: `N = ${effectiveN.value} 不满足（有反例）`, tone: 'danger' }
})

const visibleLabel = computed(() => `可见 n = 1 … ${nMax.value}`)

const strictLabel = computed(() => (strict.value.ok ? `严格 N = ${strict.value.N}` : '无严格 N'))
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          数列极限 · ε-N
        </span>
        <span class="chip chip--plain stage__range mono">{{ current.name }}</span>
        <span class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span v-if="verdict" class="chip chip--plain" :class="`chip--${verdict.tone}`">{{ verdict.text }}</span>
        <span class="stage__bar-spacer" />
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          :title="revealing ? '停止逐项出现' : '逐项出现（空格）'"
          @click="revealing ? stopReveal() : startReveal()"
        >
          <Icon :name="revealing ? 'pause' : 'play'" :size="14" />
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

      <div class="stage__canvas">
        <div ref="plotEl" class="pane pane--plot">
          <SequencePlot
            :geometry="geometry"
            :points="visiblePoints"
            :seq="current"
            :eps="eps"
            :n-threshold="effectiveN"
            :reveal-progress="0"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">ε = {{ fmtNum(eps, 4) }}</span>
          <span class="stage__hint-sep" />
          <span class="mono">{{ strictLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            空格 = 逐项出现；← → = 缩放视窗；{{ visibleLabel }}。
          </span>
        </div>
      </div>

      <div class="transport">
        <span class="transport__label">视窗上限</span>
        <input
          class="transport__range"
          type="range"
          step="1"
          min="10"
          max="600"
          :value="nMax"
          aria-label="可见的最大下标"
          @input="setNMax(Number($event.target.value))"
        />
        <span class="transport__value mono">n ≤ {{ nMax }}</span>
        <span class="transport__label">共 {{ series.sampled }} 个点</span>
      </div>
    </section>

    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <div v-else class="theory-scroll">
        <div class="theory-scroll__tabs">
          <button
            v-for="s in theory.sections"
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
      </div>
    </TheoryPanel>
  </main>

  <SequenceInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  display: flex;
  flex-direction: column;
}
.pane--plot {
  flex: 1;
  min-height: 0;
  padding: 4px 6px 0;
}
.stage__hint {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 4px;
  font-size: 9.5px;
  color: var(--ink-500);
  flex-wrap: wrap;
}
.stage__hint-sep {
  width: 1px;
  height: 9px;
  background: var(--line-strong);
}
.stage__hint-dim {
  color: var(--ink-400);
}
.transport__label {
  font-size: 9.5px;
  color: var(--ink-400);
  white-space: nowrap;
}
</style>
