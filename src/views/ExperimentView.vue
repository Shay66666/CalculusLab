<script setup>
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

import ChapterSidebar from '@/components/layout/ChapterSidebar.vue'
import PlannedExperiment from '@/components/layout/PlannedExperiment.vue'
import { findExperiment } from '@/data/curriculum'
import { getExperimentModule } from '@/experiments/registry'

const route = useRoute()

const experiment = computed(() => findExperiment(route.params.slug))
const module = computed(() =>
  experiment.value ? getExperimentModule(experiment.value.slug) : null
)

// 实验页没有 meta.title，刷新后标签页会退回默认标题，这里补上
watchEffect(() => {
  if (experiment.value) document.title = `${experiment.value.title} · Calculus Lab`
})
</script>

<template>
  <ChapterSidebar />

  <component :is="module" v-if="module" :key="experiment.slug" />

  <PlannedExperiment v-else-if="experiment" :experiment="experiment" />

  <main v-else class="missing">
    <div class="missing__card">
      <span class="chip chip--danger">404</span>
      <h1 class="missing__title">没有找到这个实验</h1>
      <p class="missing__text">
        链接中的实验编号 <code class="mono">{{ route.params.slug }}</code> 不存在，
        可能已经改名或尚未登记到课程目录中。
      </p>
      <router-link class="btn btn--primary" to="/">返回首页</router-link>
    </div>
  </main>
</template>

<style scoped>
.missing {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 40px 20px;
}

.missing__card {
  max-width: 420px;
  padding: 30px;
  text-align: center;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-2);
}

.missing__title {
  margin-top: 12px;
  font-family: var(--font-serif);
  font-size: 22px;
  font-weight: 600;
  color: var(--ink-900);
}

.missing__text {
  margin: 8px 0 18px;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--ink-500);
}

.missing__text code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--paper-3);
  border: 1px solid var(--line-soft);
}
</style>
