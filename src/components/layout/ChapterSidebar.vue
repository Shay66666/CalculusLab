<script setup>
import { computed, reactive } from 'vue'
import { useRoute } from 'vue-router'

import Icon from '@/components/ui/Icon.vue'
import { chapters, experimentIndex, stats } from '@/data/curriculum'
import { useUiState } from '@/composables/useUiState'

const route = useRoute()
const { state, closeSidebar } = useUiState()

const activeSlug = computed(() => (route.name === 'experiment' ? route.params.slug : ''))
const activeChapter = computed(
  () => experimentIndex.find((e) => e.slug === activeSlug.value)?.chapterId ?? 'ch-01'
)

// 默认只展开当前章节，避免长列表把视线打散
const open = reactive(
  Object.fromEntries(chapters.map((c) => [c.id, c.id === activeChapter.value]))
)

function toggle(id) {
  open[id] = !open[id]
}

function readyCount(chapter) {
  return chapter.experiments.filter((e) => e.status === 'ready').length
}

const progressPercent = computed(() => Math.round((stats.ready / stats.total) * 100))
</script>

<template>
  <aside class="sidebar" :class="{ 'is-open': state.sidebarOpen }">
    <div class="sidebar__head">
      <span class="eyebrow">课程章节</span>
      <span class="sidebar__count">{{ stats.ready }} / {{ stats.total }}</span>
    </div>

    <div class="sidebar__scroll">
      <div v-for="chapter in chapters" :key="chapter.id" class="chapter">
        <button
          class="chapter__head"
          type="button"
          :aria-expanded="!!open[chapter.id]"
          @click="toggle(chapter.id)"
        >
          <span class="chapter__index">{{ chapter.index }}</span>
          <span class="chapter__title">{{ chapter.title }}</span>
          <span class="chapter__count">{{ readyCount(chapter) }}/{{ chapter.experiments.length }}</span>
          <Icon
            :name="open[chapter.id] ? 'chevronDown' : 'chevronRight'"
            :size="13"
            class="chapter__chevron"
          />
        </button>

        <div v-show="open[chapter.id]" class="chapter__list">
          <router-link
            v-for="exp in chapter.experiments"
            :key="exp.slug"
            :to="`/lab/${exp.slug}`"
            class="exp"
            :class="{
              'is-active': exp.slug === activeSlug,
              'is-planned': exp.status !== 'ready'
            }"
            @click="closeSidebar"
          >
            <span class="exp__mark" :class="exp.status" />
            <span class="exp__title">{{ exp.title }}</span>
            <span v-if="exp.status !== 'ready'" class="exp__tag">待开发</span>
          </router-link>
        </div>
      </div>
    </div>

    <div class="sidebar__foot">
      <div class="sidebar__progress">
        <span class="sidebar__progress-label">课程完成度</span>
        <span class="sidebar__progress-value">{{ progressPercent }}%</span>
      </div>
      <div class="sidebar__bar">
        <span class="sidebar__bar-fill" :style="{ width: progressPercent + '%' }" />
      </div>
      <p class="sidebar__note">
        30 个教学实验已全部上线，覆盖 9 个章节。当前版本 v1.0.0-rc.1（发布候选）。
      </p>
    </div>
  </aside>

  <div
    class="sidebar-scrim"
    :class="{ 'is-open': state.sidebarOpen }"
    @click="closeSidebar"
  />
</template>

<style scoped>
.sidebar__head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line-soft);
}

.sidebar__count {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-400);
}

.chapter + .chapter {
  margin-top: 2px;
}

.chapter__head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px 8px 14px;
  text-align: left;
  transition: background 0.14s var(--ease);
}

.chapter__head:hover {
  background: var(--paper-3);
}

.chapter__index {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-300);
  letter-spacing: 0.04em;
  width: 16px;
  flex: none;
}

.chapter__title {
  flex: 1;
  font-size: 12.5px;
  font-weight: 620;
  color: var(--ink-700);
  letter-spacing: 0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chapter__count {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--ink-300);
}

.chapter__chevron {
  color: var(--ink-300);
}

.chapter__list {
  padding: 1px 8px 6px;
}

.exp {
  position: relative;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px 6px 14px;
  border-radius: var(--r-sm);
  color: var(--ink-600);
  text-decoration: none;
  transition: background 0.13s var(--ease), color 0.13s var(--ease);
}

.exp:hover {
  background: var(--paper-3);
  color: var(--ink-900);
}

.exp.is-active {
  background: var(--accent-soft-2);
  color: var(--accent-ink);
}

.exp.is-active::before {
  content: "";
  position: absolute;
  left: 3px;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 2px;
  background: var(--accent);
}

.exp__mark {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
  background: var(--ink-300);
}

.exp__mark.ready {
  background: var(--ok);
  box-shadow: 0 0 0 2.5px rgba(11, 122, 90, 0.12);
}

.exp__title {
  flex: 1;
  font-size: 12.5px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.exp.is-active .exp__title {
  font-weight: 600;
}

.exp.is-planned .exp__title {
  color: var(--ink-400);
}

.exp__tag {
  flex: none;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  padding: 1px 4px;
  border-radius: 3px;
  color: var(--ink-300);
  background: var(--paper-3);
  border: 1px solid var(--line-soft);
}

.sidebar__progress {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--ink-400);
}

.sidebar__progress-value {
  font-family: var(--font-mono);
  color: var(--ink-600);
  font-weight: 600;
}

.sidebar__bar {
  height: 3px;
  border-radius: 99px;
  background: var(--line-soft);
  overflow: hidden;
}

.sidebar__bar-fill {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, #6b8df0, var(--accent));
  transition: width 0.4s var(--ease);
}

.sidebar__note {
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--ink-400);
}
</style>
