<script setup>
import { computed } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatLimit, formatNumber } from '@/core/latex'

import { presets } from './presets'
import { expressionHints } from './theory'

const props = defineProps({
  api: { type: Object, required: true }
})

const {
  curves,
  params,
  selected,
  cursor,
  view,
  grid,
  showAsymptotes,
  perf,
  animation,
  zoom,
  resetView,
  resetAll,
  toggleGrid,
  toggleAsymptotes,
  addCurve,
  removeCurve,
  toggleVisible,
  selectCurve,
  setCurveExpr,
  applyPreset
} = props.api

const selectedIndex = computed(() => {
  const i = curves.findIndex((c) => c.id === selected.value?.id)
  return i >= 0 ? i + 1 : 1
})

// 参数作用于所有曲线，因此“是否变灰”要看全体曲线是否用到它
const usedParams = computed(() => {
  const set = new Set()
  for (const c of curves) {
    if (c.status !== 'ok') continue
    for (const p of c.usedParams ?? []) set.add(p)
  }
  return ['a', 'b', 'c'].filter((p) => set.has(p))
})

const visibleCount = computed(
  () => curves.filter((c) => c.visible && c.status === 'ok').length
)

const viewLabel = computed(
  () => `x ∈ [${formatNumber(view.xmin, 1)}, ${formatNumber(view.xmax, 1)}]`
)

function fmt(v, digits = 3) {
  return formatNumber(v, digits)
}

/**
 * 坐标读数专用：把 1e-6 以下的数值噪声显示成 0。
 * 极值/零点是用数值搜索得到的，理论上的 0 常常返回 2.15e-8 这种值，
 * 直接显示会让人以为那不是 0。
 */
function fmtCoord(v, digits = 2) {
  if (Number.isFinite(v) && Math.abs(v) < 1e-6) return '0'
  return fmt(v, digits)
}

function fmtBound(curve, x) {
  const span = Math.abs(view.xmax - view.xmin) || 1
  if (Math.abs(x) < span * 2e-3) return '0'
  return fmt(x, 2)
}

const domainText = computed(() => {
  const curve = selected.value
  if (!curve || curve.status !== 'ok') return '—'
  if (!curve.domain.length) return '视窗内无定义'
  return curve.domain
    .map((iv) => {
      // 开闭由数学内核判定：端点取到有限值且内侧极限有限 ⇒ 闭
      const left = iv.closedA ? '[' : '('
      const right = iv.closedB ? ']' : ')'
      return `${left}${fmtBound(curve, iv.a)}, ${fmtBound(curve, iv.b)}${right}`
    })
    .join(' ∪ ')
})

/** 置信度低的间断点单独提示，避免把采样伪影当成数学结论 */
const hardDiscontinuities = computed(
  () => (selected.value?.discontinuities ?? []).filter((d) => !d.soft)
)

const uncertainCount = computed(() => selected.value?.uncertainCount ?? 0)

const uncertainNote = computed(() => {
  if (!uncertainCount.value) return ''
  return `另有 ${uncertainCount.value} 处性质无法可靠判定（可能为采样伪影或高频振荡），未计入断点与定义域切分。`
})

const zerosText = computed(() => {
  const curve = selected.value
  if (!curve || !curve.roots.length) return '视窗内无零点'
  const shown = curve.roots.slice(0, 5).map((r) => fmtCoord(r.x, 3))
  const more = curve.roots.length > 5 ? ` 等 ${curve.roots.length} 个` : ''
  return shown.join(', ') + more
})

const extremaText = computed(() => {
  const curve = selected.value
  if (!curve || !curve.extrema.length) return '视窗内无极值'
  return curve.extrema
    .slice(0, 3)
    .map(
      (e) =>
        `${e.kind === 'max' ? '极大' : '极小'} (${fmtCoord(e.x, 2)}, ${fmtCoord(e.y, 2)})`
    )
    .join('；')
})

const limitText = (side) => {
  if (!side) return '—'
  if (side.kind === 'finite') return fmt(side.value, 3)
  if (side.kind === 'infinite') return side.sign > 0 ? '+∞' : '-∞'
  return '不存在'
}

function insertSample(sample) {
  const target = selected.value
  if (!target) return
  setCurveExpr(target.id, sample)
}

function onExprInput(curve, event) {
  setCurveExpr(curve.id, event.target.value)
}
</script>

<template>
  <aside class="inspector">
    <!-- ---------------- 预设案例 ---------------- -->
    <section class="insp__block">
      <header class="insp__head">
        <span class="insp__title">预设案例</span>
        <span class="insp__meta">{{ presets.length }} 组</span>
      </header>
      <div class="presets">
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          class="preset"
          :title="preset.note"
          @click="applyPreset(preset)"
        >
          <span class="preset__name">{{ preset.name }}</span>
          <span class="preset__tag">{{ preset.tag }}</span>
        </button>
      </div>
    </section>

    <!-- ---------------- 函数列表 ---------------- -->
    <CollapseSection title="函数列表">
      <template #extra>
        <span class="chip chip--plain">{{ curves.length }} / 6</span>
      </template>

      <div class="curves">
        <div
          v-for="(curve, index) in curves"
          :key="curve.id"
          class="curve"
          :class="{
            'is-active': curve.id === selected?.id,
            'is-error': curve.status === 'error',
            'is-hidden': !curve.visible
          }"
          @click="selectCurve(curve.id)"
        >
          <span class="curve__color" :style="{ background: curve.color }" />
          <span class="curve__name">f{{ index + 1 }}</span>
          <input
            class="input input--mono curve__input"
            :class="{ 'input--invalid': curve.status === 'error' }"
            :value="curve.expr"
            spellcheck="false"
            autocomplete="off"
            :aria-label="`函数 f${index + 1} 的表达式`"
            @input="onExprInput(curve, $event)"
            @focus="selectCurve(curve.id)"
          />
          <button
            class="btn btn--icon btn--sm btn--ghost curve__btn"
            type="button"
            :aria-label="curve.visible ? '隐藏曲线' : '显示曲线'"
            @click.stop="toggleVisible(curve.id)"
          >
            <Icon :name="curve.visible ? 'eye' : 'eyeOff'" :size="13" />
          </button>
          <button
            class="btn btn--icon btn--sm btn--ghost curve__btn"
            type="button"
            :disabled="curves.length <= 1"
            aria-label="删除曲线"
            @click.stop="removeCurve(curve.id)"
          >
            <Icon name="trash" :size="13" />
          </button>
        </div>

        <button
          class="btn btn--sm btn--ghost add-curve"
          type="button"
          :disabled="curves.length >= 6"
          @click="addCurve()"
        >
          <Icon name="plus" :size="13" />
          添加函数
        </button>
      </div>

      <!-- 公式实时渲染 -->
      <div class="formula">
        <template v-if="selected && selected.status === 'ok'">
          <MathTex
            :tex="`f_{${selectedIndex}}(x)=${selected.tex}`"
            display
            :fallback="selected.expr"
          />
        </template>
        <p v-else-if="selected" class="formula__invalid">表达式无法绘制</p>
      </div>

      <div v-if="selected?.status === 'error'" class="alert alert--danger">
        <Icon name="alert" :size="13" />
        <div>
          <p class="alert__title">{{ selected.error.message }}</p>
          <p v-if="selected.error.hint" class="alert__hint">{{ selected.error.hint }}</p>
        </div>
      </div>

      <ul v-else-if="selected?.notes?.length" class="notes">
        <li v-for="(note, i) in selected.notes" :key="i">{{ note }}</li>
      </ul>

      <div class="hints">
        <span class="hints__label">速查</span>
        <button
          v-for="hint in expressionHints"
          :key="hint.label"
          type="button"
          class="hint-chip"
          :title="`填入 ${hint.sample}`"
          @click="insertSample(hint.sample)"
        >
          {{ hint.label }}
        </button>
      </div>
    </CollapseSection>

    <!-- ---------------- 参数 ---------------- -->
    <CollapseSection title="参数">
      <template #extra>
        <span class="insp__meta" :title="usedParams.length ? `当前表达式使用了 ${usedParams.join('、')}` : '当前表达式没有用到 a、b、c'">
          {{ usedParams.length ? usedParams.join('·') : '未使用' }}
        </span>
      </template>

      <ParamSlider
        v-model="params.a"
        label="a"
        :min="-5"
        :max="5"
        :step="0.05"
        :precision="2"
        :active="usedParams.includes('a')"
        hint="纵向伸缩"
      />
      <ParamSlider
        v-model="params.b"
        label="b"
        :min="-5"
        :max="5"
        :step="0.05"
        :precision="2"
        :active="usedParams.includes('b')"
        hint="横向伸缩"
      />
      <ParamSlider
        v-model="params.c"
        label="c"
        :min="-6.28"
        :max="6.28"
        :step="0.01"
        :precision="2"
        :active="usedParams.includes('c')"
        hint="左右平移"
      />

      <p class="param-tip">
        参数只在表达式里出现时才起作用，例如 <code>a*sin(b*x+c)</code>。
      </p>
    </CollapseSection>

    <!-- ---------------- 实时读数 ---------------- -->
    <CollapseSection title="实时读数">
      <template #extra>
        <span class="live-dot" />
      </template>

      <dl class="readout">
        <div class="readout__row">
          <dt>光标 x</dt>
          <dd class="mono">{{ cursor.active ? fmt(cursor.x, 3) : '—' }}</dd>
        </div>
        <div class="readout__row">
          <dt>光标 y</dt>
          <dd class="mono">{{ cursor.active ? fmt(cursor.y, 3) : '—' }}</dd>
        </div>
        <div class="readout__row readout__row--accent">
          <dt>f(x)</dt>
          <dd class="mono">{{ cursor.active ? (cursor.defined ? fmt(cursor.value, 4) : '无定义') : '—' }}</dd>
        </div>
      </dl>

      <hr class="hairline" />

      <dl class="readout">
        <div class="readout__row">
          <dt>定义域</dt>
          <dd class="mono readout__wrap">{{ domainText }}</dd>
        </div>
        <div class="readout__row">
          <dt>零点</dt>
          <dd class="mono readout__wrap">{{ zerosText }}</dd>
        </div>
        <div class="readout__row">
          <dt>极值</dt>
          <dd class="readout__wrap">{{ extremaText }}</dd>
        </div>
      </dl>

      <div v-if="hardDiscontinuities.length" class="disc">
        <div class="disc__head">
          <span>间断点</span>
          <span class="chip chip--warn">{{ hardDiscontinuities.length }} 个</span>
        </div>
        <ul class="disc__list">
          <li v-for="(d, i) in hardDiscontinuities.slice(0, 4)" :key="i" class="disc__item">
            <span class="mono disc__x">x ≈ {{ fmt(d.x, 3) }}</span>
            <span class="disc__type">{{ d.label }}</span>
            <span class="mono disc__lim">
              lim⁻ = {{ limitText(d.left) }} · lim⁺ = {{ limitText(d.right) }}
            </span>
          </li>
        </ul>
        <p v-if="hardDiscontinuities.length > 4" class="disc__more">
          另有 {{ hardDiscontinuities.length - 4 }} 个间断点未显示
        </p>
      </div>
      <p v-else-if="selected?.status === 'ok'" class="disc__none">
        <Icon name="check" :size="12" />
        {{ uncertainCount ? '未检测到可确认的间断点' : '视窗内未检测到间断点' }}
      </p>

      <p v-if="uncertainNote" class="disc__uncertain">
        <Icon name="alert" :size="11" />
        {{ uncertainNote }}
      </p>

      <p class="perf">
        采样 {{ perf.samples }} 点 × {{ visibleCount }} 曲线 · {{ perf.lastMs }} ms
        <span class="perf__sep">·</span>
        生长 {{ Math.round(animation.progress * 100) }}%
      </p>
      <p class="scope-note">
        定义域、零点、极值与间断点均由有限采样数值估计得到，可能存在误差；高频振荡或极窄的特征无法保证被识别。
      </p>
    </CollapseSection>

    <!-- ---------------- 视图 ---------------- -->
    <CollapseSection title="视图" :open="false">
      <div class="view-row">
        <button class="btn btn--sm" type="button" @click="zoom(1.35)">
          <Icon name="zoomOut" :size="13" /> 缩小
        </button>
        <button class="btn btn--sm" type="button" @click="zoom(0.74)">
          <Icon name="zoomIn" :size="13" /> 放大
        </button>
        <button class="btn btn--sm" type="button" @click="resetView()">
          <Icon name="restart" :size="13" /> 重置
        </button>
      </div>
      <div class="view-row view-row--stack">
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': grid }"
          type="button"
          @click="toggleGrid()"
        >
          <Icon name="grid" :size="13" />
          {{ grid ? '隐藏网格' : '显示网格' }}
        </button>
        <button
          class="btn btn--sm"
          :class="{ 'btn--active': showAsymptotes }"
          type="button"
          :aria-pressed="showAsymptotes"
          @click="toggleAsymptotes()"
        >
          <Icon name="asymptote" :size="13" />
          {{ showAsymptotes ? '隐藏渐近线' : '显示渐近线' }}
        </button>
      </div>
      <p class="view-hint">
        当前视窗 <span class="mono">{{ viewLabel }}</span
        >，拖动可平移，滚轮可缩放。
      </p>
      <button class="btn btn--sm reset-all" type="button" @click="resetAll()">
        <Icon name="restart" :size="13" />
        恢复默认设置
      </button>
      <p class="view-hint view-hint--dim">
        参数、视窗与函数列表会自动保存在本机浏览器中，刷新后仍会保留；点击上方按钮可一键清空。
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
  padding: 0 12px 12px;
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

.preset__name {
  font-size: 11.5px;
  font-weight: 550;
  color: var(--ink-700);
}

.preset:hover .preset__name {
  color: var(--accent-ink);
}

.preset__tag {
  font-size: 9px;
  color: var(--ink-300);
}

/* ---- 曲线列表 ---- */
.curves {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.curve {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 4px;
  border-radius: var(--r-sm);
  border: 1px solid transparent;
  transition: background 0.14s var(--ease), border-color 0.14s var(--ease);
}

.curve:hover {
  background: var(--paper-3);
}

.curve.is-active {
  background: var(--accent-soft-2);
  border-color: var(--accent-line);
}

.curve.is-hidden .curve__input {
  opacity: 0.55;
}

.curve__color {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9);
}

.curve__name {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 12px;
  color: var(--ink-400);
  width: 16px;
  flex: none;
}

.curve__input {
  height: 27px;
  font-size: 12.5px;
  padding: 0 7px;
  background: var(--paper);
}

.curve__btn {
  color: var(--ink-300);
}

.curve__btn:hover {
  color: var(--ink-700);
}

.add-curve {
  align-self: flex-start;
  margin-top: 4px;
  color: var(--accent);
}

.add-curve:hover {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
}

/* ---- 公式 ---- */
.formula {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: var(--r-sm);
  background: var(--paper-3);
  border: 1px solid var(--line-soft);
  text-align: center;
  overflow-x: auto;
}

.formula__invalid {
  font-size: 11.5px;
  color: var(--danger);
}

/* ---- 提示 ---- */
.alert {
  display: flex;
  gap: 7px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  font-size: 11.5px;
  line-height: 1.6;
}

.alert--danger {
  background: var(--danger-soft);
  border: 1px solid #f4c9cf;
  color: #8d2231;
}

.alert__title {
  font-weight: 600;
}

.alert__hint {
  margin-top: 2px;
  color: #a1505c;
}

.notes {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 8px;
}

.notes li {
  position: relative;
  padding-left: 12px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--ink-400);
}

.notes li::before {
  content: "";
  position: absolute;
  left: 2px;
  top: 0.65em;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--ink-300);
}

.hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px dashed var(--line);
}

.hints__label {
  font-size: 10px;
  color: var(--ink-300);
  letter-spacing: 0.04em;
}

.hint-chip {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10.5px;
  color: var(--ink-500);
  background: var(--paper-3);
  border: 1px solid var(--line-soft);
  transition: all 0.14s var(--ease);
}

.hint-chip:hover {
  color: var(--accent-ink);
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

/* ---- 参数 ---- */
.param-tip {
  margin-top: 6px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.param-tip code {
  font-family: var(--font-mono);
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--paper-3);
  border: 1px solid var(--line-soft);
  color: var(--ink-600);
}

/* ---- 读数 ---- */
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
  box-shadow: 0 0 0 3px rgba(11, 122, 90, 0.13);
  animation: pulse 2.4s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}

.readout {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.readout__row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 3px 0;
  font-size: 11.5px;
}

.readout__row dt {
  flex: none;
  width: 56px;
  color: var(--ink-400);
}

.readout__row dd {
  flex: 1;
  margin: 0;
  text-align: right;
  color: var(--ink-800);
  font-size: 11.5px;
}

.readout__row--accent dd {
  color: var(--accent-ink);
  font-weight: 600;
  font-size: 12.5px;
}

.readout__wrap {
  text-align: right;
  line-height: 1.5;
  word-break: break-word;
}

.hairline {
  margin: 8px 0;
}

/* ---- 间断点 ---- */
.disc {
  margin-top: 10px;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
}

.disc__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 600;
  color: #7a4a10;
  margin-bottom: 5px;
}

.disc__list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.disc__item {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 1px 6px;
  padding-top: 4px;
  border-top: 1px dashed rgba(164, 88, 11, 0.18);
}

.disc__item:first-child {
  border-top: none;
  padding-top: 0;
}

.disc__x {
  font-size: 11px;
  color: #7a4a10;
  font-weight: 600;
}

.disc__type {
  font-size: 10px;
  color: #a4580b;
  justify-self: end;
}

.disc__lim {
  grid-column: 1 / -1;
  font-size: 10px;
  color: #9a6634;
}

.disc__more,
.disc__none {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  font-size: 10.5px;
  color: var(--ink-400);
}

.disc__none {
  margin-top: 10px;
  color: var(--ok);
}

.disc__uncertain {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: var(--r-sm);
  font-size: 10px;
  line-height: 1.55;
  color: #7a4a10;
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
}

.disc__uncertain svg {
  flex: none;
  margin-top: 2px;
}

.perf {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--ink-300);
  letter-spacing: 0.01em;
}

.perf__sep {
  margin: 0 3px;
}

.scope-note {
  margin-top: 3px;
  font-size: 9.5px;
  line-height: 1.5;
  color: var(--ink-300);
}

/* ---- 视图 ---- */
.view-row {
  display: flex;
  gap: 5px;
}

.view-row--stack {
  margin-top: 6px;
}

.view-row--stack .btn {
  flex: 1;
  justify-content: center;
}

.view-hint {
  margin-top: 8px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.view-hint--dim {
  color: var(--ink-300);
  font-size: 10px;
}

.reset-all {
  margin-top: 8px;
  width: 100%;
  justify-content: center;
}
</style>
