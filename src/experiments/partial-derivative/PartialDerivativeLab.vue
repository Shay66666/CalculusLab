<script setup>
/**
 * 偏导数与切平面 · 工作台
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
import { usePartialDerivative } from './usePartialDerivative.js'

const api = usePartialDerivative()
const { state: ui } = useUiState()
const { preset, x0, y0, z0, fx, fy, traces, plane, check, showPlane, showTangents } = api

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('partial')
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
}

onMounted(() => {
  api.restore()
  document.addEventListener('fullscreenchange', onFs)
})
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFs))

watch([() => api.presetId.value, x0, y0], () => api.persist())

const status = computed(() => `f(x₀,y₀) = ${fmt(z0.value, 4)}　f_x = ${fmt(fx.value, 3)}　f_y = ${fmt(fy.value, 3)}`)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label"><Icon name="compass" :size="14" />偏导数与切平面</span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain mono">切点 ({{ fmt(x0, 2) }}, {{ fmt(y0, 2) }})</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--sm btn--ghost" type="button" @click="api.togglePlane()">{{ showPlane ? '隐藏切平面' : '显示切平面' }}</button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>
      <div class="stage__plot">
        <SurfacePlot :traces="traces" kind="3d" :axes="{ x: 'x', y: 'y', z: 'z' }" :status="status" />
      </div>
      <div class="stage__hint">
        <span class="mono">切平面：z = {{ fmt(z0, 3) }} + {{ fmt(fx, 3) }}(x − {{ fmt(x0, 2) }}) + {{ fmt(fy, 3) }}(y − {{ fmt(y0, 2) }})</span>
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
        <h3 class="sec__h">教学预设（与曲面实验共用）</h3>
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
      </section>

      <section class="sec">
        <h3 class="sec__h">切点</h3>
        <div class="row">
          <span class="mono label">x₀</span>
          <input class="range" type="range" :min="preset.domain.xmin" :max="preset.domain.xmax" :step="(preset.domain.xmax - preset.domain.xmin) / 200" :value="x0" @input="api.setX0(Number($event.target.value))" />
          <span class="mono val">{{ fmt(x0, 2) }}</span>
        </div>
        <div class="row">
          <span class="mono label">y₀</span>
          <input class="range" type="range" :min="preset.domain.ymin" :max="preset.domain.ymax" :step="(preset.domain.ymax - preset.domain.ymin) / 200" :value="y0" @input="api.setY0(Number($event.target.value))" />
          <span class="mono val">{{ fmt(y0, 2) }}</span>
        </div>
        <div class="row checks">
          <label class="chk"><input v-model="showTangents" type="checkbox" @change="api.toggleTangents()" /><span>两条切线</span></label>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">切平面方程</h3>
        <p class="tex mono">z = f₀ + f_x·(x − x₀) + f_y·(y − y₀)</p>
        <div class="kv">
          <div class="kv-row">
            <span>f(x₀, y₀)</span>
            <span class="mono">{{ fmt(z0, 5) }}</span>
          </div>
          <div class="kv-row">
            <span>f_x(x₀, y₀)</span>
            <span class="mono">{{ fmt(fx, 5) }}</span>
          </div>
          <div class="kv-row">
            <span>f_y(x₀, y₀)</span>
            <span class="mono">{{ fmt(fy, 5) }}</span>
          </div>
        </div>
        <p class="note mono">{{ plane?.tex }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">两条独立路径核对</h3>
        <div class="kv">
          <div class="kv-row">
            <span>解析 f_x</span>
            <span class="mono">{{ fmt(fx, 6) }}</span>
          </div>
          <div class="kv-row">
            <span>中心差商 f_x</span>
            <span class="mono">{{ fmt(check.nx, 6) }}</span>
          </div>
          <div class="kv-row">
            <span>解析 f_y</span>
            <span class="mono">{{ fmt(fy, 6) }}</span>
          </div>
          <div class="kv-row">
            <span>中心差商 f_y</span>
            <span class="mono">{{ fmt(check.ny, 6) }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          差商只用来核对解析式，不参与判定。步长随坐标量级缩放，避免在 x 较大时丢精度。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">偏导数 ≠ 可微</h3>
        <p class="warn">
          两个偏导数都存在，<b>不</b>能推出函数可微，甚至推不出连续。
          反例 f = xy/(x²+y²)（原点补 0）：两个偏导数都是 0，但沿 y = x 恒为 1/2。
          本实验的三组函数都光滑，所以两者恰好一致 —— 不要拿它当一般结论。
        </p>
      </section>

      <section class="sec">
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
.checks {
  gap: 10px;
  margin-top: 6px;
}
.chk {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-600);
  cursor: pointer;
}
.tex {
  margin: 0 0 6px;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  font-size: 10.5px;
  color: var(--ink-700);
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
  word-break: break-all;
}
.warn {
  margin: 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
</style>
