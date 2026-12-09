<script setup>
/**
 * 弧长与旋转曲面面积 · 检视面板
 */
import { computed } from 'vue'

import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/antiderivative'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, a, b, setA, setB, bounds, segments, setSegments, exact, surface, poly, convergence, ratio } = props.api

const showPoly = defineModel('showPoly', { type: Boolean, default: true })
const showSurface = defineModel('showSurface', { type: Boolean, default: false })

/** 数值是否可用：积分失败（有采样点取不到值）时一律显示「不可用」 */
const num = (v, d = 6) => (v === null || v === undefined ? '不可用' : fmt(v, d))
const exactOk = computed(() => exact.value.ok && exact.value.length !== null)
const surfaceOk = computed(() => surface.value.ok && surface.value.area !== null)

/**
 * 手推解析值只在**预设的默认区间**上成立（π/2 是 [0,1] 上的弧长）。
 * 一旦用户把端点拖走，就不能再拿它去和别的区间上的数值结果比较。
 */
const onDefaultRange = computed(
  () => Math.abs(a.value - preset.value.a) < 1e-9 && Math.abs(b.value - preset.value.b) < 1e-9
)

const boundNote = computed(() => {
  if (preset.value.exactLength === null) return '无初等闭式解（只给数值积分）'
  return onDefaultRange.value
    ? `手推 ${fmt(preset.value.exactLength, 6)}（仅在该预设的默认区间上成立）`
    : '当前区间不是预设默认区间，手推值不适用'
})
</script>

<template>
  <aside class="inspector arc-ins">
    <div class="arc-ins__scroll">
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
        <h3 class="sec__h">弧长公式</h3>
        <figure class="tex"><MathTex :tex="preset.tex" display /></figure>
        <figure class="tex tex--sm"><MathTex :tex="String.raw`L=\int_a^b\sqrt{1+\left[f'(x)\right]^{2}}\,dx`" display /></figure>
        <p class="dim dim--tight">
          折线长度 = Σ√(Δx² + Δy²)；当 Δx → 0 时，Δy ≈ f′(x)Δx，于是 √(Δx²+Δy²) → √(1+f′²)dx。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">旋转曲面面积公式</h3>
        <figure class="tex"><MathTex :tex="preset.surfaceTex" display /></figure>
        <figure class="tex tex--sm"><MathTex :tex="String.raw`S=2\pi\int_a^b\left|f(x)\right|\sqrt{1+\left[f'(x)\right]^{2}}\,dx`" display /></figure>
        <p class="dim dim--tight">
          半径是 <b>|f(x)|</b>：绕 x 轴旋转，曲面上每一点到轴的距离就是 |y|。面积里是 |y| 的一次方（体积才是平方）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">区间与分割数</h3>
        <div class="row">
          <span class="mono label">a</span>
          <input class="range" type="range" :min="bounds.lo" :max="bounds.hi" :step="(bounds.hi - bounds.lo) / 400" :value="a" @input="setA(Number($event.target.value))" />
          <span class="mono val">{{ fmt(a, 4) }}</span>
        </div>
        <div class="row">
          <span class="mono label">b</span>
          <input class="range" type="range" :min="bounds.lo" :max="bounds.hi" :step="(bounds.hi - bounds.lo) / 400" :value="b" @input="setB(Number($event.target.value))" />
          <span class="mono val">{{ fmt(b, 4) }}</span>
        </div>
        <div class="row">
          <span class="mono label">n</span>
          <input class="range" type="range" min="1" :max="api.MAX_SEGMENTS" step="1" :value="segments" @input="setSegments(Number($event.target.value))" />
          <span class="mono val">{{ segments }}</span>
        </div>
        <div class="row checks">
          <label class="chk"><input v-model="showPoly" type="checkbox" /><span>显示折线</span></label>
          <label class="chk"><input v-model="showSurface" type="checkbox" /><span>显示旋转半径</span></label>
        </div>
      </section>

      <section class="sec">
        <h3 class="sec__h">结果</h3>
        <div class="kv">
          <div class="kv-row kv-row--em">
            <span>弧长（积分）L</span>
            <span class="mono">{{ exactOk ? num(exact.length) : '不可用' }}</span>
          </div>
          <div class="kv-row">
            <span>折线长度</span>
            <span class="mono">{{ num(poly.length) }}</span>
          </div>
          <div class="kv-row">
            <span>绝对误差</span>
            <span class="mono">{{ convergence ? convergence.err.toExponential(2) : '—' }}</span>
          </div>
          <div class="kv-row">
            <span>曲面面积 S</span>
            <span class="mono">{{ surfaceOk ? num(surface.area) : '不可用' }}</span>
          </div>
        </div>
        <p class="dim dim--tight">
          解析对照：{{ boundNote }}。<span v-if="surface.negativeRadius">{{ surface.note }}</span>
        </p>
        <p v-if="ratio" class="dim dim--tight">
          n → 2n 时误差缩小
          <b>{{ ratio.ratio === null ? '—' : `${ratio.ratio.toFixed(1)} 倍` }}</b>
          <span v-if="ratio.ratio !== null">
            （光滑曲线上这是<b>渐近</b>规律：误差 ~ C/n²，n 加倍约缩 4 倍；弯曲剧烈或端点竖直时会更慢，不是每步都成立）
          </span>
          <span v-else>{{ ratio.note }}</span>
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">适用条件</h3>
        <ul class="cond">
          <li>f 在 [a, b] 上连续，内部有连续导数（端点处的竖直切线会让被积函数无界）；</li>
          <li>曲面面积要求 f 的值域非负（本实验取 |f|，曲线在轴下方也不会算出负面积）；</li>
          <li>折线逼近的收敛速度取决于曲率：直线一开始就精确，端点竖直的曲线收敛很慢。</li>
        </ul>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.arc-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.arc-ins__scroll {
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
.tex {
  margin: 0 0 5px;
  padding: 7px;
  border-radius: var(--r-xs);
  background: var(--paper-3);
  text-align: center;
  overflow-x: auto;
}
.tex--sm {
  background: var(--paper-2);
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
  min-width: 12px;
}
.val {
  font-size: 10px;
  color: var(--ink-600);
  min-width: 40px;
  text-align: right;
}
.checks {
  gap: 12px;
}
.chk {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  color: var(--ink-600);
  cursor: pointer;
}
.kv {
  margin-top: 2px;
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
  padding-left: 16px;
  font-size: 9.5px;
  line-height: 1.6;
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
.note {
  margin: 6px 0 0;
  font-size: 9.5px;
  line-height: 1.55;
  color: var(--ink-600);
}
</style>
