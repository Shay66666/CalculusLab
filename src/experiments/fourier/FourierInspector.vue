<script setup>
/**
 * 傅里叶 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/ode'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, N, effectiveN, fixedN, setN, x0, setX0, atX, gibbs, jumpInfo, MAX_N } = props.api

const num = (v) => (v === null || v === undefined ? '—' : fmt(v, 6))
</script>

<template>
  <aside class="inspector ft-ins">
    <div class="ft-ins__scroll">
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
        <h3 class="sec__h">部分和公式</h3>
        <figure class="tex"><MathTex :tex="preset.tex" display /></figure>
        <p class="dim dim--tight">
          方波只含<b>奇次</b>谐波（sin x, sin 3x, sin 5x …），系数按 1/(2k+1) 衰减。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">
          谐波个数
          <span class="chip chip--xs chip--plain mono">N = {{ effectiveN }}</span>
        </h3>
        <input
          class="range"
          type="range"
          min="1"
          :max="MAX_N"
          step="1"
          :value="effectiveN"
          :disabled="Boolean(fixedN)"
          @input="setN(Number($event.target.value))"
        />
        <p v-if="fixedN" class="dim dim--tight">该预设固定 N = {{ fixedN }}（用来只看前几个谐波）。</p>
        <div v-else class="steps">
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(effectiveN - 1)">−1</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(effectiveN + 1)">+1</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setN(MAX_N)">满项</button>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">考察点</h3>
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
            <span>目标值</span>
            <span class="mono">{{ num(atX.target) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>S_N(x)</span>
            <span class="mono">{{ num(atX.partial) }}</span>
          </div>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">间断点：收敛到平均值</h3>
        <div class="kv">
          <div class="kv-row">
            <span>跳变点位置</span>
            <span class="mono">x = {{ fmt(jumpInfo.x, 4) }}</span>
          </div>
          <div class="kv-row">
            <span>左极限</span>
            <span class="mono">{{ jumpInfo.left }}</span>
          </div>
          <div class="kv-row">
            <span>右极限</span>
            <span class="mono">{{ jumpInfo.right }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>S_N 在该点</span>
            <span class="mono">{{ num(jumpInfo.at) }}</span>
          </div>
        </div>
        <p class="note">
          Dirichlet 定理：跳跃点处 Fourier 级数收敛到
          <span class="mono">[左极限 + 右极限] / 2 = ({{ jumpInfo.left }} + {{ jumpInfo.right }})/2 = {{ jumpInfo.average }}</span>，
          这既不是左极限也不是右极限。它与「函数在该点取什么值」无关。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">吉布斯现象{{ preset.kind === 'sawtooth' ? '（锯齿波）' : '（方波）' }}</h3>
        <div class="kv">
          <div class="kv-row">
            <span>当前峰值</span>
            <span class="mono">{{ num(gibbs.peak) }}</span>
          </div>
          <div class="kv-row">
            <span>超调量（相对平台 1）</span>
            <span class="mono">{{ (gibbs.relToPlateau * 100).toFixed(2) }}%</span>
          </div>
          <div class="kv-row">
            <span>超调量（相对跳变 2）</span>
            <span class="mono">{{ (gibbs.relToJump * 100).toFixed(2) }}%</span>
          </div>
        </div>
        <p class="dim dim--tight">
          <template v-if="preset.kind === 'sawtooth'">
            锯齿波的峰值随 N 增大而<b>上升</b>：N = 5 时 1.008、N = 60 时 1.163、N = 200 时 1.174。
            它同样不会收敛到 1（吉布斯现象），但比方波慢得多 —— 因为锯齿波的系数按 1/k 衰减，
            比方波的 1/(2k+1) 收得更慢。这里<b>不</b>套用方波的 1.17898。
          </template>
          <template v-else>
            方波理论极限：峰值 ≈ 1.17898，超调 ≈ 0.17898。两种基准都对，但必须说清是哪一个 ——
            相对平台是 17.9%，相对跳变幅度是 8.95%。
          </template>
        </p>
        <p class="warn">
          <Icon name="alert" :size="11" />
          <template v-if="preset.kind === 'sawtooth'">
            把 N 拖大：峰值一路上升，N = 200 时约 1.174，仍明显高于 1。超调不会消失。
          </template>
          <template v-else>
            把 N 从 1 拖到 60：峰值先降到 1.179 左右，然后<b>不再下降</b>。尖峰的位置会往跳变点靠，
            但高度不变 —— 这就是吉布斯现象不会随项数消失的意思。
          </template>
        </p>
        <p class="dim dim--tight">
          上表的峰值是<b>数值采样</b>得到的（12001 点），只作观察，不代替 theory 里的解析结论。
        </p>
      </section>

      <section class="sec">
        <p class="note">{{ preset.note }}</p>
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.ft-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.ft-ins__scroll {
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
  margin: 0;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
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
  display: flex;
  gap: 4px;
  align-items: flex-start;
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
