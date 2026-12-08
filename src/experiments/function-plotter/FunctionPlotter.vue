<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import InspectorPanel from './InspectorPanel.vue'
import TransportBar from './TransportBar.vue'
import { theory } from './theory'
import { SPEED_OPTIONS, useFunctionPlotter } from './useFunctionPlotter'

const api = useFunctionPlotter()
const { state } = useUiState()

const {
  curves,
  cursor,
  view,
  grid,
  showAsymptotes,
  animation,
  perf,
  selected,
  toggleGrid,
  toggleAsymptotes,
  zoom,
  resetView,
  togglePlay,
  reset,
  seek,
  setSpeed,
  resize
} = api

const canvasEl = ref(null)

const tabs = [
  { key: 'principle', index: '01', label: '数学原理' },
  { key: 'derivation', index: '02', label: '公式推导' },
  { key: 'guide', index: '03', label: '实验指导' },
  { key: 'questions', index: '04', label: '思考题' }
]

const activeTab = ref('principle')

const viewLabel = computed(
  () => `x ∈ [${formatNumber(view.xmin, 1)}, ${formatNumber(view.xmax, 1)}]`
)

const legend = computed(() =>
  curves
    .map((c, i) => ({ ...c, label: `f${i + 1}` }))
    .filter((c) => c.visible && c.status === 'ok')
)

const transportHint = computed(() => {
  if (animation.playing) return '绘制中'
  if (animation.progress >= 1) return '已完成'
  if (animation.progress <= 0) return '待播放'
  return '已暂停'
})

function fmt(v) {
  return formatNumber(v, 3)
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
  }
}

let observer = null

onMounted(() => {
  api.mount(canvasEl.value)
  api.setReadable(state.focusMode)
  window.addEventListener('keydown', onKeydown)

  // 观察画布的父容器：JSXGraph 会把画板自身的宽高写死，观察它没有意义
  const host = canvasEl.value?.parentElement ?? canvasEl.value
  if (typeof ResizeObserver !== 'undefined' && host) {
    observer = new ResizeObserver(() => resize())
    observer.observe(host)
  } else {
    window.addEventListener('resize', resize)
  }
})

// 进入 / 退出演示模式时同步放大坐标轴刻度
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
          <Icon name="function" :size="14" />
          函数图像
        </span>
        <span class="chip chip--plain stage__range">{{ viewLabel }}</span>
        <span class="stage__bar-spacer" />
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
          :class="{ 'btn--active': showAsymptotes }"
          type="button"
          :aria-pressed="showAsymptotes"
          title="显示 / 隐藏垂直渐近线"
          @click="toggleAsymptotes()"
        >
          <Icon name="asymptote" :size="14" />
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

      <!-- 画布：JSXGraph 独占 .stage__board，Vue 只管理上层的图例与提示 -->
      <div class="stage__canvas">
        <div ref="canvasEl" class="stage__board" />

        <div v-if="legend.length > 1" class="legend">
          <span v-for="item in legend" :key="item.id" class="legend__item">
            <i :style="{ background: item.color }" />
            {{ item.label }}
          </span>
        </div>

        <div class="stage__hint">
          <span v-if="cursor.active" class="mono">x = {{ fmt(cursor.x) }}</span>
          <span v-if="cursor.active" class="stage__hint-sep" />
          <span v-if="cursor.active" class="mono">y = {{ fmt(cursor.y) }}</span>
          <span v-if="cursor.active" class="stage__hint-sep" />
          <span v-if="cursor.active" class="mono" :class="{ 'is-undefined': !cursor.defined }">
            f(x) = {{ cursor.defined ? fmt(cursor.value) : '无定义' }}
          </span>

          <template v-if="!cursor.active">
            <span>拖动平移</span>
            <span class="stage__hint-sep" />
            <span>滚轮缩放</span>
            <span class="stage__hint-sep" />
            <span><kbd>空格</kbd> 播放 / 暂停</span>
          </template>
        </div>
      </div>

      <!-- 运输控制 -->
      <TransportBar
        :playing="animation.playing"
        :progress="animation.progress"
        :speed="animation.speed"
        :speeds="SPEED_OPTIONS"
        :hint="transportHint"
        @toggle="togglePlay()"
        @reset="reset()"
        @seek="seek($event)"
        @speed="setSpeed($event)"
      />
    </section>

    <!-- 底部：原理 / 推导 / 指导 / 思考 -->
    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <TheoryBlocks v-else :blocks="theory[activeTab]" />
    </TheoryPanel>
  </main>

  <InspectorPanel :api="api" :class="{ 'is-open': state.focusPanel }" />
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

/* 图例 */
.legend {
  position: absolute;
  left: 12px;
  top: 10px;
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
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 11px;
  color: var(--ink-500);
}

.legend__item i {
  width: 8px;
  height: 2.5px;
  border-radius: 2px;
}

.stage__hint-sep {
  width: 1px;
  height: 9px;
  background: var(--line-strong);
  opacity: 0.7;
}

.is-undefined {
  color: var(--danger);
}

@media (max-width: 640px) {
  .stage__range {
    display: none;
  }

  .legend {
    font-size: 10px;
  }
}
</style>
