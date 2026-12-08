<script setup>
import Icon from '@/components/ui/Icon.vue'
</script>

<template>
  <main class="nf">
    <div class="nf__card">
      <span class="nf__code mono">404</span>
      <h1 class="nf__title">这一页不在定义域内</h1>
      <p class="nf__text">你访问的地址不存在，或者已经被移动到别处。</p>
      <router-link class="btn btn--primary" to="/">
        <Icon name="arrowLeft" :size="14" />
        回到首页
      </router-link>
    </div>
  </main>
</template>

<style scoped>
.nf {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 40px 20px;
  background:
    radial-gradient(700px 360px at 50% 0%, rgba(47, 95, 224, 0.07), transparent 65%),
    var(--shell);
}

.nf__card {
  max-width: 440px;
  padding: 36px 32px;
  text-align: center;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-2);
}

.nf__code {
  font-size: 12px;
  letter-spacing: 0.2em;
  color: var(--accent);
}

.nf__title {
  margin-top: 10px;
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  color: var(--ink-900);
}

.nf__text {
  margin: 8px 0 20px;
  font-size: 13px;
  color: var(--ink-500);
}
</style>
