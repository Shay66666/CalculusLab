<script setup>
import { computed } from 'vue'

import Icon from '@/components/ui/Icon.vue'
import { findExperiment, stats } from '@/data/curriculum'

const props = defineProps({
  experiment: { type: Object, required: true }
})

const readyExperiment = computed(
  () => findExperiment('function-plotter') ?? null
)
</script>

<template>
  <main class="planned">
    <div class="planned__inner">
      <nav class="planned__crumb">
        <router-link to="/">首页</router-link>
        <Icon name="chevronRight" :size="12" />
        <span>{{ experiment.chapterTitle }}</span>
        <Icon name="chevronRight" :size="12" />
        <span class="planned__crumb-current">{{ experiment.title }}</span>
      </nav>

      <section class="planned__card">
        <div class="planned__status">
          <span class="chip chip--warn">
            <Icon name="alert" :size="11" />
            待开发
          </span>
          <span class="chip chip--plain">{{ experiment.phase }}</span>
          <span class="planned__code mono">
            实验 {{ experiment.chapterIndex }} · {{ String(experiment.order).padStart(2, '0') }}
          </span>
        </div>

        <h1 class="planned__title">{{ experiment.title }}</h1>
        <p class="planned__summary">{{ experiment.summary }}</p>

        <div class="planned__grid">
          <div class="planned__col">
            <h2 class="planned__h">计划覆盖的知识点</h2>
            <ul class="planned__focus">
              <li v-for="item in experiment.focus" :key="item">
                <Icon name="check" :size="12" />
                {{ item }}
              </li>
            </ul>
          </div>

          <div class="planned__col">
            <h2 class="planned__h">为什么现在还是空的</h2>
            <p class="planned__note">
              该入口在课程地图里存在，但当前版本还没有对应的教学实验。
              为了不出现「点进去什么都没有」的假功能，未实现的实验一律如实标注，
              并保留导航入口，方便教师了解后续规划（v1.0.0-rc.1 已实现全部 30 个实验）。
            </p>
          </div>
        </div>

        <div class="planned__actions">
          <router-link
            v-if="readyExperiment"
            class="btn btn--primary"
            :to="`/lab/${readyExperiment.slug}`"
          >
            <Icon name="lab" :size="14" />
            先去体验已上线的实验
          </router-link>
          <router-link class="btn" to="/">
            <Icon name="arrowLeft" :size="14" />
            返回课程首页
          </router-link>
          <span class="planned__progress">
            当前进度 {{ stats.ready }} / {{ stats.total }} 个实验可用
          </span>
        </div>
      </section>

      <p class="planned__foot">
        开发顺序会按章节推进：函数与极限 → 导数与微分 → 积分与级数 → 多元与微分方程。
      </p>
    </div>
  </main>
</template>

<style scoped>
.planned {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  background:
    radial-gradient(760px 380px at 70% 0%, rgba(164, 88, 11, 0.06), transparent 62%),
    var(--shell);
}

.planned__inner {
  max-width: 880px;
  margin: 0 auto;
  padding: 28px 28px 56px;
}

.planned__crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--ink-400);
}

.planned__crumb a {
  color: var(--ink-500);
}

.planned__crumb a:hover {
  color: var(--accent);
}

.planned__crumb-current {
  color: var(--ink-700);
  font-weight: 550;
}

.planned__card {
  margin-top: 14px;
  padding: 26px 28px 24px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-2);
}

.planned__status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.planned__code {
  font-size: 10.5px;
  color: var(--ink-300);
  margin-left: auto;
}

.planned__title {
  margin-top: 14px;
  font-family: var(--font-serif);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ink-900);
}

.planned__summary {
  margin-top: 8px;
  max-width: 60ch;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--ink-500);
}

.planned__grid {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1fr);
  gap: 28px;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--line-soft);
}

.planned__h {
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.05em;
  color: var(--ink-400);
  text-transform: uppercase;
}

.planned__focus {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}

.planned__focus li {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--ink-700);
}

.planned__focus :deep(svg) {
  color: var(--ok);
}

.planned__note {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.8;
  color: var(--ink-500);
}

.planned__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid var(--line-soft);
}

.planned__progress {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-300);
}

.planned__foot {
  margin-top: 16px;
  font-size: 11.5px;
  color: var(--ink-400);
  text-align: center;
}

@media (max-width: 760px) {
  .planned__grid {
    grid-template-columns: 1fr;
    gap: 20px;
  }

  .planned__card {
    padding: 20px;
  }

  .planned__title {
    font-size: 21px;
  }

  .planned__progress {
    margin-left: 0;
  }
}
</style>
