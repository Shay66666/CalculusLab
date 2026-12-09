<script setup>
/**
 * 原函数与导函数联动 · 工作台
 *
 * 布局与其它实验一致：左侧舞台（图 + 工具条 + 提示），右侧检视面板，底部理论/思考题。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/derivativeGraph'

import DualPlot from './DualPlot.vue'
import { theory } from './theory.js'
import { useDerivativeGraph } from './useDerivativeGraph.js'

const api = useDerivativeGraph()
const { state: ui } = useUiState()

const { preset, x0, show, panels, mono, slope, differentiable, localBehavior } = api

/* ---------------------------------------------------------- 尺寸 */

const plotEl = ref(null)
let ro = null
function measure() {
  const el = plotEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 120 || r.height < 120) return
  api.resize(r.width, r.height)
}

/* ---------------------------------------------------------- 理论 */

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('sign')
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
  if (e.key === 'ArrowRight') {
    e.preventDefault()
    api.nudgeX0((preset.value.b - preset.value.a) / 90)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    api.nudgeX0(-(preset.value.b - preset.value.a) / 90)
  }
}

onMounted(() => {
  api.restore()
  measure()
  if (typeof ResizeObserver !== 'undefined' && plotEl.value) {
    ro = new ResizeObserver(measure)
    ro.observe(plotEl.value)
  }
  document.addEventListener('fullscreenchange', onFs)
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  document.removeEventListener('fullscreenchange', onFs)
  window.removeEventListener('keydown', onKeydown)
})

watch([() => api.presetId.value, x0], () => api.persist())

/* ---------------------------------------------------------- 顶部 */

const toggleList = [
  { key: 'f', label: 'f 曲线' },
  { key: 'df', label: 'f′ 曲线' },
  { key: 'tangent', label: '切线' },
  { key: 'sign', label: 'f′<0 区间' }
]

const behaviorChip = computed(() => {
  const k = localBehavior.value.kind
  const tone = { inc: 'ok', dec: 'warn', flat: 'dim', corner: 'danger', unknown: 'dim' }[k] ?? 'dim'
  return { text: localBehavior.value.label, tone }
})

const hint = computed(() => {
  if (!differentiable.value) {
    return `f′(${fmt(x0.value, 3)}) 不存在：该点不可导，下图在此断开。`
  }
  const s = `f(${fmt(x0.value, 3)}) = ${fmt(api.fValue.value, 4)}　f′(${fmt(x0.value, 3)}) = ${fmt(slope.value, 4)}`
  return `${s}　← / → 移动切点`
})

const legend = computed(() => {
  const items = []
  if (show.f) items.push({ key: 'f', label: 'f(x)', color: '#2f5fe0' })
  if (show.df) items.push({ key: 'df', label: 'f′(x)', color: '#e8590c' })
  if (show.tangent) items.push({ key: 'tan', label: '切线', color: '#c2255c' })
  return items
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="function" :size="14" />
          原函数与导函数
        </span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain" :class="`chip--${behaviorChip.tone}`">{{ behaviorChip.text }}</span>
        <span class="stage__bar-spacer" />

        <div class="toggles">
          <button
            v-for="t in toggleList"
            :key="t.key"
            type="button"
            class="toggles__btn"
            :class="{ 'is-on': show[t.key] }"
            :aria-pressed="show[t.key]"
            @click="api.toggleShow(t.key)"
          >
            {{ t.label }}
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

      <div ref="plotEl" class="stage__plot">
        <DualPlot :panels="panels" :x0="x0" :show="show" :legend="legend" />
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

  <aside class="inspector ins" :class="{ 'is-open': ui.focusPanel }">
    <div class="ins__scroll">
      <section class="ins__sec">
        <h3 class="ins__h">教学预设</h3>
        <div class="ins__grid">
          <button
            v-for="p in api.presets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': api.presetId.value === p.id }"
            @click="api.setPreset(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="ins__dim ins__dim--tight">{{ preset.goal }}</p>
      </section>

      <section class="ins__sec">
        <h3 class="ins__h">切点位置</h3>
        <div class="ins__row">
          <span class="mono ins__label ins__label--inline">x₀</span>
          <input
            class="ins__range"
            type="range"
            :min="preset.a"
            :max="preset.b"
            :step="(preset.b - preset.a) / 400"
            :value="x0"
            @input="api.setX0Snapped(Number($event.target.value))"
          />
          <span class="mono ins__val">{{ fmt(x0, 3) }}</span>
        </div>
        <p class="ins__dim ins__dim--tight">也可以用键盘 ← / → 微调。</p>
      </section>

      <section class="ins__sec">
        <h3 class="ins__h">实时读数</h3>
        <div class="ins__kv">
          <div class="ins__kv-row">
            <span>f(x₀)</span>
            <span class="mono">{{ fmt(api.fValue.value, 5) }}</span>
          </div>
          <div class="ins__kv-row ins__kv-row--em">
            <span>f′(x₀)</span>
            <span class="mono">{{ differentiable ? fmt(slope, 5) : '不存在' }}</span>
          </div>
          <div class="ins__kv-row">
            <span>结论</span>
            <span class="mono">{{ localBehavior.label }}</span>
          </div>
        </div>
      </section>

      <section class="ins__sec">
        <h3 class="ins__h">单调区间（由 f′ 符号切分）</h3>
        <template v-if="mono.reliable">
          <ul class="seglist">
            <li v-for="(s, i) in mono.segments" :key="i" :class="s.sign > 0 ? 'is-inc' : s.sign < 0 ? 'is-dec' : 'is-flat'">
              <span class="mono">({{ fmt(s.from, 3) }}, {{ fmt(s.to, 3) }})</span>
              <span>{{ s.sign > 0 ? '递增' : s.sign < 0 ? '递减' : 'f′≈0' }}</span>
            </li>
          </ul>
          <p class="ins__note">{{ mono.note }}</p>
        </template>
        <p v-else class="ins__warn">{{ mono.note }}</p>
        <p class="ins__dim ins__dim--tight">{{ preset.note }}</p>
      </section>

      <section class="ins__sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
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
  padding: 2px 6px 0;
}
.stage__hint {
  flex: none;
  padding: 2px 8px 4px;
  font-size: 9.5px;
  color: var(--ink-500);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  font-size: 10px;
  color: var(--ink-400);
  white-space: nowrap;
}
.toggles__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}
.ins {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.ins__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 28px;
}
.ins__sec {
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
}
.ins__sec:last-child {
  border-bottom: none;
}
.ins__h {
  margin: 0 0 7px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--ink-700);
  text-transform: uppercase;
}
.ins__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 3px;
}
.preset {
  padding: 4px 7px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper-2);
  color: var(--ink-600);
  font-size: 10px;
  text-align: left;
  cursor: pointer;
}
.preset.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-weight: 600;
}
.ins__row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.ins__label--inline {
  margin: 0;
  white-space: nowrap;
  font-size: 10px;
  color: var(--ink-500);
}
.ins__range {
  flex: 1;
  min-width: 0;
}
.ins__val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 44px;
  text-align: right;
}
.ins__kv {
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  overflow: hidden;
}
.ins__kv-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  font-size: 10.5px;
  color: var(--ink-600);
  border-bottom: 1px solid var(--line-soft);
}
.ins__kv-row:last-child {
  border-bottom: none;
}
.ins__kv-row--em {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
}
.ins__dim {
  margin: 6px 0 0;
  color: var(--ink-500);
  font-size: 10px;
  line-height: 1.55;
}
.ins__dim--tight {
  margin-top: 4px;
}
.ins__note {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--ink-600);
}
.ins__warn {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
.seglist {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.seglist li {
  display: flex;
  justify-content: space-between;
  padding: 3px 7px;
  border-radius: var(--r-xs);
  font-size: 9.5px;
}
.seglist li.is-inc {
  background: var(--ok-soft);
  color: var(--ok);
}
.seglist li.is-dec {
  background: var(--danger-soft);
  color: var(--danger);
}
.seglist li.is-flat {
  background: var(--paper-3);
  color: var(--ink-500);
}
@media (max-width: 860px) {
  .toggles {
    display: none;
  }
}
</style>
