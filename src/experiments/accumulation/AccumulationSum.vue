<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import AccumulationInspector from './AccumulationInspector.vue'
import AccumulationTransport from './AccumulationTransport.vue'
import { theory } from './theory'
import { SPEED_OPTIONS, useAccumulation } from './useAccumulation'

const api = useAccumulation()
const { state } = useUiState()

const {
  lower,
  x,
  view,
  grid,
  animation,
  compileState,
  point,
  show,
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

const topEl = ref(null)
const bottomEl = ref(null)

const tabs = [
  { key: 'principle', index: '01', label: '数学原理' },
  { key: 'derivation', index: '02', label: '公式推导' },
  { key: 'steps', index: '03', label: '实验步骤' },
  { key: 'questions', index: '04', label: '思考题' }
]

const activeTab = ref('principle')

const rangeLabel = computed(
  () => `a = ${formatNumber(lower.value, 2)} · x = ${formatNumber(x.value, 3)}`
)

const transportHint = computed(() => {
  if (animation.playing) return '正在累积'
  if (x.value >= view.xmax - 1e-9) return '已到区间右端'
  return ''
})

const showToggles = computed(() => [
  { key: 'f', label: 'f 曲线', on: show.f },
  { key: 'region', label: '积分区域', on: show.region },
  { key: 'F', label: 'F 曲线', on: show.F },
  { key: 'tangent', label: '切线', on: show.tangent },
  { key: 'secant', label: '割线', on: show.secant }
])

const legend = computed(() => {
  const items = []
  if (show.region) {
    items.push({ key: 'pos', label: 'f > 0', color: '#2f9e6f' })
    items.push({ key: 'neg', label: 'f < 0', color: '#d64545' })
  }
  return items
})

/** 上图的横坐标说明 */
const topHint = computed(() => {
  if (compileState.status === 'error') return '表达式有误'
  const p = point.value
  if (!p) return ''
  if (p.FStatus !== 'ok') return 'F 在该点无法计算'
  return `F(x) = ${formatNumber(p.F, 6)}`
})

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
  api.mount(topEl.value, bottomEl.value)
  api.setReadable(state.focusMode)
  window.addEventListener('keydown', onKeydown)

  const host = topEl.value?.parentElement?.parentElement ?? topEl.value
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
          变上限积分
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
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="缩小" @click="zoom(1.35)">
          <Icon name="zoomOut" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="放大" @click="zoom(0.74)">
          <Icon name="zoomIn" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="重置视图" @click="resetView()">
          <Icon name="restart" :size="14" />
        </button>
      </div>

      <!-- 双画布 -->
      <div class="stage__canvas">
        <div class="pane pane--top">
          <span class="pane__tag">f(t)</span>
          <div ref="topEl" class="pane__board" />

          <div v-if="legend.length" class="legend">
            <span v-for="item in legend" :key="item.key" class="legend__item">
              <i :style="{ background: item.color }" />
              {{ item.label }}
            </span>
          </div>
        </div>

        <div class="pane pane--bottom">
          <span class="pane__tag">F(x)</span>
          <div ref="bottomEl" class="pane__board" />
        </div>

        <div v-if="compileState.status === 'error'" class="stage__error">
          <Icon name="alert" :size="13" />
          <span>{{ compileState.message }}</span>
        </div>

        <div class="stage__hint">
          <span class="mono">{{ topHint }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">拖动上图 x 轴上的蓝点改积分上限</span>
        </div>
      </div>

      <AccumulationTransport
        :playing="animation.playing"
        :x="x"
        :min="view.xmin"
        :max="view.xmax"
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

  <AccumulationInspector :api="api" :class="{ 'is-open': state.focusPanel }" />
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

/* 上下两图等分高度，中间用一条细线分开 */
.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: 1fr 1fr;
  /* minmax(0, 1fr)：网格列默认是 auto，会被画板的 min-content 撑宽，
     导致 SVG 比容器宽、图形被横向压缩，且退出演示模式后无法自愈 */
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

.pane--bottom {
  border-top: 1px solid var(--line-soft);
}

.pane__board {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.pane__tag {
  position: absolute;
  top: 6px;
  left: 8px;
  z-index: 4;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid var(--line-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-500);
  pointer-events: none;
}

.legend {
  position: absolute;
  left: 12px;
  bottom: 10px;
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

  .legend {
    display: none;
  }
}

@media (max-width: 640px) {
  .stage__range {
    display: none;
  }

  .stage__hint-dim {
    display: none;
  }
}
</style>
