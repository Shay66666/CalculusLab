<script setup>
/**
 * 无穷小检查面板。
 *
 * 一条纪律：**阶的判定（数值观察）与手推结论分开显示**，不能把两者混为一谈。
 */
import { computed, ref } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { ORDER_LABELS, fmt } from '@/core/infinitesimal'

const props = defineProps({ api: { type: Object, required: true } })

const {
  pairs,
  pairId,
  pair,
  setPair,
  side,
  setSide,
  hExp,
  h,
  setH,
  order,
  current,
  playing,
  play,
  pause,
  step,
  reset,
  productRows,
  subtractRows
} = props.api

const replaceOpen = ref(false)

const orderInfo = computed(() => {
  const st = order.value?.status ?? 'unknown'
  const tone =
    st === 'equivalent' || st === 'higher' || st === 'lower' || st === 'same-order'
      ? st === 'equivalent'
        ? 'ok'
        : 'accent'
      : st === 'incomparable'
        ? 'warn'
        : 'dim'
  return { label: ORDER_LABELS[st] ?? st, tone, status: st }
})

/** 手推结论与数值判定是否一致 */
const agree = computed(() => {
  const o = order.value
  if (!o) return null
  return o.status === pair.value.expected
})

const sideOptions = [
  { key: 'right', label: '右侧' },
  { key: 'left', label: '左侧' },
  { key: 'both', label: '双侧' }
]

/** 比值读数 */
const ratioText = computed(() => {
  const c = current.value
  if (!c || c.ratio === null) return '—'
  return fmt(c.ratio, 6)
})

/** 抵消误差提示 */
const cancelText = computed(() => {
  const c = current.value
  if (!c || c.cancellation === null || c.cancellation === 0) return null
  return `原始写法与稳定写法的比值相差 ${fmt(c.cancellation, 3)}`
})

const hLabel = computed(() => `h = 10^${hExp.value.toFixed(1)} = ${fmt(h.value, 4)}`)
</script>

<template>
  <aside class="ins">
    <div class="ins__scroll">
      <!-- 选择 -->
      <section class="ins__sec">
        <h3 class="ins__h">比较哪两个无穷小</h3>
        <div class="ins__grid">
          <button
            v-for="p in pairs"
            :key="p.id"
            type="button"
            class="preset"
            :class="{ 'is-on': pairId === p.id }"
            @click="setPair(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <p class="ins__dim ins__dim--tight">{{ pair.goal }}</p>
      </section>

      <!-- 比值定义 -->
      <section class="ins__sec">
        <h3 class="ins__h">比较方向：f/g</h3>
        <ul class="ins__bullets">
          <li><b>f/g → 0</b>：f 是比 g <b>高阶</b>的无穷小（f 缩得更快）</li>
          <li><b>f/g → ∞</b>：f 是比 g <b>低阶</b>的无穷小</li>
          <li><b>f/g → c ≠ 0</b>：<b>同阶</b>；c = 1 时称<b>等价</b>（f ~ g）</li>
          <li><b>f/g 无极限</b>：<b>无法比较</b>阶</li>
        </ul>
        <p class="ins__dim ins__dim--tight">
          这三个判定都是「比值的行为」，与单个函数值大小无关 —— 无穷小不是「一个很小的数」。
        </p>
      </section>

      <!-- 逼近 -->
      <section class="ins__sec">
        <h3 class="ins__h">逼近</h3>
        <div class="ins__row">
          <div class="seg seg--sm">
            <button
              v-for="s in sideOptions"
              :key="s.key"
              type="button"
              class="seg__btn"
              :class="{ 'is-on': side === s.key }"
              @click="setSide(s.key)"
            >
              {{ s.label }}
            </button>
          </div>
        </div>

        <label class="ins__label">{{ hLabel }}</label>
        <input
          class="ins__range"
          type="range"
          min="-10"
          max="-1"
          step="0.1"
          :value="hExp"
          @input="setH(Number($event.target.value))"
        />

        <div class="ins__row">
          <button class="btn btn--sm" type="button" @click="playing ? pause() : play()">
            <Icon :name="playing ? 'pause' : 'play'" :size="12" />
            {{ playing ? '暂停' : '逐步逼近' }}
          </button>
          <button class="btn btn--sm btn--ghost" type="button" @click="step">单步</button>
          <button class="btn btn--sm btn--ghost" type="button" @click="reset">重置</button>
        </div>
        <p v-if="pair.side === 'right'" class="ins__dim ins__dim--tight">
          这一组只在右半轴有定义（√x），所以只能从右侧逼近。
        </p>
      </section>

      <!-- 读数 -->
      <section class="ins__sec">
        <h3 class="ins__h">当前读数</h3>
        <div class="ins__kv">
          <div class="ins__kv-row">
            <span>x = x₀ + h</span>
            <span class="mono">{{ fmt(current?.x, 8) }}</span>
          </div>
          <div class="ins__kv-row">
            <span>f(x)</span>
            <span class="mono">{{ current?.f === null ? '不可用' : fmt(current.f, 6) }}</span>
          </div>
          <div class="ins__kv-row">
            <span>g(x)</span>
            <span class="mono">{{ current?.g === null ? '不可用' : fmt(current.g, 6) }}</span>
          </div>
          <div class="ins__kv-row ins__kv-row--em">
            <span>f(x)/g(x)</span>
            <span class="mono">{{ ratioText }}</span>
          </div>
        </div>
        <p v-if="current?.note" class="ins__note">{{ current.note }}</p>
        <p v-if="cancelText" class="ins__warn">
          {{ cancelText }}：这是<b>抵消误差</b>（两个几乎相等的数相减）。结论采用稳定写法。
        </p>
      </section>

      <!-- 阶的判定 -->
      <section class="ins__sec">
        <h3 class="ins__h">
          阶的判定（数值观察）
          <span class="chip chip--xs" :class="`chip--${orderInfo.tone}`">{{ orderInfo.label }}</span>
        </h3>
        <p class="ins__note">{{ order.note }}</p>
        <div v-if="order.samples?.length" class="ins__mini">
          <span class="ins__mini-label">最近几次比值：</span>
          <span class="mono">
            {{ order.samples.slice(-5).map((s) => fmt(s.ratio, 5)).join('、') }}
          </span>
        </div>
        <p v-if="agree === false" class="ins__warn">
          数值判定（{{ orderInfo.label }}）与手推结论（{{ ORDER_LABELS[pair.expected] }}）不一致 ——
          这通常说明采样范围不足以分辨，而不是手推结论错了。
        </p>
        <p v-else-if="agree === true" class="ins__ok">
          与手推结论一致：{{ ORDER_LABELS[pair.expected] }}。
        </p>
        <p class="ins__dim ins__dim--tight">
          数值观察不等于证明：这里只检查了有限个逼近距离上的比值。
        </p>
      </section>

      <!-- 等价替换专项 -->
      <section class="ins__sec">
        <button class="ins__toggle" type="button" @click="replaceOpen = !replaceOpen">
          <Icon :name="replaceOpen ? 'chevronDown' : 'chevronRight'" :size="12" />
          等价替换：什么时候能用
        </button>

        <template v-if="replaceOpen">
          <p class="ins__tex">
            <b>乘除结构可以替换。</b>若 f ~ f′、g ~ g′，则 lim (f·g)/(f′·g′) = 1。
          </p>
          <table class="tbl">
            <thead>
              <tr><th>h</th><th>原式</th><th>替换后</th><th>比值</th></tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in productRows.slice(-4)" :key="`p-${i}`">
                <td class="mono">{{ fmt(r.h, 3) }}</td>
                <td class="mono">{{ fmt(r.original, 6) }}</td>
                <td class="mono">{{ fmt(r.replaced, 6) }}</td>
                <td class="mono">{{ fmt(r.ratio, 6) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="ins__dim ins__dim--tight">
            原式 (sin x · tan x)/x²，用 sin x ~ x、tan x ~ x 替换后得 x·x/x² = 1。比值趋于 1，替换成立。
          </p>

          <p class="ins__tex ins__tex--warn">
            <b>加减结构不能随便替换。</b>sin x ~ x，但 sin x − x 不能替换成 x − x = 0。
          </p>
          <table class="tbl">
            <thead>
              <tr><th>h</th><th>sin x − x</th><th>替换后</th><th>(sin x − x)/x³</th></tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in subtractRows.slice(-4)" :key="`s-${i}`">
                <td class="mono">{{ fmt(r.h, 3) }}</td>
                <td class="mono">{{ fmt(r.exact, 6) }}</td>
                <td class="mono">{{ r.replaced }}</td>
                <td class="mono">{{ fmt(r.ratio, 6) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="ins__dim ins__dim--tight">
            比值趋于 −1/6（而不是 0）。低阶项相消之后，是更高阶的 −x³/6 决定了结果。
          </p>
          <div class="ins__tex">
            <MathTex :tex="String.raw`\lim_{x\to0}\frac{\sin x-x}{x^{3}}=-\frac{1}{6}`" display />
          </div>
        </template>
      </section>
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
  gap: 3px;
}
.preset {
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper-2);
  color: var(--ink-600);
  font-size: 9.5px;
  text-align: left;
  cursor: pointer;
}
.preset.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-weight: 600;
}
.seg {
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: var(--paper-3);
}
.seg--sm .seg__btn {
  height: 20px;
  padding: 0 8px;
  border-radius: 5px;
  font-size: 10px;
  color: var(--ink-500);
}
.seg--sm .seg__btn.is-on {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}
.ins__label {
  display: block;
  margin: 8px 0 3px;
  font-size: 10px;
  color: var(--ink-500);
  font-family: var(--font-mono);
}
.ins__range {
  width: 100%;
}
.ins__row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  flex-wrap: wrap;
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
.ins__warn {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 9.5px;
  line-height: 1.55;
}
.ins__ok {
  margin: 6px 0 0;
  font-size: 10px;
  color: var(--ok);
}
.ins__tex {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  color: var(--ink-700);
  font-size: 10px;
  line-height: 1.6;
}
.ins__tex--warn {
  background: var(--warn-soft);
  color: var(--warn);
  margin-top: 10px;
}
.ins__bullets {
  margin: 4px 0 0;
  padding-left: 15px;
  color: var(--ink-600);
  font-size: 10px;
  line-height: 1.7;
}
.ins__mini {
  margin-top: 6px;
  font-size: 9.5px;
  color: var(--ink-500);
  line-height: 1.6;
}
.ins__mini-label {
  color: var(--ink-400);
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
  font-size: 9px;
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
.chip--xs {
  padding: 1px 5px;
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
