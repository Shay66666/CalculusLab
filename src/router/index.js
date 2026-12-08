import { createRouter, createWebHashHistory } from 'vue-router'

import HomeView from '@/views/HomeView.vue'
import ExperimentView from '@/views/ExperimentView.vue'
import NotFoundView from '@/views/NotFoundView.vue'

const routes = [
  {
    path: '/',
    name: 'home',
    component: HomeView,
    meta: { title: 'Calculus Lab · 微积分交互式可视化教学平台' }
  },
  {
    path: '/lab/:slug',
    name: 'experiment',
    component: ExperimentView
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView
  }
]

/**
 * 路由模式：hash。
 *
 * GitHub Pages 是纯静态托管，无法为 /lab/function-plotter 这类路径配置回退规则。
 * 用 history 模式时，用户在实验页直接刷新会命中 404；用 hash 模式则始终只请求
 * index.html，直接访问与刷新都能正确落到对应实验，无需任何服务端配置。
 *
 * 代价是地址栏多一个 #，对教学场景可以接受。
 * 若部署到可以配置回退的服务器（Nginx / Vercel / Netlify），把这里换成
 * createWebHistory(import.meta.env.BASE_URL) 并配一条 "所有路径 → index.html" 即可。
 */
const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    return { top: 0 }
  }
})

router.afterEach((to) => {
  if (to.meta?.title) document.title = to.meta.title
})

export default router
