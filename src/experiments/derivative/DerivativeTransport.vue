<script setup>
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'

const props = defineProps({
  playing: { type: Boolean, default: false },
  h: { type: Number, default: 1 },
  min: { type: Number, default: 1e-7 },
  max: { type: Number, default: 1 },
  speed: { type: Number, default: 1 },
  speeds: { type: Array, default: () => [] },
  direction: { type: Number, default: 1 },
  hint: { type: String, default: '' }
})

const emit = defineEmits(['toggle', 'reset', 'shrink', 'grow', 'speed', 'flip'])

const pct = computed(() => {
  const lo = Math.log10(Math.max(1e-300, props.min))
  const hi = Math.log10(Math.max(props.min * 1.000001, props.max))
  const cur = Math.log10(Math.max(1e-300, props.h))
  if (!(hi > lo)) return 0
  return Math.max(0, Math.min(100, ((cur - lo) / (hi - lo)) * 100))
})

const hLabel = computed(() => {
  const v = props.h
  if (!Number.isFinite(v)) return '—'
  if (v >= 1e-3) return v.toPrecision(4)
  return v.toExponential(2)
})

const sideLabel = computed(() => (props.direction >= 0 ? 'Q 在 P 右侧' : 'Q 在 P 左侧'))
</script>

<template>
  <div class="transport">
    <button
      class="transport__play"
      type="button"
      :aria-label="playing ? '暂停' : '播放'"
      :title="playing ? '暂停（空格）' : '让 Δx 自动减小（空格）'"
      @click="emit('toggle')"
    >
      <Icon :name="playing ? 'pause' : 'play'" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="Δx 增大一档"
      aria-label="Δx 增大一档"
      @click="emit('grow')"
    >
      <Icon name="zoomOut" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="Δx 减小一档"
      aria-label="Δx 减小一档"
      @click="emit('shrink')"
    >
      <Icon name="zoomIn" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="Δx 回到起点"
      aria-label="Δx 回到起点"
      @click="emit('reset')"
    >
      <Icon name="restart" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="切换逼近方向（左 / 右）"
      aria-label="切换逼近方向"
      @click="emit('flip')"
    >
      <Icon name="arrowLeft" :size="14" />
    </button>

    <div class="transport__progress">
      <div class="transport__track">
        <div class="transport__fill" :style="{ width: `${pct}%` }" />
      </div>
      <span class="transport__meta mono">Δx = {{ hLabel }}</span>
    </div>

    <span class="transport__side">{{ sideLabel }}</span>

    <div class="speeds" role="group" aria-label="动画速度">
      <button
        v-for="option in speeds"
        :key="option.value"
        type="button"
        class="speeds__btn"
        :class="{ 'is-active': option.value === speed }"
        @click="emit('speed', option.value)"
      >
        {{ option.label }}
      </button>
    </div>

    <span v-if="hint" class="transport__hint">{{ hint }}</span>
  </div>
</template>

<style scoped>
.transport__track {
  position: relative;
  height: 4px;
  border-radius: 2px;
  background: #e7ecf5;
  overflow: hidden;
}

.transport__fill {
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(90deg, #c2255c, var(--accent));
  transition: width 0.08s linear;
}

.transport__side {
  font-size: 10.5px;
  color: var(--ink-400);
  white-space: nowrap;
}

.speeds {
  display: flex;
  align-items: center;
  gap: 1px;
  padding: 2px;
  border-radius: var(--r-sm);
  background: #eef1f7;
  flex: none;
}

.speeds__btn {
  height: 20px;
  padding: 0 7px;
  border-radius: 5px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-500);
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}

.speeds__btn:hover {
  color: var(--ink-800);
}

.speeds__btn.is-active {
  background: var(--paper);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(16, 30, 54, 0.1);
}

.transport__hint {
  font-size: 10.5px;
  color: var(--ink-400);
  white-space: nowrap;
}

@media (max-width: 900px) {
  .transport__side,
  .transport__hint {
    display: none;
  }
}
</style>
