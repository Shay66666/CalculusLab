<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import Icon from '@/components/ui/Icon.vue'
import { findExperiment } from '@/data/curriculum'
import { useUiState } from '@/composables/useUiState'

const route = useRoute()
const { state, toggleSidebar, toggleFocus, toggleFocusPanel } = useUiState()

const isLab = computed(() => route.name === 'experiment')
const experiment = computed(() =>
  isLab.value ? findExperiment(route.params.slug) : null
)

const kicker = computed(() => {
  const exp = experiment.value
  if (!exp) return '平台首页'
  return `实验 ${exp.chapterIndex}-${String(exp.order).padStart(2, '0')}`
})

const title = computed(() =>
  experiment.value ? experiment.value.title : '微积分交互式可视化教学平台'
)
</script>

<template>
  <header class="app-header">
    <button
      v-if="isLab"
      class="btn btn--icon btn--ghost header-menu"
      type="button"
      aria-label="打开课程目录"
      @click="toggleSidebar"
    >
      <Icon name="menu" :size="18" />
    </button>

    <router-link to="/" class="app-header__brand" aria-label="返回首页">
      <span class="brand-mark">∫</span>
      <span class="brand-text">
        <span class="brand-text__name">Calculus Lab</span>
        <span class="brand-text__sub">微积分交互式可视化教学平台</span>
      </span>
    </router-link>

    <div class="app-header__divider" />

    <div class="app-header__title">
      <span class="chip chip--plain header-kicker">{{ kicker }}</span>
      <span class="app-header__title-main">{{ title }}</span>
      <span
        v-if="experiment"
        class="chip header-status"
        :class="experiment.status === 'ready' ? 'chip--ok' : 'chip--warn'"
      >
        {{ experiment.status === 'ready' ? '可实验' : '待开发' }}
      </span>
    </div>

    <div class="app-header__actions">
      <span class="chip chip--plain header-phase">v1.0.0-rc.1 · 发布候选</span>
      <div class="header-sep" />
      <button
        v-if="state.focusMode && isLab"
        class="btn btn--sm"
        :class="{ 'btn--active': state.focusPanel }"
        type="button"
        :aria-pressed="state.focusPanel"
        title="演示模式下打开 / 收起参数面板"
        @click="toggleFocusPanel"
      >
        <Icon name="layers" :size="14" />
        <span class="header-focus-label">参数面板</span>
      </button>
      <button
        class="btn btn--sm"
        type="button"
        :title="state.focusMode ? '退出全屏演示（Esc）' : '进入全屏演示，适合课堂投影'"
        @click="toggleFocus"
      >
        <Icon :name="state.focusMode ? 'shrink' : 'expand'" :size="14" />
        <span class="header-focus-label">{{ state.focusMode ? '退出演示' : '全屏演示' }}</span>
      </button>
    </div>
  </header>
</template>

<style scoped>
.header-menu {
  display: none;
}

.header-kicker {
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.02em;
}

@media (max-width: 1024px) {
  .header-menu {
    display: inline-flex;
  }
}

@media (max-width: 900px) {
  .header-phase {
    display: none;
  }
}

@media (max-width: 620px) {
  .header-kicker {
    display: none;
  }

  .header-focus-label {
    display: none;
  }

  .header-status {
    display: none;
  }
}
</style>
