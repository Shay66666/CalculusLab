<script setup>
import { computed } from 'vue'

/**
 * 参数滑块：滑块负责连续拖动，数字框负责精确输入
 */
const props = defineProps({
  modelValue: { type: Number, required: true },
  label: { type: String, default: 'a' },
  min: { type: Number, default: -5 },
  max: { type: Number, default: 5 },
  step: { type: Number, default: 0.1 },
  precision: { type: Number, default: 2 },
  active: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
  hint: { type: String, default: '' },
  color: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue'])

const fill = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.max(0, Math.min(1, (props.modelValue - props.min) / span)) * 100
})

const display = computed(() => Number(props.modelValue).toFixed(props.precision))

function commit(value) {
  if (props.disabled) return
  let v = Number(value)
  if (!Number.isFinite(v)) return
  v = Math.min(props.max, Math.max(props.min, v))
  emit('update:modelValue', v)
}

function onSlide(event) {
  commit(event.target.value)
}

function onInput(event) {
  const raw = event.target.value
  if (raw === '' || raw === '-') return
  commit(raw)
}

function onBlur(event) {
  // 输入非法时回填当前值，避免输入框长期空白
  if (event.target.value === '' || !Number.isFinite(Number(event.target.value))) {
    event.target.value = display.value
  }
}
</script>

<template>
  <div class="ps" :class="{ 'is-idle': !active, 'is-disabled': disabled }">
    <div class="ps__head">
      <span class="ps__label" :style="color ? { color } : {}">{{ label }}</span>
      <span v-if="hint" class="ps__hint">{{ hint }}</span>
      <span class="ps__spacer" />
      <input
        class="ps__num"
        type="number"
        :value="display"
        :min="min"
        :max="max"
        :step="step"
        :disabled="disabled"
        :aria-label="`${label} 的值`"
        @input="onInput"
        @change="onBlur"
      />
    </div>
    <input
      class="ps__range"
      type="range"
      :value="modelValue"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      :style="{ '--fill': fill + '%', '--thumb': color || 'var(--accent)' }"
      :aria-label="label"
      @input="onSlide"
    />
  </div>
</template>

<style scoped>
.ps {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 5px 0 3px;
}

.ps.is-idle {
  opacity: 0.52;
}

.ps.is-disabled {
  opacity: 0.4;
  pointer-events: none;
}

.ps__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 20px;
}

.ps__label {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-800);
  min-width: 14px;
}

.ps__hint {
  font-size: 10.5px;
  color: var(--ink-400);
  letter-spacing: 0.01em;
}

.ps__spacer {
  flex: 1;
}

.ps__num {
  width: 62px;
  height: 22px;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: var(--r-xs);
  background: var(--paper-2);
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--ink-800);
  text-align: right;
  transition: border-color 0.14s var(--ease);
  -moz-appearance: textfield;
}

.ps__num::-webkit-outer-spin-button,
.ps__num::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.ps__num:hover {
  border-color: var(--line-strong);
}

.ps__num:focus {
  outline: none;
  border-color: var(--accent);
  background: #fff;
}

.ps__range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 18px;
  background: transparent;
  cursor: grab;
  margin: 0;
}

.ps__range:active {
  cursor: grabbing;
}

.ps__range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 99px;
  background: linear-gradient(
    to right,
    var(--thumb) 0%,
    var(--thumb) var(--fill),
    #e6eaf2 var(--fill),
    #e6eaf2 100%
  );
}

.ps__range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--thumb);
  box-shadow: 0 1px 3px rgba(16, 30, 54, 0.22);
  transition: transform 0.1s var(--ease);
}

.ps__range:hover::-webkit-slider-thumb {
  transform: scale(1.12);
}

.ps__range::-moz-range-track {
  height: 4px;
  border-radius: 99px;
  background: #e6eaf2;
}

.ps__range::-moz-range-progress {
  height: 4px;
  border-radius: 99px;
  background: var(--thumb);
}

.ps__range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--thumb);
  box-shadow: 0 1px 3px rgba(16, 30, 54, 0.22);
}
</style>
