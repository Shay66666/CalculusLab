<script setup>
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'

const props = defineProps({
  playing: { type: Boolean, default: false },
  x: { type: Number, default: 0 },
  min: { type: Number, default: -1 },
  max: { type: Number, default: 1 },
  speed: { type: Number, default: 1 },
  speeds: { type: Array, default: () => [] },
  hint: { type: String, default: '' }
})

const emit = defineEmits(['toggle', 'reset', 'stepBack', 'stepForward', 'speed'])

const pct = computed(() => {
  const span = props.max - props.min
  if (!(span > 0)) return 0
  return Math.max(0, Math.min(100, ((props.x - props.min) / span) * 100))
})
</script>

<template>
  <div class="transport">
    <button
      class="transport__play"
      type="button"
      :aria-label="playing ? '暂停' : '播放'"
      :title="playing ? '暂停（空格）' : '播放（空格）'"
      @click="emit('toggle')"
    >
      <Icon :name="playing ? 'pause' : 'play'" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="上限退一小步"
      aria-label="上限退一小步"
      @click="emit('stepBack')"
    >
      <Icon name="arrowLeft" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="上限进一小步"
      aria-label="上限进一小步"
      @click="emit('stepForward')"
    >
      <Icon name="arrowRight" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="回到起点"
      aria-label="回到起点"
      @click="emit('reset')"
    >
      <Icon name="restart" :size="14" />
    </button>

    <div class="transport__progress">
      <div class="transport__track">
        <div class="transport__fill" :style="{ width: `${pct}%` }" />
      </div>
      <span class="transport__meta mono">x = {{ x.toFixed(2) }}</span>
    </div>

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
  background: linear-gradient(90deg, var(--accent), #6f8ff5);
  transition: width 0.1s linear;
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

@media (max-width: 640px) {
  .transport__hint {
    display: none;
  }
}
</style>
