<script setup>
/**
 * 最优化建模 · 工作台
 * 上方：示意图（盒子 / 圆柱，数学模式下隐藏）+ 目标函数主图
 * 下方：播放控制条（沿可行域扫描游标）
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import TheoryPanel from '@/components/layout/TheoryPanel.vue'
import Icon from '@/components/ui/Icon.vue'
import QuestionList from '@/components/ui/QuestionList.vue'
import TheoryBlocks from '@/components/ui/TheoryBlocks.vue'
import { useUiState } from '@/composables/useUiState'
import { formatNumber } from '@/core/latex'

import BoxView from './BoxView.vue'
import CylinderView from './CylinderView.vue'
import OptimizationChart from './OptimizationChart.vue'
import OptimizationInspector from './OptimizationInspector.vue'
import { theory } from './theory.js'
import { useOptimization } from './useOptimization.js'

const api = useOptimization()
const { state } = useUiState()

const {
  mode,
  caseId,
  currentCase,
  currentMath,
  params,
  problem,
  comparison,
  classified,
  cursorX,
  current,
  view,
  show,
  playing,
  speed,
  setCursor,
  togglePlay,
  stepOnce,
  zoomX,
  panX,
  resetView,
  animateToBest,
  nextCandidate,
  restore
} = api

const isMath = computed(() => mode.value === 'math')

/* ---------------------------------------------------------- 候选点（喂给主图） */

const chartCandidates = computed(() => {
  // 数学模式关注「极值点」，不标「最优解」——
  // 那里讨论的是临界点的分类（极小 / 极大 / 不是极值），不是整个区间上的最值。
  const best = isMath.value ? null : comparison.value.best
  return (comparison.value.candidates ?? []).map((c) => {
    let kind = 'critical'
    if (c.source === 'endpoint') kind = 'endpoint'
    else if (c.source === 'critical-singular') kind = 'singular'
    else {
      const cls = (classified.value ?? []).find((k) => Math.abs(k.x - c.x) < 1e-9)
      if (cls) kind = cls.kind
    }
    const isBest = Boolean(best && Math.abs(c.x - best.x) < 1e-9)
    return {
      x: c.x,
      y: c.y,
      kind: isBest ? 'best' : kind,
      isBest,
      label: isBest ? (isMath.value ? '极值点' : '最优解') : c.source === 'endpoint' ? '端点' : ''
    }
  })
})

/* ---------------------------------------------------------- 示意图尺寸 */

const sketchEl = ref(null)
const sketchSize = ref({ width: 380, height: 240 })
let ro = null

function measureSketch() {
  const el = sketchEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width < 30 || r.height < 30) return
  sketchSize.value = { width: Math.round(r.width), height: Math.round(r.height) }
}

/* ---------------------------------------------------------- 理论面板 */

const tabs = [
  { key: 'sections', index: '01', label: '教学原理' },
  { key: 'questions', index: '02', label: '思考题' }
]
const activeTab = ref('sections')

/** 数学模式用预设自带的分段；建模模式用案例的九段结构 */
const sections = computed(() => {
  if (isMath.value) {
    const p = currentMath.value
    return [
      { id: 'goal', index: '★', title: '这一组讲什么', blocks: [{ type: 'p', text: p.goal }] },
      { id: 'points', index: '①', title: '关键事实', blocks: [{ type: 'list', items: p.points }] },
      { id: 'bg', index: '②', title: '背景', blocks: [{ type: 'p', text: p.background }] },
      { id: 'task', index: '③', title: '探究任务', blocks: [{ type: 'p', text: p.task }] },
      {
        id: 'formula',
        index: '④',
        title: '解析式',
        blocks: [
          { type: 'tex', tex: p.fTex, caption: '目标函数' },
          { type: 'tex', tex: p.dfTex, caption: '一阶导数（手推）' },
          { type: 'tex', tex: p.d2Tex, caption: '二阶导数（手推）' }
        ]
      }
    ]
  }
  const c = currentCase.value
  return [
    { id: 'problem', index: '一', title: '实际问题', blocks: [{ type: 'p', text: c.background }] },
    { id: 'assume', index: '二', title: '模型假设', blocks: [{ type: 'list', items: c.assumptions }] },
    {
      id: 'vars',
      index: '三',
      title: '变量与单位',
      blocks: [
        {
          type: 'list',
          items: c.variables.map((v) => `${v.sym}：${v.desc}，单位 ${v.unit}`)
        }
      ]
    },
    {
      id: 'target',
      index: '四',
      title: '目标函数',
      blocks: [
        { type: 'tex', tex: c.fTex, caption: '目标函数（要最大化或最小化的量）' },
        { type: 'tex', tex: c.dfTex, caption: '求导后的表达式' }
      ]
    },
    {
      id: 'constraint',
      index: '五',
      title: '约束条件',
      blocks: [
        { type: 'tex', tex: c.constraintTex, caption: '可行域' },
        { type: 'p', text: c.constraintText }
      ]
    },
    { id: 'derive', index: '六', title: '求导分析', blocks: c.derivation },
    {
      id: 'compare',
      index: '七',
      title: '候选点比较',
      blocks: [
        {
          type: 'p',
          text:
            '闭区间上的连续函数，最值只可能出现在三类点：内点临界点（f′ = 0 或 f′ 不存在）、可行域端点。' +
            '下面把它们全部列出来逐个比较 —— 缺任何一类都可能漏掉真正的答案。'
        },
        { type: 'list', items: candidateTexts.value }
      ]
    },
    {
      id: 'optimum',
      index: '八',
      title: '最优解',
      blocks: optimumBlocks.value
    },
    { id: 'evaluation', index: '九', title: '模型评价', blocks: [{ type: 'list', items: c.evaluation }] },
    { id: 'tasks', index: '⑩', title: '探究任务', blocks: [{ type: 'list', items: c.tasks }] }
  ]
})

const candidateTexts = computed(() => {
  const rows = comparison.value.candidates ?? []
  if (!rows.length) return ['可行域里没有可用的候选点。']
  const out = rows.map((c) => {
    const src =
      c.source === 'endpoint' ? '端点' : c.source === 'critical-singular' ? '不可导点' : '驻点'
    return `${problem.value.variable} = ${formatNumber(c.x, 5)}（${src}）：${problem.value.scaleLabel} = ${formatNumber(c.y, 5)}`
  })
  const best = comparison.value.best
  if (best) {
    out.push(
      `比较后取最大（或最小）的那个：${problem.value.variable}* = ${formatNumber(best.x, 6)}，` +
        `${problem.value.scaleLabel}* = ${formatNumber(best.y, 6)}`
    )
  }
  return out
})

const optimumBlocks = computed(() => {
  const pr = problem.value
  const an = pr.analytic
  const blocks = []
  if (an) {
    blocks.push({ type: 'tex', tex: an.formula, caption: '解析最优解（手推公式）' })
    blocks.push(...(an.derivation ?? []))
  }
  const best = comparison.value.best
  if (best) {
    blocks.push({
      type: 'p',
      text:
        `当前参数下：${problem.value.variable}* = ${formatNumber(best.x, 6)} ${pr.unit}，` +
        `${pr.scaleLabel}* = ${formatNumber(best.y, 6)} ${pr.valueUnit || ''}。`
    })
  }
  return blocks
})

const selectedSection = ref('problem')
const sectionBlocks = computed(() => sections.value.find((s) => s.id === selectedSection.value)?.blocks ?? [])

watch([caseId, mode], () => {
  selectedSection.value = isMath.value ? 'goal' : 'problem'
})

/* ---------------------------------------------------------- 交互 */

function onKeydown(e) {
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  } else if (e.key === 'b' || e.key === 'B') {
    animateToBest()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    stepOnce(1)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    stepOnce(-1)
  }
}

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

function onFsChange() {
  fullscreen.value = Boolean(document.fullscreenElement)
}

onMounted(() => {
  restore()
  measureSketch()
  if (typeof ResizeObserver !== 'undefined' && sketchEl.value) {
    ro = new ResizeObserver(measureSketch)
    ro.observe(sketchEl.value)
  }
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFsChange)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFsChange)
  api.dispose()
})

/* 圆柱示意需要的 r / h */
const cylinderR = computed(() => comparison.value?.best?.x ?? 0)
const cylinderH = computed(() => problem.value.analytic?.h ?? cylinderR.value * 2)

const cursorLabel = computed(() => `${problem.value.variable} = ${formatNumber(cursorX.value, 4)}`)
</script>

<template>
  <main class="workbench">
    <section ref="stageEl" class="stage" :class="{ 'is-wide': fullscreen }">
      <div class="stage__bar">
        <span class="stage__label">
          <Icon name="target" :size="14" />
          最优化建模
        </span>
        <span class="chip chip--plain stage__range mono">{{ problem.name }}</span>
        <span class="stage__bar-spacer" />

        <div class="toggles">
          <button
            v-for="item in [
              { key: 'feasible', label: '可行域' },
              { key: 'candidates', label: '候选点' },
              { key: 'derivative', label: '导函数' },
              { key: 'tangent', label: '切线' }
            ]"
            :key="item.key"
            type="button"
            class="toggles__btn"
            :class="{ 'is-on': show[item.key] }"
            :aria-pressed="show[item.key]"
            :title="`显示 / 隐藏${item.label}`"
            @click="api.toggleShow(item.key)"
          >
            {{ item.label }}
          </button>
        </div>

        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="缩小横轴" @click="zoomX(1.3)">
          <Icon name="zoomOut" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="放大横轴" @click="zoomX(0.78)">
          <Icon name="zoomIn" :size="14" />
        </button>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="重置视图" @click="resetView()">
          <Icon name="restart" :size="14" />
        </button>
        <button
          class="btn btn--icon btn--sm btn--ghost"
          type="button"
          :title="fullscreen ? '退出课堂全屏' : '课堂全屏'"
          @click="toggleFullscreen()"
        >
          <Icon name="expand" :size="14" />
        </button>
      </div>

      <div class="stage__canvas" :class="{ 'stage__canvas--with-sketch': !isMath }">
        <!-- 示意图 -->
        <div v-if="!isMath" ref="sketchEl" class="pane pane--sketch">
          <BoxView
            v-if="caseId === 'box'"
            :L="params.L"
            :W="params.W"
            :x="comparison.best ? comparison.best.x : Math.max(0.5, params.L / 8)"
            :box="sketchSize"
          />
          <CylinderView
            v-else-if="caseId === 'cylinder'"
            :r="cylinderR"
            :h="cylinderH"
            :lid="Number(params.lid) >= 0.5"
            :box="sketchSize"
          />
          <svg
            v-else
            :viewBox="`0 0 ${sketchSize.width} ${sketchSize.height}`"
            class="rectview"
            role="img"
            aria-label="矩形示意"
          >
            <rect
              :x="sketchSize.width * 0.16"
              :y="sketchSize.height * 0.22"
              :width="sketchSize.width * 0.68"
              :height="sketchSize.height * 0.5"
              class="rectview__rect"
            />
            <text :x="sketchSize.width * 0.5" :y="sketchSize.height * 0.5" text-anchor="middle" class="rectview__text">
              {{ formatNumber(problem.analytic?.x ?? 0, 2) }} × {{ formatNumber(problem.analytic?.other ?? 0, 2) }}
            </text>
            <text :x="sketchSize.width * 0.5" :y="sketchSize.height * 0.86" text-anchor="middle" class="rectview__hint">
              周长 {{ formatNumber(params.P ?? 0, 0) }}，最优形状为正方形
            </text>
          </svg>
        </div>

        <div class="pane pane--main">
          <OptimizationChart
            :problem="problem"
            :candidates="chartCandidates"
            :best="comparison.best"
            :cursor-x="cursorX"
            :view="view"
            :show="show"
            :variable="problem.variable"
            :value-unit="problem.valueUnit"
            @update:cursor="setCursor"
            @zoom="zoomX($event.factor, $event.center)"
            @pan="panX($event - view.xmin)"
          />
        </div>

        <div class="stage__hint">
          <span class="mono">{{ cursorLabel }}</span>
          <span class="stage__hint-sep" />
          <span class="stage__hint-dim">
            拖动 = 移动游标；滚轮 = 缩放；Shift + 拖动 = 平移；空格 = 扫描；B = 走到最优解
          </span>
        </div>
      </div>

      <div class="transport">
        <button class="transport__btn" type="button" :title="playing ? '暂停' : '扫描'" @click="togglePlay()">
          <Icon :name="playing ? 'pause' : 'play'" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="上一个候选点" @click="nextCandidate(-1)">
          <Icon name="arrowLeft" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="下一个候选点" @click="nextCandidate(1)">
          <Icon name="arrowRight" :size="15" />
        </button>
        <button class="transport__btn" type="button" title="重置游标" @click="api.resetCursor()">
          <Icon name="restart" :size="14" />
        </button>

        <input
          class="transport__range"
          type="range"
          :min="view.xmin"
          :max="view.xmax"
          :step="(view.xmax - view.xmin) / 2000"
          :value="cursorX"
          :aria-label="`${problem.variable} 游标`"
          @input="setCursor(Number($event.target.value))"
        />

        <span class="transport__value mono">{{ cursorLabel }}</span>

        <button class="transport__btn transport__btn--wide" type="button" title="走到最优解" @click="animateToBest()">
          <Icon name="target" :size="13" />
          最优解
        </button>

        <div class="transport__speeds">
          <button
            v-for="s in [0.5, 1, 2]"
            :key="s"
            type="button"
            class="transport__speed"
            :class="{ 'is-on': speed === s }"
            :title="`${s}× 扫描速度`"
            @click="speed = s"
          >
            {{ s }}×
          </button>
        </div>
      </div>
    </section>

    <TheoryPanel v-model:active="activeTab" :tabs="tabs">
      <QuestionList v-if="activeTab === 'questions'" :questions="theory.questions" />
      <div v-else class="theory-scroll">
        <div class="theory-scroll__tabs">
          <button
            v-for="s in sections"
            :key="s.id"
            type="button"
            class="theory-scroll__tab"
            :class="{ 'is-active': selectedSection === s.id }"
            @click="selectedSection = s.id"
          >
            {{ s.title }}
          </button>
        </div>
        <TheoryBlocks :blocks="sectionBlocks" />
        <details class="theory-scroll__general">
          <summary>通用原理：目标函数、约束、极值定理与判别法</summary>
          <TheoryBlocks :blocks="theory.sections.flatMap((s) => s.blocks)" />
        </details>
      </div>
    </TheoryPanel>
  </main>

  <OptimizationInspector :api="api" :class="{ 'is-open': state.focusPanel }" />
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

.toggles__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}

.stage__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}

.stage__canvas--with-sketch {
  grid-template-rows: minmax(150px, 0.42fr) minmax(0, 1fr);
}

.pane {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.pane--sketch {
  border-bottom: 1px dashed var(--line);
  padding: 4px;
}

.pane--main {
  min-height: 0;
}

.rectview {
  display: block;
  width: 100%;
  height: 100%;
}

.rectview__rect {
  fill: rgba(47, 95, 224, 0.1);
  stroke: var(--accent-ink);
  stroke-width: 1.4;
}

.rectview__text {
  font-family: var(--font-mono);
  font-size: 12px;
  fill: var(--ink-600);
}

.rectview__hint {
  font-size: 9.5px;
  fill: var(--ink-400);
}

.transport__btn--wide {
  width: auto;
  padding: 0 9px;
  gap: 4px;
  font-size: 10.5px;
  display: inline-flex;
  align-items: center;
}
</style>
