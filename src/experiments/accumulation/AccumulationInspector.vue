<script setup>
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

import QuotientChart from './QuotientChart.vue'
import { presets } from './presets'

const props = defineProps({
  api: { type: Object, required: true }
})

const {
  expr,
  params,
  lower,
  x,
  h,
  show,
  compileState,
  point,
  sweep,
  computing,
  status,
  exact,
  trendText,
  activePresetId,
  setExpr,
  setLower,
  setX,
  setH,
  toggleShow,
  applyPreset,
  resetAll
} = props.api

// ---------------- 表达式输入（draft-commit：失焦 / 回车才提交）----------------

const draft = ref(expr.value)
const draftDirty = ref(false)

function onExprInput(e) {
  draft.value = e.target.value
  draftDirty.value = true
}

function commitExpr() {
  if (!draftDirty.value) return
  draftDirty.value = false
  setExpr(draft.value.trim())
}

function onExprKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commitExpr()
    e.target.blur()
  }
}

// ---------------- 数值格式化 ----------------

function fmt(v, digits = 6) {
  return formatNumber(v, digits)
}

function fmtSci(v, digits = 2) {
  if (!Number.isFinite(v)) return '—'
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e-3 && a < 1e5) return formatNumber(v, 6)
  return v.toExponential(digits)
}

// ---------------- 状态徽标 ----------------

const statusBadge = computed(() => {
  if (compileState.status === 'error') return { tone: 'error', text: '表达式有误' }
  const s = status.value
  if (s === 'pending') return { tone: 'dim', text: '待计算' }
  if (s === 'invalid') return { tone: 'error', text: '无法计算' }
  if (s === 'broken') return { tone: 'warn', text: '部分区间无值' }
  return { tone: 'ok', text: '正常' }
})

// ---------------- 读数 ----------------

const FText = computed(() => {
  const p = point.value
  if (!p) return '—'
  if (p.FStatus !== 'ok') return '—'
  return fmt(p.F, 8)
})

const fText = computed(() => {
  const p = point.value
  if (!p || !Number.isFinite(p.f)) return '—'
  return fmt(p.f, 8)
})

const slopeText = computed(() => {
  const p = point.value
  if (!p || p.slopeStatus !== 'ok' || !Number.isFinite(p.slope)) return '—'
  return fmt(p.slope, 8)
})

const defectText = computed(() => {
  const p = point.value
  if (!p || !Number.isFinite(p.defect)) return '—'
  return fmtSci(p.defect)
})

const quotientText = computed(() => {
  const p = point.value
  if (!p || !p.quotientOk || !Number.isFinite(p.quotient)) return '—'
  return fmt(p.quotient, 8)
})

const quotientErrText = computed(() => {
  const p = point.value
  if (!p || !p.quotientOk || !Number.isFinite(p.quotientError)) return '—'
  return fmtSci(p.quotientError)
})

const hasBreak = computed(() => status.value === 'broken')

/** 间断点处：左右导数不一致 ⇒ F′ 不存在 */
const sideInfo = computed(() => {
  const p = point.value
  if (!p?.side?.ok) return null
  const gap = Math.abs(p.side.right - p.side.left)
  if (!(gap > 1e-3)) return null
  return { left: p.side.left, right: p.side.right, gap }
})

// ---------------- h 滑块（对数刻度）----------------

const hLog = computed({
  get: () => Math.log10(h.value),
  set: (v) => setH(Math.pow(10, Number(v)))
})

const hLabel = computed(() => h.value.toExponential(1))

// ---------------- 上下限 ----------------

function onLowerChange(e) {
  setLower(Number(e.target.value))
}

function onXInput(e) {
  setX(Number(e.target.value))
}

const xMin = computed(() => props.api.view.xmin)
const xMax = computed(() => props.api.view.xmax)

// ---------------- 显示开关 ----------------

const showToggles = computed(() => [
  { key: 'f', label: 'f 曲线' },
  { key: 'region', label: '积分区域' },
  { key: 'F', label: 'F 曲线' },
  { key: 'tangent', label: '切线' },
  { key: 'secant', label: '割线' },
  { key: 'point', label: '当前点' }
])
</script>

<template>
  <aside class="inspector insp">
    <!-- ---------------- 被积函数 ---------------- -->
    <CollapseSection title="被积函数">
      <template #extra>
        <span class="chip" :class="`chip--${statusBadge.tone}`">{{ statusBadge.text }}</span>
      </template>

      <label class="field">
        <span class="field__label">f(t) =</span>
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
        <MathTex :tex="`f(t) = ${compileState.tex}`" />
      </figure>

      <p class="param-tip">
        积分变量是 <code>t</code>，界面上写作 f(t)；表达式里仍用 <code>x</code> 作为自变量。
        <code>a</code> <code>b</code> <code>c</code> 是常数参数。
      </p>

      <div class="params">
        <ParamSlider
          v-model="params.a"
          label="a"
          :min="-4"
          :max="4"
          :step="0.01"
          :precision="2"
          :active="compileState.usedParams.includes('a')"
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
          :active="compileState.usedParams.includes('b')"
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
          :active="compileState.usedParams.includes('c')"
          color="#c2255c"
          hint="平移"
        />
      </div>
    </CollapseSection>

    <!-- ---------------- 积分设置 ---------------- -->
    <CollapseSection title="积分设置">
      <div class="limits">
        <label class="limits__item">
          <span class="limits__label">a 下限（固定）</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="formatNumber(lower, 2)"
            @change="onLowerChange"
          />
        </label>
        <label class="limits__item">
          <span class="limits__label">x 上限（可拖）</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="formatNumber(x, 3)"
            @change="onXInput"
          />
        </label>
      </div>

      <div class="slider">
        <div class="slider__head">
          <span class="slider__label">拖动上限 x</span>
          <span class="slider__value mono">{{ formatNumber(x, 3) }}</span>
        </div>
        <input
          class="slider__range"
          type="range"
          :min="xMin"
          :max="xMax"
          :step="(xMax - xMin) / 1000"
          :value="x"
          @input="onXInput"
        />
      </div>

      <div class="slider">
        <div class="slider__head">
          <span class="slider__label">差商步长 h</span>
          <span class="slider__value mono">{{ hLabel }}</span>
        </div>
        <input class="slider__range" type="range" min="-10" max="0" step="0.1" v-model="hLog" />
        <p class="slider__hint">
          h 越小差商越接近 f(x)；但小到 1e-10 以下时，浮点相消会让误差反而变大。
        </p>
      </div>

      <p class="group-label">显示</p>
      <div class="toggles">
        <button
          v-for="t in showToggles"
          :key="t.key"
          type="button"
          class="toggles__btn"
          :class="{ 'is-on': show[t.key] }"
          :aria-pressed="show[t.key]"
          @click="toggleShow(t.key)"
        >
          {{ t.label }}
        </button>
      </div>
    </CollapseSection>

    <!-- ---------------- 实时读数 ---------------- -->
    <CollapseSection title="实时读数">
      <template #extra>
        <span class="live-dot" />
      </template>

      <dl class="readout">
        <div class="readout__row">
          <dt>当前点 x</dt>
          <dd class="mono">{{ formatNumber(x, 4) }}</dd>
        </div>
        <div class="readout__row">
          <dt>积分下限 a</dt>
          <dd class="mono">{{ formatNumber(lower, 4) }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>f(x)</dt>
          <dd class="mono">{{ fText }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>F(x) = ∫ₐˣ f</dt>
          <dd class="mono">{{ FText }}</dd>
        </div>
        <div v-if="exact" class="readout__row readout__row--exact">
          <dt>解析值 F(x)</dt>
          <dd class="mono">{{ fmt(exact.value, 10) }}</dd>
        </div>
      </dl>

      <figure v-if="exact?.tex" class="formula formula--sm">
        <MathTex :tex="exact.tex" />
      </figure>

      <hr class="hairline" />

      <dl class="readout">
        <div class="readout__row readout__row--accent">
          <dt>
            F′(x)
            <span class="readout__note">（中心差分 h = 1e-5）</span>
          </dt>
          <dd class="mono">{{ slopeText }}</dd>
        </div>
        <div class="readout__row">
          <dt>
            |F′(x) − f(x)|
            <span class="readout__note">数值差分误差</span>
          </dt>
          <dd class="mono">{{ defectText }}</dd>
        </div>
        <div class="readout__row">
          <dt>
            [F(x+h) − F(x)] / h
            <span class="readout__note">h = {{ hLabel }}</span>
          </dt>
          <dd class="mono">{{ quotientText }}</dd>
        </div>
        <div class="readout__row">
          <dt>|差商 − f(x)|</dt>
          <dd class="mono">{{ quotientErrText }}</dd>
        </div>
      </dl>

      <p v-if="trendText" class="trend">
        <i class="dot" :class="`dot--${point?.trend === 'decreasing' ? 'neg' : point?.trend === 'increasing' ? 'pos' : 'flat'}`" />
        {{ trendText }}
      </p>

      <div v-if="sideInfo" class="broken broken--warn">
        <p class="broken__title">
          <Icon name="alert" :size="12" />
          f 在该点不连续，基本定理的条件不满足
        </p>
        <ul class="broken__list">
          <li>左导数 ≈ {{ fmt(sideInfo.left, 6) }}，右导数 ≈ {{ fmt(sideInfo.right, 6) }}</li>
          <li>两侧差 {{ fmt(sideInfo.gap, 6) }}，所以 F′(x) 不存在（中心差分只是把两者平均了）</li>
          <li>f 连续是「F′ = f」的充分条件之一；f 只有跳跃间断点时，F 仍然连续但不再可导</li>
        </ul>
      </div>

      <p v-if="hasBreak" class="disc__uncertain">
        <Icon name="alert" :size="11" />
        被积函数在部分区间上无法计算，F 的曲线在那里断开，读数显示「—」
      </p>

      <p class="perf">
        F 曲线 {{ props.api.table.value?.evals ?? 0 }} 次求值
        <span v-if="computing"> · 计算中…</span>
        <span v-else-if="props.api.perf.cached"> · 命中缓存</span>
        · 重绘 {{ props.api.perf.rebuildMs }} ms
      </p>
    </CollapseSection>

    <!-- ---------------- 数值检验 ---------------- -->
    <CollapseSection title="数值检验：差商 → f(x)">
      <QuotientChart
        :rows="sweep"
        :current-h="h"
        :fx="point?.f ?? null"
        :discontinuous="!!point?.jump?.discontinuous"
      />
      <p class="scope-note">
        每个点都是「两个独立积分出来的 F 值相减再除以 h」，没有引用 f(x)。
        与 f(x) 的接近程度是算出来的，不是假设出来的。
      </p>
    </CollapseSection>

    <!-- ---------------- 预设 ---------------- -->
    <CollapseSection title="预设案例" :open="true">
      <div class="presets">
        <button
          v-for="p in presets"
          :key="p.id"
          type="button"
          class="preset"
          :class="{ 'is-active': activePresetId === p.id }"
          @click="applyPreset(p.id)"
        >
          <span class="preset__name">{{ p.name }}</span>
          <span class="preset__tag">{{ p.tag }}</span>
        </button>
      </div>
      <p v-if="props.api.currentPreset.value" class="preset__goal">
        {{ props.api.currentPreset.value.goal }}
      </p>
      <button class="btn btn--sm btn--ghost reset-btn" type="button" @click="resetAll()">
        <Icon name="restart" :size="12" /> 恢复默认设置
      </button>
    </CollapseSection>
  </aside>
</template>

<style scoped>
.insp {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.field {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.field__label {
  flex: none;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--ink-500);
}

.field__input {
  flex: 1;
  min-width: 0;
  height: 27px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 12px;
  color: var(--ink-800);
}

.field__input:focus {
  border-color: var(--accent-line);
  outline: none;
}

.field__error {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin-top: 5px;
  font-size: 11px;
  line-height: 1.5;
  color: #a02626;
}

.field__hint {
  color: var(--ink-400);
}

.formula {
  margin: 8px 0 0;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--paper-2);
  border: 1px solid var(--line-soft);
  overflow-x: auto;
}

.formula--sm {
  font-size: 11.5px;
}

.param-tip {
  margin: 7px 0 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.param-tip code {
  padding: 0 3px;
  border-radius: 3px;
  background: var(--paper-3);
  font-family: var(--font-mono);
}

.params {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 8px;
}

.limits {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.limits__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.limits__label {
  font-size: 10.5px;
  color: var(--ink-400);
}

.limits__input {
  height: 26px;
  padding: 0 7px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 11.5px;
  color: var(--ink-800);
}

.limits__input:focus {
  border-color: var(--accent-line);
  outline: none;
}

.slider {
  margin-top: 11px;
}

.slider__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 3px;
}

.slider__label {
  font-size: 10.5px;
  color: var(--ink-500);
}

.slider__value {
  font-size: 10.5px;
  color: var(--accent-ink);
  font-weight: 600;
}

.slider__range {
  width: 100%;
  accent-color: var(--accent);
}

.slider__hint {
  margin: 3px 0 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--ink-400);
}

.group-label {
  margin: 12px 0 5px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-400);
}

.toggles {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}

.toggles__btn {
  height: 21px;
  padding: 0 8px;
  border-radius: var(--r-full);
  border: 1px solid var(--line);
  font-size: 10.5px;
  color: var(--ink-400);
  background: var(--paper);
  transition: all 0.14s var(--ease);
}

.toggles__btn.is-on {
  background: var(--accent-soft-2);
  border-color: var(--accent-line);
  color: var(--accent-ink);
  font-weight: 600;
}

.readout {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.readout__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 3px 0;
}

.readout__row dt {
  font-size: 10.5px;
  color: var(--ink-500);
  line-height: 1.45;
}

.readout__row dd {
  font-size: 11.5px;
  color: var(--ink-800);
  white-space: nowrap;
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
  color: #0b8a6a;
  font-weight: 650;
}

.hairline {
  margin: 8px 0;
  border: none;
  border-top: 1px solid var(--line-soft);
}

.trend {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 11px;
  color: var(--ink-600);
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

.dot--flat {
  background: #b0bac7;
}

.broken {
  margin-top: 9px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
}

.broken--warn {
  background: #fdf3e3;
  border: 1px solid #f0dcbc;
}

.broken__title {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #8a4b06;
}

.broken__list {
  margin: 6px 0 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.broken__list li {
  font-size: 10.5px;
  line-height: 1.6;
  color: #7a5312;
}

.disc__uncertain {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin-top: 8px;
  font-size: 10.5px;
  line-height: 1.6;
  color: #8a4b06;
}

.perf {
  margin-top: 10px;
  font-size: 10px;
  color: var(--ink-400);
}

.scope-note {
  margin-top: 8px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-400);
}

.presets {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.preset {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 10.5px;
  color: var(--ink-600);
  text-align: left;
  transition: all 0.14s var(--ease);
}

.preset:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft-2);
}

.preset.is-active {
  border-color: var(--accent);
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
}

.preset__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preset__tag {
  flex: none;
  font-size: 9px;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--paper-3);
  color: var(--ink-400);
}

.preset__goal {
  margin: 8px 0 0;
  font-size: 10.5px;
  line-height: 1.65;
  color: var(--ink-500);
}

.reset-btn {
  margin-top: 8px;
  width: 100%;
  justify-content: center;
}
</style>
