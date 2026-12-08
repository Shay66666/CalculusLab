<script setup>
import { computed } from 'vue'
import katex from 'katex'

/**
 * KaTeX 公式渲染
 * - tex 为空时降级显示 fallback（纯文本）
 * - 渲染失败不抛错，避免一个坏公式拖垮整页
 */
const props = defineProps({
  tex: { type: String, default: '' },
  display: { type: Boolean, default: false },
  fallback: { type: String, default: '' },
  color: { type: String, default: '' }
})

const html = computed(() => {
  const src = (props.tex || '').trim()
  if (!src) return ''
  try {
    return katex.renderToString(src, {
      displayMode: props.display,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'html'
    })
  } catch {
    return ''
  }
})

const styleVars = computed(() => (props.color ? { color: props.color } : {}))
</script>

<template>
  <span
    v-if="html"
    class="math-tex"
    :class="{ 'math-tex--display': display }"
    :style="styleVars"
    v-html="html"
  />
  <span v-else class="math-tex math-tex--fallback" :style="styleVars">{{ fallback || tex }}</span>
</template>

<style scoped>
.math-tex {
  display: inline-block;
  max-width: 100%;
}

.math-tex--display {
  display: block;
  overflow-x: auto;
  overflow-y: hidden;
}

.math-tex--fallback {
  font-family: var(--font-mono);
  font-size: 0.92em;
  color: var(--ink-600);
  word-break: break-all;
}
</style>
