<script setup>
/**
 * 原函数族与积分曲线 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/antiderivative'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, split, C, Cb, setC, setCb, cMin, cMax, x0, setX0, fValue, FValue, check } = props.api

const checkText = computed(() => {
  const c = check.value
  if (!c) return '该点处 F 或 f 取不到值'
  if (c.ana === null) return '该点 f 无定义'
  return `F′(x₀) ≈ ${fmt(c.num, 7)}　f(x₀) = ${fmt(c.ana, 7)}　差 ${c.err.toExponential(1)}`
})
</script>

<template>
  <aside class="inspector ad-ins">
    <div class="ad-ins__scroll">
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
        <h3 class="sec__h">不定积分（解析）</h3>
        <figure class="tex"><MathTex :tex="preset.texF" display /></figure>
        <p class="dim dim--tight">
          这里的 C 是<b>任意常数</b>，不是「一个数」。给 C 取不同的值，得到的是不同的原函数 ——
          它们构成一个族。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">积分常数 C</h3>
        <div class="row">
          <span class="mono label">C</span>
          <input
            class="range"
            type="range"
            :min="cMin"
            :max="cMax"
            :step="Math.max(1e-4, (cMax - cMin) / 400)"
            :value="C"
            @input="setC(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(C, 3) }}</span>
        </div>
        <template v-if="split">
          <div class="row">
            <span class="mono label">C_b</span>
            <input
              class="range"
              type="range"
              :min="cMin"
              :max="cMax"
              :step="Math.max(1e-4, (cMax - cMin) / 400)"
              :value="Cb"
              @input="setCb(Number($event.target.value))"
            />
            <span class="mono val">{{ fmt(Cb, 3) }}</span>
          </div>
          <p class="warn">
            左支（x &lt; 0）与右支（x &gt; 0）是<b>两个</b>独立的定义区间，常数可以不同。
            没有一个原函数能跨过 x = 0 把两支连起来 —— 那里函数根本没定义。
          </p>
        </template>
        <p v-else class="dim dim--tight">
          拖动 C：曲线整体上下平移，但每一点的<b>斜率不变</b>。这正是「原函数不唯一、相差一个常数」的图面含义。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">考察点</h3>
        <div class="row">
          <span class="mono label">x₀</span>
          <input
            class="range"
            type="range"
            :min="preset.view.xmin"
            :max="preset.view.xmax"
            :step="(preset.view.xmax - preset.view.xmin) / 400"
            :value="x0"
            @input="setX0(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(x0, 3) }}</span>
        </div>
        <div class="kv">
          <div class="kv-row">
            <span>f(x₀)（= 斜率）</span>
            <span class="mono">{{ fmt(fValue, 5) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>F(x₀) + C</span>
            <span class="mono">{{ fmt(FValue, 5) }}</span>
          </div>
        </div>
        <p class="note mono">{{ checkText }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">两条路径</h3>
        <div class="kv">
          <div class="kv-row">
            <span>解析：F′ = f</span>
            <span class="mono">{{ preset.expr }}</span>
          </div>
          <div class="kv-row">
            <span>数值：中心差商</span>
            <span class="mono">{{ check ? fmt(check.num, 6) : '—' }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          数值差商只用来<b>核对</b>解析导数，不参与判定。<span class="mono">F(x) = x|x|/2</span>
          这类在被积点不可导的情形，差商也会给出错误的结果。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">定义区间</h3>
        <ul class="dom">
          <li v-for="(d, i) in preset.domains" :key="i">
            <Icon name="info" :size="11" />
            <span class="mono">[{{ fmt(d.lo, 2) }}, {{ fmt(d.hi, 2) }}]</span>
            <span class="dom__l">{{ d.label }}</span>
          </li>
        </ul>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.ad-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.ad-ins__scroll {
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
  min-width: 22px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 44px;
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
.dom {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 9.5px;
  color: var(--ink-600);
}
.dom li {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 3px 0;
  border-bottom: 1px dashed var(--line-soft);
}
.dom__l {
  color: var(--ink-500);
  margin-left: auto;
  text-align: right;
}
</style>
