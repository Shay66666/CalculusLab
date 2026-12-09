<script setup>
/**
 * 幂级数 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/ode'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, N, setN, x0, setX0, atX, endpoints, interval, MAX_N } = props.api

const num = (v) => (v === null || v === undefined ? '—' : fmt(v, 7))
const insideText = computed(() => (atX.value.inside ? '在收敛开区间内' : '在收敛开区间外'))
</script>

<template>
  <aside class="inspector ps-ins">
    <div class="ps-ins__scroll">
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
        <h3 class="sec__h">级数与部分和</h3>
        <figure class="tex"><MathTex :tex="preset.tex" display /></figure>
        <figure class="tex tex--sm"><MathTex :tex="preset.partialTex" display /></figure>
      </section>

      <section class="sec">
        <h3 class="sec__h">项数 N <span class="chip chip--xs chip--plain mono">{{ N }}</span></h3>
        <input class="range" type="range" min="0" :max="MAX_N" step="1" :value="N" @input="setN(Number($event.target.value))" />
        <div class="steps">
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(N - 1)">−1 项</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(N + 1)">+1 项</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(MAX_N)">满项</button>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">考察点 x</h3>
        <div class="row">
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
            <span>目标函数</span>
            <span class="mono">{{ num(atX.target) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>S_N(x)</span>
            <span class="mono">{{ num(atX.partial) }}</span>
          </div>
          <div class="kv-row">
            <span>|S_N − 目标|</span>
            <span class="mono">{{ atX.err === null ? '—' : atX.err.toExponential(2) }}</span>
          </div>
        </div>
        <p class="note" :class="atX.inside ? 'is-ok' : 'is-bad'">{{ insideText }}</p>
        <p class="dim dim--tight">
          注意：这里只比较<b>一个点</b>上的一次取值。单点误差小，不能推出「级数在区间上收敛」——
          收敛是整段区间上的命题。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">收敛半径与收敛区间</h3>
        <div class="kv">
          <div class="kv-row">
            <span>收敛半径 R</span>
            <span class="mono">{{ Number.isFinite(preset.radius) ? fmt(preset.radius, 4) : '∞' }}</span>
          </div>
          <div class="kv-row">
            <span>开区间</span>
            <span class="mono">{{ interval.text }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          R 只给出<b>开区间</b>。两个端点必须单独判定 —— 这是本节最重要的一句话。
        </p>
        <ul v-if="endpoints.length" class="eps">
          <li v-for="(e, i) in endpoints" :key="i" :class="e.converge ? 'is-ok' : 'is-bad'">
            <Icon :name="e.converge ? 'check' : 'alert'" :size="11" />
            <div>
              <p class="eps__t mono">{{ e.label }}：{{ e.converge ? '收敛' : '发散' }}</p>
              <p class="eps__w">{{ e.why }}</p>
            </div>
          </li>
        </ul>
        <p v-else class="dim dim--tight">该级数的 R = ∞，没有端点要判。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">别用有限项证明收敛</h3>
        <p class="warn">
          界面上看到「N 加大后曲线更贴了」，那只是<b>有限个 N 的观察</b>。收敛要求 N → ∞ 时误差 → 0，
          这是数学命题，不是采样现象。工程上可以用它估计误差大小，不能宣布级数收敛。
        </p>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.ps-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.ps-ins__scroll {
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
.tex {
  margin: 0 0 5px;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
}
.tex--sm {
  background: var(--paper-2);
}
.range {
  width: 100%;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 40px;
  text-align: right;
}
.steps {
  display: flex;
  gap: 3px;
  margin-top: 6px;
  flex-wrap: wrap;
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
.eps {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.eps li {
  display: flex;
  gap: 5px;
  padding: 5px 7px;
  border-radius: var(--r-xs);
  align-items: flex-start;
}
.eps li.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.eps li.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.eps__t {
  margin: 0;
  font-size: 9.5px;
  font-weight: 600;
}
.eps__w {
  margin: 2px 0 0;
  font-size: 9px;
  line-height: 1.5;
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
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
