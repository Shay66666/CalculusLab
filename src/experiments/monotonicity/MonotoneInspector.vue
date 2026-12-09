<script setup>
/**
 * 单调性与极值 · 检视面板（与凹凸性实验共用同一份布局）
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { fmt } from '@/core/calculusTheorems'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, criticals, intervals, summary, showDdf, toggleDdf } = props.api

const secondText = computed(() => (showDdf.value ? '收起 f″ 图' : '展开 f″ 图'))
</script>

<template>
  <aside class="inspector mono-ins">
    <div class="mono-ins__scroll">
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
        <h3 class="sec__h">单调区间</h3>
        <ul class="segs">
          <li v-for="(s, i) in intervals" :key="i" :class="`is-${s.kind}`">
            <span class="mono">({{ fmt(s.from, 3) }}, {{ fmt(s.to, 3) }})</span>
            <span class="segs__k">{{ s.kind === 'inc' ? '↗ 增' : s.kind === 'dec' ? '↘ 减' : 'f′≈0' }}</span>
          </li>
        </ul>
        <p class="dim dim--tight">区间写成开区间：在端点处 f′ = 0，它既不属于增区间也不属于减区间。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">临界点</h3>
        <ul v-if="criticals.length" class="crit">
          <li v-for="(c, i) in criticals" :key="i" :class="`is-${c.kind}`">
            <div class="crit__head">
              <span class="mono">x ≈ {{ fmt(c.x, 5) }}</span>
              <span class="crit__badge">{{ c.label }}</span>
            </div>
            <p class="crit__row mono">
              f′(x) ≈ {{ fmt(0, 2) }}（由 {{ c.from > 0 ? '+' : c.from < 0 ? '−' : '0' }} 变 {{ c.to > 0 ? '+' : c.to < 0 ? '−' : '0' }}）
            </p>
            <p class="crit__row">
              第二充分条件：{{ c.second.reason }}
              <span v-if="c.kind !== 'flat' && !c.agree" class="crit__warn">（与符号判据不一致，以符号为准）</span>
            </p>
            <p v-if="c.atBreak" class="crit__row crit__warn">该点不可导：极值不必是驻点。</p>
          </li>
        </ul>
        <p v-else class="dim">这一段上没有 f′ 变号点（函数在这段上单调）。</p>

        <div class="kv">
          <div class="kv-row">
            <span>极大值点</span>
            <span class="mono">{{ summary.max.length ? summary.max.map((c) => fmt(c.x, 4)).join('、') : '无' }}</span>
          </div>
          <div class="kv-row">
            <span>极小值点</span>
            <span class="mono">{{ summary.min.length ? summary.min.map((c) => fmt(c.x, 4)).join('、') : '无' }}</span>
          </div>
          <div class="kv-row">
            <span>不变号的驻点</span>
            <span class="mono">{{ summary.flat.length ? summary.flat.map((c) => fmt(c.x, 4)).join('、') : '无' }}</span>
          </div>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">两条判据</h3>
        <div class="rule">
          <p class="rule__t">第一充分条件（看符号变化）</p>
          <p class="rule__d">
            f′ 左正右负 ⇒ 极大；左负右正 ⇒ 极小。符号<b>不变</b> ⇒ 不是极值。
            这条判据对不可导点也适用，只要 f 在该点连续。
          </p>
        </div>
        <div class="rule">
          <p class="rule__t">第二充分条件（看 f″）</p>
          <p class="rule__d">
            f′(x₀) = 0 且 f″(x₀) ≠ 0 ⇒ 极值（f″ &gt; 0 极小，f″ &lt; 0 极大）。
            <b>f″ = 0 时判据失效</b>，不是「没有极值」—— 看 x⁴ 这一组。
          </p>
        </div>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <div class="row">
          <button class="btn btn--sm btn--ghost" type="button" @click="toggleDdf()">{{ secondText }}</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.mono-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.mono-ins__scroll {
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
.segs li.is-inc {
  background: var(--ok-soft);
  color: var(--ok);
}
.segs li.is-dec {
  background: var(--danger-soft);
  color: var(--danger);
}
.segs li.is-flat {
  background: var(--paper-3);
  color: var(--ink-500);
}
.segs__k {
  font-weight: 700;
}
.crit {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.crit li {
  padding: 5px 7px;
  border-radius: var(--r-xs);
  border-left: 3px solid var(--line-strong);
  background: var(--paper-2);
}
.crit li.is-max {
  border-left-color: var(--curve-5);
}
.crit li.is-min {
  border-left-color: var(--curve-3);
}
.crit li.is-flat {
  border-left-color: var(--curve-6);
}
.crit__head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
  font-size: 10px;
  color: var(--ink-700);
}
.crit__badge {
  font-size: 9px;
  font-weight: 700;
  color: var(--ink-500);
}
.crit__row {
  margin: 2px 0 0;
  font-size: 9px;
  line-height: 1.5;
  color: var(--ink-500);
}
.crit__warn {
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
  margin-bottom: 5px;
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
.row {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
</style>
