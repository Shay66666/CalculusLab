<script setup>
/**
 * 二重积分的分割求和 · 工作台
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import SurfacePlot from '@/components/ui/SurfacePlot.vue'
import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { fmt } from '@/core/multivariable'

import { theory } from './theory.js'
import { useDoubleIntegral } from './useDoubleIntegral.js'

const api = useDoubleIntegral()
const { state: ui } = useUiState()
const { preset, nx, ny, traces, approx, reference, error, halving, cells, tooMany, drawnCells } = api

const tabs = [
  { key: 'theory', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('theory')
const selected = ref('definition')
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

watch([() => api.presetId.value, nx, ny], () => api.persist())

/**
 * 数值是否可用：必须看 ok。
 * ok=false 表示有格子取不到值（只覆盖了部分区域），这时读数必须显示「不可用」，
 * 不能把一个残值当成积分近似。
 */
const sumText = computed(() => (approx.value.ok && approx.value.sum !== null ? fmt(approx.value.sum, 6) : '不可用'))
const refText = computed(() => (reference.value.ok && reference.value.signed !== null ? fmt(reference.value.signed, 6) : '不可用'))
const absText = computed(() => (reference.value.ok && reference.value.absolute !== null ? fmt(reference.value.absolute, 6) : '不可用'))

const status = computed(() => `${nx.value}×${ny.value} = ${cells.value} 块　近似 ${sumText.value}`)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label"><Icon name="layers" :size="14" />二重积分</span>
        <span class="chip chip--plain stage__range mono">{{ preset.name }}</span>
        <span class="chip chip--plain mono">{{ nx }}×{{ ny }}</span>
        <span class="chip chip--plain" :class="tooMany ? 'chip--danger' : 'chip--ok'">{{ cells }} 块</span>
        <span class="stage__bar-spacer" />
        <button class="btn btn--icon btn--sm btn--ghost" type="button" :title="fullscreen ? '退出课堂全屏' : '课堂全屏'" @click="toggleFullscreen()">
          <Icon name="expand" :size="14" />
        </button>
      </div>
      <div class="stage__plot">
        <SurfacePlot :traces="traces" kind="3d" :axes="{ x: 'x', y: 'y', z: 'z' }" :status="status" />
      </div>
      <div class="stage__hint">
        <span class="mono">
          近似 {{ sumText }}　参考 {{ refText }}　几何体积 {{ absText }}
        </span>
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
        <h3 class="sec__h">分割数</h3>
        <div class="row">
          <span class="mono label">n_x</span>
          <input class="range" type="range" min="1" :max="api.MAX_PER_AXIS" step="1" :value="nx" @input="api.setNx(Number($event.target.value))" />
          <span class="mono val">{{ nx }}</span>
        </div>
        <div class="row">
          <span class="mono label">n_y</span>
          <input class="range" type="range" min="1" :max="api.MAX_PER_AXIS" step="1" :value="ny" @input="api.setNy(Number($event.target.value))" />
          <span class="mono val">{{ ny }}</span>
        </div>
        <p class="dim dim--tight">
          共 {{ cells }} 块：计算用全部 {{ cells }} 块；画面上抽样绘制 {{ drawnCells }} 块
          （每方向上限 {{ api.MAX_PER_AXIS }}，总数上限 1200）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">区域与结果</h3>
        <p class="tex mono">D = [{{ preset.region.a }}, {{ preset.region.b }}] × [{{ preset.region.c }}, {{ preset.region.d }}]</p>
        <div class="kv">
          <div class="kv-row">
            <span>分割求和（近似）</span>
            <span class="mono">{{ sumText }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>有向积分（参考）</span>
            <span class="mono">{{ refText }}</span>
          </div>
          <div class="kv-row">
            <span>手推解析值</span>
            <span class="mono">{{ fmt(preset.exact, 6) }}</span>
          </div>
          <div class="kv-row">
            <span>几何体积 ∫|f|</span>
            <span class="mono">{{ absText }}</span>
          </div>
          <div class="kv-row">
            <span>|近似 − 参考|</span>
            <span class="mono">{{ error === null ? '—' : error.toExponential(2) }}</span>
          </div>
        </div>
        <p v-if="halving" class="dim dim--tight">
          <template v-if="halving.capped">
            <b>当前网格已到上限 {{ api.MAX_PER_AXIS }}×{{ api.MAX_PER_AXIS }}，无法再细化一倍</b>
            —— 所以不给出「误差缩小几倍」的读数。把网格调小之后才能观察收敛比。
          </template>
          <template v-else>
            网格细化一倍，误差缩小
            <b>{{ halving.ratio === null ? '—' : `${halving.ratio.toFixed(1)} 倍` }}</b>
            <span v-if="halving.ratio !== null">（中点法则在光滑函数上是渐近 O(1/n²)：n 加倍误差约缩 4 倍，这只是<b>渐近规律</b>，不是每一步都成立）</span>
            <span v-else>{{ halving.note }}</span>
          </template>
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">累次积分（解析）</h3>
        <figure class="tex-tex"><MathTex :tex="preset.iteratedTex" display /></figure>
        <p class="dim dim--tight">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">有向积分 vs 几何体积</h3>
        <p v-if="!approx.ok || !reference.ok" class="warn">
          当前区域有格子取不到值（或被积函数无定义），近似值与参考值都标为「不可用」——
          跳过一部分区域之后算出来的数不是积分。
        </p>
        <p class="warn">
          这两列不是同一个量。有向积分把负值<b>减掉</b>，几何体积把负值<b>取绝对值加上</b>。
          当前区域里负值点占比约 {{ (reference.negativeShare * 100).toFixed(0) }}%。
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
  max-width: 200px;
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
  min-width: 22px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 26px;
  text-align: right;
}
.tex {
  margin: 0 0 6px;
  padding: 6px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  font-size: 10px;
  color: var(--ink-700);
}
.tex-tex {
  margin: 0;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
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
  margin: 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
</style>
