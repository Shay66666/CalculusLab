<script setup>
/**
 * 换元积分 · 检视面板
 *
 * 三块必须分开写：换元的三个同步项、数值对照（原积分 / 换元后 / 漏掉微分因子）、合法性。
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/antiderivative'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, tLo, tHi, setTLo, setTHi, tBounds, report, legal, xEnds, definite } = props.api

const num = (v) => (v === null || v === undefined ? '—' : Number.isFinite(v) ? fmt(v, 6) : v > 0 ? '+∞' : '−∞')
</script>

<template>
  <aside class="inspector sub-ins">
    <div class="sub-ins__scroll">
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
        <h3 class="sec__h">换元的三个同步项</h3>
        <div class="steps">
          <div class="step">
            <span class="step__n">①</span>
            <div>
              <p class="step__t">变量替换（x 用 t 表示）</p>
              <MathTex :tex="`x=\\varphi(t)=${preset.phiTex}`" />
            </div>
          </div>
          <div class="step">
            <span class="step__n">②</span>
            <div>
              <p class="step__t">微分因子（Jacobian）</p>
              <MathTex :tex="`dx=\\varphi'(t)\\,dt=${preset.dphiTex}\\,dt`" />
            </div>
          </div>
          <div class="step">
            <span class="step__n">③</span>
            <div>
              <p class="step__t">上下限</p>
              <p class="mono step__v">
                x ∈ [{{ fmt(xEnds.lo, 4) }}, {{ fmt(xEnds.hi, 4) }}] → t ∈ [{{ fmt(tLo, 2) }}, {{ fmt(tHi, 2) }}]
              </p>
            </div>
          </div>
        </div>
        <p class="warn">
          三项必须<b>同时</b>换。只换被积函数、不乘 φ′(t)，结果一定错 —— 下面的「漏掉微分因子」一行就是那个错误答案。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">换元后的被积函数</h3>
        <figure class="tex"><MathTex :tex="preset.gTex" display /></figure>
        <p class="dim dim--tight">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">t 的区间（滑块）</h3>
        <div class="row">
          <span class="mono label">t₀</span>
          <input class="range" type="range" :min="tBounds.lo" :max="tBounds.hi" :step="(tBounds.hi - tBounds.lo) / 400" :value="tLo" @input="setTLo(Number($event.target.value))" />
          <span class="mono val">{{ fmt(tLo, 2) }}</span>
        </div>
        <div class="row">
          <span class="mono label">t₁</span>
          <input class="range" type="range" :min="tBounds.lo" :max="tBounds.hi" :step="(tBounds.hi - tBounds.lo) / 400" :value="tHi" @input="setTHi(Number($event.target.value))" />
          <span class="mono val">{{ fmt(tHi, 2) }}</span>
        </div>
        <p class="dim dim--tight">拖动时看下图阴影面积怎样变化，以及上图对应的 x 区间怎样跟着动。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">定积分对照（[a, b] 取预设区间）</h3>
        <div class="kv">
          <div class="kv-row">
            <span>∫f(x)dx（原积分）</span>
            <span class="mono">{{ num(definite?.original?.value) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>∫f(φ(t))φ′(t)dt</span>
            <span class="mono">{{ num(definite?.substituted?.value) }}</span>
          </div>
          <div class="kv-row is-bad">
            <span>漏掉 φ′ 的错答案</span>
            <span class="mono">{{ num(definite?.missingJacobian?.value) }}</span>
          </div>
        </div>
        <p class="note" :class="definite?.agree ? 'is-ok' : 'is-bad'">
          {{ definite?.agree ? '前两行一致 → 换元正确（两条独立积分路径）。' : '前两行不一致：检查 φ 的区间是否被正确映射。' }}
        </p>
        <p v-if="definite?.jacobianMatters" class="warn">
          第三行明显不同：这就是「漏掉微分因子」的后果。数值差多少并不重要，重要的是它<b>不是同一个积分</b>。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">等价变换条件</h3>
        <ul class="cond">
          <li :class="legal.monotone ? 'is-ok' : 'is-bad'">
            <Icon :name="legal.monotone ? 'check' : 'alert'" :size="11" />
            φ 在 t 区间上单调（x ↔ t 一一对应）
          </li>
          <li :class="legal.jacobianVanishes ? 'is-warn' : 'is-ok'">
            <Icon :name="legal.jacobianVanishes ? 'info' : 'check'" :size="11" />
            φ′(t) 是否在区间上为 0（仅提示，不构成失败）
          </li>
          <li :class="legal.domainOk ? 'is-ok' : 'is-bad'">
            <Icon :name="legal.domainOk ? 'check' : 'alert'" :size="11" />
            φ 的取值落在 f 的定义域内
          </li>
        </ul>
        <p v-if="!legal.ok" class="warn">{{ legal.reasons.join('；') }}</p>
        <p v-else class="note is-ok">单调性与定义域都满足：换元在这个区间上是等价变换。</p>
        <p v-if="legal.note" class="warn">{{ legal.note }}</p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.sub-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.sub-ins__scroll {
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
.steps {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.step {
  display: flex;
  gap: 6px;
  padding: 5px 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
}
.step__n {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--accent);
  font-weight: 700;
}
.step__t {
  margin: 0 0 2px;
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-700);
}
.step__v {
  font-size: 9.5px;
  color: var(--ink-600);
}
.tex {
  margin: 0;
  padding: 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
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
  min-width: 20px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 40px;
  text-align: right;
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
.kv-row--em {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
}
.kv-row.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.cond {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cond li {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 7px;
  border-radius: var(--r-xs);
  font-size: 9.5px;
}
.cond li.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.cond li.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.cond li.is-warn {
  background: var(--warn-soft);
  color: var(--warn);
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
.note.is-ok {
  color: var(--ok);
}
.note.is-bad {
  color: var(--danger);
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
</style>
