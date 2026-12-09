<script setup>
/**
 * 无穷小的阶与等价替换 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { ORDER_LABELS, fmt } from '@/core/infinitesimal'

import InfinitesimalInspector from './InfinitesimalInspector.vue'
import OrderPlot from './OrderPlot.vue'
import { theory } from './theory.js'
import { useInfinitesimal } from './useInfinitesimal.js'

const api = useInfinitesimal()
const { state: ui } = useUiState()

const { pair, order, current, h, side, geometry, playing, play, pause, step, reset, persist, restore } = api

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
const selected = ref('concept')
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

/* ---------------------------------------------------------- 键盘 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (playing.value) pause()
    else play()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    step()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    api.setH(api.hExp.value + 0.5)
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
  pause()
})

watch([() => api.pairId.value, () => api.hExp.value, side], () => persist())

/* ---------------------------------------------------------- 顶部 */

const statusChip = computed(() => {
  const st = order.value?.status ?? 'unknown'
  const tone = st === 'equivalent' ? 'ok' : st === 'incomparable' || st === 'unknown' ? 'warn' : 'accent'
  return { text: ORDER_LABELS[st] ?? st, tone }
})

const ratioChip = computed(() => {
  const c = current.value
  if (!c || c.ratio === null) return null
  return `f/g = ${fmt(c.ratio, 5)}`
})

const hChip = computed(() => `h = ${fmt(h.value, 3)}`)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          无穷小的阶
        </span>
        <span class="chip chip--plain stage__range mono">{{ pair.name }}</span>
        <span class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span class="stage__bar-spacer" />
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          :title="playing ? '暂停' : '逐步逼近（空格）'"
          @click="playing ? pause() : play()"
        >
          <Icon :name="playing ? 'pause' : 'play'" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="单步" @click="step">
          <Icon name="arrowRight" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="重置" @click="reset">
          <Icon name="restart" :size="13" />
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
          <OrderPlot :geometry="geometry" :pair="pair" :h="h" :side="side" />
        </div>

        <div class="stage__hint">
          <span class="mono">{{ hChip }}</span>
          <span class="stage__hint-sep" />
          <span class="mono">{{ ratioChip ?? 'f/g 不可用' }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            空格 = 逐步逼近；→ = 单步；← = 退回。上方是 f 与 g，下方是比值 f/g —— 阶的判定全在下面这张图上。
          </span>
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

  <InfinitesimalInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  padding: 4px 6px 6px;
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
