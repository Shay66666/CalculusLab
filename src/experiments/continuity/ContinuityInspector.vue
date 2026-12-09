<script setup>
/**
 * 连续性检查面板。
 *
 * 一条纪律：**三个连续条件逐条显示通过 / 不通过**，不只给一个总结论。
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { DISCONTINUITY_CLASS, fmt } from '@/core/continuity'

const props = defineProps({ api: { type: Object, required: true } })

const {
  cases,
  caseId,
  caseDef,
  setCase,
  view,
  setView,
  f,
  state,
  originalState,
  disc,
  patched,
  patchInput,
  enablePatch,
  disablePatch,
  applySuggestedPatch,
  singlePointCheck,
  radius,
  setRadius,
  scan,
  ivtPresets,
  ivtPreset,
  setIvtPreset,
  ivtCur,
  ivtC,
  ivtResult,
  evtPresets,
  evtPreset,
  setEvtPreset,
  evtCur,
  evtResult
} = props.api

const patchInputRef = computed({
  get: () => patchInput.value,
  set: (v) => {
    patchInput.value = v
  }
})

const statusInfo = computed(() => {
  const s = state.value?.status
  if (s === 'continuous') return { tone: 'ok', label: '连续' }
  if (s === 'right-continuous') return { tone: 'ok', label: '右连续（定义域端点）' }
  if (s === 'left-continuous') return { tone: 'ok', label: '左连续（定义域端点）' }
  if (s === 'undefined') return { tone: 'dim', label: '该点不在定义域内' }
  return { tone: 'danger', label: '不连续' }
})

/** 三个条件 */
const conditions = computed(() => {
  const s = state.value
  if (!s) return []
  return [
    {
      n: 1,
      title: 'f(x₀) 有定义',
      ok: s.condition1,
      detail: s.defined ? `f(x₀) = ${fmt(s.at)}` : 'f(x₀) 无定义（或为 NaN）'
    },
    {
      n: 2,
      title: s.domainEndpoint ? '该侧极限存在且有限' : '双侧极限存在且有限',
      ok: s.condition2,
      detail: s.domainEndpoint
        ? `${s.domainEndpoint === 'left' ? '右' : '左'}极限 = ${s.limitValue === null ? '不存在' : fmt(s.limitValue)}`
        : `双侧极限 = ${s.limitValue === null ? '不存在' : fmt(s.limitValue)}`
    },
    {
      n: 3,
      title: '极限等于函数值',
      ok: s.condition3,
      detail: s.condition1 && s.condition2 ? `|${fmt(s.limitValue)} − ${fmt(s.at)}| 是否在容差内` : '前两条未满足'
    }
  ]
})

const kindInfo = computed(() => {
  const d = disc.value
  if (!d) return null
  const toneMap = { removable: 'ok', jump: 'warn', infinite: 'danger', oscillatory: 'danger', unknown: 'dim' }
  return { label: d.label, cls: DISCONTINUITY_CLASS[d.kind], tone: toneMap[d.kind] ?? 'dim' }
})

const viewOptions = [
  { key: 'continuity', label: '连续与间断' },
  { key: 'ivt', label: '介值定理' },
  { key: 'evt', label: '最值定理' }
]
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 视图切换 -->
      <section class="ins__sec">
        <div class="seg seg--full">
          <button
            v-for="v in viewOptions"
            :key="v.key"
            type="button"
            class="seg__btn"
            :class="{ 'is-on': view === v.key }"
            @click="setView(v.key)"
          >
            {{ v.label }}
          </button>
        </div>
      </section>

      <!-- ============ 连续与间断 ============ -->
      <template v-if="view === 'continuity'">
        <section class="ins__sec">
          <h3 class="ins__h">函数与考察点</h3>
          <div class="ins__grid">
            <button
              v-for="c in cases"
              :key="c.id"
              type="button"
              class="preset"
              :class="{ 'is-on': caseId === c.id }"
              @click="setCase(c.id)"
            >
              {{ c.name }}
            </button>
          </div>
          <p class="ins__dim ins__dim--tight">{{ caseDef.goal }}</p>
        </section>

        <!-- 三个条件 -->
        <section class="ins__sec">
          <h3 class="ins__h">
            连续性的三个条件
            <span class="chip chip--xs" :class="`chip--${statusInfo.tone}`">{{ statusInfo.label }}</span>
          </h3>
          <ul class="cond">
            <li v-for="c in conditions" :key="c.n" class="cond__item" :class="c.ok ? 'is-ok' : 'is-bad'">
              <Icon :name="c.ok ? 'check' : 'alert'" :size="12" class="cond__icon" />
              <div class="cond__body">
                <p class="cond__title">{{ c.n }}. {{ c.title }}</p>
                <p class="cond__detail mono">{{ c.detail }}</p>
              </div>
            </li>
          </ul>
          <p class="ins__note">{{ state?.note }}</p>
        </section>

        <!-- 间断点分类 -->
        <section v-if="kindInfo" class="ins__sec">
          <h3 class="ins__h">间断点类型</h3>
          <div class="verdict" :class="`is-${kindInfo.tone}`">
            <Icon name="alert" :size="13" />
            <span>{{ kindInfo.label }}（{{ kindInfo.cls }}）</span>
          </div>
          <p class="ins__note">{{ disc?.note }}</p>
          <p class="ins__dim ins__dim--tight">
            本实验采用的约定：第一类 = 可去 + 跳跃（两侧极限都存在）；第二类 = 无穷 + 振荡 + 无法判断。
          </p>
        </section>

        <!-- 补定义 -->
        <section class="ins__sec">
          <h3 class="ins__h">补定义（只改 x₀ 这一个点）</h3>
          <div class="ins__row">
            <label class="chk">
              <input type="checkbox" :checked="patched" @change="patched ? disablePatch() : enablePatch(originalState?.limitValue)" />
              <span>启用补定义</span>
            </label>
          </div>
          <div v-if="patched" class="ins__row">
            <input
              v-model="patchInputRef"
              class="ins__num mono"
              type="text"
              inputmode="decimal"
              placeholder="留空 = 该点无定义"
            />
            <button class="btn btn--sm btn--ghost" type="button" @click="applySuggestedPatch">填入极限值</button>
          </div>
          <p v-if="patched && singlePointCheck" class="ins__note" :class="singlePointCheck.singlePointOnly ? 'is-ok' : 'is-bad'">
            {{ singlePointCheck.note }}
          </p>
          <p v-if="disc && !disc.fixableByRedefinition" class="ins__warn">
            这是{{ disc.label }}：只改一个点的函数值<b>无法</b>修好它。要恢复连续必须改函数本身。
          </p>
        </section>

        <!-- 间顿点候选 -->
        <section class="ins__sec">
          <h3 class="ins__h">区间内的间断点候选</h3>
          <p class="ins__note">{{ scan.note }}</p>
          <ul v-if="scan.items.length" class="scanlist">
            <li v-for="(it, i) in scan.items.slice(0, 6)" :key="i">
              x ≈ {{ fmt(it.limitValue ?? NaN, 4) }} · {{ it.label }}
            </li>
          </ul>
        </section>

        <!-- 视窗 -->
        <section class="ins__sec">
          <h3 class="ins__h">视窗</h3>
          <div class="ins__row">
            <span class="ins__label ins__label--inline">半宽</span>
            <input
              class="ins__range"
              type="range"
              min="0.02"
              max="4"
              step="0.02"
              :value="radius"
              @input="setRadius(Number($event.target.value))"
            />
            <span class="mono ins__dim">±{{ fmt(radius, 3) }}</span>
          </div>
        </section>
      </template>

      <!-- ============ 介值定理 ============ -->
      <template v-else-if="view === 'ivt'">
        <section class="ins__sec">
          <h3 class="ins__h">介值定理</h3>
          <p class="ins__tex">
            若 f 在闭区间 [a, b] 上连续，则 f 能取到 f(a) 与 f(b) 之间的<b>一切</b>值。
          </p>
          <p class="ins__dim ins__dim--tight">
            条件：① 闭区间；② 连续。结论是<b>存在性</b> —— 不保证唯一，也不要求单调。
          </p>
          <div class="ins__grid">
            <button
              v-for="p in ivtPresets"
              :key="p.id"
              type="button"
              class="preset"
              :class="{ 'is-on': ivtPreset === p.id }"
              @click="setIvtPreset(p.id)"
            >
              {{ p.name }}
            </button>
          </div>
          <p class="ins__dim ins__dim--tight">{{ ivtCur.note }}</p>
        </section>

        <section class="ins__sec">
          <h3 class="ins__h">取 c 的值</h3>
          <div class="ins__row">
            <span class="mono">c =</span>
            <input v-model.number="ivtC" class="ins__num mono" type="number" step="0.1" />
          </div>
          <div class="ins__kv">
            <div class="ins__kv-row">
              <span>区间 [a, b]</span>
              <span class="mono">[{{ fmt(ivtCur.a, 3) }}, {{ fmt(ivtCur.b, 3) }}]</span>
            </div>
            <div class="ins__kv-row">
              <span>值域 [m, M]</span>
              <span class="mono">[{{ fmt(ivtResult.m, 4) }}, {{ fmt(ivtResult.M, 4) }}]</span>
            </div>
            <div class="ins__kv-row ins__kv-row--em">
              <span>满足 f(x) = c 的点</span>
              <span class="mono">{{ ivtResult.ok ? ivtResult.roots.map((r) => fmt(r, 4)).join('、') : '无' }}</span>
            </div>
          </div>
          <p class="ins__note">{{ ivtResult.note }}</p>
        </section>
      </template>

      <!-- ============ 最值定理 ============ -->
      <template v-else>
        <section class="ins__sec">
          <h3 class="ins__h">最值定理</h3>
          <p class="ins__tex">
            若 f 在闭区间 [a, b] 上连续，则 f 在该区间上<b>一定取到</b>最大值与最小值。
          </p>
          <p class="ins__dim ins__dim--tight">
            这只是充分条件：不连续的函数也可能有最值。但「连续 + 闭区间」两条都去掉，就一定有反例。
          </p>
          <div class="ins__grid">
            <button
              v-for="p in evtPresets"
              :key="p.id"
              type="button"
              class="preset"
              :class="{ 'is-on': evtPreset === p.id }"
              @click="setEvtPreset(p.id)"
            >
              {{ p.name }}
            </button>
          </div>
          <p class="ins__dim ins__dim--tight">{{ evtCur.note }}</p>
        </section>

        <section class="ins__sec">
          <h3 class="ins__h">最大值与最小值</h3>
          <div class="ins__kv">
            <div class="ins__kv-row">
              <span>最小值</span>
              <span class="mono">
                {{ evtResult.min ? `f(${fmt(evtResult.min.x, 4)}) = ${fmt(evtResult.min.y, 5)}` : '取不到' }}
              </span>
            </div>
            <div class="ins__kv-row ins__kv-row--em">
              <span>最大值</span>
              <span class="mono">
                {{ evtResult.max ? `f(${fmt(evtResult.max.x, 4)}) = ${fmt(evtResult.max.y, 5)}` : '取不到' }}
              </span>
            </div>
          </div>
          <p class="ins__note">{{ evtResult.note }}</p>
        </section>
      </template>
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
.seg {
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: var(--paper-3);
}
.seg--full .seg__btn {
  flex: 1;
  height: 22px;
  border-radius: 5px;
  font-size: 9.5px;
  color: var(--ink-500);
}
.seg--full .seg__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}
.ins__grid {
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
.cond {
  margin: 0;
  padding: 0;
  list-style: none;
}
.cond__item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 7px;
  margin-bottom: 3px;
  border-radius: var(--r-xs);
  border: 1px solid var(--line-soft);
}
.cond__item.is-ok {
  background: var(--ok-soft);
  border-color: transparent;
}
.cond__item.is-bad {
  background: var(--danger-soft);
  border-color: transparent;
}
.cond__icon {
  flex: none;
  margin-top: 1px;
}
.cond__item.is-ok .cond__icon {
  color: var(--ok);
}
.cond__item.is-bad .cond__icon {
  color: var(--danger);
}
.cond__title {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-700);
}
.cond__detail {
  margin: 2px 0 0;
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
.verdict.is-dim {
  background: var(--paper-3);
  color: var(--ink-500);
}
.ins__row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 5px;
  flex-wrap: wrap;
}
.chk {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: var(--ink-600);
  cursor: pointer;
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
.ins__range {
  flex: 1;
  min-width: 0;
}
.ins__label {
  display: block;
  margin: 6px 0 3px;
  font-size: 10px;
  color: var(--ink-500);
}
.ins__label--inline {
  margin: 0;
  white-space: nowrap;
}
.ins__kv {
  margin-top: 6px;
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
.ins__dim {
  margin: 6px 0 0;
  color: var(--ink-500);
  font-size: 10px;
  line-height: 1.55;
}
.ins__dim--tight {
  margin-top: 4px;
}
.ins__note {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--ink-600);
}
.ins__note.is-ok {
  color: var(--ok);
}
.ins__note.is-bad {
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
.ins__tex {
  margin: 4px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  color: var(--ink-700);
  font-size: 10.5px;
  line-height: 1.6;
}
.scanlist {
  margin: 5px 0 0;
  padding-left: 16px;
  font-size: 9.5px;
  color: var(--ink-600);
  font-family: var(--font-mono);
  line-height: 1.6;
}
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
