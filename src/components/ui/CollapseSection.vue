<script setup>
import { ref } from 'vue'
import Icon from './Icon.vue'

const props = defineProps({
  title: { type: String, default: '' },
  open: { type: Boolean, default: true },
  dense: { type: Boolean, default: false }
})

const expanded = ref(props.open)
</script>

<template>
  <section class="cs" :class="{ 'is-open': expanded, 'is-dense': dense }">
    <button class="cs__head" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
      <Icon :name="expanded ? 'chevronDown' : 'chevronRight'" :size="13" class="cs__chevron" />
      <span class="cs__title">{{ title }}</span>
      <span class="cs__extra">
        <slot name="extra" />
      </span>
    </button>
    <div v-show="expanded" class="cs__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.cs {
  border-bottom: 1px solid var(--line-soft);
}

.cs__head {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  text-align: left;
  color: var(--ink-700);
  transition: background 0.14s var(--ease);
}

.cs__head:hover {
  background: var(--paper-3);
}

.cs__chevron {
  color: var(--ink-300);
  transition: color 0.14s var(--ease);
}

.cs__head:hover .cs__chevron {
  color: var(--ink-500);
}

.cs__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: 0.02em;
  color: var(--ink-600);
}

.cs__extra {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.cs__body {
  padding: 0 12px 12px;
}

.is-dense .cs__body {
  padding: 0 12px 8px;
}
</style>
