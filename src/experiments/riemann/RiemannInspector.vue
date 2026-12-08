<script setup>
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'
import { MAX_PARTITIONS, METHODS, MIN_PARTITIONS, methodInfo } from '@/core/integration'

import ErrorChart from './ErrorChart.vue'
import { expressionHints, presets } from './presets'

const props = defineProps({
  api: { type: Object, required: true }
})

const {
  expr,
  params,
  lower,
  upper,
  method,
  n,
  view,
  show,
  grid,
  compileState,
  analysis,
  approx,
  errorSeries,
  errorBusy,
  currentPreset,
  activePresetId,
  exact,
  approxError,
  methodValues,
  perf,
  animation,
  setExpr,
  setMethod,
  setLower,
  setUpper,
  swapLimits,
  setN,
  toggleShow,
  toggleGrid,
  zoom,
  resetView,
  resetAll,
  applyPreset,
  reset
} = props.api

const logY = ref(true)
const draft = ref('')
const draftDirty = ref(false)

function onExprInput(event) {
  draft.value = event.target.value
  draftDirty.value = true
}

function commitExpr() {
  if (!draftDirty.value) return
  draftDirty.value = false
  setExpr(draft.value)
}

function onExprKeydown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitExpr()
  }
}

function fmt(v, digits = 4) {
  return formatNumber(v, digits)
}

/** 端点读数：1e-6 以下的噪声直接显示 0 */
function fmtX(v, digits = 3) {
  if (Number.isFinite(v) && Math.abs(v) < 1e-6) return '0'
  return fmt(v, digits)
}

/**
 * 输入框里的显示值：预设里 β = π 会存成 6.283185307179586，
 * 直接塞进输入框会溢出一大串数字。这里只显示 6 位小数，
 * 但**不会**回写——用户不动它，内部仍然用完整的 π。
 */
function fmtInput(v) {
  if (!Number.isFinite(v)) return ''
  return Number(v.toFixed(6))
}

const usedParams = computed(() => new Set(compileState.usedParams ?? []))

const current = computed(() => analysis.value)

const statusBadge = computed(() => {
  const s = current.value?.status
  if (compileState.status === 'error') return { tone: 'error', text: '表达式有误' }
  if (!s || s === 'pending') return { tone: 'dim', text: '待计算' }
  if (s === 'ok') return { tone: 'ok', text: '可积' }
  if (s === 'equal') return { tone: 'ok', text: '区间退化' }
  if (s === 'improper') return { tone: 'warn', text: '反常积分' }
  if (s === 'improper-divergent') return { tone: 'error', text: '积分不存在' }
  if (s === 'partial') return { tone: 'error', text: '结果不完整' }
  if (s === 'uncertain') return { tone: 'warn', text: '不可靠' }
  return { tone: 'error', text: '无法计算' }
})

const methodMeta = computed(() => methodInfo(method.value))

const deltaX = computed(() => approx.value?.h ?? null)

/** 有向定积分：只有真的算出数值时才显示 */
const signedValue = computed(() => (Number.isFinite(current.value?.value) ? current.value.value : null))

const isBroken = computed(
  () =>
    statusBadge.value.tone === 'error' ||
    current.value?.status === 'improper-divergent' ||
    current.value?.status === 'partial'
)

const uncertainNote = computed(() => {
  const a = current.value
  if (!a) return ''
  // partial / improper-divergent 有自己的详情块（含标题），这里只补 uncertain 的一行摘要
  if (a.status === 'uncertain') return a.message || '数值结果不可靠'
  return ''
})

const notes = computed(() => (current.value?.notes ?? []).filter((x) => x.level !== 'info' || true))

/** 方法对比：当前 n 下四种方法的近似值与误差 */
const methodCompare = computed(() => {
  const mv = methodValues.value
  return METHODS.map((m) => ({
    id: m.id,
    label: m.label,
    active: m.id === method.value,
    value: mv?.values?.[m.id]?.value ?? null,
    error: mv?.values?.[m.id]?.error ?? null,
    formula: m.formulaTex
  }))
})

/** 误差随 n 的趋势描述（绝不声称单调） */
const trendText = computed(() => {
  const s = errorSeries.value
  if (!s) return ''
  const values = s.methods[method.value] ?? []
  const valid = values.filter((v) => v !== null)
  if (valid.length < 4) return ''
  const first = valid[0]
  const last = valid[valid.length - 1]
  if (!(first > 0)) return ''
  const ratio = last / first
  if (ratio < 1) {
    const factor = Math.pow(1 / ratio, 1 / 2)
    return `从 n = ${s.ns[0]} 到 n = ${s.ns[s.ns.length - 1]}，误差整体下降到约 1/${formatNumber(
      1 / ratio,
      1
    )}；中间会有起伏，不是每一步都变小。`
  }
  return '当前区间上误差没有明显下降趋势，说明参考值本身可能不可靠。'
})

const areaRows = computed(() => {
  const a = current.value
  if (!a || !Number.isFinite(a.totalArea)) return []
  return [
    { key: 'pos', label: '正区域面积', value: a.positive, tone: 'pos' },
    { key: 'neg', label: '负区域面积', value: a.negative, tone: 'neg' }
  ]
})

/** 由面积分解独立算出的有向积分，用来和参考值互相印证 */
const signedByArea = computed(() => {
  const a = current.value
  if (!a || !Number.isFinite(a.positive) || !Number.isFinite(a.negative)) return null
  const dir = a.swapped ? -1 : 1
  return dir * (a.positive - a.negative)
})

/** 参考值自身的误差估计（自适应 Simpson 给的） */
const refError = computed(() => {
  const a = current.value
  if (!Number.isFinite(a?.error)) return null
  return a.error
})

const refErrorText = computed(() => {
  const e = refError.value
  if (e === null) return '—'
  if (e === 0) return '0'
  return `±${e.toExponential(1)}`
})

/**
 * 当前和式的具体形式：把 n、Δx 代进去。
 * 只有真的算出了 Δx 才显示，避免符号和数字对不上。
 */
const sumFormula = computed(() => {
  const ap = approx.value
  if (!ap || !Number.isFinite(ap.h) || !Number.isFinite(ap.value)) return ''
  const dx = Number(ap.h.toPrecision(4))
  const total = Number(ap.value.toPrecision(6))
  const n0 = ap.n
  if (method.value === 'trapezoid') {
    return `S_{${n0}}=\\frac{${dx}}{2}\\left[f(\\alpha)+2\\sum_{i=1}^{${n0 - 1}}f(x_i)+f(\\beta)\\right]\\approx ${total}`
  }
  return `S_{${n0}}=\\sum_{i=1}^{${n0}}f(\\xi_i)\\cdot ${dx}\\approx ${total}`
})

const rangeInvalid = computed(() => !Number.isFinite(lower.value) || !Number.isFinite(upper.value))
</script>

<template>
  <aside class="inspector insp">
    <!-- ---------------- 预设案例 ---------------- -->
    <div class="insp__block">
      <header class="insp__head">
        <h2 class="insp__title">预设案例</h2>
        <span class="insp__meta">{{ presets.length }} 个</span>
      </header>
      <div class="presets">
        <button
          v-for="p in presets"
          :key="p.id"
          type="button"
          class="preset"
          :class="{ 'is-active': p.id === activePresetId }"
          @click="applyPreset(p)"
        >
          <span class="preset__name">{{ p.name }}</span>
          <span class="preset__tag">{{ p.tag }}</span>
        </button>
      </div>
      <div v-if="currentPreset" class="goal">
        <p class="goal__label">教学目标</p>
        <p class="goal__text">{{ currentPreset.goal }}</p>
        <p class="goal__label">课堂追问</p>
        <ul class="goal__list">
          <li v-for="(q, i) in currentPreset.questions" :key="i">{{ q }}</li>
        </ul>
      </div>
    </div>

    <!-- ---------------- 被积函数 ---------------- -->
    <CollapseSection title="被积函数">
      <template #extra>
        <span class="chip" :class="`chip--${statusBadge.tone}`">{{ statusBadge.text }}</span>
      </template>

      <label class="field">
        <span class="field__label">f(x) =</span>
        <input
          class="field__input mono"
          type="text"
          spellcheck="false"
          autocomplete="off"
          :value="draftDirty ? draft : expr"
          @input="onExprInput"
          @keydown="onExprKeydown"
          @blur="commitExpr"
        />
      </label>

      <p v-if="compileState.status === 'error'" class="field__error">
        <Icon name="alert" :size="12" />
        {{ compileState.message }}
        <span v-if="compileState.hint" class="field__hint">（{{ compileState.hint }}）</span>
      </p>

      <figure v-if="compileState.tex && compileState.status === 'ok'" class="formula">
        <MathTex :tex="`f(x) = ${compileState.tex}`" />
      </figure>

      <p class="param-tip">
        积分变量是 <code>x</code>；<code>a</code> <code>b</code> <code>c</code> 是常数参数，
        和积分上下限 <code>α</code> <code>β</code> 是两回事，别混用。
      </p>

      <div class="params">
        <ParamSlider
          v-model="params.a"
          label="a"
          :min="-4"
          :max="4"
          :step="0.01"
          :precision="2"
          :active="usedParams.has('a')"
          color="#2f5fe0"
          hint="振幅 / 系数"
        />
        <ParamSlider
          v-model="params.b"
          label="b"
          :min="-4"
          :max="4"
          :step="0.01"
          :precision="2"
          :active="usedParams.has('b')"
          color="#0b8a6a"
          hint="频率 / 系数"
        />
        <ParamSlider
          v-model="params.c"
          label="c"
          :min="-6.28"
          :max="6.28"
          :step="0.01"
          :precision="2"
          :active="usedParams.has('c')"
          color="#c2255c"
          hint="平移"
        />
      </div>

      <p v-for="(h, i) in expressionHints" :key="i" class="mini-tip">{{ h }}</p>
    </CollapseSection>

    <!-- ---------------- 积分设置 ---------------- -->
    <CollapseSection title="积分设置">
      <div class="limits">
        <label class="limits__item">
          <span class="limits__label">α 下限</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="fmtInput(lower)"
            @change="setLower(Number($event.target.value))"
          />
        </label>
        <button class="btn btn--icon btn--sm btn--ghost" type="button" title="交换上下限" @click="swapLimits()">
          <Icon name="flex" :size="14" />
        </button>
        <label class="limits__item">
          <span class="limits__label">β 上限</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="fmtInput(upper)"
            @change="setUpper(Number($event.target.value))"
          />
        </label>
      </div>
      <p class="mini-tip">
        也可以直接在图上拖动 α、β 两个圆点。交换后积分变号、几何面积不变。
      </p>

      <p class="group-label">近似方法</p>
      <div class="methods" role="group" aria-label="近似方法">
        <button
          v-for="m in METHODS"
          :key="m.id"
          type="button"
          class="methods__btn"
          :class="{ 'is-active': m.id === method }"
          @click="setMethod(m.id)"
        >
          {{ m.label }}
        </button>
      </div>

      <figure class="formula formula--sm">
        <MathTex :tex="methodMeta.formulaTex" />
        <figcaption>{{ methodMeta.desc }}</figcaption>
      </figure>

      <label class="field field--stack">
        <span class="field__label">
          分割数 n
          <em class="field__em">{{ n }}</em>
        </span>
        <input
          class="slider"
          type="range"
          :min="MIN_PARTITIONS"
          :max="MAX_PARTITIONS"
          step="1"
          :value="n"
          @input="setN(Number($event.target.value))"
        />
      </label>
      <div class="n-actions">
        <button class="btn btn--sm" type="button" @click="setN(n - 1)">
          <Icon name="arrowLeft" :size="12" /> −1
        </button>
        <button class="btn btn--sm" type="button" @click="setN(n + 1)">
          +1 <Icon name="arrowRight" :size="12" />
        </button>
        <button class="btn btn--sm" type="button" @click="reset()">
          <Icon name="restart" :size="12" /> 回到起始
        </button>
      </div>
    </CollapseSection>

    <!-- ---------------- 实时读数 ---------------- -->
    <CollapseSection title="实时计算">
      <template #extra>
        <span class="live-dot" />
      </template>

      <dl class="readout">
        <div class="readout__row">
          <dt>积分区间</dt>
          <dd class="mono">[{{ fmtX(lower) }}, {{ fmtX(upper) }}]</dd>
        </div>
        <div class="readout__row">
          <dt>分割数 n</dt>
          <dd class="mono">{{ n }}</dd>
        </div>
        <div class="readout__row">
          <dt>每段宽度 Δx</dt>
          <dd class="mono">{{ fmt(deltaX, 6) }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>{{ methodMeta.label }}和</dt>
          <dd class="mono">{{ fmt(approx?.value, 8) }}</dd>
        </div>
      </dl>

      <!-- 当前和式：把 n、Δx 代进去，让「和式」不只是抽象符号 -->
      <figure v-if="sumFormula" class="formula formula--sm formula--live">
        <MathTex :tex="sumFormula" />
      </figure>

      <hr class="hairline" />

      <dl class="readout">
        <div class="readout__row">
          <dt>数值参考值</dt>
          <dd class="mono">{{ fmt(signedValue, 8) }}</dd>
        </div>
        <div class="readout__row">
          <dt>
            算法内部误差估计
            <span class="readout__note">（非严格上界）</span>
          </dt>
          <dd class="mono">{{ refErrorText }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>当前方法绝对误差</dt>
          <dd class="mono">{{ approxError === null ? '—' : fmt(approxError, 6) }}</dd>
        </div>
        <div v-if="exact !== null" class="readout__row readout__row--exact">
          <dt>精确值</dt>
          <dd class="mono">{{ fmt(exact, 10) }}</dd>
        </div>
      </dl>

      <hr class="hairline" />

      <dl class="readout">
        <div v-for="row in areaRows" :key="row.key" class="readout__row">
          <dt>
            <i class="dot" :class="`dot--${row.tone}`" />
            {{ row.label }}
          </dt>
          <dd class="mono">{{ fmt(row.value, 8) }}</dd>
        </div>
        <div class="readout__row readout__row--total">
          <dt>几何总面积</dt>
          <dd class="mono">{{ fmt(current?.totalArea, 8) }}</dd>
        </div>
        <div class="readout__row readout__row--total">
          <dt>有向定积分（正 − 负）</dt>
          <dd class="mono">{{ fmt(signedByArea, 8) }}</dd>
        </div>
      </dl>

      <p class="formula-note">
        有向定积分 = 正区域面积 − 负区域面积；几何总面积 = 两者相加，与积分方向无关。
      </p>

      <p v-if="uncertainNote" class="disc__uncertain">
        <Icon name="alert" :size="11" />
        {{ uncertainNote }}
      </p>

      <div v-if="isBroken && current?.message" class="broken">
        <p class="broken__title">
          <Icon name="alert" :size="12" />
          {{ current.message }}
        </p>
        <ul class="broken__list">
          <li v-for="(note, i) in notes" :key="i">{{ note.text }}</li>
        </ul>
      </div>

      <div v-else-if="current?.status === 'uncertain'" class="broken broken--warn">
        <ul class="broken__list">
          <li v-for="(note, i) in notes" :key="i">{{ note.text }}</li>
        </ul>
      </div>

      <div v-else-if="current?.status === 'improper'" class="broken broken--warn">
        <p class="broken__title">
          <Icon name="info" :size="12" />
          {{ current.message }}
        </p>
        <ul class="broken__list">
          <li v-for="(note, i) in notes" :key="i">{{ note.text }}</li>
        </ul>
      </div>

      <p v-if="current?.zeros?.length" class="zeros">
        区间内变号零点：{{ current.zeros.slice(0, 6).map((z) => fmtX(z, 4)).join('、') }}
        <span v-if="current.zeros.length > 6"> 等 {{ current.zeros.length }} 个</span>
      </p>

      <p v-if="current?.patched?.length" class="zeros zeros--patch">
        可去间断点补值：
        <span v-for="(pt, i) in current.patched.slice(0, 4)" :key="i">
          x = {{ fmtX(pt.x, 4) }}（取极限 ≈ {{ fmt(pt.limit, 6) }}）<span v-if="i < Math.min(current.patched.length, 4) - 1">、</span>
        </span>
        <span v-if="current.patched.length > 4"> 等 {{ current.patched.length }} 个</span>
      </p>

      <p class="perf">
        {{ n }} 段 · 参考值用 {{ current?.evals ?? 0 }} 次求值 · 重绘 {{ perf.rebuildMs }} ms
      </p>
      <p class="scope-note">
        参考值由自适应 Simpson 法算出，只有标注「精确值」的才有解析解；其余一律是数值估计。
        奇点检测基于有限采样，无法保证发现任意奇点。
      </p>
    </CollapseSection>

    <!-- ---------------- 误差分析 ---------------- -->
    <CollapseSection title="误差分析" :open="false">
      <template #extra>
        <span v-if="errorBusy" class="insp__meta">计算中…</span>
      </template>

      <div class="chart-head">
        <span class="chart-head__label">误差随 n 的变化</span>
        <button
          class="chip chip--toggle"
          type="button"
          :class="{ 'is-on': logY }"
          @click="logY = !logY"
        >
          {{ logY ? '对数纵轴' : '线性纵轴' }}
        </button>
      </div>

      <ErrorChart
        :series="errorSeries"
        :current-n="n"
        :log-y="logY"
        :active-method="method"
      />

      <p v-if="trendText" class="trend">{{ trendText }}</p>

      <p class="group-label">同一 n 下的方法对比</p>
      <ul class="compare">
        <li
          v-for="row in methodCompare"
          :key="row.id"
          class="compare__item"
          :class="{ 'is-active': row.active }"
        >
          <span class="compare__name">{{ row.label }}</span>
          <span class="compare__value mono">{{ row.value === null ? '—' : fmt(row.value, 6) }}</span>
          <span class="compare__err mono">{{ row.error === null ? '—' : `±${fmt(row.error, 4)}` }}</span>
        </li>
      </ul>

      <p class="scope-note">
        误差是「近似值 − 数值参考值」的绝对值，参考值自身也有误差，因此误差小到 1e-12 量级时已经没有意义。
      </p>
    </CollapseSection>

    <!-- ---------------- 显示与视图 ---------------- -->
    <CollapseSection title="显示与视图" :open="false">
      <div class="view-row">
        <button class="btn btn--sm" type="button" @click="zoom(1.35)">
          <Icon name="zoomOut" :size="13" /> 缩小
        </button>
        <button class="btn btn--sm" type="button" @click="zoom(0.74)">
          <Icon name="zoomIn" :size="13" /> 放大
        </button>
        <button class="btn btn--sm" type="button" @click="resetView()">
          <Icon name="restart" :size="13" /> 重置视图
        </button>
      </div>

      <div class="view-row view-row--stack">
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': show.region }"
          type="button"
          @click="toggleShow('region')"
        >
          <Icon name="layers" :size="13" />
          {{ show.region ? '隐藏真值区域' : '显示真值区域' }}
        </button>
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': show.approx }"
          type="button"
          @click="toggleShow('approx')"
        >
          <Icon name="layers" :size="13" />
          {{ show.approx ? '隐藏近似图形' : '显示近似图形' }}
        </button>
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': show.samples }"
          type="button"
          @click="toggleShow('samples')"
        >
          <Icon name="target" :size="13" />
          {{ show.samples ? '隐藏采样点' : '显示采样点' }}
        </button>
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': show.curve }"
          type="button"
          @click="toggleShow('curve')"
        >
          <Icon name="function" :size="13" />
          {{ show.curve ? '隐藏函数曲线' : '显示函数曲线' }}
        </button>
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': grid }"
          type="button"
          @click="toggleGrid()"
        >
          <Icon name="grid" :size="13" />
          {{ grid ? '隐藏网格' : '显示网格' }}
        </button>
      </div>

      <p class="view-hint">
        当前视窗 <span class="mono">x ∈ [{{ fmt(view.xmin, 1) }}, {{ fmt(view.xmax, 1) }}]</span
        >，拖动可平移，滚轮可缩放。
      </p>

      <button class="btn btn--sm reset-all" type="button" @click="resetAll()">
        <Icon name="restart" :size="13" />
        恢复默认设置
      </button>
      <p class="view-hint view-hint--dim">
        被积函数、参数、区间、分割数与视图都会自动保存在本机浏览器，刷新后仍保留；点上方按钮可一键清空。
      </p>
    </CollapseSection>
  </aside>
</template>

<style scoped>
.insp__block {
  border-bottom: 1px solid var(--line-soft);
}

.insp__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 12px;
}

.insp__title {
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.02em;
  color: var(--ink-600);
}

.insp__meta {
  font-size: 10.5px;
  color: var(--ink-400);
}

/* ---- 预设 ---- */
.presets {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 0 12px 10px;
}

.preset {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 4px 8px;
  border-radius: var(--r-full);
  border: 1px solid var(--line);
  background: var(--paper);
  transition: border-color 0.14s var(--ease), background 0.14s var(--ease),
    color 0.14s var(--ease);
}

.preset:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft-2);
}

.preset.is-active {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.preset__name {
  font-size: 11.5px;
  font-weight: 550;
  color: var(--ink-700);
}

.preset:hover .preset__name,
.preset.is-active .preset__name {
  color: var(--accent-ink);
}

.preset__tag {
  font-size: 9px;
  color: var(--ink-300);
}

/* ---- 教学目标 ---- */
.goal {
  margin: 0 12px 12px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--accent-soft-2);
  border: 1px solid #e3e9fb;
}

.goal__label {
  margin: 0 0 2px;
  font-size: 9.5px;
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--accent-ink);
  opacity: 0.75;
}

.goal__text {
  margin: 0 0 8px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ink-600);
}

.goal__list {
  margin: 0;
  padding-left: 14px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--ink-500);
}

.goal__list li::marker {
  color: var(--accent-line);
}

/* ---- 字段 ---- */
.field {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
}

.field--stack {
  flex-direction: column;
  align-items: stretch;
  gap: 5px;
}

.field__label {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 12.5px;
  color: var(--ink-500);
  white-space: nowrap;
}

.field__em {
  margin-left: 5px;
  font-family: var(--font-mono);
  font-style: normal;
  font-size: 11px;
  color: var(--accent-ink);
}

.field__input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 12px;
  color: var(--ink-800);
}

.field__input:focus {
  outline: none;
  border-color: var(--accent-line);
  box-shadow: 0 0 0 2px var(--accent-soft-2);
}

.field__error {
  display: flex;
  gap: 5px;
  margin: 0 0 8px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--danger-soft);
  border: 1px solid #f3c6c6;
  color: #a02626;
  font-size: 11px;
  line-height: 1.55;
}

.field__hint {
  opacity: 0.8;
}

.formula {
  margin: 0 0 9px;
  padding: 7px 10px;
  border-left: 2px solid var(--accent-line);
  background: linear-gradient(90deg, var(--accent-soft-2), transparent 90%);
  border-radius: 0 var(--r-sm) var(--r-sm) 0;
  overflow-x: auto;
}

.formula--sm {
  padding: 6px 10px;
}

.formula--live {
  margin: 8px 0 0;
  border-left-color: var(--accent);
  background: var(--paper-2);
  white-space: nowrap;
  overflow-x: auto;
}

.formula--live :deep(.katex) {
  font-size: 0.94em;
}

.formula figcaption {
  margin-top: 3px;
  font-size: 10.5px;
  color: var(--ink-400);
}

.param-tip {
  margin: 0 0 8px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.param-tip code,
.mini-tip code {
  padding: 0 3px;
  border-radius: 3px;
  background: var(--paper-3);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--ink-600);
}

.mini-tip {
  margin: 6px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.params {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
}

/* ---- 积分设置 ---- */
.limits {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  margin-bottom: 8px;
}

.limits__item {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.limits__label {
  font-size: 10px;
  color: var(--ink-400);
}

.limits__input {
  height: 26px;
  padding: 0 7px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 12px;
  color: var(--ink-800);
  width: 100%;
}

.limits__input:focus {
  outline: none;
  border-color: var(--accent-line);
}

.group-label {
  margin: 10px 0 6px;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.06em;
  color: var(--ink-400);
}

.methods {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 3px;
  padding: 3px;
  border-radius: var(--r-sm);
  background: #eef1f7;
}

.methods__btn {
  height: 24px;
  border-radius: 5px;
  font-size: 11px;
  color: var(--ink-500);
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}

.methods__btn:hover {
  color: var(--ink-800);
}

.methods__btn.is-active {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 650;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.12);
}

.slider {
  width: 100%;
  height: 18px;
  accent-color: var(--accent);
}

.n-actions {
  display: flex;
  gap: 4px;
  margin-top: 6px;
}

.n-actions .btn {
  flex: 1;
  justify-content: center;
}

/* ---- 读数 ---- */
.readout {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.readout__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
  color: var(--ink-500);
}

.readout__row dt {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
}

.readout__row dd {
  margin: 0;
  text-align: right;
  color: var(--ink-800);
  word-break: break-all;
}

.readout__note {
  color: var(--ink-400);
  font-size: 0.86em;
  font-weight: 400;
}

.readout__row--accent dd {
  font-weight: 650;
  color: var(--accent-ink);
}

.readout__row--exact dd {
  color: var(--ok, #0b8a6a);
  font-weight: 600;
}

.readout__row--total {
  margin-top: 4px;
  padding-top: 5px;
  border-top: 1px dashed var(--line-soft);
}

.readout__row--total dd {
  font-weight: 650;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}

.dot--pos {
  background: #2f9e6f;
}

.dot--neg {
  background: #d64545;
}

.hairline {
  margin: 9px 0;
  border: none;
  border-top: 1px dashed var(--line-soft);
}

.formula-note {
  margin: 8px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.zeros {
  margin: 8px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

/* 补值点：不是错误，但需要让学生知道「这一点原本没定义」 */
.zeros--patch {
  color: var(--ink-500);
  border-left: 2px solid var(--warn);
  padding-left: 8px;
}

/* ---- 异常提示 ---- */
.broken {
  margin-top: 9px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--danger-soft);
  border: 1px solid #f3c6c6;
}

.broken--warn {
  background: var(--warn-soft);
  border-color: var(--warn-line);
}

.broken__title {
  display: flex;
  gap: 6px;
  margin: 0;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.55;
  color: #a02626;
}

.broken--warn .broken__title {
  color: #7a4a10;
}

.broken__list {
  margin: 6px 0 0;
  padding-left: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-500);
}

.disc__uncertain {
  display: flex;
  gap: 6px;
  margin: 9px 0 0;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
  font-size: 10.5px;
  line-height: 1.6;
  color: #7a4a10;
}

.disc__uncertain :deep(svg) {
  margin-top: 2px;
  flex: none;
}

.perf {
  margin: 10px 0 0;
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--ink-300);
}

.scope-note {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-300);
}

.live-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--ok, #0b8a6a);
  box-shadow: 0 0 0 2px rgba(11, 138, 106, 0.16);
}

/* ---- 误差分析 ---- */
.chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 7px;
}

.chart-head__label {
  font-size: 11px;
  color: var(--ink-500);
}

.chip--toggle {
  padding: 2px 7px;
  border-radius: var(--r-full);
  border: 1px solid var(--line);
  background: var(--paper);
  font-size: 10px;
  color: var(--ink-400);
}

.chip--toggle.is-on {
  border-color: var(--accent-line);
  background: var(--accent-soft-2);
  color: var(--accent-ink);
}

.trend {
  margin: 8px 0 0;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--paper-2);
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-500);
}

.compare {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.compare__item {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 8px;
  align-items: baseline;
  padding: 3px 6px;
  border-radius: var(--r-xs);
  font-size: 11px;
  color: var(--ink-400);
}

.compare__item.is-active {
  background: var(--accent-soft-2);
  color: var(--ink-800);
  font-weight: 600;
}

.compare__err {
  font-size: 10px;
  opacity: 0.75;
}

/* ---- 视图 ---- */
.view-row {
  display: flex;
  gap: 4px;
  margin-bottom: 6px;
}

.view-row .btn {
  flex: 1;
  justify-content: center;
}

.view-row--stack {
  flex-wrap: wrap;
}

.view-row--stack .btn {
  flex: 1 1 calc(50% - 4px);
}

.view-hint {
  margin: 6px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.view-hint--dim {
  color: var(--ink-300);
}

.reset-all {
  width: 100%;
  justify-content: center;
  margin-top: 10px;
}

.chip--ok {
  background: var(--ok-soft);
  color: #0b6b52;
}

.chip--warn {
  background: var(--warn-soft);
  color: #7a4a10;
}

.chip--error {
  background: var(--danger-soft);
  color: #a02626;
}

.chip--dim {
  background: var(--paper-3);
  color: var(--ink-400);
}
</style>
