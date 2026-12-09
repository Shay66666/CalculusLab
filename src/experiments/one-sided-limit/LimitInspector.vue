<script setup>
/**
 * 函数极限检查面板。
 *
 * 一条纪律：**f(x₀)、左极限、右极限、双侧极限是四个不同的东西**，分行显示。
 * 解析结论与数值估计也分行，绝不合并。
 */
import { computed, ref, watch } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { fmtNum } from '@/graphics/limitsPainter'

const props = defineProps({ api: { type: Object, required: true } })

const {
  META,
  presets,
  presetId,
  preset,
  mode,
  setMode,
  view,
  xRadius,
  setRadius,
  leftH,
  rightH,
  animating,
  startApproach,
  stopApproach,
  numericLeft,
  numericRight,
  numericBoth,
  eps,
  setEps,
  delta,
  autoDelta,
  effectiveDelta,
  analyticDelta,
  refL,
  counter,
  setDelta,
  setDeltaAuto,
  setPreset
} = props.api

const epsInput = ref(String(eps.value))
watch(eps, (v) => {
  epsInput.value = String(Number(v.toPrecision(4)))
})
function applyEps() {
  const v = Number(epsInput.value)
  if (Number.isFinite(v) && v > 0) setEps(v)
  else epsInput.value = String(eps.value)
}

const deltaInput = ref('')
watch(effectiveDelta, (v) => {
  if (Number.isFinite(v)) deltaInput.value = String(Number(v.toPrecision(6)))
}, { immediate: true })
function applyDelta() {
  const v = Number(deltaInput.value)
  if (Number.isFinite(v) && v > 0) setDelta(v)
  else deltaInput.value = String(Number(effectiveDelta.value?.toPrecision?.(6) ?? ''))
}

const fmt = (v, d = 4) => fmtNum(v, d)

const statusInfo = computed(() => {
  const s = preset.value.status
  if (s === 'finite') {
    const l = preset.value.left
    const r = preset.value.right
    if (Number.isFinite(l) && Number.isFinite(r) && Math.abs(l - r) > 1e-9) {
      return { tone: 'warn', label: '左右极限不等 ⇒ 双侧极限不存在' }
    }
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      return { tone: 'warn', label: '只有单侧极限（定义域端点）' }
    }
    return { tone: 'ok', label: '双侧极限存在' }
  }
  if (s === 'infinite') return { tone: 'warn', label: '无穷极限' }
  if (s === 'oscillate') return { tone: 'danger', label: '振荡，无极限' }
  return { tone: 'dim', label: '—' }
})

/** 四个量的对照表 */
const fourRows = computed(() => {
  const p = preset.value
  const s = (v) => (v === null || v === undefined ? (Number.isNaN(v) ? '无定义' : '—') : fmt(v, 5))
  return [
    { key: 'left', label: '左极限 lim(x→x₀⁻)', analytic: s(p.left), numeric: s(numericLeft.value.value) },
    { key: 'right', label: '右极限 lim(x→x₀⁺)', analytic: s(p.right), numeric: s(numericRight.value.value) },
    { key: 'value', label: '双侧极限', analytic: s(p.value), numeric: s(numericBoth.value.value) },
    { key: 'at', label: 'f(x₀)（函数值）', analytic: Number.isFinite(p.at) ? fmt(p.at, 5) : '无定义', numeric: '—' }
  ]
})

const statusText = (st) => {
  if (st === 'finite') return '有限极限'
  if (st === 'infinite') return '趋于 ±∞'
  if (st === 'oscillate') return '振荡'
  if (st === 'undefined') return '无定义'
  if (st === 'one-sided') return '单侧极限'
  return '无法判断'
}

const numericChip = computed(() => {
  const b = numericBoth.value
  return { tone: b.status === 'finite' ? 'ok' : b.status === 'infinite' ? 'warn' : 'danger', text: statusText(b.status) }
})
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 预设 -->
      <section class="ins__sec">
        <h3 class="ins__h">函数与极限点</h3>
        <div class="ins__grid">
          <button
            v-for="p in presets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': presetId === p.id }"
            @click="setPreset(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="ins__dim ins__dim--tight">{{ preset.goal }}</p>
      </section>

      <!-- 模式 -->
      <section class="ins__sec">
        <h3 class="ins__h">模式</h3>
        <div class="seg">
          <button
            v-for="m in META.modes"
            :key="m.key"
            type="button"
            class="seg__btn"
            :class="{ 'is-on': mode === m.key }"
            :title="m.hint"
            @click="setMode(m.key)"
          >
            {{ m.label }}
          </button>
        </div>
      </section>

      <!-- 逼近模式 -->
      <section v-if="mode === 'approach'" class="ins__sec">
        <h3 class="ins__h">左右逼近</h3>
        <div class="ins__row">
          <button class="btn btn--sm" type="button" @click="animating ? stopApproach() : startApproach()">
            <Icon :name="animating ? 'pause' : 'play'" :size="12" />
            {{ animating ? '暂停' : '开始逼近' }}
          </button>
          <span class="ins__dim mono">左 h = {{ fmt(leftH, 6) }}</span>
          <span class="ins__dim mono">右 h = {{ fmt(rightH, 6) }}</span>
        </div>
        <div class="ins__kv">
          <div class="ins__kv-row">
            <span>左极限（数值）</span>
            <span class="mono">{{ statusText(numericLeft.status) }} {{ numericLeft.value === null ? '' : fmt(numericLeft.value, 6) }}</span>
          </div>
          <div class="ins__kv-row">
            <span>右极限（数值）</span>
            <span class="mono">{{ statusText(numericRight.status) }} {{ numericRight.value === null ? '' : fmt(numericRight.value, 6) }}</span>
          </div>
          <div class="ins__kv-row ins__kv-row--em">
            <span>双侧结论</span>
            <span class="mono">{{ statusText(numericBoth.status) }}</span>
          </div>
        </div>
        <p class="ins__note">{{ numericBoth.note }}</p>
        <p class="ins__dim ins__dim--tight">
          橙点 = 左侧逼近序列，绿点 = 右侧逼近序列。点越密表示离 x₀ 越近。
        </p>
      </section>

      <!-- ε-δ 模式 -->
      <section v-else class="ins__sec">
        <h3 class="ins__h">ε-δ</h3>
        <p class="ins__tex">
          对任意 ε &gt; 0，存在 δ &gt; 0，使得当 <b>0 &lt; |x − x₀| &lt; δ</b> 时，有 |f(x) − L| &lt; ε。
        </p>
        <p class="ins__dim ins__dim--tight">
          注意 <b>0 &lt;</b> 这个条件：它把 x = x₀ 本身排除在外（去心邻域），
          所以 f(x₀) 的值与是否满足条件无关。
        </p>

        <label class="ins__label">ε</label>
        <div class="ins__row">
          <input v-model="epsInput" class="ins__num mono" type="text" inputmode="decimal" @keyup.enter="applyEps" @blur="applyEps" />
          <span class="ins__dim mono">L = {{ fmt(refL, 5) }}</span>
        </div>

        <label class="ins__label">δ</label>
        <div class="ins__row">
          <input v-model="deltaInput" class="ins__num mono" type="text" inputmode="decimal" @keyup.enter="applyDelta" @blur="applyDelta" />
          <button class="btn btn--sm btn--ghost" type="button" @click="setDeltaAuto" :disabled="autoDelta">
            用解析 δ
          </button>
        </div>

        <div class="ins__kv">
          <div class="ins__kv-row">
            <span>解析 δ</span>
            <span class="mono">
              {{ analyticDelta.ok ? fmt(analyticDelta.delta, 6) : '—' }}
              <em v-if="analyticDelta.ok" class="ins__mini">{{ analyticDelta.method }}</em>
            </span>
          </div>
          <div class="ins__kv-row ins__kv-row--em">
            <span>当前 δ</span>
            <span class="mono">{{ fmt(effectiveDelta, 6) }}</span>
          </div>
        </div>
        <p v-if="!analyticDelta.ok && analyticDelta.note" class="ins__note">{{ analyticDelta.note }}</p>

        <div v-if="counter" class="verdict" :class="counter.clean ? 'is-ok' : 'is-bad'">
          <Icon :name="counter.clean ? 'check' : 'alert'" :size="13" />
          <span>
            {{ counter.clean ? `抽查 ${counter.checked} 个点，没有发现反例` : `发现 ${counter.counterexamples.length} 个反例` }}
          </span>
        </div>
        <ul v-if="counter && !counter.clean" class="viol">
          <li v-for="(c, i) in counter.counterexamples.slice(0, 4)" :key="i">
            x = {{ fmt(c.x, 6) }}：{{ c.reason }}
          </li>
        </ul>
        <p class="ins__warn">
          没有发现反例不等于证明。这是有限次采样，只能说明「这个 δ 在这批点上没被抓到」。
        </p>
      </section>

      <!-- 四个量的对照 -->
      <section class="ins__sec">
        <h3 class="ins__h">四个量分开看</h3>
        <div class="ins__row ins__row--tight">
          <span class="chip chip--xs" :class="`chip--${statusInfo.tone}`">{{ statusInfo.label }}</span>
          <span class="chip chip--xs" :class="`chip--${numericChip.tone}`">数值：{{ numericChip.text }}</span>
        </div>
        <table class="tbl">
          <thead>
            <tr><th>量</th><th>解析</th><th>数值估计</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in fourRows" :key="r.key">
              <td class="tbl__key">{{ r.label }}</td>
              <td class="mono">{{ r.analytic }}</td>
              <td class="mono tbl__num">{{ r.numeric }}</td>
            </tr>
          </tbody>
        </table>
        <p class="ins__dim ins__dim--tight">
          「无定义」与「极限不存在」是两件事。例如 sin x / x 在 0 处没有函数值，但极限是 1。
        </p>
      </section>

      <!-- 推导 -->
      <section v-if="preset.deltaTex" class="ins__sec">
        <h3 class="ins__h">这一组的推导</h3>
        <pre class="ins__code mono">{{ preset.deltaTex }}</pre>
      </section>

      <!-- 视窗 -->
      <section class="ins__sec">
        <h3 class="ins__h">视窗</h3>
        <div class="ins__row">
          <span class="ins__label ins__label--inline">半宽</span>
          <input
            class="transport__range-small"
            type="range"
            min="0.01"
            max="5"
            step="0.01"
            :value="xRadius"
            @input="setRadius(Number($event.target.value))"
          />
          <span class="mono ins__dim">±{{ fmt(xRadius, 3) }}</span>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.ins {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  flex: 0 0 var(--w-panel);
  width: var(--w-panel);
  max-width: var(--w-panel);
  min-width: 0;
  background: var(--paper);
  border-left: 1px solid var(--line);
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
.seg {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: var(--paper-3);
}
.seg__btn {
  flex: 1;
  height: 22px;
  border-radius: 5px;
  font-size: 10.5px;
  color: var(--ink-500);
}
.seg__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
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
.ins__tex {
  margin: 4px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  color: var(--ink-700);
  font-size: 10.5px;
  line-height: 1.65;
}
.ins__label {
  display: block;
  margin: 8px 0 3px;
  font-size: 10px;
  color: var(--ink-500);
}
.ins__label--inline {
  margin: 0;
  white-space: nowrap;
}
.ins__row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.ins__row--tight {
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 5px;
}
.ins__num {
  flex: 1;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper);
  color: var(--ink-800);
  font-size: 11px;
}
.ins__kv {
  margin-top: 8px;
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
.ins__mini {
  margin-left: 5px;
  color: var(--ink-400);
  font-size: 8.5px;
  font-style: normal;
}
.ins__note {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.5;
  color: var(--ink-500);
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
.ins__code {
  margin: 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  color: var(--ink-700);
  font-size: 9px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.verdict {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: var(--r-xs);
  font-size: 10.5px;
  font-weight: 600;
}
.verdict.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.verdict.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.viol {
  margin: 5px 0 0;
  padding-left: 16px;
  color: var(--danger);
  font-size: 9.5px;
  font-family: var(--font-mono);
  line-height: 1.6;
}
.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 9.5px;
}
.tbl th {
  padding: 3px 4px;
  border-bottom: 1px solid var(--line);
  color: var(--ink-400);
  font-weight: 600;
  text-align: left;
}
.tbl td {
  padding: 3px 4px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--ink-700);
}
.tbl__key {
  color: var(--ink-500);
  white-space: nowrap;
}
.tbl__num {
  color: var(--ink-500);
}
.transport__range-small {
  flex: 1;
  min-width: 0;
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
