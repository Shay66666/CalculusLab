<script setup>
/**
 * 泰勒多项式 · 检视面板
 *
 * 只做四件事：选预设 / 调阶数 / 拖考察点 / 看读数。
 * 读数严格分三块：解析公式、数值估计、余项**采样上界**，不混在一起。
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/taylor'

const props = defineProps({ api: { type: Object, required: true } })
const {
  presets,
  presetId,
  preset,
  setPreset,
  order,
  setOrder,
  probeX,
  setProbe,
  probe,
  remainder,
  convergence,
  orderTable,
  coefRows,
  customRaw,
  custom,
  MAX_ORDER
} = props.api

const convTone = computed(() => {
  const v = convergence.value.verdict
  return v === 'converge' ? 'ok' : v === 'diverge' ? 'danger' : 'warn'
})

const formula = computed(() => {
  const p = preset.value
  const n = order.value
  // 展开后的前几项（最多 4 项 + 省略号）
  const rows = coefRows.value.slice(0, 4)
  const parts = rows.map((r) => {
    const c = r.c
    if (!Number.isFinite(c) || Math.abs(c) < 1e-12) return null
    const sign = c < 0 ? '-' : '+'
    const mag = Math.abs(c)
    const k = r.k
    let term
    if (k === 0) term = fmt(mag, 6)
    else if (Math.abs(Math.abs(mag) - 1) < 1e-12) term = k === 1 ? 'x' : `x^{${k}}`
    else term = `${fmt(mag, 6)}${k === 1 ? 'x' : `x^{${k}}`}`
    return { sign, term }
  })
  return parts
})
</script>

<template>
  <aside class="inspector tl-ins">
    <div class="tl-ins__scroll">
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
        <h3 class="sec__h">
          阶数 n
          <span class="chip chip--xs chip--plain mono">T{{ order }}</span>
        </h3>
        <div class="row">
          <input
            class="range"
            type="range"
            min="0"
            :max="MAX_ORDER"
            step="1"
            :value="order"
            @input="setOrder(Number($event.target.value))"
          />
        </div>
        <div class="steps">
          <button class="btn btn--sm btn--ghost" type="button" @click="setOrder(order - 1)">−1 阶</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setOrder(order + 1)">+1 阶</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setOrder(1)">一阶</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="setOrder(MAX_ORDER)">满阶</button>
        </div>
        <p class="dim dim--tight">{{ preset.radiusNote }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">展开公式（解析）</h3>
        <figure class="tex">
          <MathTex :tex="preset.tex" display />
        </figure>
        <div class="terms">
          <template v-for="(t, i) in formula" :key="i">
            <span v-if="t" class="terms__item">
              <span class="terms__sign">{{ i === 0 && t.sign === '+' ? '' : t.sign }}</span>
              <MathTex :tex="t.term" />
            </span>
          </template>
          <span v-if="order < preset.coefs(16).length - 1" class="terms__more">⋯</span>
        </div>
        <p class="dim dim--tight">截断到 n = {{ order }} 的这一部分就是图中的紫色多项式。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">考察点</h3>
        <div class="row">
          <span class="mono label">x</span>
          <input
            class="range"
            type="range"
            :min="preset.view.xmin"
            :max="preset.view.xmax"
            :step="(preset.view.xmax - preset.view.xmin) / 400"
            :value="probeX"
            @input="setProbe(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(probeX, 3) }}</span>
        </div>
        <div class="kv">
          <div class="kv-row">
            <span>f(x)</span>
            <span class="mono">{{ fmt(probe.f, 6) }}</span>
          </div>
          <div class="kv-row">
            <span>T{{ order }}(x)</span>
            <span class="mono">{{ fmt(probe.t, 6) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>|f − T{{ order }}|</span>
            <span class="mono">{{ probe.err === null ? '无定义' : probe.err.toExponential(2) }}</span>
          </div>
          <div v-if="remainder && Number.isFinite(remainder.bound)" class="kv-row">
            <span>余项采样上界</span>
            <span class="mono">{{ remainder.bound.toExponential(2) }}</span>
          </div>
        </div>
        <p v-if="remainder" class="dim dim--tight">
          上界用的是 |f⁽ⁿ⁺¹⁾| 在 [x₀, x] 上的<b>采样最大</b>值 M ≈ {{ fmt(remainder.M, 4) }}，
          按 M·|x−x₀|ⁿ⁺¹/(n+1)! 估出。采样可能低估真实上界，所以这是参考值，不是严格不等式。
        </p>
        <p v-else class="warn">该函数没有提供解析的第 n+1 阶导数，余项只给数值差，不给上界。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">
          误差随阶数
          <span class="chip chip--xs" :class="`chip--${convTone}`">{{ convergence.verdict === 'converge' ? '收敛' : convergence.verdict === 'diverge' ? '发散' : '混合' }}</span>
        </h3>
        <table class="tbl">
          <thead>
            <tr><th>n</th><th>Tₙ(x)</th><th>误差</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in orderTable.filter((x) => x.n <= Math.min(MAX_ORDER, order + 2))" :key="r.n" :class="{ 'is-cur': r.n === order }">
              <td class="mono">{{ r.n }}</td>
              <td class="mono">{{ fmt(r.t, 4) }}</td>
              <td class="mono">{{ r.err === null ? '—' : r.err.toExponential(2) }}</td>
            </tr>
          </tbody>
        </table>
        <p class="dim dim--tight">{{ convergence.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">自定义表达式（可选）</h3>
        <div class="row">
          <input v-model="customRaw" class="num mono" type="text" placeholder="例如 cos(x)、1/(1-x)" />
        </div>
        <p v-if="custom && !custom.ok" class="warn">
          <Icon name="alert" :size="11" /> {{ custom.message }}：{{ custom.ok ? '' : '自定义表达式只能给数值误差，不给解析余项。' }}
        </p>
        <p v-else-if="custom" class="dim dim--tight">已用 math.js 做符号求导，得到 0 ~ {{ MAX_ORDER }} 阶系数。</p>
        <p v-else class="dim dim--tight">留空则使用上面的教学预设。</p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.tl-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.tl-ins__scroll {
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
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.range {
  flex: 1;
  min-width: 0;
}
.label {
  font-size: 10px;
  color: var(--ink-500);
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 42px;
  text-align: right;
}
.steps {
  display: flex;
  gap: 3px;
  margin-top: 6px;
  flex-wrap: wrap;
}
.tex {
  margin: 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  overflow-x: auto;
}
.terms {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 4px;
  margin-top: 6px;
  padding: 4px 6px;
  border: 1px dashed var(--line);
  border-radius: var(--r-xs);
  font-size: 11px;
}
.terms__item {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.terms__sign {
  color: var(--ink-500);
  font-family: var(--font-mono);
  font-size: 10px;
}
.terms__more {
  color: var(--ink-400);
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
.tbl tr.is-cur td {
  background: var(--accent-soft);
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
.warn {
  display: flex;
  gap: 4px;
  align-items: flex-start;
  margin: 6px 0 0;
  padding: 5px 7px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.5;
}
.num {
  flex: 1;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper);
  color: var(--ink-800);
  font-size: 11px;
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
