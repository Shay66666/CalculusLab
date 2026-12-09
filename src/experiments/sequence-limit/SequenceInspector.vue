<script setup>
/**
 * 数列极限检查面板。
 *
 * 一条纪律：**严格 N（解析）与数值候选 N 分两栏显示**，绝不合并成一个数。
 */
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import MathTex from '@/components/ui/MathTex.vue'
import Icon from '@/components/ui/Icon.vue'
import { EPS_TIE_TOL, sequencePresets } from '@/core/sequenceLimit.js'
import { fmtNum } from '@/graphics/limitsPainter'

const props = defineProps({ api: { type: Object, required: true } })

const {
  seqId,
  current,
  eps,
  nMax,
  N,
  autoN,
  strict,
  candidate,
  effectiveN,
  check,
  series,
  compareOpen,
  rateRows,
  setEps,
  setSeq,
  setNMax,
  setN,
  useStrictN,
  startReveal,
  stopReveal,
  revealing
} = props.api

const epsOptions = [0.5, 0.2, 0.1, 0.05, 0.01, 0.001, 1e-4]
const seriesOpen = ref(true)

const epsInput = ref(String(eps.value))
function applyEps() {
  const v = Number(epsInput.value)
  if (Number.isFinite(v) && v > 0) setEps(v)
  else epsInput.value = String(eps.value)
}

const nInput = ref(String(effectiveN.value ?? 10))
function applyN() {
  const v = Math.floor(Number(nInput.value))
  if (Number.isFinite(v)) setN(v)
}

const nMaxInput = ref(String(nMax.value))
function applyNMax() {
  const v = Math.floor(Number(nMaxInput.value))
  if (Number.isFinite(v)) {
    setNMax(v)
    nMaxInput.value = String(nMax.value)
  } else {
    nMaxInput.value = String(nMax.value)
  }
}

const limitInfo = computed(() => {
  const s = current.value
  if (s.kind === 'infinite') return { tone: 'warn', label: '趋于 +∞（无有限极限）' }
  if (s.kind === 'oscillate') return { tone: 'danger', label: '不收敛（有界振荡）' }
  return { tone: 'ok', label: `L = ${fmtNum(s.limit, 6)}` }
})

/** 「这一组要看什么」*/
const goal = computed(() => current.value.goal ?? '')

/** 严格 N 与数值候选是否一致 */
const agreement = computed(() => {
  const a = strict.value
  const b = candidate.value
  if (!a.ok || !Number.isFinite(b)) return null
  if (a.N === b) return { tone: 'ok', text: `解析与数值扫描一致：N = ${a.N}` }
  if (b < a.N) return { tone: 'warn', text: `数值扫描得到更小的 N = ${b}（解析式偏保守）` }
  return { tone: 'danger', text: `数值扫描得到 N = ${b} > 解析 ${a.N}，说明解析式有问题` }
})

/** 点列表：只显示前若干项，避免面板被灌满 */
const pointRows = computed(() => {
  const s = series.value
  const out = []
  const n = Math.min(s.ns.length, 26)
  for (let i = 0; i < n; i += 1) {
    const nn = s.ns[i]
    const aa = s.as[i]
    out.push({
      n: nn,
      a: aa,
      err: Number.isFinite(aa) && current.value.hasLimit ? Math.abs(aa - current.value.limit) : null,
      inTail: Number.isFinite(effectiveN.value) ? nn > effectiveN.value : null
    })
  }
  return out
})
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- ---------------- 数列 ---------------- -->
      <section class="ins__sec">
        <h3 class="ins__h">
          数列
          <span class="chip chip--xs" :class="`chip--${limitInfo.tone}`">{{ limitInfo.label }}</span>
        </h3>
        <div class="ins__grid">
          <button
            v-for="p in sequencePresets"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': seqId === p.id }"
            @click="setSeq(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p v-if="goal" class="ins__dim ins__dim--tight">{{ goal }}</p>
        <div v-if="current.rateTex" class="ins__tex">
          <MathTex :tex="current.rateTex" display />
        </div>
      </section>

      <!-- ---------------- ε ---------------- -->
      <section class="ins__sec">
        <h3 class="ins__h">ε 与 N</h3>

        <label class="ins__label">ε（正数，越小要求越高）</label>
        <div class="ins__row ins__row--wrap">
          <button
            v-for="e in epsOptions"
            :key="e"
            type="button"
            class="pill"
            :class="{ 'is-on': Math.abs(eps - e) < 1e-15 }"
            @click="setEps(e)"
          >
            {{ fmtNum(e, 3) }}
          </button>
        </div>
        <div class="ins__row">
          <input v-model="epsInput" class="ins__num mono" type="text" inputmode="decimal" @keyup.enter="applyEps" @blur="applyEps" />
          <button class="btn btn--sm btn--ghost" type="button" @click="applyEps">设定 ε</button>
        </div>

        <div class="ins__kv">
          <div class="ins__kv-row">
            <span>严格 N（解析）</span>
            <span class="mono">
              {{ strict.ok ? strict.N : '—' }}
              <em v-if="strict.ok" class="ins__mini">{{ strict.method }}</em>
            </span>
          </div>
          <div class="ins__kv-row">
            <span>数值候选 N（扫描）</span>
            <span class="mono">{{ Number.isFinite(candidate) ? candidate : '—' }}</span>
          </div>
          <div class="ins__kv-row ins__kv-row--em">
            <span>当前使用的 N</span>
            <span class="mono">{{ Number.isFinite(effectiveN) ? effectiveN : '—' }}</span>
          </div>
        </div>

        <p v-if="agreement" class="ins__note" :class="`is-${agreement.tone}`">{{ agreement.text }}</p>
        <p v-if="!strict.ok && strict.note" class="ins__note">{{ strict.note }}</p>

        <div class="ins__row">
          <input v-model="nInput" class="ins__num mono" type="text" inputmode="numeric" @keyup.enter="applyN" @blur="applyN" />
          <button class="btn btn--sm btn--ghost" type="button" @click="applyN">手动设 N</button>
          <button class="btn btn--sm" type="button" @click="useStrictN">回到严格的 N</button>
        </div>
        <p class="ins__dim ins__dim--tight">
          N 只影响「从哪一项起算尾部」，不影响数列本身。自动模式下 N 跟随严格值。
        </p>
      </section>

      <!-- ---------------- 判定 ---------------- -->
      <section v-if="check" class="ins__sec">
        <h3 class="ins__h">这个 N 满足要求吗</h3>
        <div class="verdict" :class="check.sufficient ? 'is-ok' : 'is-bad'">
          <Icon :name="check.sufficient ? 'check' : 'alert'" :size="13" />
          <span>
            {{ check.sufficient ? `n > ${effectiveN} 的这批采样里没有反例` : `发现了 ${check.violations.length} 个反例` }}
          </span>
        </div>
        <ul v-if="!check.sufficient" class="viol">
          <li v-for="v in check.violations.slice(0, 4)" :key="v.n">
            n = {{ v.n }}：|aₙ − L| = {{ v.error === null ? '无定义' : fmtNum(v.error, 5) }}
          </li>
        </ul>
        <p class="ins__warn">{{ check.note }}</p>
      </section>

      <!-- ---------------- 定义 ---------------- -->
      <section class="ins__sec">
        <h3 class="ins__h">ε-N 定义</h3>
        <p class="ins__tex">
          对任意 ε &gt; 0，存在正整数 N，使得当 <b>n &gt; N</b> 时，有 <b>|aₙ − L| &lt; ε</b>。
        </p>
        <ul class="ins__bullets">
          <li>量词顺序：<b>先</b>给 ε，<b>再</b>找 N。N 可以依赖 ε，但不能依赖 n。</li>
          <li>严格不等号：n = N 那一项<b>不</b>在要求之内；|aₙ − L| 恰好等于 ε 也<b>不</b>算满足。</li>
          <li>下标从 n = 1 开始，N ≥ 1。</li>
          <li>浮点约定：误差落在 ε 的 {{ EPS_TIE_TOL }} 相对容差内时视为「相切」，不算满足。</li>
        </ul>
      </section>

      <!-- ---------------- 收敛速度对比 ---------------- -->
      <section class="ins__sec">
        <button class="ins__toggle" type="button" @click="compareOpen = !compareOpen">
          <Icon :name="compareOpen ? 'chevronDown' : 'chevronRight'" :size="12" />
          收敛速度对比（同一个 ε）
        </button>
        <table v-if="compareOpen" class="tbl">
          <thead>
            <tr><th>数列</th><th>需要 N</th><th>依据</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in rateRows" :key="r.id">
              <td>{{ r.name }}</td>
              <td class="mono">{{ r.N === null ? '—' : r.N }}</td>
              <td class="tbl__dim">{{ r.proof ? '解析' : r.N === null ? '无' : '数值' }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="compareOpen" class="ins__dim ins__dim--tight">
          N 很大时不必把每一项都画出来 —— 图上只画当前可见范围（≤ {{ nMax }} 项）内的点，右侧显示的是 n 下标。
        </p>
      </section>

      <!-- ---------------- 点列 ---------------- -->
      <CollapseSection v-model="seriesOpen" title="数列点（前若干项）">
        <table class="tbl">
          <thead>
            <tr><th>n</th><th>aₙ</th><th>|aₙ − L|</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in pointRows" :key="p.n" :class="{ 'is-tail': p.inTail }">
              <td class="mono">{{ p.n }}</td>
              <td class="mono">{{ fmtNum(p.a, 6) }}</td>
              <td class="mono">{{ p.err === null ? '—' : fmtNum(p.err, 6) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="series.truncated" class="ins__dim ins__dim--tight">
          当前视窗 [1, {{ nMax }}] 共 {{ nMax }} 项，按对数抽样绘制了 {{ series.sampled }} 个点。
        </p>
      </CollapseSection>
    </div>
  </aside>
</template>

<style scoped>
.ins {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  flex: 0 0 var(--w-panel);
  width: var(--w-panel);
  max-width: var(--w-panel);
  min-width: 0;
  background: var(--paper);
  border-left: 1px solid var(--line);
}
.ins__scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 28px;
}
.ins__sec {
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
}
.ins__sec:last-child {
  border-bottom: none;
}
.ins__h {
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
.ins__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}
.preset {
  padding: 5px 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper-2);
  color: var(--ink-600);
  font-size: 10px;
  text-align: left;
  cursor: pointer;
}
.preset:hover {
  border-color: var(--accent-line);
}
.preset.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-weight: 600;
}
.ins__dim {
  margin: 6px 0 0;
  color: var(--ink-500);
  font-size: 10px;
  line-height: 1.55;
}
.ins__dim--tight {
  margin-top: 4px;
}
.ins__tex {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  color: var(--ink-700);
  font-size: 11px;
  line-height: 1.6;
}
.ins__label {
  display: block;
  margin: 4px 0 4px;
  font-size: 10px;
  color: var(--ink-500);
}
.ins__row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 5px;
}
.ins__row--wrap {
  flex-wrap: wrap;
}
.ins__num {
  flex: 1;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper);
  color: var(--ink-800);
  font-size: 11px;
}
.pill {
  padding: 2px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--paper-2);
  color: var(--ink-600);
  font-size: 9.5px;
  font-family: var(--font-mono);
  cursor: pointer;
}
.pill.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.ins__kv {
  margin-top: 8px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  overflow: hidden;
}
.ins__kv-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  font-size: 10.5px;
  color: var(--ink-600);
  border-bottom: 1px solid var(--line-soft);
}
.ins__kv-row:last-child {
  border-bottom: none;
}
.ins__kv-row--em {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
  font-weight: 600;
}
.ins__mini {
  margin-left: 5px;
  color: var(--ink-400);
  font-size: 8.5px;
  font-style: normal;
}
.ins__note {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.5;
  color: var(--ink-500);
}
.ins__note.is-ok {
  color: var(--ok);
}
.ins__note.is-warn {
  color: var(--warn);
}
.ins__note.is-danger {
  color: var(--danger);
}
.ins__warn {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
.ins__bullets {
  margin: 6px 0 0;
  padding-left: 15px;
  color: var(--ink-600);
  font-size: 10px;
  line-height: 1.65;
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
.verdict.is-bad {
  background: var(--danger-soft);
  color: var(--danger);
}
.viol {
  margin: 5px 0 0;
  padding-left: 16px;
  color: var(--danger);
  font-size: 9.5px;
  font-family: var(--font-mono);
  line-height: 1.6;
}
.ins__toggle {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding: 2px 0;
  border: none;
  background: none;
  color: var(--ink-700);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-align: left;
  cursor: pointer;
}
.tbl {
  width: 100%;
  margin-top: 6px;
  border-collapse: collapse;
  font-size: 9.5px;
}
.tbl th {
  padding: 3px 4px;
  border-bottom: 1px solid var(--line);
  color: var(--ink-400);
  font-weight: 600;
  text-align: left;
}
.tbl td {
  padding: 3px 4px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--ink-700);
}
.tbl tr.is-tail td {
  background: var(--accent-soft-2);
}
.tbl__dim {
  color: var(--ink-400);
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
