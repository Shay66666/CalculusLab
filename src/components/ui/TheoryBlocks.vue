<script setup>
import MathTex from './MathTex.vue'
import Icon from './Icon.vue'

defineProps({
  blocks: { type: Array, default: () => [] }
})
</script>

<template>
  <div class="blocks">
    <template v-for="(block, i) in blocks" :key="i">
      <h4 v-if="block.type === 'h'" class="blocks__h">{{ block.text }}</h4>

      <p v-else-if="block.type === 'p'" class="blocks__p">{{ block.text }}</p>

      <figure v-else-if="block.type === 'tex'" class="blocks__tex">
        <MathTex :tex="block.tex" display />
        <figcaption v-if="block.caption">{{ block.caption }}</figcaption>
      </figure>

      <ul v-else-if="block.type === 'list'" class="blocks__list">
        <li v-for="(item, j) in block.items" :key="j">{{ item }}</li>
      </ul>

      <div v-else-if="block.type === 'note'" class="blocks__callout blocks__callout--note">
        <Icon name="info" :size="14" class="blocks__callout-icon" />
        <p>{{ block.text }}</p>
      </div>

      <div v-else-if="block.type === 'warn'" class="blocks__callout blocks__callout--warn">
        <Icon name="alert" :size="14" class="blocks__callout-icon" />
        <p>{{ block.text }}</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.blocks {
  max-width: 82ch;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--ink-600);
}

.blocks > * + * {
  margin-top: 9px;
}

.blocks__h {
  margin-top: 16px;
  font-size: 12.5px;
  font-weight: 680;
  letter-spacing: 0.02em;
  color: var(--ink-800);
}

.blocks__h:first-child {
  margin-top: 0;
}

.blocks__p {
  margin: 0;
}

.blocks__tex {
  margin: 10px 0;
  padding: 10px 16px;
  border-left: 2px solid var(--accent-line);
  background: linear-gradient(90deg, var(--accent-soft-2), transparent 85%);
  border-radius: 0 var(--r-sm) var(--r-sm) 0;
  overflow-x: auto;
}

.blocks__tex figcaption {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--ink-400);
}

.blocks__list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-left: 2px;
}

.blocks__list li {
  position: relative;
  padding-left: 15px;
}

.blocks__list li::before {
  content: "";
  position: absolute;
  left: 3px;
  top: 0.72em;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent-line);
}

.blocks__callout {
  display: flex;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--r-sm);
  font-size: 12.5px;
  line-height: 1.65;
}

.blocks__callout p {
  margin: 0;
}

.blocks__callout-icon {
  margin-top: 2px;
  flex: none;
}

.blocks__callout--note {
  background: var(--accent-soft-2);
  border: 1px solid #e3e9fb;
  color: var(--ink-600);
}

.blocks__callout--note .blocks__callout-icon {
  color: var(--accent);
}

.blocks__callout--warn {
  background: var(--warn-soft);
  border: 1px solid var(--warn-line);
  color: #7a4a10;
}

.blocks__callout--warn .blocks__callout-icon {
  color: var(--warn);
}
</style>
