<script setup>
/**
 * 中值定理 · 检视面板
 *
 * 三块结论必须分开写：
 *  ① 定理前提（用解析 breaks + 端点单侧连续性核）；
 *  ② 数值找到的 ξ（并在有解析值时对照）；
 *  ③ 反例的说明（「定理不适用」≠「定理错」）。
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { fmt } from '@/core/calculusTheorems'

const props = defineProps({ api: { type: Object, required: true } })

const { presets, presetId, preset, setPreset, a, b, setA, setB, condition, endpoints, result, analytic } = props.api

const condRows = computed(() => {
  const p = preset.value
  return [
    { text: 'f 在闭区间 [a, b] 上连续', ok: condition.value.ok, why: condition.value.reasons.join('；') || '区间内部无已知间断点' },
    {
      text: 'f 在开区间 (a, b) 内可导',
      ok: condition.value.ok,
      why: p.breaks.length
        ? `已知不可导 / 无定义点：${p.breaks.map((v) => fmt(v, 3)).join('、')}${
            (condition.value.endpointBad ?? []).length ? '（其中位于端点上，不算违反）' : ''
          }`
        : '内部无已知不可导点'
    },
    { text: '（罗尔）f(a) = f(b)', ok: endpoints.value.equal, why: `f(a) = ${fmt(endpoints.value.fa, 4)}，f(b) = ${fmt(endpoints.value.fb, 4)}` }
  ]
})

const verdict = computed(() => {
  if (!condition.value.ok) {
    return { tone: 'danger', label: '定理不适用（条件不满足）', note: preset.value.note }
  }
  if (result.value.ok) {
    return { tone: 'ok', label: `找到 ${result.value.points.length} 个 ξ`, note: result.value.note }
  }
  return { tone: 'warn', label: '条件满足但没找到 ξ', note: result.value.note }
})

const analyticRows = computed(() => {
  const an = analytic.value
  if (!an) return null
  return an
})
</script>

<template>
  <aside class="inspector mvt-ins">
    <div class="mvt-ins__scroll">
      <section class="sec">
        <h3 class="sec__h">教学预设</h3>
        <div class="grid">
          <button
            v-for="p in presets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': presetId.value === p.id, 'is-counter': p.expectFail }"
            @click="setPreset(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="dim dim--tight">{{ preset.goal }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">区间端点</h3>
        <div class="row">
          <span class="mono label">a</span>
          <input
            class="range"
            type="range"
            :min="preset.view.xmin"
            :max="preset.view.xmax"
            :step="(preset.view.xmax - preset.view.xmin) / 400"
            :value="a"
            @input="setA(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(a, 3) }}</span>
        </div>
        <div class="row">
          <span class="mono label">b</span>
          <input
            class="range"
            type="range"
            :min="preset.view.xmin"
            :max="preset.view.xmax"
            :step="(preset.view.xmax - preset.view.xmin) / 400"
            :value="b"
            @input="setB(Number($event.target.value))"
          />
          <span class="mono val">{{ fmt(b, 3) }}</span>
        </div>
        <div class="kv">
          <div class="kv-row">
            <span>f(a)</span>
            <span class="mono">{{ fmt(endpoints.fa, 5) }}</span>
          </div>
          <div class="kv-row">
            <span>f(b)</span>
            <span class="mono">{{ fmt(endpoints.fb, 5) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>割线斜率</span>
            <span class="mono">{{ fmt(endpoints.slope, 5) }}</span>
          </div>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">定理前提</h3>
        <ul class="cond">
          <li v-for="(c, i) in condRows" :key="i" class="cond__item" :class="c.ok ? 'is-ok' : 'is-bad'">
            <Icon :name="c.ok ? 'check' : 'alert'" :size="12" />
            <div>
              <p class="cond__t">{{ c.text }}</p>
              <p class="cond__w mono">{{ c.why }}</p>
            </div>
          </li>
        </ul>
        <p class="dim dim--tight">
          只核对了「解析给出的已知间断 / 不可导点」与端点单侧连续性。
          对任意函数，这只能排除已知的问题，不能宣称条件已全部验证。
        </p>
        <p class="dim dim--tight">
          注意「开区间内可导」只要求 (a, b) 内部可导：<b>端点处不可导不违反条件</b>，
          例如 √x 在 [0, 4] 上满足定理（0 处不可导，但 0 不在开区间里）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">结论</h3>
        <div class="verdict" :class="`is-${verdict.tone}`">
          <Icon name="target" :size="12" />
          <span>{{ verdict.label }}</span>
        </div>
        <p class="note">{{ verdict.note }}</p>

        <ul v-if="result.ok" class="xilist">
          <li v-for="(p, i) in result.points" :key="i">
            <span class="mono">ξ{{ result.points.length > 1 ? `=${i + 1}` : '' }} ≈ {{ fmt(p.x, 6) }}</span>
            <span v-if="p.exact" class="chip chip--xs chip--plain">精确命中</span>
          </li>
        </ul>

        <div v-if="analyticRows" class="kv">
          <div class="kv-row">
            <span>解析解 ξ</span>
            <span class="mono">{{ analyticRows.none ? '不存在' : analyticRows.values.map((v) => fmt(v, 6)).join('、') || '不在当前区间' }}</span>
          </div>
        </div>
        <p v-if="analyticRows && result.ok" class="dim dim--tight">
          解析解与数值解来自两条独立路径：数值侧只解 f′(x) = 割线斜率 的零点方程，不使用手推结果。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">条件为什么不能省</h3>
        <p class="dim">
          罗尔定理：连续 + 可导 + 端点等高 ⇒ 存在水平切线。
          拉格朗日定理：连续 + 可导 ⇒ 存在平行于割线的切线。
          去掉「连续」，<span class="mono">sign(x)</span> 立刻倒下；去掉「可导」，
          <span class="mono">|x|</span> 就在那一个点上倒下。
        </p>
        <p class="warn">
          反过来也要说清楚：条件不满足<b>并不等于</b>结论一定失败。
          本实验的反例是精心挑的 —— 已经确认它们结论确实失败了。
        </p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.mvt-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.mvt-ins__scroll {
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
.preset.is-counter {
  border-style: dashed;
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
  width: 12px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 42px;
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
.cond {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cond__item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 7px;
  border-radius: var(--r-xs);
}
.cond__item.is-ok {
  background: var(--ok-soft);
  color: var(--ok);
}
.cond__item.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.cond__t {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
}
.cond__w {
  margin: 1px 0 0;
  font-size: 9px;
  color: var(--ink-500);
  line-height: 1.45;
}
.verdict {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: var(--r-xs);
  font-size: 10.5px;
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
.xilist {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  font-size: 10px;
}
.xilist li {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding: 3px 0;
  border-bottom: 1px dashed var(--line-soft);
  color: var(--ink-600);
}
.note {
  margin: 6px 0 0;
  font-size: 9.5px;
  line-height: 1.55;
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
  padding: 0 4px;
  font-size: 8px;
  letter-spacing: 0;
}
</style>
