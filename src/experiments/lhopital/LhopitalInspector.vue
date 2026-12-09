<script setup>
/**
 * 洛必达法则 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/calculusTheorems'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, kind, steps, setSteps, table, verdict } = props.api

const isInf = computed(() => preset.value.atInfinity === true)

const kindInfo = computed(() => {
  const k = kind.value
  if (!k.kind) return { tone: 'dim', label: k.note }
  return { tone: 'ok', label: k.kind === '0/0' ? '0/0 型未定式' : '∞/∞ 型未定式', note: k.note }
})

const verdictInfo = computed(() => {
  const v = verdict.value
  if (v.derivOscillates) return { tone: 'danger', label: '导数比值振荡，洛必达给不出结论' }
  // 「一致」只是没发现不一致，不等于证明了法则适用
  if (v.agree) return { tone: 'ok', label: '尾部读数一致：未见证据表明法则失效' }
  if (v.ratioStable === null) return { tone: 'warn', label: '原比值的尾部未稳定，需继续逼近' }
  return { tone: 'warn', label: '两个比值尚未同时稳定' }
})

const why = computed(() => {
  const v = verdict.value
  if (v.derivOscillates) {
    return 'f′(x)/g′(x) 在逼近过程中不断来回，没有极限。洛必达法则的前提（导数比值的极限存在）不成立，所以它既不能证明极限存在，也不能证明不存在。'
  }
  if (v.agree) {
    return '两个比值在逼近末段读到的数一致。这是**有限采样没有发现反例**，不是证明：洛必达是否适用取决于 f′/g′ 的极限是否真的存在，那是数学命题，不是数值现象。'
  }
  return '检查逼近步数：太浅时尾部还没进入稳定区。'
})

const fmtT = (t) => (t >= 1e-3 ? t.toPrecision(3) : t.toExponential(2))
</script>

<template>
  <aside class="inspector lhp-ins">
    <div class="lhp-ins__scroll">
      <section class="sec">
        <h3 class="sec__h">教学预设</h3>
        <div class="grid">
          <button
            v-for="p in presets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': presetId.value === p.id, 'is-counter': /反例/.test(p.name) }"
            @click="setPreset(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="dim dim--tight">{{ preset.goal }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">
          未定式类型
          <span class="chip chip--xs" :class="`chip--${kindInfo.tone}`">{{ kindInfo.label }}</span>
        </h3>
        <p class="dim dim--tight">{{ kindInfo.note }}</p>
        <p class="dim dim--tight">判定依据是逼近过程中分子分母的量级趋势（取 10⁻¹ ~ 10⁻⁶ 六档），不是符号推导。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">逼近步数</h3>
        <div class="row">
          <input class="range" type="range" min="6" max="48" step="1" :value="steps" @input="setSteps(Number($event.target.value))" />
          <span class="mono val">{{ steps }}</span>
        </div>
        <p class="dim dim--tight">
          {{ isInf ? '步数越多，采样点越远（x 从 1 增到 1e6）。' : '步数越多，采样越靠近 x₀。但离得太近时浮点误差会接管读数。' }}
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">两个比值的读数</h3>
        <table class="tbl">
          <thead>
            <tr><th>{{ isInf ? 'x' : '离 x₀' }}</th><th>f/g</th><th>f′/g′</th></tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in table" :key="i">
              <td class="mono">{{ fmtT(r.t) }}</td>
              <td class="mono">{{ fmt(r.ratio, 5) }}</td>
              <td class="mono">{{ fmt(r.ratioDeriv, 5) }}</td>
            </tr>
          </tbody>
        </table>
        <div class="verdict" :class="`is-${verdictInfo.tone}`">
          <Icon :name="verdictInfo.tone === 'ok' ? 'check' : 'alert'" :size="12" />
          <span>{{ verdictInfo.label }}</span>
        </div>
        <p class="dim">{{ why }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">解析结论（手推，不是数值估计）</h3>
        <figure class="tex">
          <MathTex :tex="preset.limitTex" display />
        </figure>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">适用条件</h3>
        <ol class="cond">
          <li>分子分母在去心邻域内可导，且 g′(x) ≠ 0；</li>
          <li>是 0/0 或 ∞/∞ 型（其它型要先化成这两型）；</li>
          <li><b>f′(x)/g′(x) 的极限存在（或为 ±∞）</b>；</li>
          <li>结论：此时 f(x)/g(x) 与之同极限。</li>
        </ol>
        <p class="warn">
          第 3 条最容易被忽略。两组反例都满足前两条、却卡在第 3 条上 ——
          这时「算不下去」不代表「极限不存在」。
        </p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.lhp-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.lhp-ins__scroll {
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
.preset.is-counter {
  border-style: dashed;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.range {
  flex: 1;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 20px;
  text-align: right;
}
.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 9.5px;
}
.tbl th {
  padding: 3px 4px;
  text-align: right;
  font-weight: 600;
  color: var(--ink-500);
  border-bottom: 1px solid var(--line);
}
.tbl th:first-child {
  text-align: left;
}
.tbl td {
  padding: 3px 4px;
  text-align: right;
  color: var(--ink-600);
  border-bottom: 1px solid var(--line-soft);
}
.tbl td:first-child {
  text-align: left;
}
.verdict {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 5px 8px;
  border-radius: var(--r-xs);
  font-size: 10px;
  font-weight: 600;
}
.verdict.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.verdict.is-warn {
  background: var(--warn-soft);
  color: var(--warn);
}
.verdict.is-danger {
  background: var(--danger-soft);
  color: var(--danger);
}
.tex {
  margin: 0;
  padding: 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
}
.tex__formula {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-700);
}
.cond {
  margin: 0;
  padding-left: 16px;
  font-size: 9.5px;
  line-height: 1.65;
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
.warn {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
