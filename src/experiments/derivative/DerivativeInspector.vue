<script setup>
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

import SweepChart from './SweepChart.vue'
import { presets } from './presets'
import { H_MIN } from './useDerivative'

const props = defineProps({
  api: { type: Object, required: true }
})

const {
  expr,
  params,
  x0,
  h,
  direction,
  patchOn,
  patchPoint,
  show,
  compileState,
  point,
  quotient,
  linear,
  sweep,
  symbolic,
  exact,
  statusText,
  reasonText,
  activePresetId,
  currentPreset,
  atPresetPoint,
  canPatch,
  setExpr,
  setX0,
  setH,
  setDirection,
  togglePatch,
  toggleShow,
  zoomLocal,
  applyPreset,
  resetAll
} = props.api

// ---------------- 表达式输入 ----------------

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

// ---------------- 格式化 ----------------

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

function sideText(kind, value) {
  if (kind === 'infinite') return '无界'
  if (kind === 'oscillatory') return '振荡'
  if (kind === 'undefined') return '—'
  return Number.isFinite(value) ? fmt(value, 6) : '—'
}

// ---------------- 状态 ----------------

const badge = computed(() => {
  if (compileState.status === 'error') return { tone: 'danger', text: '表达式有误' }
  const p = point.value
  if (!p) return { tone: 'plain', text: '待计算' }
  if (p.status === 'differentiable') return { tone: 'ok', text: '可导' }
  if (p.status === 'differentiable-one-sided') return { tone: 'warn', text: '单侧可导' }
  if (p.status === 'not-differentiable') return { tone: 'danger', text: '不可导' }
  if (p.status === 'undefined') return { tone: 'danger', text: '无定义' }
  return { tone: 'warn', text: '无法判定' }
})

const fxText = computed(() => {
  const q = quotient.value
  if (q && Number.isFinite(q.y0)) return fmt(q.y0, 8)
  return '—'
})

const secantText = computed(() => {
  const q = quotient.value
  if (!q?.ok || !Number.isFinite(q.slope)) return '—'
  return fmt(q.slope, 8)
})

const tangentText = computed(() => {
  const p = point.value
  if (!p || !Number.isFinite(p.derivative)) return '—'
  return fmt(p.derivative, 8)
})

const gapText = computed(() => {
  const q = quotient.value
  const p = point.value
  if (!q?.ok || !Number.isFinite(q.slope) || !Number.isFinite(p?.derivative)) return '—'
  return fmtSci(Math.abs(q.slope - p.derivative))
})

const symbolicValue = computed(() => {
  const s = symbolic.value
  if (!s?.ok) return null
  const v = s.evaluate(x0.value)
  return Number.isFinite(v) ? v : null
})

const symbolicGap = computed(() => {
  const sv = symbolicValue.value
  const p = point.value
  if (!Number.isFinite(sv) || !Number.isFinite(p?.derivative)) return null
  return Math.abs(sv - p.derivative)
})

const exactText = computed(() => (exact.value ? fmt(exact.value.value, 8) : '—'))

const dyText = computed(() => {
  const l = linear.value
  return l && Number.isFinite(l.dy) ? fmt(l.dy, 8) : '—'
})

const dyLinearText = computed(() => {
  const l = linear.value
  return l && Number.isFinite(l.dyLinear) ? fmt(l.dyLinear, 8) : '—'
})

const linearErrorText = computed(() => {
  const l = linear.value
  return l && Number.isFinite(l.error) ? fmtSci(l.error) : '—'
})

const relativeErrorText = computed(() => {
  const l = linear.value
  if (!l || !Number.isFinite(l.relativeError)) return '—'
  return `${(l.relativeError * 100).toPrecision(3)}%`
})

// ---------------- 滑块 ----------------

const xMin = computed(() => props.api.view.xmin)
const xMax = computed(() => props.api.view.xmax)

const hLog = computed({
  get: () => Math.log10(h.value),
  set: (v) => setH(Math.pow(10, Number(v)))
})

const hLabel = computed(() => (h.value >= 1e-3 ? h.value.toPrecision(4) : h.value.toExponential(2)))

const hMaxLog = computed(() => Math.log10(Math.max(1e-3, props.api.animation.startH)))

function onXInput(e) {
  setX0(Number(e.target.value))
}

function onHInput(e) {
  setH(Number(e.target.value))
}

// ---------------- 开关 ----------------

const showToggles = computed(() => [
  { key: 'f', label: 'f 曲线' },
  { key: 'secant', label: '割线' },
  { key: 'tangent', label: '切线' },
  { key: 'delta', label: 'Δx / Δy' },
  { key: 'df', label: '导函数' },
  { key: 'symbolic', label: '符号导数' }
])

const hasPatchHint = computed(
  () => canPatch.value && !patchOn.value && point.value?.status === 'undefined'
)
</script>

<template>
  <aside class="inspector insp">
    <!-- ---------------- 函数 ---------------- -->
    <CollapseSection title="函数 f(x)">
      <template #extra>
        <span class="chip" :class="`chip--${badge.tone}`">{{ badge.text }}</span>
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
        自变量 <code>x</code>；<code>a</code> <code>b</code> <code>c</code> 是常数参数。
        表达式不支持分段函数时，可用下方预设（预设使用独立的函数定义）。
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
          hint="系数"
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
          hint="频率"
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

      <!-- 补定义 -->
      <div v-if="canPatch" class="patch">
        <button
          type="button"
          class="patch__btn"
          :class="{ 'is-on': patchOn }"
          :aria-pressed="patchOn"
          @click="togglePatch()"
        >
          <Icon :name="patchOn ? 'check' : 'plus'" :size="12" />
          {{ patchOn ? '已补定义' : '补定义' }} f({{ patchPoint.x }}) = {{ patchPoint.y }}
        </button>
        <p class="patch__hint">
          原函数在 x = {{ patchPoint.x }} 处没有定义。补定义只改变这一点的值；
          不打开它，就不能声称函数在该点可导。
        </p>
      </div>

      <!-- 符号求导 -->
      <div class="symbolic">
        <p class="group-label">符号求导</p>
        <template v-if="symbolic?.ok">
          <figure class="formula formula--sm">
            <MathTex :tex="`f'(x) = ${symbolic.tex}`" />
          </figure>
          <p class="symbolic__note">
            已用数值差分独立验证。在不可导点处符号表达式可能仍然写得出，但那不代表导数存在。
          </p>
        </template>
        <p v-else class="symbolic__off">
          不可用：{{ symbolic?.reason || '该表达式不支持符号求导' }}
        </p>
      </div>
    </CollapseSection>

    <!-- ---------------- 基准点与 Δx ---------------- -->
    <CollapseSection title="基准点 P 与邻点 Q">
      <div class="limits">
        <label class="limits__item">
          <span class="limits__label">x₀（P 的横坐标）</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="formatNumber(x0, 3)"
            @change="onXInput"
          />
        </label>
        <label class="limits__item">
          <span class="limits__label">Δx（Q − P）</span>
          <input
            class="limits__input mono"
            type="number"
            step="0.1"
            :value="formatNumber(h, 6)"
            @change="onHInput"
          />
        </label>
      </div>

      <div class="slider">
        <div class="slider__head">
          <span class="slider__label">拖动基准点 x₀</span>
          <span class="slider__value mono">{{ formatNumber(x0, 3) }}</span>
        </div>
        <input
          class="slider__range"
          type="range"
          :min="xMin"
          :max="xMax"
          :step="(xMax - xMin) / 1000"
          :value="x0"
          @input="onXInput"
        />
      </div>

      <div class="slider">
        <div class="slider__head">
          <span class="slider__label">Δx（对数刻度）</span>
          <span class="slider__value mono">{{ hLabel }}</span>
        </div>
        <input
          class="slider__range"
          type="range"
          :min="Math.log10(H_MIN)"
          :max="hMaxLog"
          step="0.05"
          v-model="hLog"
        />
        <p class="slider__hint">
          Δx 最小到 {{ H_MIN.toExponential(0) }}，永远不等于 0 —— 差商的分母不能为 0。
          再小下去只会被浮点相消淹没。
        </p>
      </div>

      <p class="group-label">逼近方向</p>
      <div class="sides">
        <button
          type="button"
          class="sides__btn"
          :class="{ 'is-active': direction > 0 }"
          @click="setDirection(1)"
        >
          从右侧逼近（Δx &gt; 0）
        </button>
        <button
          type="button"
          class="sides__btn"
          :class="{ 'is-active': direction < 0 }"
          @click="setDirection(-1)"
        >
          从左侧逼近（Δx &lt; 0）
        </button>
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
          <dt>基准点 x₀</dt>
          <dd class="mono">{{ formatNumber(x0, 4) }}</dd>
        </div>
        <div class="readout__row">
          <dt>f(x₀)</dt>
          <dd class="mono">{{ fxText }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>割线斜率 Δy / Δx</dt>
          <dd class="mono">{{ secantText }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>切线斜率 f′(x₀)</dt>
          <dd class="mono">{{ tangentText }}</dd>
        </div>
        <div v-if="exact" class="readout__row readout__row--exact">
          <dt>解析导数 f′(x₀)</dt>
          <dd class="mono">{{ exactText }}</dd>
        </div>
        <div class="readout__row">
          <dt>|割线 − 切线|</dt>
          <dd class="mono">{{ gapText }}</dd>
        </div>
      </dl>

      <hr class="hairline" />

      <dl class="readout">
        <div class="readout__row">
          <dt>左导数</dt>
          <dd class="mono">{{ sideText(point?.leftKind, point?.left) }}</dd>
        </div>
        <div class="readout__row">
          <dt>右导数</dt>
          <dd class="mono">{{ sideText(point?.rightKind, point?.right) }}</dd>
        </div>
        <div class="readout__row">
          <dt>
            符号导数 f′(x₀)
            <span class="readout__note">与数值差分对照</span>
          </dt>
          <dd class="mono">{{ symbolicValue === null ? '—' : fmt(symbolicValue, 8) }}</dd>
        </div>
        <div class="readout__row">
          <dt>|符号 − 数值|</dt>
          <dd class="mono">{{ symbolicGap === null ? '—' : fmtSci(symbolicGap) }}</dd>
        </div>
      </dl>

      <p class="verdict">
        <i class="dot" :class="`dot--${badge.tone}`" />
        <span>
          <strong>{{ statusText }}</strong>
          <template v-if="reasonText"> · {{ reasonText }}</template>
        </span>
      </p>

      <ul v-if="point?.notes?.length" class="notes">
        <li v-for="(n, i) in point.notes" :key="i">{{ n }}</li>
      </ul>

      <div v-if="hasPatchHint" class="callout callout--warn">
        <p class="callout__title">
          <Icon name="alert" :size="12" />
          原函数在 x = {{ patchPoint.x }} 处没有定义
        </p>
        <p class="callout__text">
          不补定义时，差商 (f(x₀+Δx) − f(x₀))/Δx 根本无从算起，因此不能声称该点可导。
          打开上方的「补定义」后，再观察导数是否真的存在。
        </p>
      </div>

      <div v-if="point?.derivativeContinuous === false" class="callout callout--warn">
        <p class="callout__title">
          <Icon name="alert" :size="12" />
          可导，但导函数在这里不连续
        </p>
        <p class="callout__text">
          f′(x₀) 存在，但 x₀ 附近的 f′ 剧烈振荡、没有极限。这说明「函数可导」并不蕴含
          「导函数连续」—— 导函数可以有第二类间断点。
        </p>
      </div>

      <p class="perf">
        导函数曲线 {{ props.api.dfCurve.value?.evals ?? 0 }} 次求值 · 重绘
        {{ props.api.perf.rebuildMs }} ms
      </p>
    </CollapseSection>

    <!-- ---------------- 微分与线性近似 ---------------- -->
    <CollapseSection title="微分与局部线性近似">
      <dl class="readout">
        <div class="readout__row">
          <dt>Δy = f(x₀+Δx) − f(x₀)</dt>
          <dd class="mono">{{ dyText }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>dy = f′(x₀)·Δx</dt>
          <dd class="mono">{{ dyLinearText }}</dd>
        </div>
        <div class="readout__row">
          <dt>误差 Δy − dy</dt>
          <dd class="mono">{{ linearErrorText }}</dd>
        </div>
        <div class="readout__row">
          <dt>相对误差</dt>
          <dd class="mono">{{ relativeErrorText }}</dd>
        </div>
      </dl>

      <figure class="formula formula--sm">
        <MathTex :tex="String.raw`\Delta y-\mathrm{d}y=o(\Delta x)\quad(\Delta x\to 0)`" />
      </figure>

      <p class="scope-note">
        一般可微函数只保证 Δy − dy = o(Δx)。若 f 在 x₀ 处二阶可导，
        误差才是 ½f″(ξ)(Δx)² 的量级：Δx 缩小 10 倍，误差约缩小 100 倍 ——
        这就是「可微 ⇒ 局部线性」的定量含义。
      </p>

      <button class="btn btn--sm btn--ghost zoom-btn" type="button" @click="zoomLocal()">
        <Icon name="target" :size="12" /> 放大当前点附近
      </button>
    </CollapseSection>

    <!-- ---------------- h 扫描 ---------------- -->
    <CollapseSection title="数值精度：误差随 Δx 变化">
      <SweepChart
        :rows="sweep.rows"
        :current-h="h"
        :reference="sweep.reference"
        :reference-source="sweep.referenceSource"
        :reason="sweep.reason"
      />
      <p class="scope-note">
        Δx 大时是截断误差（前向 O(Δx)，中心 O(Δx²)）；Δx 小到 1e-9 以下时，
        两个几乎相等的函数值相减产生相消误差，误差反而上升。图中竖虚线是当前的 Δx。
      </p>
      <p v-if="!sweep.hasReference" class="scope-note scope-note--warn">
        没有参照值，所以这里不画误差曲线、也不给「最优 Δx」。
        中心差商能算出一个数，<strong>不代表导数存在</strong> —— 例如 |x| 在 0 处中心差商恒为 0，
        但那里根本不可导。左右差商的读数在上面的「基准点与邻点」里。
      </p>
    </CollapseSection>

    <!-- ---------------- 预设 ---------------- -->
    <CollapseSection title="教学预设" :open="true">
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
      <p v-if="currentPreset" class="preset__goal">
        {{ currentPreset.goal }}
      </p>
      <p v-if="currentPreset && !atPresetPoint" class="preset__note">
        切点已移到 x = {{ formatNumber(x0) }}，预设身份仍然保留（解析导数、断点与补定义都还在）。
      </p>
      <div v-if="currentPreset?.known" class="known">
        <p class="known__title">解析结论（手推的严格结果，不是数值估计）</p>
        <ul class="known__list">
          <li v-for="(f, i) in currentPreset.known.facts" :key="i">{{ f }}</li>
        </ul>
        <figure v-if="currentPreset.known.derivativeAtPatchTex" class="formula formula--sm">
          <MathTex :tex="currentPreset.known.derivativeAtPatchTex" />
        </figure>
      </div>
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

.patch {
  margin-top: 10px;
  padding: 8px 9px;
  border-radius: var(--r-sm);
  background: var(--accent-soft-2);
  border: 1px solid #e3e9fb;
}

.patch__btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: var(--r-full);
  border: 1px solid var(--accent-line);
  background: var(--paper);
  font-size: 10.5px;
  color: var(--accent-ink);
  transition: all 0.14s var(--ease);
}

.patch__btn.is-on {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}

.patch__hint {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-500);
}

.symbolic {
  margin-top: 10px;
}

.symbolic__note,
.symbolic__off {
  margin: 5px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--ink-400);
}

.symbolic__off {
  color: #8a4b06;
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

.sides {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.sides__btn {
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: var(--paper);
  font-size: 10px;
  color: var(--ink-500);
  transition: all 0.14s var(--ease);
}

.sides__btn.is-active {
  border-color: var(--accent);
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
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

.verdict {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 9px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--ink-600);
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  margin-top: 5px;
}

.dot--ok {
  background: #2f9e6f;
}

.dot--warn {
  background: #d98a1f;
}

.dot--danger {
  background: #d64545;
}

.dot--plain {
  background: #b0bac7;
}

.notes {
  margin: 6px 0 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.notes li {
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-500);
}

.callout {
  margin-top: 9px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
}

.callout--warn {
  background: #fdf3e3;
  border: 1px solid #f0dcbc;
}

.callout__title {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #8a4b06;
}

.callout__text {
  margin: 5px 0 0;
  font-size: 10.5px;
  line-height: 1.65;
  color: #7a5312;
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

.zoom-btn {
  margin-top: 8px;
  width: 100%;
  justify-content: center;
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

.preset__note {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--c-text-3, #7a8798);
}

.known {
  margin: 6px 0 0;
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--c-surface-2, #f4f7fb);
  border: 1px solid var(--c-border, #dde5ef);
}

.known__title {
  margin: 0 0 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--c-text-2, #46536a);
}

.known__list {
  margin: 0;
  padding-left: 16px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-text-2, #46536a);
}

.known__list li + li {
  margin-top: 2px;
}

.scope-note--warn {
  color: var(--c-warn, #b06a00);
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
