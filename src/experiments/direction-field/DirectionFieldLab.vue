<script setup>
/**
 * 方向场 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import OdePlot from '@/components/ui/OdePlot.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/ode'

import { theory } from './theory.js'
import { useDirectionField } from './useDirectionField.js'

const api = useDirectionField()
const { state: ui } = useUiState()
const { preset, frame, field, showField, x0, y0, slopeAtInit, poles, domain } = api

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
const selected = ref('field')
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

watch([() => api.presetId.value, x0, y0], () => api.persist())

const curves = computed(() => (frame.value.curve ? [{ points: frame.value.curve, tone: 'exact', width: 2.1 }] : []))
const hlines = computed(() => (preset.value.equilibria ?? []).map((e) => ({ v: e.y })))
const markers = computed(() => [
  { px: frame.value.x.a.to(x0.value), py: frame.value.y.a.to(y0.value), tone: 'sol', label: '(x₀, y₀)', lx: 8, ly: -8 }
])
const legend = computed(() => [
  { tone: 'exact', label: '解曲线（解析）' },
  { tone: 'eq', label: '平衡解' }
])
const readout = computed(() => `f(x₀, y₀) = ${fmt(slopeAtInit.value, 3)}`)

/** 奇点竖线：解在那里爆掉 */
const poleGuides = computed(() => {
  const f = frame.value
  return poles.value
    .filter((p) => p.x >= f.x.min && p.x <= f.x.max)
    .map((p) => ({ x1: f.x.a.to(p.x), x2: f.x.a.to(p.x), y1: f.top, y2: f.height - f.bottom, tone: 'inflection', dash: true, opacity: 0.7 }))
})

const domainText = computed(() => {
  const d = domain.value
  if (!Number.isFinite(d.lo) && !Number.isFinite(d.hi)) return '解区间：全体实数'
  const lo = Number.isFinite(d.lo) ? fmt(d.lo, 4) : '−∞'
  const hi = Number.isFinite(d.hi) ? fmt(d.hi, 4) : '+∞'
  return `解区间：(${lo}, ${hi})　越界部分不画`
})
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label"><Icon name="compass" :size="14" />方向场</span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--sm btn--ghost" type="button" @click="api.toggleField()">
          {{ showField ? '隐藏斜率场' : '显示斜率场' }}
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>
      <div ref="plotEl" class="stage__plot">
        <OdePlot
          :frame="frame"
          :field="showField ? field.points : []"
          :curves="curves"
          :hlines="hlines"
          :guides="poleGuides"
          :markers="markers"
          :legend="legend"
          :readout="readout"
        />
      </div>
      <div class="stage__hint">
        <span class="mono">初值 ({{ fmt(x0, 2) }}, {{ fmt(y0, 2) }})　{{ domainText }}</span>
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

  <aside class="inspector" :class="{ 'is-open': ui.focusPanel }">
    <div class="ins__scroll">
      <section class="sec">
        <h3 class="sec__h">教学预设</h3>
        <div class="grid">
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
        <p class="dim dim--tight">{{ preset.goal }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">方程</h3>
        <p class="tex mono">{{ preset.tex }}</p>
        <p class="dim dim--tight">{{ preset.domainNote }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">初值点</h3>
        <div class="row">
          <span class="mono label">x₀</span>
          <input class="range" type="range" :min="preset.view.xmin" :max="preset.view.xmax" :step="(preset.view.xmax - preset.view.xmin) / 400" :value="x0" @input="api.setX0(Number($event.target.value))" />
          <span class="mono val">{{ fmt(x0, 2) }}</span>
        </div>
        <div class="row">
          <span class="mono label">y₀</span>
          <input class="range" type="range" :min="preset.view.ymin" :max="preset.view.ymax" :step="(preset.view.ymax - preset.view.ymin) / 400" :value="y0" @input="api.setY0(Number($event.target.value))" />
          <span class="mono val">{{ fmt(y0, 2) }}</span>
        </div>
        <p class="dim dim--tight">拖动 y₀ 看解曲线怎么变：曲线一定经过 (x₀, y₀)。</p>
        <div v-if="poles.length" class="warn">
          当前初值下解在有限时刻爆掉：x ≈ {{ fmt(poles[0].x, 4) }}。
          越界的那一支<b>不画</b> —— 它不是同一个解。
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">平衡解</h3>
        <ul class="eq">
          <li v-for="(e, i) in preset.equilibria" :key="i" :class="e.stable ? 'is-ok' : 'is-warn'">
            <span class="mono">y = {{ e.y }}</span>
            <span>{{ e.stable ? '渐近稳定' : '不稳定' }}</span>
          </li>
        </ul>
        <p class="dim dim--tight">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">怎么读这张图</h3>
        <ul class="cond">
          <li>每一根短线的方向 = 该点处 f(x, y) 的斜率；</li>
          <li>解曲线的切线在每一点都顺着短线 —— 这就是「满足方程」；</li>
          <li>两条解曲线不会相交（否则同一点有两个斜率，与 f 是函数矛盾）。</li>
        </ul>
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
  max-width: 210px;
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
.sec {
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
}
.sec:last-child {
  border-bottom: none;
}
.sec__h {
  margin: 0 0 7px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--ink-700);
  text-transform: uppercase;
}
.grid {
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
.tex {
  margin: 0;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  font-size: 11px;
  color: var(--ink-700);
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.range {
  flex: 1;
  min-width: 0;
}
.label {
  font-size: 10px;
  color: var(--ink-500);
  min-width: 18px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 38px;
  text-align: right;
}
.eq {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.eq li {
  display: flex;
  justify-content: space-between;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  font-size: 9.5px;
}
.eq li.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.eq li.is-warn {
  background: var(--warn-soft);
  color: var(--warn);
}
.cond {
  margin: 0 0 8px;
  padding-left: 16px;
  font-size: 9.5px;
  line-height: 1.6;
  color: var(--ink-600);
}
.dim {
  margin: 6px 0 0;
  color: var(--ink-500);
  font-size: 9.5px;
  line-height: 1.55;
}
.dim--tight {
  margin-top: 4px;
}
.warn {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
</style>
