<script setup>
/**
 * 凹凸性与拐点 · 检视面板（与单调性实验共用同一套面板骨架）
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { CONCAVITY_TERMS, fmt } from '@/core/calculusTheorems'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, segments, accepted, rejected, extrema, showDf, toggleDf, TERMS } = props.api

const termOf = (k) => (TERMS ?? CONCAVITY_TERMS)[k] ?? CONCAVITY_TERMS.flat
const dfText = computed(() => (showDf.value ? '收起 f′ 图' : '展开 f′ 图'))
</script>

<template>
  <aside class="inspector cv-ins">
    <div class="cv-ins__scroll">
      <section class="sec">
        <h3 class="sec__h">术语约定（先统一口径）</h3>
        <div class="terms">
          <div class="terms__row">
            <span class="terms__sym is-up">∪</span>
            <div>
              <p class="terms__t">f″ &gt; 0 叫<b>凹</b>（开口向上）</p>
              <p class="terms__d">英文：concave up。等价说法：f′ 递增；曲线在切线上方。</p>
            </div>
          </div>
          <div class="terms__row">
            <span class="terms__sym is-down">∩</span>
            <div>
              <p class="terms__t">f″ &lt; 0 叫<b>凸</b>（开口向下）</p>
              <p class="terms__d">英文：concave down。等价说法：f′ 递减；曲线在切线下方。</p>
            </div>
          </div>
        </div>
        <p class="warn">
          部分英文教材把 ∪ 称为 convex（译作「凸」），与本实验中文口径相反。
          本实验一律以<b>二阶导数符号</b>为准：f″ &gt; 0 = 凹。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">教学预设</h3>
        <div class="grid">
          <button
            v-for="p in presets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': presetId.value === p.id }"
            @click="setPreset(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="dim dim--tight">{{ preset.goal }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">凹凸区间</h3>
        <ul class="segs">
          <li v-for="(s, i) in segments" :key="i" :class="`is-${s.concavity}`">
            <span class="mono">({{ fmt(s.from, 3) }}, {{ fmt(s.to, 3) }})</span>
            <span class="segs__k">{{ termOf(s.concavity).symbol }} {{ termOf(s.concavity).text }}</span>
          </li>
        </ul>
      </section>

      <section class="sec">
        <h3 class="sec__h">拐点</h3>
        <ul v-if="accepted.length" class="infl">
          <li v-for="(c, i) in accepted" :key="`a-${i}`">
            <span class="mono">x = {{ fmt(c.x, 5) }}</span>
            <span class="infl__k">{{ termOf(c.from).text }} → {{ termOf(c.to).text }}</span>
          </li>
        </ul>
        <p v-else class="dim">这一段上没有拐点。</p>

        <div v-if="rejected.length" class="rej">
          <p class="rej__h"><Icon name="alert" :size="11" /> 这些点 f″ = 0，但两侧同号 ⇒ 不是拐点</p>
          <p v-for="(c, i) in rejected" :key="`r-${i}`" class="rej__row mono">
            x = {{ fmt(c.x, 5) }}（{{ c.from === null || c.to === null ? '符号未判定' : `两侧都为 ${termOf(c.from).text}` }}）
          </p>
        </div>

        <div class="kv">
          <div class="kv-row">
            <span>拐点个数</span>
            <span class="mono">{{ accepted.length }}</span>
          </div>
          <div class="kv-row">
            <span>极值点（对照）</span>
            <span class="mono">{{ extrema.length ? extrema.map((e) => `${fmt(e.x, 3)}`).join('、') : '无' }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          「极值点」与「拐点」看的是不同的导数：极值看 f′ 变号，拐点看 f″ 变号。
          两者可以重合（x³ 在 0），也可以完全不重合（x·e⁻ˣ 的极值在 1、拐点在 2）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">判定要点</h3>
        <div class="rule">
          <p class="rule__t">拐点的必要与充分条件</p>
          <p class="rule__d">
            拐点处若有 f″，则 f″ = 0（必要）—— 但反过来不成立。
            判定的充分条件必须写成：<b>f″ 在该点两侧异号</b>。
          </p>
        </div>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <div class="row">
          <button class="btn btn--sm btn--ghost" type="button" @click="toggleDf()">{{ dfText }}</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.cv-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.cv-ins__scroll {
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
.terms {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.terms__row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 5px 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
}
.terms__sym {
  font-family: var(--font-mono);
  font-size: 17px;
  line-height: 1;
  font-weight: 700;
}
.terms__sym.is-up {
  color: var(--accent);
}
.terms__sym.is-down {
  color: var(--curve-2);
}
.terms__t {
  margin: 0;
  font-size: 10px;
  color: var(--ink-700);
}
.terms__d {
  margin: 2px 0 0;
  font-size: 9px;
  line-height: 1.5;
  color: var(--ink-500);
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
.segs {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.segs li {
  display: flex;
  justify-content: space-between;
  padding: 3px 7px;
  border-radius: var(--r-xs);
  font-size: 9.5px;
}
.segs li.is-up {
  background: rgba(47, 95, 224, 0.08);
  color: var(--accent-ink);
}
.segs li.is-down {
  background: rgba(232, 89, 12, 0.09);
  color: #a3480c;
}
.segs li.is-flat {
  background: var(--paper-3);
  color: var(--ink-500);
}
.segs__k {
  font-weight: 700;
}
.infl {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.infl li {
  display: flex;
  justify-content: space-between;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  background: rgba(156, 54, 181, 0.08);
  color: var(--curve-4);
  font-size: 9.5px;
}
.infl__k {
  font-weight: 700;
}
.rej {
  margin-top: 6px;
  padding: 5px 7px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
}
.rej__h {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin: 0;
  font-size: 9.5px;
  font-weight: 600;
  color: var(--warn);
}
.rej__row {
  margin: 3px 0 0;
  font-size: 9px;
  color: var(--warn);
}
.kv {
  margin-top: 6px;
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
.rule {
  padding: 5px 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
}
.rule__t {
  margin: 0;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-700);
}
.rule__d {
  margin: 2px 0 0;
  font-size: 9.5px;
  line-height: 1.55;
  color: var(--ink-500);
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
.row {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
</style>
