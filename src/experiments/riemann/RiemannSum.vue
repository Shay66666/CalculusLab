<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { methodInfo } from '@/core/integration'
import { formatNumber } from '@/core/latex'

import RiemannInspector from './RiemannInspector.vue'
import RiemannTransport from './RiemannTransport.vue'
import { theory } from './theory'
import { SPEED_OPTIONS, useRiemann } from './useRiemann'

const api = useRiemann()
const { state } = useUiState()

const {
  show,
  view,
  grid,
  animation,
  n,
  lower,
  upper,
  method,
  analysis,
  approx,
  compileState,
  toggleShow,
  toggleGrid,
  zoom,
  resetView,
  togglePlay,
  reset,
  stepForward,
  stepBack,
  setSpeed,
  resize
} = api

const canvasEl = ref(null)

const tabs = [
  { key: 'principle', index: '01', label: '数学原理' },
  { key: 'derivation', index: '02', label: '公式推导' },
  { key: 'method', index: '03', label: '数值方法' },
  { key: 'guide', index: '04', label: '实验指导' },
  { key: 'questions', index: '05', label: '思考题' }
]

const activeTab = ref('principle')

const rangeLabel = computed(
  () => `α = ${formatNumber(lower.value, 2)} · β = ${formatNumber(upper.value, 2)}`
)

const transportHint = computed(() => {
  if (animation.playing) return '自动细分中'
  if (n.value >= 500) return '已到最大分割数'
  return ''
})

const methodLabel = computed(() => `${methodInfo(method.value).label}和`)

const showToggles = computed(() => [
  { key: 'region', label: '真值区域', on: show.region },
  { key: 'approx', label: '近似图形', on: show.approx },
  { key: 'samples', label: '采样点', on: show.samples },
  { key: 'curve', label: '函数曲线', on: show.curve }
])

const legend = computed(() => {
  const items = []
  if (show.region) {
    items.push({ key: 'pos', label: '正区域', color: '#2f9e6f' })
    items.push({ key: 'neg', label: '负区域', color: '#d64545' })
  }
  if (show.approx) items.push({ key: 'approx', label: '近似', color: '#2f5fe0' })
  return items
})

const approxText = computed(() => {
  const ap = approx.value
  if (!ap || !Number.isFinite(ap.value)) return '—'
  return formatNumber(ap.value, 6)
})

function fmt(v, digits = 4) {
  return formatNumber(v, digits)
}

// ---------------- 键盘快捷键 ----------------
function onKeydown(event) {
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
  if (event.code === 'Space') {
    event.preventDefault()
    togglePlay()
  } else if (event.key === 'r' || event.key === 'R') {
    reset()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    stepForward()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    stepBack()
  }
}

let observer = null

onMounted(() => {
  api.mount(canvasEl.value)
  api.setReadable(state.focusMode)
  window.addEventListener('keydown', onKeydown)

  const host = canvasEl.value?.parentElement ?? canvasEl.value
  if (typeof ResizeObserver !== 'undefined' && host) {
    observer = new ResizeObserver(() => resize())
    observer.observe(host)
  } else {
    window.addEventListener('resize', resize)
  }
})

watch(
  () => state.focusMode,
  (on) => api.setReadable(on)
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', resize)
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <main class="workbench">
    <section class="stage">
      <!-- 工具条 -->
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          定积分
        </span>
        <span class="chip chip--plain stage__range mono">{{ rangeLabel }}</span>
        <span class="stage__bar-spacer" />

        <div class="toggles">
          <button
            v-for="t in showToggles"
            :key="t.key"
            type="button"
            class="toggles__btn"
            :class="{ 'is-on': t.on }"
            :aria-pressed="t.on"
            :title="`显示 / 隐藏${t.label}`"
            @click="toggleShow(t.key)"
          >
            {{ t.label }}
          </button>
        </div>

        <button
          class="btn btn--icon btn--sm btn--ghost"
          :class="{ 'btn--active': grid }"
          type="button"
          :aria-pressed="grid"
          title="显示 / 隐藏网格"
          @click="toggleGrid()"
        >
          <Icon name="grid" :size="14" />
        </button>
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          title="缩小"
          @click="zoom(1.35)"
        >
          <Icon name="zoomOut" :size="14" />
        </button>
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          title="放大"
          @click="zoom(0.74)"
        >
          <Icon name="zoomIn" :size="14" />
        </button>
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          title="重置视图"
          @click="resetView()"
        >
          <Icon name="restart" :size="14" />
        </button>
      </div>

      <!-- 画布 -->
      <div class="stage__canvas">
        <div ref="canvasEl" class="stage__board" />

        <div v-if="legend.length" class="legend">
          <span v-for="item in legend" :key="item.key" class="legend__item">
            <i :style="{ background: item.color }" />
            {{ item.label }}
          </span>
        </div>

        <div v-if="compileState.status === 'error'" class="stage__error">
          <Icon name="alert" :size="13" />
          <span>{{ compileState.message }}</span>
        </div>

        <div class="stage__hint">
          <span class="mono">{{ methodLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="mono">≈ {{ approxText }}</span>
          <span class="stage__hint-sep" />
          <span class="mono">Δx = {{ fmt(approx?.h, 4) }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">拖动 α / β 手柄可改积分区间</span>
        </div>
      </div>

      <RiemannTransport
        :playing="animation.playing"
        :n="n"
        :max="500"
        :speed="animation.speed"
        :speeds="SPEED_OPTIONS"
        :hint="transportHint"
        @toggle="togglePlay()"
        @reset="reset()"
        @step-back="stepBack()"
        @step-forward="stepForward()"
        @speed="setSpeed($event)"
      />
    </section>

    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <TheoryBlocks v-else :blocks="theory[activeTab]" />
    </TheoryPanel>
  </main>

  <RiemannInspector :api="api" :class="{ 'is-open': state.focusPanel }" />
</template>

<style scoped>
.stage__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-600);
  letter-spacing: 0.01em;
}

.stage__label :deep(svg) {
  color: var(--accent);
}

.stage__range {
  font-size: 10.5px;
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

.toggles__btn:hover {
  color: var(--ink-700);
}

.toggles__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}

.legend {
  position: absolute;
  left: 12px;
  bottom: 34px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 9px;
  border-radius: var(--r-sm);
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid var(--line-soft);
  backdrop-filter: blur(4px);
  pointer-events: none;
  z-index: 5;
}

.legend__item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: var(--ink-500);
}

.legend__item i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  opacity: 0.85;
}

.stage__error {
  position: absolute;
  left: 50%;
  top: 14px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 78%;
  padding: 7px 12px;
  border-radius: var(--r-sm);
  background: var(--danger-soft, #fdecec);
  border: 1px solid #f3c6c6;
  color: #a02626;
  font-size: 11.5px;
  line-height: 1.5;
  z-index: 6;
}

.stage__hint-sep {
  width: 1px;
  height: 9px;
  background: var(--line-strong);
  opacity: 0.7;
}

.stage__hint-dim {
  color: var(--ink-400);
}

@media (max-width: 860px) {
  .toggles {
    display: none;
  }
}

@media (max-width: 640px) {
  .stage__range {
    display: none;
  }

  .legend {
    font-size: 10px;
  }

  .stage__hint-dim {
    display: none;
  }
}
</style>
