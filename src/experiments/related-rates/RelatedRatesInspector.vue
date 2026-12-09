<script setup>
/**
 * 相关变化率检查面板：案例、参数、读数、变化率对照、记录。
 *
 * 全局面板的一条纪律：**解析值与数值值分行显示，并注明各自来源**。
 * 模型边界（注满 / 空界 / 越界）必须显式呈现，不能吞掉。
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
  params,
  setParam,
  resetParams,
  constraintNote,
  t,
  tMax,
  limitEnd,
  state,
  analytic,
  numeric,
  rateComparison,
  rates,
  records,
  recordsMixed,
  addRecord,
  clearRecords,
  removeRecord,
  downloadCsv
} = props.api

const fmt = (v, d = 4) => formatNumber(v, d)
const recordOpen = ref(true)

const statusText = computed(() => {
  const s = state.value?.status
  if (s === 'ok') return { tone: 'ok', label: '模型有效' }
  if (s === 'capped') return { tone: 'warn', label: '已达边界（截断延拓）' }
  if (s === 'kink') return { tone: 'warn', label: '恰好到达边界：该点无导数' }
  if (s === 'singular') return { tone: 'danger', label: '变化率无界' }
  if (s === 'out-of-range') return { tone: 'danger', label: '超出适用范围' }
  return { tone: 'dim', label: '无定义' }
})

/** 主量的当前值与单位 */
const primaryReadout = computed(() => {
  const c = currentCase.value
  const s = state.value
  if (!s) return null
  if (c.id === 'shadow') return { label: '影长 y', value: s.y, unit: c.units.length }
  if (c.id === 'dilution') return { label: '浓度 C', value: s.C, unit: `g/${c.units.volume}` }
  return { label: '水位 h', value: s.h, unit: c.units.length }
})

/** 每个案例额外要显示的辅助量 */
const extraRows = computed(() => {
  const c = currentCase.value
  const s = state.value
  if (!s) return []
  const rows = []
  if (c.id === 'cylinder' || c.id === 'cone') {
    rows.push({ label: '体积 V', value: s.V, unit: c.units.volume })
    rows.push({ label: '底面积', value: c.id === 'cylinder' ? s.area : (s.r ? Math.PI * s.r * s.r : null), unit: c.units.area })
    if (c.id === 'cone') rows.push({ label: '水面半径 r', value: s.r, unit: c.units.length })
    if (Number.isFinite(s.fillTime)) rows.push({ label: '注满时刻', value: s.fillTime, unit: 's' })
  } else if (c.id === 'shadow') {
    rows.push({ label: '行人距离 x', value: s.x, unit: c.units.length })
    rows.push({ label: '影子末端 x+y', value: s.tip, unit: c.units.length })
    rows.push({ label: '比例 κ = h/(H−h)', value: s.ratio, unit: '—', plain: true })
  } else {
    rows.push({ label: '体积 V', value: s.V, unit: c.units.volume })
    rows.push({ label: '溶质质量 M', value: s.M, unit: 'g' })
    rows.push({ label: '初始浓度 C₀', value: s.C0, unit: `g/${c.units.volume}` })
  }
  return rows
})

const limited = computed(() => {
  const end = limitEnd.value
  return Number.isFinite(end) && t.value > end
})

function rateDisplay(row) {
  if (row.exact === null && row.numeric === null) return '—'
  return null
}

const recordHeaders = computed(() => ['t / s', currentCase.value.symbolLabel ?? '量', currentCase.value.primaryRateLabel ?? '变化率', '状态'])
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

      <!-- 参数 -->
      <CollapseSection title="模型参数" :open="true">
        <div class="ins__body">
          <ParamSlider
            v-for="item in currentCase.paramSchema"
            :key="`${currentCase.id}-${item.key}`"
            :model-value="params[item.key]"
            :label="item.label"
            :min="item.min"
            :max="item.max"
            :step="item.step"
            :precision="item.step < 0.1 ? 2 : item.step < 1 ? 1 : 0"
            :hint="item.unit"
            @update:model-value="setParam(item.key, $event)"
          />
          <p v-if="constraintNote" class="ins__warn">{{ constraintNote }}</p>
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="resetParams()">
              <Icon name="restart" :size="13" />
              恢复默认参数
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 当前读数 -->
      <CollapseSection title="当前读数" :open="true">
        <div class="ins__body">
          <div class="status" :class="`status--${statusText.tone}`">
            <span class="status__label">{{ statusText.label }}</span>
            <span v-if="state?.note" class="status__note">{{ state.note }}</span>
          </div>

          <dl class="readout">
            <div class="readout__row">
              <dt>时间 t</dt>
              <dd class="mono">{{ fmt(t, 3) }} s</dd>
            </div>
            <div v-if="primaryReadout" class="readout__row">
              <dt>{{ primaryReadout.label }}</dt>
              <dd class="mono">{{ fmt(primaryReadout.value, 4) }} {{ primaryReadout.unit }}</dd>
            </div>
            <div v-for="r in extraRows" :key="r.label" class="readout__row">
              <dt>{{ r.label }}</dt>
              <dd class="mono">{{ fmt(r.value, 4) }}{{ r.plain ? '' : ` ${r.unit}` }}</dd>
            </div>
          </dl>

          <p v-if="limited" class="ins__warn">
            当前时刻 t = {{ fmt(t, 2) }} s 已经超过模型的适用上限
            （{{ fmt(limitEnd, 2) }} s）。读数只表示「模型在边界上的状态」，不是真实会继续发生的事。
          </p>
        </div>
      </CollapseSection>

      <!-- 变化率 -->
      <CollapseSection title="变化率（含方向与单位）" :open="true">
        <div class="ins__body">
          <div class="rates">
            <div v-for="r in rates" :key="r.key" class="rates__row">
              <span class="rates__label">{{ r.label }}</span>
              <span class="rates__value mono" :class="{ 'is-neg': r.value !== null && r.value < 0 }">
                <template v-if="r.infinite">无界（±∞）</template>
                <template v-else-if="r.value === null">—</template>
                <template v-else>{{ fmt(r.value, 8) }}</template>
              </span>
              <span class="rates__unit mono">{{ r.unit }}</span>
            </div>
          </div>
          <p v-if="state?.status === 'kink' && state.oneSided" class="ins__warn">
            这一刻正好在边界上：左侧 {{ fmt(state.oneSided.leftDhdt, 4) }}、右侧
            {{ fmt(state.oneSided.rightDhdt, 4) }}。两侧不等，所以<b>该点没有导数</b>；
            上面显示的是左值（模型内），不是跨界中心差商。
          </p>
          <p class="ins__dim ins__dim--tight">
            正负号就是方向：正值表示这个量在增大，负值表示在减小。单位不一致的量不能直接比较大小。
          </p>
        </div>
      </CollapseSection>

      <!-- 解析 vs 数值 -->
      <CollapseSection title="解析值与独立数值差分" :open="true">
        <div class="ins__body">
          <table class="tbl">
            <thead>
              <tr>
                <th>量</th>
                <th>解析</th>
                <th>数值差分</th>
                <th>相对偏差</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rateComparison" :key="row.key">
                <td class="tbl__label">{{ row.label }}</td>
                <td class="mono">{{ row.exact === null ? '—' : fmt(row.exact, 8) }}</td>
                <td class="mono">{{ row.numeric === null ? '—' : fmt(row.numeric, 8) }}</td>
                <td class="mono" :class="{ 'is-warn': row.rel !== null && row.rel > 1e-4 }">
                  {{ row.rel === null ? '—' : `${(row.rel * 100).toFixed(4)} %` }}
                </td>
              </tr>
            </tbody>
          </table>
          <p class="ins__dim ins__dim--tight">
            解析值来自手推公式；数值值来自对状态曲线做中心差分 —— 两条路径不共享任何一步计算。
            数值一侧的误差受步长与舍入共同影响，这里给的是<b>误差估计</b>，不是严格误差界。
          </p>
          <p v-if="numeric && numeric.note" class="ins__dim ins__dim--tight">{{ numeric.note }}</p>
          <p v-if="numeric && numeric.method" class="ins__dim ins__dim--tight">
            当前采用：{{ numeric.method }}{{ numeric.h ? `，步长 ${numeric.h.toExponential(2)} s` : '' }}
          </p>
          <p v-if="state?.status === 'singular'" class="ins__warn">
            该时刻解析值无界，数值差分只能给出有限的逼近值 —— 两者「不符」是必然的，不是算错了。
          </p>
        </div>
      </CollapseSection>

      <!-- 记录 -->
      <CollapseSection title="实验数据记录" :open="recordOpen">
        <template #extra>
          <span class="ins__badge">{{ records.length }} 行</span>
        </template>
        <div class="ins__body">
          <div class="ins__row">
            <button class="btn btn--sm btn--primary" type="button" @click="addRecord()">
              <Icon name="plus" :size="13" />
              记录当前时刻
            </button>
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!records.length" @click="downloadCsv()">
              <Icon name="download" :size="13" />
              导出 CSV
            </button>
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!records.length" @click="clearRecords()">
              清空
            </button>
          </div>
          <p v-if="recordsMixed" class="ins__warn">
            这批记录跨了不同的案例 / 参数。每行都带自己的参数快照，导出的 CSV 会按组分别标注。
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
                <td class="mono">{{ fmt(r.t, 3) }}</td>
                <td class="mono">{{ fmt(r.primary, 4) }}</td>
                <td class="mono">{{ fmt(r.rate, 5) }}</td>
                <td class="tbl__label">{{ r.status }}</td>
                <td>
                  <button class="tbl__x" type="button" title="删除这一行" @click="removeRecord(i)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">还没有记录。拖动时间条到关心的时刻，点「记录当前时刻」。</p>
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
  /* 右侧面板固定宽度，绝不抢中央绘图区的空间（v0.4.3 修复）。
     没有这一条时，作为 flex 子项的 .ins 会被内容撑开，
     实测在 1440 宽度下吃掉了 888px，中央舞台只剩 282px。 */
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

/* 状态条 */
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

/* 预设 */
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

/* 读数 */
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

/* 变化率 */
.rates {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.rates__row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
}

.rates__label {
  flex: 1;
  color: var(--ink-500);
}

.rates__value {
  color: var(--ink-800);
  font-weight: 600;
}

.rates__value.is-neg {
  color: var(--curve-2);
}

.rates__unit {
  min-width: 62px;
  text-align: right;
  font-size: 9.5px;
  color: var(--ink-400);
}

/* 表格 */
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
    /* 窄屏上面板改为整行下沉，不再固定宽度 */
    flex: 1 1 auto;
    width: 100%;
    max-width: 100%;
  }
}
</style>
