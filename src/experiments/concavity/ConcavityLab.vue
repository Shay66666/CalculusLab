<script setup>
/**
 * 凹凸性与拐点 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/calculusTheorems'

import ConcavityInspector from './ConcavityInspector.vue'
import ConcavityPlot from './ConcavityPlot.vue'
import { theory } from './theory.js'
import { useConcavity } from './useConcavity.js'

const api = useConcavity()
const { state: ui } = useUiState()
const { preset, frames, segments, inflections, accepted, rejected, extrema, showDf, TERMS } = api

const plotEl = ref(null)
let ro = null
function measure() {
  const el = plotEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 160 || r.height < 140) return
  api.resize(r.width, r.height)
}

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('sign')
const blocks = computed(() => theory.sections.find((s) => s.id === selected.value)?.blocks ?? [])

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
  api.restore()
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

watch([() => api.presetId.value, showDf], () => api.persist())

const chip = computed(() => {
  const n = accepted.value.length
  const r = rejected.value.length
  if (n === 0 && r === 0) return { text: '无拐点', tone: 'dim' }
  const parts = []
  if (n) parts.push(`拐点 ${n}`)
  if (r) parts.push(`f″=0 非拐点 ${r}`)
  return { text: parts.join(' · '), tone: r && !n ? 'warn' : 'ok' }
})

const hint = computed(() => {
  const parts = []
  for (const c of accepted.value) parts.push(`x = ${fmt(c.x, 3)} 拐点（${TERMS[c.from].text} → ${TERMS[c.to].text}）`)
  for (const c of rejected.value) parts.push(`x = ${fmt(c.x, 3)} f″ = 0，但两侧同号 ⇒ 不是拐点`)
  return parts.length ? parts.join('　') : '这一段上 f″ 不变号，凹凸性一致'
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="layers" :size="14" />
          凹凸性与拐点
        </span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain" :class="`chip--${chip.tone}`">{{ chip.text }}</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--sm btn--ghost" type="button" @click="api.toggleDf()">
          {{ showDf ? '收起 f′' : '显示 f′' }}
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

      <div ref="plotEl" class="stage__plot">
        <ConcavityPlot :frames="frames" :segments="segments" :inflections="inflections" :extrema="extrema" :show-df="showDf" />
      </div>
      <div class="stage__hint">
        <span class="mono">{{ hint }}</span>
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

  <ConcavityInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
.stage__plot {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: 2px 4px 0;
}
.stage__hint {
  position: static;
  flex: none;
  padding: 2px 8px 4px;
  font-size: 9.5px;
  color: var(--ink-500);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
