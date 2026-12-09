<script setup>
/**
 * 欧拉法 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/ode'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, h, setH, numeric, error, terminal, stability, halving } = props.api

const num = (v, d = 6) => (v === null || v === undefined ? '—' : fmt(v, d))

const statusText = computed(() => {
  const n = numeric.value
  if (n.ok) return { tone: 'ok', text: `正常完成：${n.steps} 步` }
  const map = {
    'invalid-step': '步长非法（必须为正）',
    'invalid-input': '初值 / 终点非法',
    diverged: '数值发散：解出现非有限值',
    failed: '中途取不到斜率',
    exhausted: '达到最大步数，没走完'
  }
  return { tone: 'danger', text: map[n.status] ?? n.status }
})
</script>

<template>
  <aside class="inspector eu-ins">
    <div class="eu-ins__scroll">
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
        <h3 class="sec__h">显式欧拉公式</h3>
        <figure class="tex"><MathTex :tex="String.raw`y_{n+1}=y_n+h\,f(x_n,\,y_n),\quad x_{n+1}=x_n+h`" display /></figure>
        <p class="dim dim--tight">
          只用了<b>起点</b>的斜率，走直线到下一步。这正是它一阶精度的来源（局部误差 O(h²)，整体误差 O(h)）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">步长 h</h3>
        <div class="row">
          <input
            class="range"
            type="range"
            :min="preset.hRange.lo"
            :max="preset.hRange.hi"
            :step="(preset.hRange.hi - preset.hRange.lo) / 400"
            :value="h"
            @input="setH(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(h, 3) }}</span>
        </div>
        <div class="steps">
          <button class="btn btn--sm btn--ghost" type="button" @click="setH(h / 2)">h / 2</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setH(h * 2)">h × 2</button>
        </div>
        <p class="dim dim--tight">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">结果</h3>
        <p class="note" :class="numeric.ok ? 'is-ok' : 'is-bad'">
          <Icon :name="numeric.ok ? 'check' : 'alert'" :size="11" /> {{ statusText.text }}
        </p>
        <div class="kv">
          <div class="kv-row">
            <span>步数 / 末步长</span>
            <span class="mono">{{ numeric.steps }} / {{ fmt(numeric.lastStep, 3) }}</span>
          </div>
          <div class="kv-row">
            <span>终端 x</span>
            <span class="mono">{{ num(terminal?.x, 4) }}</span>
          </div>
          <div class="kv-row">
            <span>数值 y（终端）</span>
            <span class="mono">{{ num(terminal?.y) }}</span>
          </div>
          <div class="kv-row">
            <span>解析 y（同一 x）</span>
            <span class="mono">{{ num(terminal?.exact) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>最大误差</span>
            <span class="mono">{{ error.maxAbs === null ? '—' : error.maxAbs.toExponential(2) }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          误差在所有节点上取最大值（{{ error.compared }} 个点），不是只看终点。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">步长减半</h3>
        <p v-if="halving" class="note">
          误差缩小 <b>{{ halving.ratio === null ? '—' : `${halving.ratio.toFixed(1)} 倍` }}</b>
          <span v-if="halving.ratio !== null">（一阶方法理论上约 2 倍）</span>
          <span v-else>{{ halving.note }}</span>
        </p>
        <p v-else class="dim">当前步长下误差取不到值。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">
          稳定性
          <span class="chip chip--xs chip--plain">
            {{ stability.applies === false ? '不适用' : stability.linearized ? '平衡点附近线性化' : 'y′ = −λy' }}
          </span>
        </h3>
        <template v-if="stability.applies">
          <div class="kv">
            <div class="kv-row">
              <span>λ</span>
              <span class="mono">{{ num(stability.lambda, 4) }}</span>
            </div>
            <div class="kv-row">
              <span>λh</span>
              <span class="mono">{{ num(stability.z, 4) }}</span>
            </div>
            <div class="kv-row kv-row--em">
              <span>1 − λh</span>
              <span class="mono">{{ num(stability.factor, 4) }}</span>
            </div>
          </div>
          <p class="note" :class="stability.stable ? 'is-ok' : 'is-bad'">{{ stability.note }}</p>
        </template>
        <p v-else class="note is-ok">{{ stability.note }}</p>
        <p class="dim dim--tight">
          稳定区 0 &lt; λh &lt; 2：z &lt; 1 单调衰减；1 &lt; z &lt; 2 振荡但仍衰减；
          <b>z = 2 时 R = −1，属临界振荡，不在渐近稳定区域内</b>；z &gt; 2 才真正发散。
        </p>
        <p class="dim dim--tight">
          这套判据只对线性衰减方程成立。Logistic 是非线性的，上面的数字来自「在 y* 处线性化」，
          只是局部结论。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">边界处理</h3>
        <ul class="cond">
          <li>步长 ≤ 0 或非有限：直接判失败，不计算；</li>
          <li>最后一步：剩余长度不足 h 时只走剩余的，保证落在终点上；</li>
          <li>中途出现 NaN / ±∞：立即停止并标为「发散」，不跳过该步继续；</li>
          <li>步数超过上限：标为「未完成」，不假装走到了终点。</li>
        </ul>
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.eu-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.eu-ins__scroll {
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
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.range {
  flex: 1;
  min-width: 0;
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
.cond {
  margin: 0 0 8px;
  padding-left: 16px;
  font-size: 9.5px;
  line-height: 1.6;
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
.note.is-ok {
  color: var(--ok);
}
.note.is-bad {
  color: var(--danger);
}
</style>
