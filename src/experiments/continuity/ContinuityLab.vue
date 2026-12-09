<script setup>
/**
 * 连续性与间断点分类 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/continuity'

import ContinuityInspector from './ContinuityInspector.vue'
import ContinuityPlot from './ContinuityPlot.vue'
import { theory } from './theory.js'
import { useContinuity } from './useContinuity.js'

const api = useContinuity()
const { state: ui } = useUiState()

const { caseDef, state, disc, patched, view, geometry, ivtGeometry, evtGeometry, ivtResult, evtResult, persist, restore } = api

/* ---------------------------------------------------------- 尺寸 */

const plotEl = ref(null)
let ro = null
function measure() {
  const el = plotEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 60 || r.height < 60) return
  api.resize(r.width, r.height)
}

/* ---------------------------------------------------------- 理论 */

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('definition')
const blocks = computed(() => theory.sections.find((s) => s.id === selected.value)?.blocks ?? [])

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

onMounted(() => {
  restore()
  measure()
  if (typeof ResizeObserver !== 'undefined' && plotEl.value) {
    ro = new ResizeObserver(measure)
    ro.observe(plotEl.value)
  }
  document.addEventListener('fullscreenchange', onFs)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  document.removeEventListener('fullscreenchange', onFs)
})

watch([() => api.caseId.value, view, patched, () => api.patchInput.value], () => persist())

/* ---------------------------------------------------------- 顶部 */

const statusChip = computed(() => {
  const s = state.value?.status
  if (s === 'continuous') return { text: '连续', tone: 'ok' }
  if (s === 'right-continuous') return { text: '右连续', tone: 'ok' }
  if (s === 'left-continuous') return { text: '左连续', tone: 'ok' }
  if (s === 'undefined') return { text: '不在定义域内', tone: 'dim' }
  return { text: '不连续', tone: 'danger' }
})

const kindChip = computed(() => {
  const d = disc.value
  if (!d) return null
  const tone = d.kind === 'removable' ? 'warn' : 'danger'
  return { text: d.label, tone }
})

const geometryForView = computed(() => {
  if (view.value === 'ivt') return ivtGeometry.value
  if (view.value === 'evt') return evtGeometry.value
  return geometry.value
})

/** 定理视图把结果点塞进 state，供 ContinuityPlot 画标记 */
const plotState = computed(() => {
  if (view.value === 'continuity') return state.value
  if (view.value === 'ivt') {
    return { ...state.value, roots: ivtResult.value.ok ? ivtResult.value.roots : [] }
  }
  return state.value
})

const hintText = computed(() => {
  if (view.value === 'ivt') {
    const r = ivtResult.value
    return r.ok
      ? `c = ${fmt(api.ivtC.value, 3)} 在值域内：找到 ${r.rootCount} 个解`
      : `c = ${fmt(api.ivtC.value, 3)} 不在值域 [${fmt(r.m, 3)}, ${fmt(r.M, 3)}] 内`
  }
  if (view.value === 'evt') {
    const r = evtResult.value
    if (!r.max || !r.min) return '这段上没有取到最值'
    return `最大 f(${fmt(r.max.x, 3)}) = ${fmt(r.max.y, 4)}；最小 f(${fmt(r.min.x, 3)}) = ${fmt(r.min.y, 4)}`
  }
  return '空心圆 = 极限位置（该点未取到）；实心点 = f(x₀)。绿色 / 橙色虚线是左右极限。'
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          连续性与间断点
        </span>
        <span class="chip chip--plain stage__range mono">{{ caseDef.name }}</span>
        <span v-if="view === 'continuity'" class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span v-if="view === 'continuity' && kindChip" class="chip chip--plain" :class="`chip--${kindChip.tone}`">
          {{ kindChip.text }}
        </span>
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
        <div ref="plotEl" class="pane pane--plot">
          <ContinuityPlot
            :geometry="geometryForView"
            :case-def="caseDef"
            :state="plotState"
            :patched="patched"
            :view="view"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">x₀ = {{ fmt(caseDef.x0, 3) }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">{{ hintText }}</span>
        </div>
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
            :class="{ 'is-active': selected === s.id }"
            @click="selected = s.id"
          >
            {{ s.title }}
          </button>
        </div>
        <TheoryBlocks :blocks="blocks" />
      </div>
    </TheoryPanel>
  </main>

  <ContinuityInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  max-width: 210px;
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
</style>
