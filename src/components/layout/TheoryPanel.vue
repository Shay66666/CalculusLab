<script setup>
import { ref } from 'vue'
import Icon from '@/components/ui/Icon.vue'

const props = defineProps({
  tabs: { type: Array, required: true },
  active: { type: String, required: true }
})

const emit = defineEmits(['update:active'])

const collapsed = ref(false)

function select(key) {
  emit('update:active', key)
  if (collapsed.value) collapsed.value = false
}
</script>

<template>
  <section class="theory" :class="{ 'is-collapsed': collapsed }">
    <div class="theory__tabs">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="theory__tab"
        :class="{ 'is-active': tab.key === active }"
        @click="select(tab.key)"
      >
        <span class="theory__tab-index">{{ tab.index }}</span>
        {{ tab.label }}
      </button>

      <span class="theory__tabs-spacer" />

      <button
        class="btn btn--icon btn--sm btn--ghost theory__toggle"
        type="button"
        :aria-label="collapsed ? '展开原理面板' : '收起原理面板'"
        @click="collapsed = !collapsed"
      >
        <Icon :name="collapsed ? 'chevronRight' : 'chevronDown'" :size="14" />
      </button>
    </div>

    <div class="theory__body">
      <div :key="active" class="theory__inner">
        <slot />
      </div>
    </div>
  </section>
</template>

<style scoped>
.theory__tabs-spacer {
  flex: 1;
  min-width: 8px;
}

.theory__toggle {
  align-self: center;
  margin-right: 2px;
}

.theory__inner {
  animation: fade-in 0.2s var(--ease);
}

@keyframes fade-in {
  from {
    opacity: 0;
    transform: translateY(3px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
