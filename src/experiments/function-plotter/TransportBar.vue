<script setup>
import { computed, ref } from 'vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({
  playing: { type: Boolean, default: false },
  progress: { type: Number, default: 1 },
  speed: { type: Number, default: 1 },
  speeds: { type: Array, default: () => [] },
  hint: { type: String, default: '' }
})

const emit = defineEmits(['toggle', 'reset', 'seek', 'speed'])

const scrubEl = ref(null)
const dragging = ref(false)

const percent = computed(() => Math.round(props.progress * 100))
const fillStyle = computed(() => ({ width: `${props.progress * 100}%` }))
const thumbStyle = computed(() => ({ left: `${props.progress * 100}%` }))

function ratioFromEvent(event) {
  const el = scrubEl.value
  if (!el) return 0
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return 0
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
}

function onPointerDown(event) {
  dragging.value = true
  el()?.setPointerCapture?.(event.pointerId)
  emit('seek', ratioFromEvent(event))
}

function onPointerMove(event) {
  if (!dragging.value) return
  emit('seek', ratioFromEvent(event))
}

function onPointerUp(event) {
  dragging.value = false
  el()?.releasePointerCapture?.(event.pointerId)
}

function el() {
  return scrubEl.value
}

function onKeydown(event) {
  const step = event.shiftKey ? 0.1 : 0.02
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    emit('seek', Math.min(1, props.progress + step))
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    emit('seek', Math.max(0, props.progress - step))
  }
}
</script>

<template>
  <div class="transport">
    <button
      class="transport__play"
      type="button"
      :aria-label="playing ? '暂停' : '播放'"
      @click="emit('toggle')"
    >
      <Icon :name="playing ? 'pause' : 'play'" :size="14" />
    </button>

    <button
      class="btn btn--icon btn--sm btn--ghost"
      type="button"
      title="重置并重新播放"
      aria-label="重置并重新播放"
      @click="emit('reset')"
    >
      <Icon name="restart" :size="14" />
    </button>

    <div class="transport__progress">
      <div
        ref="scrubEl"
        class="scrub"
        role="slider"
        tabindex="0"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-label="绘制进度"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @keydown="onKeydown"
      >
        <div class="scrub__track">
          <div class="scrub__fill" :style="fillStyle" />
        </div>
        <div class="scrub__thumb" :style="thumbStyle" />
      </div>
      <span class="transport__meta">{{ percent }}%</span>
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
