<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import DerivativeInspector from './DerivativeInspector.vue'
import DerivativeTransport from './DerivativeTransport.vue'
import { theory } from './theory'
import { META, SPEED_OPTIONS, useDerivative } from './useDerivative'

const api = useDerivative()
const { state } = useUiState()

const {
  x0,
  h,
  direction,
  view,
  grid,
  animation,
  compileState,
  point,
  show,
  toggleShow,
  toggleGrid,
  zoom,
  zoomLocal,
  resetView,
  togglePlay,
  reset,
  setSpeed,
  stepShrink,
  stepGrow,
  toggleDirection,
  resize
} = api

const topEl = ref(null)
const bottomEl = ref(null)

const tabs = [
  { key: 'principle', index: '01', label: '数学原理' },
  { key: 'derivation', index: '02', label: '公式推导' },
  { key: 'steps', index: '03', label: '实验指导' },
  { key: 'questions', index: '04', label: '思考题' }
]

const activeTab = ref('principle')

const hLabel = computed(() => {
  const v = h.value
  if (!Number.isFinite(v)) return '—'
  return v >= 1e-3 ? v.toPrecision(3) : v.toExponential(2)
})

const rangeLabel = computed(
  () => `x₀ = ${formatNumber(x0.value, 3)} · Δx = ${hLabel.value}`
)

const transportHint = computed(() => {
  if (animation.playing) return '正在减小 Δx'
  if (h.value <= META.H_MIN * 1.2) return 'Δx 已到下限（不再继续减小）'
  return ''
})

const showToggles = computed(() => [
  { key: 'f', label: 'f 曲线' },
  { key: 'secant', label: '割线' },
  { key: 'tangent', label: '切线' },
  { key: 'delta', label: 'Δx / Δy' },
  { key: 'df', label: '导函数' },
  { key: 'symbolic', label: '符号导数' }
])

const legend = computed(() => {
  const items = []
  if (show.secant) items.push({ key: 'sec', label: '割线 PQ', color: '#d9480f' })
  if (show.tangent) items.push({ key: 'tan', label: '切线', color: '#c2255c' })
  if (show.df) items.push({ key: 'df', label: 'f′（数值）', color: '#2f5fe0' })
  if (show.df && show.symbolic) items.push({ key: 'sym', label: 'f′（符号）', color: '#0b8a6a' })
  return items
})

const topHint = computed(() => {
  if (compileState.status === 'error') return '表达式有误'
  const p = point.value
  if (!p) return ''
  if (p.status === 'undefined') return `f(${formatNumber(x0.value, 3)}) 无定义`
  if (p.status === 'differentiable') return `f′(${formatNumber(x0.value, 3)}) ≈ ${formatNumber(p.derivative, 6)}`
  if (p.status === 'differentiable-one-sided') return '定义域端点：只有单侧导数'
  if (p.reason === 'vertical-tangent') return '切线竖直：导数不存在（不是无穷大）'
  if (p.reason === 'oscillatory') return '差商振荡不收敛：导数不存在'
  if (p.reason === 'corner' || p.reason === 'cusp') {
    const l = p.left
    const r = p.right
    if (Number.isFinite(l) && Number.isFinite(r)) {
      return `左右导数不等：${formatNumber(l, 4)} ≠ ${formatNumber(r, 4)}`
    }
    return '左右导数不等：不可导'
  }
  return api.reasonText.value || '该点不可导'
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
    api.setX0(x0.value + (view.xmax - view.xmin) / 90)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    api.setX0(x0.value - (view.xmax - view.xmin) / 90)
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
          切线斜率与导数
        </span>
        <span class="chip chip--plain stage__range mono">{{ rangeLabel }}</span>
        <span class="stage__bar-spacer" />

        <div class="toggles">
          <button
            v-for="t in showToggles"
            :key="t.key"
            type="button"
            class="toggles__btn"
            :class="{ 'is-on': show[t.key] }"
            :aria-pressed="show[t.key]"
            :title="`显示 / 隐藏${t.label}`"
            @click="toggleShow(t.key)"
          >
            {{ t.label }}
          </button>
        </div>

        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          title="放大当前点附近（看局部线性）"
          @click="zoomLocal()"
        >
          <Icon name="target" :size="14" />
        </button>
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
          <span class="pane__tag">f(x)</span>
          <div ref="topEl" class="pane__board" />

          <div v-if="legend.length" class="legend">
            <span v-for="item in legend" :key="item.key" class="legend__item">
              <i :style="{ background: item.color }" />
              {{ item.label }}
            </span>
          </div>
        </div>

        <div class="pane pane--bottom">
          <span class="pane__tag">f′(x)</span>
          <div ref="bottomEl" class="pane__board" />
        </div>

        <div v-if="compileState.status === 'error'" class="stage__error">
          <Icon name="alert" :size="13" />
          <span>{{ compileState.message }}</span>
        </div>

        <div class="stage__hint">
          <span class="mono">{{ topHint }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">拖动上图 x 轴上的蓝点 / 绿点改 P 与 Q</span>
        </div>
      </div>

      <DerivativeTransport
        :playing="animation.playing"
        :h="h"
        :min="META.H_MIN"
        :max="animation.startH"
        :speed="animation.speed"
        :speeds="SPEED_OPTIONS"
        :direction="direction"
        :hint="transportHint"
        @toggle="togglePlay()"
        @reset="reset()"
        @shrink="stepShrink()"
        @grow="stepGrow()"
        @flip="toggleDirection()"
        @speed="setSpeed($event)"
      />
    </section>

    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <TheoryBlocks v-else :blocks="theory[activeTab]" />
    </TheoryPanel>
  </main>

  <DerivativeInspector :api="api" :class="{ 'is-open': state.focusPanel }" />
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

/* 上下两图等分高度 */
.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: 1fr 1fr;
  /* minmax(0, 1fr)：防止画板的 min-content 把网格列撑宽 */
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

/* 双画板布局里提示条会压在下方 f′ 图上，给一层底色保证可读 */
.stage__hint {
  padding: 2px 8px 2px 6px;
  border-radius: var(--r-sm);
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(3px);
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
