<script setup>
/**
 * 函数极限 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmtNum } from '@/graphics/limitsPainter'

import LimitInspector from './LimitInspector.vue'
import LimitPlot from './LimitPlot.vue'
import { theory } from './theory.js'
import { useFunctionLimit } from './useFunctionLimit.js'

const api = useFunctionLimit()
const { state: ui } = useUiState()

const {
  preset,
  mode,
  setMode,
  eps,
  effectiveDelta,
  refL,
  counter,
  geometry,
  approach,
  numericLeft,
  numericRight,
  numericBoth,
  resize,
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
  if (r.width < 60 || r.height < 60) return
  resize(r.width, r.height)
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

/* ---------------------------------------------------------- 键盘 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (mode.value === 'approach') {
      if (api.animating.value) api.stopApproach()
      else api.startApproach()
    }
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
  api.stopApproach()
})

watch([eps, () => api.presetId.value, mode], () => persist())

/* ---------------------------------------------------------- 顶部 */

const statusChip = computed(() => {
  const s = preset.value.status
  if (s === 'infinite') return { text: '无穷极限', tone: 'warn' }
  if (s === 'oscillate') return { text: '振荡 · 无极限', tone: 'danger' }
  const l = preset.value.left
  const r = preset.value.right
  if (!Number.isFinite(l) || !Number.isFinite(r)) return { text: '单侧极限', tone: 'warn' }
  if (Math.abs(l - r) > 1e-9) return { text: '左右不等', tone: 'warn' }
  return { text: `lim = ${fmtNum(preset.value.value, 5)}`, tone: 'ok' }
})

const sidedText = computed(() => {
  const l = numericLeft.value
  const r = numericRight.value
  const s = (o) => (o.value === null ? (o.status === 'infinite' ? (o.value > 0 ? '+∞' : '−∞') : '—') : fmtNum(o.value, 4))
  return `左 ${s(l)} · 右 ${s(r)}`
})

const modeChip = computed(() => (mode.value === 'approach' ? '左右逼近' : 'ε-δ'))
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          函数极限 · 左右与 ε-δ
        </span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain" :class="`chip--${statusChip.tone}`">{{ statusChip.text }}</span>
        <span class="stage__bar-spacer" />

        <div class="seg">
          <button
            type="button"
            class="seg__btn"
            :class="{ 'is-on': mode === 'approach' }"
            title="左右逼近"
            @click="setMode('approach')"
          >
            左右逼近
          </button>
          <button
            type="button"
            class="seg__btn"
            :class="{ 'is-on': mode === 'epsilon' }"
            title="ε-δ"
            @click="setMode('epsilon')"
          >
            ε-δ
          </button>
        </div>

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
          <LimitPlot
            :geometry="geometry"
            :preset="preset"
            :approach="approach"
            :mode="mode"
            :eps="eps"
            :delta="effectiveDelta"
            :limit-value="refL"
            :counter="counter"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">{{ modeChip }}</span>
          <span class="stage__hint-sep" />
          <span class="mono">{{ sidedText }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            <template v-if="mode === 'approach'">空格 = 开始 / 暂停逼近。橙点来自左侧，绿点来自右侧。</template>
            <template v-else>ε = {{ fmtNum(eps, 4) }}，δ = {{ fmtNum(effectiveDelta, 5) }}。阴影是去心的 δ 邻域。</template>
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

  <LimitInspector :api="api" :class="{ 'is-open': ui.focusPanel }" />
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
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.seg {
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: #eef1f7;
  margin-right: 4px;
}
.seg__btn {
  height: 20px;
  padding: 0 9px;
  border-radius: 5px;
  font-size: 10.5px;
  color: var(--ink-400);
}
.seg__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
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
