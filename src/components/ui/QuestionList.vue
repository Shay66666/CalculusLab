<script setup>
import { ref } from 'vue'
import Icon from './Icon.vue'

const props = defineProps({
  questions: { type: Array, default: () => [] }
})

const open = ref({})

function toggle(i) {
  open.value = { ...open.value, [i]: !open.value[i] }
}
</script>

<template>
  <div class="qs">
    <p class="qs__lead">
      建议先自己动手验证，再展开提示。以下问题都可以在本实验的图形上直接观察到。
    </p>
    <ol class="qs__list">
      <li v-for="(item, i) in questions" :key="i" class="q">
        <div class="q__head">
          <span class="q__num">{{ String(i + 1).padStart(2, '0') }}</span>
          <p class="q__text">{{ item.q }}</p>
        </div>
        <button class="q__toggle" type="button" @click="toggle(i)">
          <Icon :name="open[i] ? 'chevronDown' : 'compass'" :size="12" />
          {{ open[i] ? '收起提示' : '查看提示' }}
        </button>
        <p v-show="open[i]" class="q__hint">{{ item.hint }}</p>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.qs {
  max-width: 82ch;
}

.qs__lead {
  margin-bottom: 12px;
  font-size: 12.5px;
  color: var(--ink-400);
}

.qs__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.q {
  padding: 11px 14px;
  border: 1px solid var(--line-soft);
  border-radius: var(--r-md);
  background: var(--paper-2);
}

.q__head {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.q__num {
  flex: none;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  padding-top: 3px;
  letter-spacing: 0.04em;
}

.q__text {
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ink-700);
}

.q__toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 7px 0 0 30px;
  padding: 2px 7px;
  border-radius: var(--r-full);
  font-size: 11px;
  color: var(--ink-500);
  border: 1px dashed var(--line-strong);
  transition: color 0.14s var(--ease), border-color 0.14s var(--ease);
}

.q__toggle:hover {
  color: var(--accent-ink);
  border-color: var(--accent-line);
  background: var(--accent-soft-2);
}

.q__hint {
  margin: 8px 0 0 30px;
  padding-left: 10px;
  border-left: 2px solid var(--accent-line);
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-500);
}
</style>
