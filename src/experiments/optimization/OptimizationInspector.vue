<script setup>
/**
 * 最优化检查面板：模式切换、案例/预设、参数、结论、候选点、数值验证、记录。
 *
 * 一条贯穿全面板的原则：**解析解与数值解分行显示，并说明它们各自的来源**。
 */
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

const props = defineProps({ api: { type: Object, required: true } })

const {
  META,
  mode,
  setMode,
  cases,
  caseId,
  currentCase,
  applyCase,
  presets,
  mathId,
  currentMath,
  applyMathPreset,
  params,
  setParam,
  resetParams,
  problem,
  classified,
  comparison,
  numericOptimum,
  verification,
  goldenCheck,
  degeneracy,
  current,
  gap,
  cursorX,
  goToBest,
  animateToBest,
  records,
  addRecord,
  clearRecords,
  removeRecord,
  show,
  toggleShow,
  resetView
} = props.api

const fmt = (v, d = 4) => formatNumber(v, d)
const recordOpen = ref(true)
const isMath = computed(() => mode.value === 'math')

const candidateRows = computed(() =>
  (comparison.value.candidates ?? []).map((c) => {
    const cls = (classified.value ?? []).find((k) => Math.abs(k.x - c.x) < 1e-9)
    let sourceLabel = '驻点'
    if (c.source === 'endpoint') sourceLabel = '可行域端点'
    else if (c.source === 'critical-singular') sourceLabel = '不可导点'
    else if (cls) sourceLabel = cls.label
    return {
      ...c,
      sourceLabel,
      // 数学模式不标「最优解」：那里讨论的是临界点分类，不是区间最值
      best: !isMath.value && comparison.value.best && Math.abs(c.x - comparison.value.best.x) < 1e-9
    }
  })
)

const verificationRows = computed(() => {
  const rows = []
  const pr = problem.value
  const best = comparison.value.best
  const num = numericOptimum.value
  const g = goldenCheck.value

  if (best) {
    rows.push({ label: '候选点比较', x: best.x, y: best.y, note: '内点临界点 + 端点逐个比较' })
  }
  if (num?.best) {
    rows.push({ label: '密集采样 + 三分', x: num.best.x, y: num.best.y, note: '不假设单峰，窄峰可能漏掉' })
  }
  if (g?.golden) {
    rows.push({ label: '黄金分割', x: g.golden.x, y: g.golden.y, note: `迭代 ${g.golden.iterations} 次，要求区间内单峰` })
  }
  if (g?.ternary) {
    rows.push({ label: '三分搜索', x: g.ternary.x, y: g.ternary.y, note: `迭代 ${g.ternary.iterations} 次，要求区间内单峰` })
  }
  if (pr.analytic) {
    rows.push({ label: '解析公式', x: pr.analytic.x, y: pr.analytic.y, note: '手推公式，不是数值结果' })
  }
  return rows
})

const bestLabel = computed(() => {
  const b = comparison.value.best
  if (!b) return '—'
  const s = problem.value.sense === 'min' ? '最小值' : '最大值'
  return `${s} ${problem.value.scaleLabel || 'f'} = ${fmt(b.y, 6)}${problem.value.valueUnit ? ' ' + problem.value.valueUnit : ''}`
})
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 模式 -->
      <CollapseSection title="教学模式" :open="true">
        <div class="ins__body">
          <div class="modes">
            <button
              v-for="m in META.modes"
              :key="m.key"
              type="button"
              class="modes__btn"
              :class="{ 'is-active': mode === m.key }"
              @click="setMode(m.key)"
            >
              <span class="modes__label">{{ m.label }}</span>
              <span class="modes__hint">{{ m.hint }}</span>
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 案例 / 预设 -->
      <CollapseSection :title="isMath ? '极值预设' : '建模案例'" :open="true">
        <div class="ins__body">
          <div v-if="!isMath" class="preset">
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
          <div v-else class="preset">
            <button
              v-for="p in presets"
              :key="p.id"
              type="button"
              class="preset__item"
              :class="{ 'is-active': p.id === mathId }"
              @click="applyMathPreset(p.id)"
            >
              <span class="preset__name">{{ p.name }}</span>
              <span class="preset__tag">{{ p.tag }}</span>
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 参数 -->
      <CollapseSection v-if="!isMath" title="模型参数" :open="true">
        <div class="ins__body">
          <ParamSlider
            v-for="item in currentCase.paramSchema"
            :key="`${currentCase.id}-${item.key}`"
            :model-value="params[item.key]"
            :label="item.label"
            :min="item.min"
            :max="item.max"
            :step="item.step"
            :precision="item.step < 1 ? 2 : 0"
            :hint="item.unit"
            @update:model-value="setParam(item.key, $event)"
          />
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="resetParams()">
              <Icon name="restart" :size="13" />
              恢复默认参数
            </button>
            <button class="btn btn--sm btn--ghost" type="button" @click="resetView()">重置视图</button>
          </div>
        </div>
      </CollapseSection>

      <!-- 当前读数 -->
      <CollapseSection title="当前读数" :open="true">
        <div class="ins__body">
          <dl class="readout">
            <div class="readout__row">
              <dt>{{ problem.variable }}</dt>
              <dd class="mono">{{ fmt(current.x, 5) }} {{ problem.unit }}</dd>
            </div>
            <div class="readout__row">
              <dt>{{ problem.scaleLabel || 'f' }}({{ problem.variable }})</dt>
              <dd class="mono">{{ fmt(current.y, 6) }} {{ problem.valueUnit }}</dd>
            </div>
            <div class="readout__row">
              <dt>f′({{ problem.variable }})</dt>
              <dd class="mono">{{ current.d === null ? '不可用' : fmt(current.d, 5) }}</dd>
            </div>
            <div class="readout__row readout__row--sep">
              <dt>最优值</dt>
              <dd class="mono">{{ bestLabel }}</dd>
            </div>
            <div v-if="comparison.best" class="readout__row">
              <dt>最优位置</dt>
              <dd class="mono">{{ problem.variable }}* = {{ fmt(comparison.best.x, 6) }} {{ problem.unit }}</dd>
            </div>
            <div v-if="gap" class="readout__row">
              <dt>与最优的差距</dt>
              <dd class="mono" :class="{ 'is-best': gap.isBest }">
                {{ gap.isBest ? '已在最优点' : `${(gap.relative * 100).toFixed(3)} %` }}
              </dd>
            </div>
          </dl>

          <div class="ins__row">
            <button class="btn btn--sm btn--primary" type="button" :disabled="!comparison.best" @click="animateToBest()">
              <Icon name="target" :size="13" />
              走到最优解
            </button>
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!comparison.best" @click="goToBest()">
              直接跳过去
            </button>
          </div>

          <p v-if="!current.inFeasible" class="ins__warn">
            当前 {{ problem.variable }} 不在可行域内 —— 这个取值在现实中是不允许的。
          </p>
          <p v-if="degeneracy.degenerate" class="ins__warn">{{ degeneracy.reason }}</p>
        </div>
      </CollapseSection>

      <!-- 候选点 -->
      <CollapseSection title="候选点与分类" :open="true">
        <template #extra>
          <span class="ins__badge">{{ candidateRows.length }} 个</span>
        </template>
        <div class="ins__body">
          <table v-if="candidateRows.length" class="tbl">
            <thead>
              <tr>
                <th>{{ problem.variable }}</th>
                <th>f</th>
                <th>来源</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in candidateRows" :key="`c-${i}`" :class="{ 'is-best-row': r.best }">
                <td class="mono">{{ fmt(r.x, 5) }}</td>
                <td class="mono">{{ fmt(r.y, 5) }}</td>
                <td class="tbl__label">
                  {{ r.sourceLabel }}
                  <span v-if="r.best" class="ins__badge ins__badge--ok">最优</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">可行域里没有找到任何候选点。</p>

          <div v-if="isMath && classified.length" class="cls">
            <div v-for="(c, i) in classified" :key="`k-${i}`" class="cls__row">
              <span class="cls__x mono">{{ problem.variable }} = {{ fmt(c.x, 4) }}</span>
              <span class="cls__kind" :class="`is-${c.kind}`">{{ c.label }}</span>
              <span class="cls__d2 mono">
                <template v-if="c.differentiable === false">不可导 · f″ 不适用</template>
                <template v-else-if="c.kind === 'undefined'">不在定义域</template>
                <template v-else>f′ ≈ {{ c.derivative === null ? '—' : fmt(c.derivative, 3) }} · f″ ≈ {{ c.secondDerivative === null ? '不可用' : fmt(c.secondDerivative, 3) }}</template>
              </span>
            </div>
          </div>

          <p class="ins__dim ins__dim--tight">
            这些点是<b>数值候选</b>：<template v-if="classified.some((c) => c.kind === 'neither')">
              「不是极值」表示 f′ 在该点两侧同号（水平切线但函数继续单调）。</template>
            有限采样无法保证找到任意函数的全部临界点，所以不能宣称「已经找到所有极值」。
          </p>
        </div>
      </CollapseSection>

      <!-- 独立验证 -->
      <CollapseSection title="解析解与独立数值优化" :open="!isMath">
        <div class="ins__body">
          <table class="tbl">
            <thead>
              <tr>
                <th>方法</th>
                <th>{{ problem.variable }}*</th>
                <th>f*</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in verificationRows" :key="`v-${i}`" :class="{ 'is-best-row': i === verificationRows.length - 1 && !isMath }">
                <td class="tbl__label">{{ r.label }}</td>
                <td class="mono">{{ fmt(r.x, 6) }}</td>
                <td class="mono">{{ fmt(r.y, 6) }}</td>
              </tr>
            </tbody>
          </table>

          <div v-if="verification" class="verdict" :class="{ 'verdict--ok': verification.ok }">
            <strong>{{ verification.ok ? '一致' : '不一致' }}</strong>
            <span>{{ verification.note }}</span>
          </div>

          <p v-if="problem.analytic?.formula" class="ins__dim ins__dim--tight">
            解析解公式：{{ problem.analytic.formula }}
          </p>
          <p v-if="goldenCheck?.note" class="ins__dim ins__dim--tight">{{ goldenCheck.note }}</p>
          <p v-if="!isMath && !problem.analytic" class="ins__dim ins__dim--tight">
            当前参数下没有可用的解析解（可能退化或超出闭式表达范围），只显示数值结果。
          </p>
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
              记录当前点
            </button>
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!records.length" @click="clearRecords()">
              清空
            </button>
          </div>
          <table v-if="records.length" class="tbl tbl--rec">
            <thead>
              <tr>
                <th>{{ problem.variable }}</th>
                <th>f</th>
                <th>与最优差</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in records" :key="`r-${i}`">
                <td class="mono">{{ fmt(r.x, 4) }}</td>
                <td class="mono">{{ fmt(r.y, 4) }}</td>
                <td class="mono">{{ r.gap === null ? '—' : `${(r.gap * 100).toFixed(2)}%` }}</td>
                <td>
                  <button class="tbl__x" type="button" title="删除这一行" @click="removeRecord(i)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">还没有记录。拖动游标到关心的位置，点「记录当前点」。</p>
        </div>
      </CollapseSection>

      <!-- 显示 -->
      <CollapseSection title="显示" :open="false">
        <div class="ins__body">
          <div class="ins__row ins__row--wrap">
            <button
              v-for="item in [
                { key: 'feasible', label: '可行域' },
                { key: 'candidates', label: '候选点' },
                { key: 'derivative', label: '导函数' },
                { key: 'tangent', label: '切线' },
                { key: 'labels', label: '标注' }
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
          <p class="ins__dim ins__dim--tight">
            「导函数」把 f′ 叠加到同一张图上（虚线），方便对照 f′ = 0 与极值位置。
          </p>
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

.ins__badge {
  font-size: 9.5px;
  color: var(--ink-400);
  font-family: var(--font-mono);
}

.ins__badge--ok {
  color: var(--ok);
  font-weight: 600;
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

/* 模式切换 */
.modes {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.modes__btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  border: 1px solid var(--line);
  text-align: left;
  transition: background 0.14s var(--ease), border-color 0.14s var(--ease);
}

.modes__btn:hover {
  background: var(--paper-3);
}

.modes__btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}

.modes__label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-700);
}

.modes__btn.is-active .modes__label {
  color: var(--accent-ink);
}

.modes__hint {
  font-size: 9.5px;
  color: var(--ink-400);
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

.readout__row dd.is-best {
  color: var(--ok);
  font-weight: 600;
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

.tbl tr.is-best-row td {
  background: var(--ok-soft);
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

/* 分类列表 */
.cls {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cls__row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
}

.cls__x {
  color: var(--ink-600);
  min-width: 74px;
}

.cls__kind {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 600;
  background: var(--paper-3);
  color: var(--ink-600);
}

.cls__kind.is-min {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
}

.cls__kind.is-max {
  background: #fdf3e3;
  color: #a8641a;
}

.cls__kind.is-neither {
  background: var(--paper-3);
  color: var(--ink-500);
}

.cls__kind.is-undefined {
  background: var(--danger-soft);
  color: var(--danger);
}

.cls__kind.is-singular {
  background: #f8f0fb;
  color: #6b3a8a;
}

.cls__d2 {
  margin-left: auto;
  color: var(--ink-400);
  font-size: 9.5px;
}

/* 结论 */
.verdict {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: #fff7e6;
  border-left: 3px solid var(--warn);
  font-size: 10px;
  line-height: 1.55;
  color: #8a5a12;
}

.verdict--ok {
  background: var(--ok-soft);
  border-left-color: var(--ok);
  color: #1f6b3a;
}

.verdict strong {
  font-size: 11px;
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
