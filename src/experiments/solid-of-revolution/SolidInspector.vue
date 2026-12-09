<script setup>
/**
 * 旋转体体积 · 检视面板
 */
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import MathTex from '@/components/ui/MathTex.vue'
import { fmt } from '@/core/antiderivative'

const props = defineProps({ api: { type: Object, required: true } })
const { presets, presetId, preset, setPreset, isWasher, a, b, setA, setB, bounds, slices, setSlices, tilt, setTilt, volume, shellVolume, exact, rMax } = props.api

const num = (v) => (v === null || v === undefined ? '—' : fmt(v, 6))

const formula = computed(() =>
  isWasher.value
    ? String.raw`V=\pi\int_a^b\left[R(x)^{2}-r(x)^{2}\right]dx`
    : String.raw`V=\pi\int_a^b\left[f(x)\right]^{2}dx`
)

const gap = computed(() => {
  const v = volume.value
  if (!v.ok || v.volume === null || shellVolume.value === null) return null
  return Math.abs(shellVolume.value - v.volume) / Math.max(1, Math.abs(v.volume))
})
</script>

<template>
  <aside class="inspector sol-ins">
    <div class="sol-ins__scroll">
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
        <h3 class="sec__h">体积公式（解析）</h3>
        <figure class="tex"><MathTex :tex="preset.tex" display /></figure>
        <figure class="tex tex--sm"><MathTex :tex="formula" display /></figure>
        <p v-if="isWasher" class="warn">
          圆环的截面面积是 <b>π(R² − r²)</b>，不是 π(R − r)²。
          后者算的是「把圆环压扁成一条带」的立体，与真实体积差得很远。
        </p>
        <p v-else class="dim dim--tight">
          圆盘法：截面是半径为 |f(x)| 的圆，面积 πf²（平方保证非负，曲线在轴下方也不会算出负体积）。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">积分区间</h3>
        <div class="row">
          <span class="mono label">a</span>
          <input class="range" type="range" :min="bounds.lo" :max="bounds.hi" :step="(bounds.hi - bounds.lo) / 400" :value="a" @input="setA(Number($event.target.value))" />
          <span class="mono val">{{ fmt(a, 2) }}</span>
        </div>
        <div class="row">
          <span class="mono label">b</span>
          <input class="range" type="range" :min="bounds.lo" :max="bounds.hi" :step="(bounds.hi - bounds.lo) / 400" :value="b" @input="setB(Number($event.target.value))" />
          <span class="mono val">{{ fmt(b, 2) }}</span>
        </div>
        <p class="dim dim--tight">拖动端点，体积与示意图同步变化；解析值只在预设区间上给出。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">切片数 <span class="chip chip--xs chip--plain mono">{{ slices }}</span></h3>
        <input class="range" type="range" min="2" max="80" step="1" :value="slices" @input="setSlices(Number($event.target.value))" />
        <p class="dim dim--tight">
          切片只改变<b>示意精度</b>，不改变体积。片数越多，椭圆柱片越薄，看起来越像实心体。
          体积一栏是自适应 Simpson 的<b>数值积分参考值</b>，不是闭式解。
        </p>
      </section>

      <section class="sec">
        <h3 class="sec__h">视角</h3>
        <input class="range" type="range" min="0.15" max="0.7" step="0.01" :value="tilt" @input="setTilt(Number($event.target.value))" />
        <p class="dim dim--tight">压缩比越小，截面椭圆越扁（越「侧着看」）。</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">体积</h3>
        <div class="kv">
          <div class="kv-row">
            <span>最大半径 R_max</span>
            <span class="mono">{{ fmt(rMax, 4) }}</span>
          </div>
          <div class="kv-row kv-row--em">
            <span>数值积分参考值</span>
            <span class="mono">{{ num(volume.volume) }}</span>
          </div>
          <div class="kv-row">
            <span>逐片求和</span>
            <span class="mono">{{ num(shellVolume) }}</span>
          </div>
          <div v-if="exact !== null" class="kv-row">
            <span>手推解析值</span>
            <span class="mono">{{ num(exact) }}</span>
          </div>
        </div>
        <p v-if="gap !== null" class="dim dim--tight">
          逐片求和与数值积分相差 {{ (gap * 100).toFixed(2) }}%（同一套半径的两种累加，只作一致性参考）。
        </p>
        <p v-if="volume.swapped" class="warn">
          <Icon name="alert" :size="11" /> 区间上有 R(x) &lt; r(x)：模型写反了。界面不擅自交换内外半径。
        </p>
        <p class="note">{{ preset.note }}</p>
      </section>

      <section class="sec">
        <h3 class="sec__h">适用条件</h3>
        <ul class="cond">
          <li>截面垂直于旋转轴，且截面积可写成 π·r(x)² 的形式；</li>
          <li>圆盘法要求区域<b>紧贴</b>旋转轴（内半径为 0）；否则必须用圆环法；</li>
          <li>截面积处处非负 —— 半径取绝对值，体积不会因为曲线在轴下方而变成负数。</li>
        </ul>
      </section>

      <section class="sec">
        <button class="btn btn--sm btn--ghost" type="button" @click="api.resetAll()">恢复默认</button>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.sol-ins {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.sol-ins__scroll {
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
  min-width: 36px;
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
.warn {
  display: flex;
  gap: 4px;
  align-items: flex-start;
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
  font-size: 8.5px;
  letter-spacing: 0;
  text-transform: none;
}
</style>
