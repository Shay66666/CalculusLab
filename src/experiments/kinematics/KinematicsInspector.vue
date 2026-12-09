<script setup>
/**
 * 运动学检查面板：预设、参数、读数、闭环验证、数值分析、数据记录。
 */
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

const props = defineProps({
  api: { type: Object, required: true }
})

const {
  presets,
  presetId,
  preset,
  params,
  applyPreset,
  setParam,
  resetParams,
  t,
  state,
  motion,
  stationary,
  displacement,
  pathLength,
  closure,
  show,
  toggleShow,
  numeric,
  numericRows,
  numericSummary,
  numericAvailable,
  records,
  recordsMixed,
  addRecord,
  clearRecords,
  removeRecord,
  downloadCsv,
  resetView
} = props.api

const recordOpen = ref(true)

function fmt(v, digits = 4) {
  return formatNumber(v, digits)
}

const motionTone = computed(() => {
  const k = motion.value?.kind
  if (k === 'accelerating') return 'accel'
  if (k === 'decelerating') return 'decel'
  if (k === 'uniform') return 'uniform'
  if (k === 'rest' || k === 'interval' || k === 'stopping') return 'rest'
  if (k === 'turning') return 'turning'
  if (k === 'starting' || k === 'instant-rest') return 'instant'
  return 'unknown'
})

const closureRows = computed(() => closure.value?.rows ?? [])

const closureNote = computed(() => {
  if (closure.value?.analytic) {
    return '左边是模型手推的闭式结果，右边是独立算出来的数值（求导用数值微分，积分用自适应 Simpson），两条路径不共享任何一步计算。'
  }
  return '该模型本身没有闭式解，下面的「解析」一栏其实是同一模型的另一条数值路径，只能说明内部一致，不能当作严格证明。'
})

const statusText = computed(() => {
  const s = state.value?.status
  if (s === 'ok') return '解析值'
  if (s === 'uncertain') return '数值推导'
  if (s === 'singular') return '部分量不存在'
  if (s === 'undefined') return '无定义'
  return '—'
})

const recordHeaders = ['t / s', 's / m', 'v / (m/s)', 'a / (m/s²)', '路程 / m']

function onParam(item, value) {
  setParam(item.key, value)
}
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 预设 -->
      <CollapseSection title="教学预设" :open="true">
        <div class="ins__body">
          <div class="preset">
            <button
              v-for="p in presets"
              :key="p.id"
              type="button"
              class="preset__item"
              :class="{ 'is-active': p.id === presetId }"
              @click="applyPreset(p.id)"
            >
              <span class="preset__name">{{ p.name }}</span>
              <span class="preset__tag">{{ p.tag }}</span>
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 参数 -->
      <CollapseSection title="模型参数" :open="true">
        <div class="ins__body">
          <ParamSlider
            v-for="item in preset.paramSchema"
            :key="`${preset.id}-${item.key}`"
            :model-value="params[item.key]"
            :label="item.label"
            :min="item.min"
            :max="item.max"
            :step="item.step"
            :precision="item.step < 0.1 ? 3 : item.step < 1 ? 1 : 0"
            :hint="item.unit"
            @update:model-value="onParam(item, $event)"
          />
          <p v-if="!preset.paramSchema?.length" class="ins__dim">该预设没有可调参数。</p>
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="resetParams()">
              <Icon name="restart" :size="13" />
              恢复默认参数
            </button>
            <button class="btn btn--sm btn--ghost" type="button" @click="resetView()">重置横轴</button>
          </div>
        </div>
      </CollapseSection>

      <!-- 当前读数 -->
      <CollapseSection title="当前读数" :open="true">
        <div class="ins__body">
          <dl class="readout">
            <div class="readout__row">
              <dt>时间 t</dt>
              <dd class="mono">{{ fmt(t, 3) }} s</dd>
            </div>
            <div class="readout__row">
              <dt>位置 s</dt>
              <dd class="mono">{{ fmt(state.s, 4) }} m</dd>
            </div>
            <div class="readout__row">
              <dt>速度 v</dt>
              <dd class="mono">{{ fmt(state.v, 4) }} m/s</dd>
            </div>
            <div class="readout__row">
              <dt>加速度 a</dt>
              <dd class="mono">
                {{ Number.isFinite(state.a) ? `${fmt(state.a, 4)} m/s²` : '不存在' }}
              </dd>
            </div>
            <div class="readout__row readout__row--sep">
              <dt>位移 s(t) − s(0)</dt>
              <dd class="mono">{{ fmt(displacement, 4) }} m</dd>
            </div>
            <div class="readout__row">
              <dt>累计路程 ∫|v|dt</dt>
              <dd class="mono">{{ fmt(pathLength, 4) }} m</dd>
            </div>
          </dl>

          <div class="motion" :class="`motion--${motionTone}`">
            <span class="motion__label">{{ motion?.label ?? '—' }}</span>
            <span class="motion__note">{{ motion?.note }}</span>
          </div>
          <p v-if="stationary && stationary.kind !== 'moving'" class="ins__dim ins__dim--tight">
            速度为零的性质：{{ stationary.note }}
          </p>
          <p v-if="state.status !== 'ok'" class="ins__dim ins__dim--tight">
            数值状态：{{ statusText }}{{ state.note ? ` · ${state.note}` : '' }}
          </p>
        </div>
      </CollapseSection>

      <!-- 微积分闭环 -->
      <CollapseSection title="微积分闭环验证" :open="false">
        <div class="ins__body">
          <table class="tbl">
            <thead>
              <tr>
                <th>关系</th>
                <th>解析</th>
                <th>数值</th>
                <th>差</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in closureRows" :key="row.id">
                <td class="tbl__label">{{ row.label }}</td>
                <td class="mono">{{ fmt(row.exact, 6) }}</td>
                <td class="mono">{{ fmt(row.numeric, 6) }}</td>
                <td class="mono" :class="{ 'is-warn': row.rel !== null && row.rel > 1e-6 }">
                  {{ row.diff === null ? '—' : row.diff.toExponential(2) }}
                </td>
              </tr>
            </tbody>
          </table>
          <p class="ins__dim ins__dim--tight">{{ closureNote }}</p>
          <p v-for="row in closureRows.filter((r) => r.note)" :key="`n-${row.id}`" class="ins__dim ins__dim--tight">
            {{ row.label }}：{{ row.note }}
          </p>
        </div>
      </CollapseSection>

      <!-- 数值分析 -->
      <CollapseSection title="数值分析（差分步长）" :open="numeric.open">
        <div class="ins__body">
          <ParamSlider
            :model-value="numeric.h1"
            label="一阶差分步长 h₁"
            :min="1e-6"
            :max="1e-1"
            :step="1e-6"
            :precision="6"
            hint="固定步长实验用；对数尺度请用下方按钮"
            @update:model-value="numeric.h1 = $event"
          />
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="numeric.h1 = Math.min(0.1, numeric.h1 * 10)">
              h₁ ×10
            </button>
            <button class="btn btn--sm btn--ghost" type="button" @click="numeric.h1 = Math.max(1e-6, numeric.h1 / 10)">
              h₁ ÷10
            </button>
          </div>
          <ParamSlider
            :model-value="numeric.h2"
            label="二阶差分步长 h₂"
            :min="1e-6"
            :max="1e-1"
            :step="1e-6"
            :precision="6"
            hint="固定步长实验用"
            @update:model-value="numeric.h2 = $event"
          />
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="numeric.h2 = Math.min(0.1, numeric.h2 * 10)">
              h₂ ×10
            </button>
            <button class="btn btn--sm btn--ghost" type="button" @click="numeric.h2 = Math.max(1e-6, numeric.h2 / 10)">
              h₂ ÷10
            </button>
          </div>

          <table class="tbl tbl--num">
            <thead>
              <tr>
                <th>做法</th>
                <th>实际步长</th>
                <th>v（差分）</th>
                <th>|偏差|</th>
                <th>a（二阶差分）</th>
                <th>|偏差|</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in numericRows.rows" :key="row.key">
                <td class="tbl__label">{{ row.label }}</td>
                <td class="mono">
                  {{ row.h1 === null ? '—' : row.h1.toExponential(1) }}<br />
                  <span class="tbl__sub">{{ row.h2 === null ? '—' : row.h2.toExponential(1) }}</span>
                </td>
                <td class="mono">{{ fmt(row.vNum, 6) }}</td>
                <td class="mono">{{ row.vErr === null ? '—' : row.vErr.toExponential(2) }}</td>
                <td class="mono">{{ fmt(row.aNum, 5) }}</td>
                <td class="mono">{{ row.aErr === null ? '—' : row.aErr.toExponential(2) }}</td>
              </tr>
            </tbody>
          </table>

          <p class="ins__dim ins__dim--tight">
            <strong>两行是两个不同的实验：</strong>「固定步长」严格按你给的 h₁ / h₂ 直接算中心差商，
            它算出来的数<b>不是导数</b>（步长一变读数就变）；「自适应」由内核自己挑步长、做 Richardson 外推
            并校验跨尺度一致性，这一行才拿去和解析值比。
          </p>
          <p class="ins__dim ins__dim--tight">
            二阶中心差分的舍入误差按 ε/h² 放大、截断误差按 h² 下降，因此典型最优步长量级是 ε<sup>1/4</sup>；
            三阶公式则是 ε<sup>1/3</sup> 量级。<b>不能说「二阶差分的最优步长一定比一阶更小」</b> ——
            系数、函数尺度与高阶导数的量级都会改变结论。
          </p>
          <p class="ins__dim ins__dim--tight">
            误差没有下降<b>不代表</b>舍入误差已经占主导：也可能只是还没进入渐近区（步长仍然太大），
            或者函数在这一段上高阶导数变化剧烈。两条曲线对不上，只能说明「这组步长不适合这里」。
          </p>
          <p v-for="(n, i) in numericSummary.notes" :key="`ns-${i}`" class="ins__dim ins__dim--tight">
            {{ n }}
          </p>
          <p v-if="!numericAvailable.h1 || !numericAvailable.h2" class="ins__warn ins__dim--tight">
            {{ !numericAvailable.h1 ? 'h₁ 无效；' : '' }}{{ !numericAvailable.h2 ? 'h₂ 无效；' : '' }}
            步长必须是有限非零数，且不能小到 x ± h 在双精度下仍等于 x。
          </p>
          <p class="ins__dim ins__dim--tight">这里的步长只用于数值分析，不参与任何物理量的计算。</p>
        </div>
      </CollapseSection>

      <!-- 数据记录 -->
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
            这批记录跨了不同的预设 / 参数。每行都保存了它自己的参数快照，导出的 CSV 会按组分别标注，
            不会用当前参数去解释旧记录。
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
                <td class="mono">{{ fmt(r.s, 3) }}</td>
                <td class="mono">{{ fmt(r.v, 3) }}</td>
                <td class="mono">{{ Number.isFinite(r.a) ? fmt(r.a, 3) : '—' }}</td>
                <td class="mono">{{ fmt(r.path, 3) }}</td>
                <td>
                  <button class="tbl__x" type="button" title="删除这一行" @click="removeRecord(i)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">还没有记录。把时间游标拖到关心的时刻，点「记录当前时刻」。</p>
          <p class="ins__dim ins__dim--tight">
            CSV 的表头注释里会带上单位、模型类型、参数取值与每一行的数值状态，方便课后核对。
          </p>
        </div>
      </CollapseSection>

      <!-- 显示开关 -->
      <CollapseSection title="显示" :open="false">
        <div class="ins__body">
          <div class="ins__row ins__row--wrap">
            <button
              v-for="item in [
                { key: 'tangent', label: '切线' },
                { key: 'area', label: '积分区域' },
                { key: 'cursor', label: '时间游标' },
                { key: 'labels', label: '关键点' }
              ]"
              :key="item.key"
              class="btn btn--sm btn--ghost"
              :class="{ 'btn--active': show[item.key] }"
              type="button"
              :aria-pressed="show[item.key]"
              @click="toggleShow(item.key)"
            >
              {{ item.label }}
            </button>
          </div>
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

.ins__row--wrap {
  flex-wrap: wrap;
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

.tbl__sub {
  font-size: 8.5px;
  color: var(--ink-400);
}

.ins__badge {
  font-size: 9.5px;
  color: var(--ink-400);
  font-family: var(--font-mono);
}

/* 预设列表 */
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
  transition: background 0.14s var(--ease), border-color 0.14s var(--ease);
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

.readout__row--sep {
  margin-top: 4px;
  padding-top: 5px;
  border-top: 1px dashed var(--line);
}

.readout__row dd {
  margin: 0;
  color: var(--ink-800);
  font-size: 11px;
}

/* 运动状态 */
.motion {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--paper-3);
  border-left: 3px solid var(--ink-300);
}

.motion__label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-700);
}

.motion__note {
  font-size: 10px;
  line-height: 1.55;
  color: var(--ink-500);
}

.motion--accel {
  border-left-color: var(--curve-2);
  background: #fdf3e3;
}

.motion--decel {
  border-left-color: var(--curve-1);
  background: var(--accent-soft-2);
}

.motion--uniform {
  border-left-color: var(--ok);
  background: var(--ok-soft);
}

.motion--rest {
  border-left-color: var(--ink-300);
  background: var(--paper-3);
}

.motion--turning {
  border-left-color: var(--curve-4);
  background: #f8f0fb;
}

.motion--instant {
  border-left-color: var(--curve-5);
  background: #fdf0f5;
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

.tbl--num td,
.tbl--num th {
  font-size: 9.5px;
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
