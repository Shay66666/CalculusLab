<script setup>
/**
 * 抛体运动检查面板。
 *
 * 三块内容：参数与读数、物理事件、抛射角最优化研究。
 * 一条纪律：**射程 / 位移向量的模 / 累计路程是三个不同的量，分行显示。**
 */
import { computed, ref } from 'vue'

import CollapseSection from '@/components/ui/CollapseSection.vue'
import Icon from '@/components/ui/Icon.vue'
import ParamSlider from '@/components/ui/ParamSlider.vue'
import { formatNumber } from '@/core/latex'

const props = defineProps({ api: { type: Object, required: true } })

const {
  presets,
  presetId,
  currentPreset,
  applyPreset,
  params,
  setParam,
  resetParams,
  solution,
  state,
  path,
  slope,
  trajectoryCheck,
  angleStudy,
  setAngleStudy,
  analyticOpt,
  numericOpt,
  optComparison,
  currentRange,
  applyOptimalAngle,
  syncStudyToModel,
  records,
  recordsMixed,
  addRecord,
  clearRecords,
  removeRecord
} = props.api

const fmt = (v, d = 3) => formatNumber(v, d)
const recordOpen = ref(true)

const statusInfo = computed(() => {
  const s = state.value?.status
  if (s === 'ok') return { tone: 'ok', label: '飞行中' }
  if (s === 'landed') return { tone: 'warn', label: '已落地（模型结束）' }
  if (s === 'out-of-range') return { tone: 'danger', label: '超出时间范围' }
  if (s === 'undefined') return { tone: 'danger', label: '参数非法' }
  return { tone: 'dim', label: '—' }
})

/** 位移向量的模 vs 射程 vs 路程 */
const distanceRows = computed(() => {
  const s = state.value
  const so = solution.value
  if (!s || !s.x == null) return []
  return [
    { key: 'range', label: '射程 R（落地水平距离）', value: so?.range, unit: 'm', tone: 'range' },
    { key: 'disp', label: '位移向量的模 |Δr|', value: s.displacement, unit: 'm', tone: 'disp' },
    { key: 'path', label: '累计路程 L = ∫|v|dt', value: path.value?.ok ? path.value.value : null, unit: 'm', tone: 'path' }
  ]
})

const tangentText = computed(() => {
  const sl = slope.value
  if (!sl) return { ok: false, text: '—', note: '' }
  if (sl.kind === 'vertical') return { ok: false, text: '垂直切线（斜率不存在）', note: sl.note }
  if (sl.kind === 'degenerate') return { ok: false, text: '速度为零，斜率无定义', note: sl.note }
  return { ok: true, text: `dy/dx = ${fmt(sl.slope, 3)}`, note: '' }
})

const trajCheckText = computed(() => {
  const t = trajectoryCheck.value
  const s = state.value
  if (!t) return ''
  if (t.kind === 'vertical') return '竖直运动：轨迹是竖直线，y(x) 不适用'
  if (!t.ok) return '轨迹方程不适用'
  const dy = Math.abs(t.y - s.y)
  return `由轨迹方程算得 y = ${fmt(t.y, 4)}，与 y(t) 相差 ${dy.toExponential(1)} m`
})

const angleAt45 = computed(() => analyticOpt.value?.at45)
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
          <p v-if="currentPreset?.goal" class="ins__dim ins__dim--tight">{{ currentPreset.goal }}</p>
        </div>
      </CollapseSection>

      <!-- 参数 -->
      <CollapseSection title="模型参数" :open="true">
        <div class="ins__body">
          <ParamSlider
            :model-value="params.v0"
            label="初速度 v₀"
            :min="0"
            :max="60"
            :step="0.5"
            :precision="1"
            hint="m/s"
            @update:model-value="setParam('v0', $event)"
          />
          <ParamSlider
            :model-value="params.angleDeg"
            label="抛射角 θ"
            :min="0"
            :max="90"
            :step="1"
            :precision="0"
            hint="°"
            @update:model-value="setParam('angleDeg', $event)"
          />
          <ParamSlider
            :model-value="params.h0"
            label="初始高度 h₀"
            :min="0"
            :max="60"
            :step="0.5"
            :precision="1"
            hint="m"
            @update:model-value="setParam('h0', $event)"
          />
          <ParamSlider
            :model-value="params.g"
            label="重力加速度 g"
            :min="0.5"
            :max="30"
            :step="0.1"
            :precision="2"
            hint="m/s²"
            @update:model-value="setParam('g', $event)"
          />
          <div class="ins__row">
            <button class="btn btn--sm btn--ghost" type="button" @click="resetParams()">
              <Icon name="restart" :size="13" />
              恢复预设参数
            </button>
          </div>
        </div>
      </CollapseSection>

      <!-- 当前读数 -->
      <CollapseSection title="当前读数" :open="true">
        <div class="ins__body">
          <div class="status" :class="`status--${statusInfo.tone}`">
            <span class="status__label">{{ statusInfo.label }}</span>
            <span v-if="state?.note" class="status__note">{{ state.note }}</span>
          </div>

          <dl class="readout">
            <div class="readout__row">
              <dt>时间 t</dt>
              <dd class="mono">{{ fmt(state?.t, 3) }} s</dd>
            </div>
            <div class="readout__row">
              <dt>位置 (x, y)</dt>
              <dd class="mono">({{ fmt(state?.x, 2) }}, {{ fmt(state?.y, 2) }}) m</dd>
            </div>
            <div class="readout__row">
              <dt>速度 (vx, vy)</dt>
              <dd class="mono">({{ fmt(state?.vx, 2) }}, {{ fmt(state?.vy, 2) }}) m/s</dd>
            </div>
            <div class="readout__row">
              <dt>速率 |v|</dt>
              <dd class="mono">{{ fmt(state?.speed, 3) }} m/s</dd>
            </div>
            <div class="readout__row">
              <dt>加速度 (ax, ay)</dt>
              <dd class="mono">(0, {{ fmt(state?.ay, 1) }}) m/s²</dd>
            </div>
            <div class="readout__row readout__row--sep">
              <dt>轨迹切线</dt>
              <dd class="mono">{{ tangentText.text }}</dd>
            </div>
          </dl>
          <p v-if="tangentText.note" class="ins__dim ins__dim--tight">{{ tangentText.note }}</p>
          <p v-if="trajCheckText" class="ins__dim ins__dim--tight">{{ trajCheckText }}</p>
        </div>
      </CollapseSection>

      <!-- 三个距离 -->
      <CollapseSection title="射程 · 位移 · 路程" :open="true">
        <div class="ins__body">
          <div class="dists">
            <div v-for="r in distanceRows" :key="r.key" class="dists__row" :class="`is-${r.tone}`">
              <span class="dists__label">{{ r.label }}</span>
              <span class="dists__value mono">{{ Number.isFinite(r.value) ? fmt(r.value, 4) : '—' }}</span>
              <span class="dists__unit mono">{{ r.unit }}</span>
            </div>
          </div>
          <p class="ins__dim ins__dim--tight">
            这三个量<b>不是一回事</b>：射程是水平距离；位移的模是起点到当前点的直线；
            路程是沿轨迹的长度（单调不减，且总是不小于位移的模）。
          </p>
        </div>
      </CollapseSection>

      <!-- 物理事件 -->
      <CollapseSection title="物理事件与特征量" :open="true">
        <div class="ins__body">
          <table class="tbl">
            <tbody>
              <tr>
                <td class="tbl__label">到达最高点</td>
                <td class="mono">{{ solution?.apexTime === null || solution?.apexTime === undefined ? '无（竖直速度 ≤ 0）' : `${fmt(solution.apexTime, 3)} s` }}</td>
              </tr>
              <tr>
                <td class="tbl__label">最大高度</td>
                <td class="mono">{{ fmt(solution?.apexHeight, 3) }} m</td>
              </tr>
              <tr>
                <td class="tbl__label">落地时间 T</td>
                <td class="mono">{{ fmt(solution?.flightTime, 3) }} s</td>
              </tr>
              <tr>
                <td class="tbl__label">水平射程 R</td>
                <td class="mono">{{ fmt(solution?.range, 3) }} m</td>
              </tr>
              <tr>
                <td class="tbl__label">落地瞬时速率</td>
                <td class="mono">{{ fmt(solution?.landingSpeed, 3) }} m/s</td>
              </tr>
              <tr>
                <td class="tbl__label">落地速度分量</td>
                <td class="mono">({{ fmt(solution?.landingVx, 2) }}, {{ fmt(solution?.landingVy, 2) }})</td>
              </tr>
              <tr>
                <td class="tbl__label">总路程</td>
                <td class="mono">
                  {{ solution?.flightTime > 0 ? `${fmt(path?.value, 3)} m（当前时刻）` : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="solution?.degenerate" class="ins__warn">
            这是退化情形：飞行时间为 0（初速度为 0 且初始高度为 0），物体一直在地面。
          </p>
        </div>
      </CollapseSection>

      <!-- 抛射角最优化 -->
      <CollapseSection title="抛射角与射程（独立研究）" :open="true">
        <div class="ins__body">
          <ParamSlider
            :model-value="angleStudy.v0"
            label="研究用初速度 v₀"
            :min="1"
            :max="60"
            :step="0.5"
            :precision="1"
            hint="m/s"
            @update:model-value="setAngleStudy('v0', $event)"
          />
          <ParamSlider
            :model-value="angleStudy.h0"
            label="研究用初始高度 h₀"
            :min="0"
            :max="60"
            :step="0.5"
            :precision="1"
            hint="m"
            @update:model-value="setAngleStudy('h0', $event)"
          />
          <ParamSlider
            :model-value="angleStudy.g"
            label="研究用重力 g"
            :min="0.5"
            :max="30"
            :step="0.1"
            :precision="2"
            hint="m/s²"
            @update:model-value="setAngleStudy('g', $event)"
          />
          <ParamSlider
            :model-value="angleStudy.angleDeg"
            label="当前角度 θ"
            :min="0"
            :max="90"
            :step="1"
            :precision="0"
            hint="°"
            @update:model-value="setAngleStudy('angleDeg', $event)"
          />

          <dl class="readout">
            <div class="readout__row">
              <dt>θ = {{ fmt(angleStudy.angleDeg, 0) }}° 的射程</dt>
              <dd class="mono">{{ fmt(currentRange, 3) }} m</dd>
            </div>
            <div class="readout__row">
              <dt>解析最优角 θ*</dt>
              <dd class="mono">
                {{ analyticOpt?.angleDeg === null ? '不存在唯一最优角' : `${fmt(analyticOpt?.angleDeg, 3)}°` }}
              </dd>
            </div>
            <div class="readout__row">
              <dt>最大射程 Rmax</dt>
              <dd class="mono">{{ fmt(analyticOpt?.range, 3) }} m</dd>
            </div>
            <div class="readout__row">
              <dt>数值最优角（独立）</dt>
              <dd class="mono">
                {{ numericOpt?.angleDeg === null ? '不存在（射程恒为 0）' : `${fmt(numericOpt?.angleDeg, 3)}°` }}
              </dd>
            </div>
          </dl>

          <div v-if="optComparison" class="verdict" :class="{ 'verdict--ok': optComparison.ok }">
            <strong>{{ optComparison.ok ? '一致' : '不一致' }}</strong>
            <span>{{ optComparison.note }}</span>
          </div>

          <p v-if="analyticOpt" class="ins__dim ins__dim--tight">{{ analyticOpt.note }}</p>
          <p v-if="angleAt45 === false" class="ins__dim ins__dim--tight">
            注意：h₀ &gt; 0 时最优角小于 45°。把 h₀ 拖到 0 就能看到它回到 45°。
          </p>

          <div class="ins__row">
            <button class="btn btn--sm btn--primary" type="button" :disabled="!analyticOpt?.ok || analyticOpt?.angleDeg === null" @click="applyOptimalAngle()">
              <Icon name="target" :size="13" />
              采用最优角
            </button>
            <button class="btn btn--sm btn--ghost" type="button" @click="syncStudyToModel()">
              同步到主实验
            </button>
          </div>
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
            <button class="btn btn--sm btn--ghost" type="button" :disabled="!records.length" @click="clearRecords()">
              清空
            </button>
          </div>
          <p v-if="recordsMixed" class="ins__warn">
            这批记录跨了不同的参数。每行都带自己的参数快照。
          </p>
          <table v-if="records.length" class="tbl tbl--rec">
            <thead>
              <tr>
                <th>t / s</th>
                <th>x</th>
                <th>y</th>
                <th>|v|</th>
                <th>路程</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in records" :key="`r-${i}`">
                <td class="mono">{{ fmt(r.t, 3) }}</td>
                <td class="mono">{{ fmt(r.x, 2) }}</td>
                <td class="mono">{{ fmt(r.y, 2) }}</td>
                <td class="mono">{{ fmt(r.speed, 2) }}</td>
                <td class="mono">{{ fmt(r.path, 2) }}</td>
                <td>
                  <button class="tbl__x" type="button" title="删除这一行" @click="removeRecord(i)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ins__dim">还没有记录。拖动时间游标到关心的位置，点「记录当前时刻」。</p>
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

.dists {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dists__row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--paper-3);
  font-size: 11px;
}

.dists__label {
  flex: 1;
  color: var(--ink-600);
  font-size: 10px;
}

.dists__value {
  color: var(--ink-900);
  font-weight: 600;
}

.dists__unit {
  min-width: 20px;
  text-align: right;
  font-size: 9.5px;
  color: var(--ink-400);
}

.dists__row.is-range {
  background: rgba(47, 95, 224, 0.1);
}

.dists__row.is-disp {
  background: rgba(107, 58, 138, 0.08);
}

.dists__row.is-path {
  background: rgba(232, 89, 12, 0.1);
}

.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}

.tbl td {
  padding: 3px 4px;
  color: var(--ink-700);
  border-bottom: 1px solid var(--line-soft);
  white-space: nowrap;
  text-align: right;
}

.tbl td:first-child {
  text-align: left;
}

.tbl__label {
  font-size: 9.5px;
  color: var(--ink-500);
  white-space: normal;
}

.tbl--rec td,
.tbl--rec th {
  font-size: 9.5px;
  padding: 2px 3px;
  text-align: right;
}

.tbl--rec th {
  color: var(--ink-400);
  font-weight: 500;
  border-bottom: 1px solid var(--line);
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
    flex: 1 1 auto;
    width: 100%;
    max-width: 100%;
  }
}
</style>
