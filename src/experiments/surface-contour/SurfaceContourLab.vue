<script setup>
/**
 * 二元函数曲面与等高线 · 工作台
 *
 * 上：三维曲面（Plotly，按需加载）；下左：等高线 + 当前点；下右：两条截面。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import SurfacePlot from '@/components/ui/SurfacePlot.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/multivariable'

import { theory } from './theory.js'
import { useSurfaceContour } from './useSurfaceContour.js'

const api = useSurfaceContour()
const { state: ui } = useUiState()
const { preset, px, py, zAt, grad, contourTraces, surfaceTraces, grid, sectionX, sectionY } = api

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('surface')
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

onMounted(() => {
  api.restore()
  document.addEventListener('fullscreenchange', onFs)
})
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFs))
function onFs() {
  fullscreen.value = Boolean(document.fullscreenElement)
}

watch([() => api.presetId.value, px, py], () => api.persist())

const contourLayout = computed(() => ({
  xaxis: { title: 'x', scaleanchor: 'y', scaleratio: 1 },
  yaxis: { title: 'y' },
  showlegend: false,
  margin: { l: 42, r: 10, t: 8, b: 34 }
}))

const status = computed(() => `(x₀, y₀) = (${fmt(px.value, 2)}, ${fmt(py.value, 2)})　z = ${fmt(zAt.value, 4)}`)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label"><Icon name="layers" :size="14" />曲面与等高线</span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain mono">z = {{ fmt(zAt, 4) }}</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>

      <div class="stage__split">
        <div class="pane pane--3d">
          <SurfacePlot :traces="surfaceTraces" kind="3d" :axes="{ x: 'x', y: 'y', z: 'z' }" :status="status" />
        </div>
        <div class="pane-row">
          <div class="pane pane--2d">
            <span class="pane__tag">等高线</span>
            <SurfacePlot :traces="contourTraces" kind="2d" :layout="contourLayout" :axes="{ x: 'x', y: 'y' }" />
          </div>
          <div class="pane pane--sections">
            <span class="pane__tag">截面</span>
            <svg class="sec" viewBox="0 0 300 150" role="img">
              <line x1="8" y1="75" x2="292" y2="75" class="sec__axis" />
              <polyline
                :points="sectionX.xs.map((x, i) => `${8 + (i / (sectionX.xs.length - 1)) * 284},${75 - (sectionX.ys[i] ?? 0) * 9}`).join(' ')"
                class="sec__line sec__line--x"
              />
              <polyline
                :points="sectionY.xs.map((y, i) => `${8 + (i / (sectionY.xs.length - 1)) * 284},${75 - (sectionY.ys[i] ?? 0) * 9}`).join(' ')"
                class="sec__line sec__line--y"
              />
            </svg>
          </div>
        </div>
      </div>
      <div class="stage__hint">
        <span class="mono">梯度 ∇f = ({{ fmt(grad?.x, 3) }}, {{ fmt(grad?.y, 3) }})　|∇f| = {{ fmt(grad?.norm, 3) }}</span>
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
        <h3 class="sec__h">当前点</h3>
        <div class="row">
          <span class="mono label">x₀</span>
          <input class="range" type="range" :min="preset.domain.xmin" :max="preset.domain.xmax" :step="(preset.domain.xmax - preset.domain.xmin) / 200" :value="px" @input="api.setPx(Number($event.target.value))" />
          <span class="mono val">{{ fmt(px, 2) }}</span>
        </div>
        <div class="row">
          <span class="mono label">y₀</span>
          <input class="range" type="range" :min="preset.domain.ymin" :max="preset.domain.ymax" :step="(preset.domain.ymax - preset.domain.ymin) / 200" :value="py" @input="api.setPy(Number($event.target.value))" />
          <span class="mono val">{{ fmt(py, 2) }}</span>
        </div>
        <p class="dim dim--tight">三维图与等高线共用同一个点：拖动时两边的标记一起动。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">网格密度 <span class="chip chip--xs chip--plain mono">{{ grid }}</span></h3>
        <input class="range" type="range" min="20" max="80" step="2" :value="grid" @input="api.setGrid(Number($event.target.value))" />
        <p class="dim dim--tight">网格越大曲面越光滑，但 Plotly 的开销也越大（上限 80）。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">读数</h3>
        <div class="kv">
          <div class="kv-row">
            <span>z = f(x₀, y₀)</span>
            <span class="mono">{{ fmt(zAt, 5) }}</span>
          </div>
          <div class="kv-row">
            <span>∂f/∂x</span>
            <span class="mono">{{ fmt(grad?.x, 5) }}</span>
          </div>
          <div class="kv-row">
            <span>∂f/∂y</span>
            <span class="mono">{{ fmt(grad?.y, 5) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>|∇f|</span>
            <span class="mono">{{ fmt(grad?.norm, 5) }}</span>
          </div>
        </div>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">怎么读</h3>
        <ul class="cond">
          <li>等高线越密的地方，曲面越陡；</li>
          <li>梯度方向垂直于等高线，指向函数值增长最快的方向；</li>
          <li>截面图：橙色是固定 y、沿 x 切的曲线；紫色是固定 x、沿 y 切的曲线。</li>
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
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stage__split {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.pane {
  position: relative;
  min-height: 0;
}
.pane--3d {
  flex: 1.6;
  border-bottom: 1px solid var(--line-soft);
}
.pane-row {
  flex: 1;
  display: flex;
  min-height: 0;
}
.pane--2d {
  flex: 1;
  border-right: 1px solid var(--line-soft);
}
.pane--sections {
  flex: 1;
}
.pane__tag {
  position: absolute;
  left: 8px;
  top: 4px;
  z-index: 2;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.85);
  font-size: 9.5px;
  color: var(--ink-500);
  pointer-events: none;
}
.sec {
  width: 100%;
  height: 100%;
  padding: 6px;
}
.sec__axis {
  stroke: var(--line-strong);
}
.sec__line {
  fill: none;
  stroke-width: 1.6;
}
.sec__line--x {
  stroke: var(--curve-2);
}
.sec__line--y {
  stroke: var(--curve-4);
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
  display: flex;
  align-items: center;
  gap: 6px;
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
  min-width: 20px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 38px;
  text-align: right;
}
.kv {
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  overflow: hidden;
}
.kv-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  font-size: 10.5px;
  color: var(--ink-600);
  border-bottom: 1px solid var(--line-soft);
}
.kv-row:last-child {
  border-bottom: none;
}
.kv-row--em {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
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
.note {
  margin: 6px 0 0;
  font-size: 9.5px;
  line-height: 1.55;
  color: var(--ink-600);
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
