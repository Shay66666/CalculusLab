<script setup>
/**
 * 欧拉法 · 工作台（复用 OdePlot）
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import OdePlot from '@/components/ui/OdePlot.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/ode'

import EulerInspector from './EulerInspector.vue'
import { theory } from './theory.js'
import { useEulerMethod } from './useEulerMethod.js'

const api = useEulerMethod()
const { state: ui } = useUiState()
const { preset, frame, numeric, error, terminal, stability, halving, h, fieldPoints } = api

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
const selected = ref('method')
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

watch([() => api.presetId.value, h], () => api.persist())

const curves = computed(() => {
  const out = []
  if (frame.value.exact) out.push({ points: frame.value.exact, tone: 'exact', width: 1.8 })
  if (frame.value.numeric) out.push({ points: frame.value.numeric, tone: 'num', width: 1.9 })
  return out
})

const markers = computed(() => (frame.value.nodes ?? []).map((n, i) => ({ px: n.px, py: n.py, tone: i === 0 ? 'sol' : 'num', r: i === 0 ? 4 : 2.2 })))

const legend = computed(() => [
  { tone: 'exact', label: '解析解' },
  { tone: 'num', label: '欧拉折线' }
])

const readout = computed(() => {
  const n = numeric.value
  if (!n.ok) return n.status
  return `${n.steps} 步　末步 ${fmt(n.lastStep, 3)}`
})

const chip = computed(() => {
  const n = numeric.value
  if (!n.ok) return { text: n.status === 'diverged' ? '数值发散' : '计算未完成', tone: 'danger' }
  if (stability.value.stable === false) return { text: '数值不稳定', tone: 'danger' }
  return { text: `${n.steps} 步`, tone: 'ok' }
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label"><Icon name="code" :size="14" />欧拉法</span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain mono">h = {{ fmt(h, 3) }}</span>
        <span class="chip chip--plain" :class="`chip--${chip.tone}`">{{ chip.text }}</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--sm btn--ghost" type="button" @click="api.toggleField()">
          {{ api.showField.value ? '隐藏斜率场' : '显示斜率场' }}
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>
      <div ref="plotEl" class="stage__plot">
        <OdePlot :frame="frame" :field="fieldPoints" :curves="curves" :markers="markers" :legend="legend" :readout="readout" />
      </div>
      <div class="stage__hint">
        <span class="mono">最大误差 {{ error.maxAbs === null ? '—' : error.maxAbs.toExponential(2) }}　终端差 {{ terminal?.err === null ? '—' : fmt(terminal?.err, 6) }}</span>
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

  <EulerInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
