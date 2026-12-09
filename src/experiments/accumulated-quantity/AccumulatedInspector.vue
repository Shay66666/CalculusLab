<script setup>
/**
 * 累积量与总量检查面板。
 *
 * 核心：**四个量分行显示，名字与单位跟着情景走**。
 *  正向累积 / 反向累积 / 净变化量 / 累计总量
 * 界面上绝不把它们合并成一个「总量」。
 */
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

const props = defineProps({ api: { type: Object, required: true } })

const {
  cases,
  caseId,
  currentCase,
  applyCase,
  presetId,
  currentPreset,
  applyPreset,
  params,
  setParam,
  resetParams,
  cursor,
  snapshot,
  rateNow,
  comparison,
  boundary,
  records,
  recordsMixed,
  addRecord,
  clearRecords,
  removeRecord
} = props.api

const fmt = (v, d = 4) => formatNumber(v, d)
const recordOpen = ref(true)

const units = computed(() => currentCase.value.units ?? {})
const isLinkOnly = computed(() => Boolean(currentCase.value.isLinkOnly))

const statusTone = computed(() => {
  const s = snapshot.value?.status
  if (s === 'ok') return { tone: 'ok', label: '可计算' }
  if (s === 'coarse') return { tone: 'warn', label: '精度受限' }
  if (s === 'invalid') return { tone: 'danger', label: '积分失败' }
  if (s === 'exhausted') return { tone: 'danger', label: '求值预算耗尽' }
  if (s === 'out-of-range') return { tone: 'warn', label: '超出范围' }
  return { tone: 'dim', label: '—' }
})

/** 四个量的展示行 */
const quantityRows = computed(() => {
  const s = snapshot.value
  const c = currentCase.value
  if (!s || !c) return []
  const u = units.value.amount ?? ''
  return [
    { key: 'A0', label: '初始量 A₀', value: s.A0, unit: u, tone: 'neutral' },
    { key: 'positive', label: c.positiveName ?? '正向累积量', value: s.positive, unit: u, tone: 'pos' },
    { key: 'negativeAbs', label: c.negativeName ?? '反向累积量', value: s.negativeAbs, unit: u, tone: 'neg' },
    { key: 'net', label: c.netName ?? '净变化量', value: s.net, unit: u, tone: 'net' },
    { key: 'gross', label: c.grossName ?? '累计总量', value: s.gross, unit: u, tone: 'gross' },
    { key: 'current', label: `${c.symbolLabel}（当前物理量）`, value: s.current, unit: u, tone: 'current' }
  ]
})

const identity = computed(() => {
  const s = snapshot.value
  if (!s || !Number.isFinite(s.net) || !Number.isFinite(s.gross)) return null
  return {
    ok: s.identityHolds !== false,
    net: s.net,
    pos: s.positive,
    negAbs: s.negativeAbs
  }
})

const recordHeaders = computed(() => [
  units.value.axisLabel?.replace(' / ', ' / ') ?? 't',
  currentCase.value.rateLabel ?? 'q',
  currentCase.value.netName ?? '净',
  currentCase.value.grossName ?? '总'
])
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 案例 -->
      <CollapseSection title="教学案例" :open="true">
        <div class="ins__body">
          <div class="preset">
            <button
              v-for="c in cases"
              :key="c.id"
              type="button"
              class="preset__item"
              :class="{ 'is-active': c.id === caseId }"
              @click="applyCase(c.id)"
            >
              <span class="preset__name">{{ c.short }}</span>
              <span class="preset__tag">{{ c.tag }}</span>
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 预设 -->
      <CollapseSection v-if="!isLinkOnly" :title="`${currentCase.short} · 预设`" :open="true">
        <div class="ins__body">
          <div class="preset">
            <button
              v-for="p in currentCase.presets"
              :key="p.id"
              type="button"
              class="preset__item preset__item--compact"
              :class="{ 'is-active': p.id === presetId }"
              @click="applyPreset(p.id)"
            >
              <span class="preset__name">{{ p.name }}</span>
              <span class="preset__tag">{{ p.tag }}</span>
            </button>
          </div>
          <p v-if="currentPreset?.note" class="ins__dim ins__dim--tight">{{ currentPreset.note }}</p>
        </div>
      </CollapseSection>

      <!-- 参数 -->
      <CollapseSection v-if="!isLinkOnly && (currentCase.paramSchemaFor?.(currentPreset) ?? []).length" title="参数" :open="true">
        <div class="ins__body">
          <ParamSlider
            v-for="item in currentCase.paramSchemaFor(currentPreset)"
            :key="`${currentCase.id}-${item.key}`"
            :model-value="params[item.key]"
            :label="item.label"
            :min="item.min"
            :max="item.max"
            :step="item.step"
            :precision="item.step < 0.1 ? 2 : 0"
            :hint="item.unit"
            @update:model-value="setParam(item.key, $event)"
          />
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="resetParams()">
              <Icon name="restart" :size="13" />
              恢复默认参数
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 当前读数 -->
      <CollapseSection v-if="!isLinkOnly" title="当前读数" :open="true">
        <div class="ins__body">
          <div class="status" :class="`status--${statusTone.tone}`">
            <span class="status__label">{{ statusTone.label }}</span>
            <span v-if="snapshot?.note" class="status__note">{{ snapshot.note }}</span>
          </div>

          <dl class="readout">
            <div class="readout__row">
              <dt>{{ units.axis === 'm' ? '位移 x' : '时间 t' }}</dt>
              <dd class="mono">{{ fmt(cursor, 3) }} {{ units.axis }}</dd>
            </div>
            <div class="readout__row">
              <dt>{{ currentCase.rateLabel }}</dt>
              <dd class="mono">
                {{ rateNow?.ok ? `${fmt(rateNow.value, 4)} ${units.rate}` : '不可用' }}
              </dd>
            </div>
          </dl>

          <p v-if="boundary" class="ins__warn">{{ boundary.note }}</p>
        </div>
      </CollapseSection>

      <!-- 四个量 -->
      <CollapseSection v-if="!isLinkOnly" title="累积量的四个侧面" :open="true">
        <div class="ins__body">
          <div class="quants">
            <div v-for="r in quantityRows" :key="r.key" class="quants__row" :class="`is-${r.tone}`">
              <span class="quants__label">{{ r.label }}</span>
              <span class="quants__value mono">{{ Number.isFinite(r.value) ? fmt(r.value, 5) : '—' }}</span>
              <span class="quants__unit mono">{{ r.unit }}</span>
            </div>
          </div>

          <div v-if="identity" class="identity" :class="{ 'identity--bad': !identity.ok }">
            <span class="mono">
              {{ currentCase.netName }} = {{ currentCase.positiveName }} − {{ currentCase.negativeName }}
            </span>
            <span class="mono identity__num">
              {{ fmt(identity.net, 5) }} = {{ fmt(identity.pos, 5) }} − {{ fmt(identity.negAbs, 5) }}
            </span>
          </div>

          <p class="ins__dim ins__dim--tight">
            <strong>净变化量</strong>可以增大、减小、甚至回到 0；
            <strong>累计总量</strong>（∫|q|du）只增不减。两者只有在变化率不变号时才相等。
          </p>
        </div>
      </CollapseSection>

      <!-- 解析 vs 数值 -->
      <CollapseSection v-if="!isLinkOnly" title="解析与独立数值积分" :open="false">
        <div class="ins__body">
          <table v-if="comparison && comparison.length" class="tbl">
            <thead>
              <tr>
                <th>量</th>
                <th>解析</th>
                <th>数值积分</th>
                <th>相对偏差</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in comparison" :key="r.key">
                <td class="tbl__label">{{ r.label }}</td>
                <td class="mono">{{ r.exact === null ? '—' : fmt(r.exact, 6) }}</td>
                <td class="mono">{{ r.numeric === null ? '—' : fmt(r.numeric, 6) }}</td>
                <td class="mono" :class="{ 'is-warn': r.rel !== null && r.rel > 1e-5 }">
                  {{ r.rel === null ? '—' : `${(r.rel * 100).toFixed(5)} %` }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">这个预设没有提供解析原函数，只显示数值结果。</p>
          <p class="ins__dim ins__dim--tight">
            解析一侧是手推的原函数，数值一侧直接对变化率函数做自适应 Simpson 积分 ——
            两条路径不共享任何一步计算。数值误差来自截断与舍入，界面上给的是<b>估计</b>，不是严格误差界。
          </p>
        </div>
      </CollapseSection>

      <!-- 记录 -->
      <CollapseSection v-if="!isLinkOnly" title="实验数据记录" :open="recordOpen">
        <template #extra>
          <span class="ins__badge">{{ records.length }} 行</span>
        </template>
        <div class="ins__body">
          <div class="ins__row">
            <button class="btn btn--sm btn--primary" type="button" @click="addRecord()">
              <Icon name="plus" :size="13" />
              记录当前点
            </button>
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!records.length" @click="clearRecords()">
              清空
            </button>
          </div>
          <p v-if="recordsMixed" class="ins__warn">
            这批记录跨了不同的案例 / 预设 / 参数。每行都带自己的参数快照。
          </p>
          <table v-if="records.length" class="tbl tbl--rec">
            <thead>
              <tr>
                <th v-for="h in recordHeaders" :key="h">{{ h }}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in records" :key="`r-${i}`">
                <td class="mono">{{ fmt(r.u, 3) }}</td>
                <td class="mono">{{ fmt(r.rate, 3) }}</td>
                <td class="mono">{{ fmt(r.net, 4) }}</td>
                <td class="mono">{{ fmt(r.gross, 4) }}</td>
                <td>
                  <button class="tbl__x" type="button" title="删除这一行" @click="removeRecord(i)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">还没有记录。拖动游标到关心的位置，点「记录当前点」。</p>
        </div>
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
}

.ins__body {
  padding: 10px 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ins__row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ins__dim {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--ink-400);
}

.ins__dim--tight {
  margin-top: 2px;
}

.ins__badge {
  font-size: 9.5px;
  color: var(--ink-400);
  font-family: var(--font-mono);
}

.ins__warn {
  margin: 0;
  padding: 6px 8px;
  border-radius: var(--r-sm);
  background: #fff7e6;
  border-left: 3px solid var(--warn);
  font-size: 10px;
  line-height: 1.6;
  color: #8a5a12;
}

.status {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 9px;
  border-radius: var(--r-sm);
  background: var(--ok-soft);
  border-left: 3px solid var(--ok);
}

.status__label {
  font-size: 11px;
  font-weight: 600;
  color: #1f6b3a;
}

.status__note {
  font-size: 10px;
  line-height: 1.55;
  color: var(--ink-600);
}

.status--warn {
  background: #fff7e6;
  border-left-color: var(--warn);
}

.status--warn .status__label {
  color: #8a5a12;
}

.status--danger {
  background: var(--danger-soft);
  border-left-color: var(--danger);
}

.status--danger .status__label {
  color: var(--danger);
}

.status--dim {
  background: var(--paper-3);
  border-left-color: var(--ink-300);
}

.preset {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.preset__item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 6px 8px;
  border-radius: var(--r-sm);
  border: 1px solid transparent;
  text-align: left;
}

.preset__item--compact {
  padding: 4px 7px;
}

.preset__item:hover {
  background: var(--paper-3);
}

.preset__item.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.preset__name {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-700);
}

.preset__item.is-active .preset__name {
  color: var(--accent-ink);
}

.preset__tag {
  font-size: 9.5px;
  color: var(--ink-400);
}

.readout {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.readout__row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 11px;
  color: var(--ink-500);
}

.readout__row dd {
  margin: 0;
  color: var(--ink-800);
  font-size: 11px;
}

/* 四个量 */
.quants {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.quants__row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 4px;
  font-size: 11px;
  background: var(--paper-3);
}

.quants__label {
  flex: 1;
  color: var(--ink-600);
  font-size: 10.5px;
}

.quants__value {
  color: var(--ink-900);
  font-weight: 600;
}

.quants__unit {
  min-width: 42px;
  text-align: right;
  font-size: 9.5px;
  color: var(--ink-400);
}

.quants__row.is-pos {
  background: rgba(47, 95, 224, 0.09);
}

.quants__row.is-neg {
  background: rgba(232, 89, 12, 0.09);
}

.quants__row.is-gross {
  background: rgba(232, 89, 12, 0.14);
}

.quants__row.is-current {
  background: var(--accent-soft);
}

.identity {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 5px 8px;
  border-radius: var(--r-sm);
  background: var(--ok-soft);
  font-size: 9.5px;
  color: #1f6b3a;
}

.identity--bad {
  background: var(--danger-soft);
  color: var(--danger);
}

.identity__num {
  font-size: 10px;
  font-weight: 600;
}

.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}

.tbl th {
  text-align: right;
  font-weight: 500;
  color: var(--ink-400);
  padding: 3px 4px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.tbl th:first-child,
.tbl td:first-child {
  text-align: left;
}

.tbl td {
  padding: 3px 4px;
  text-align: right;
  color: var(--ink-700);
  border-bottom: 1px solid var(--line-soft);
  white-space: nowrap;
}

.tbl__label {
  font-size: 9.5px;
  color: var(--ink-500);
  white-space: normal;
}

.tbl td.is-warn {
  color: var(--warn);
}

.tbl--rec td,
.tbl--rec th {
  font-size: 9.5px;
  padding: 2px 3px;
}

.tbl__x {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  color: var(--ink-400);
  font-size: 12px;
  line-height: 1;
}

.tbl__x:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

@media (max-width: 1100px) {
  .ins {
    border-left: none;
    flex: 1 1 auto;
    width: 100%;
    max-width: 100%;
  }
}
</style>
