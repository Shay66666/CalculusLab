import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

/**
 * 部署前缀。
 *
 * GitHub Pages 的**项目站点**地址形如 https://<user>.github.io/<repo>/，
 * 静态资源必须挂在 /<repo>/ 这个绝对前缀下，否则在 /lab/xxx 这类
 * 深层路由刷新页面时，相对路径会被解析成 /<repo>/lab/assets/... 而 404。
 *
 * - 本地 dev：'/'（http://127.0.0.1:5173/）
 * - 构建 / preview：'/CalculusLab/'（与仓库名一致）
 * - 仓库名不同或部署到用户站点时，用环境变量覆盖：
 *     VITE_BASE=/my-repo/ npm run build
 *     VITE_BASE=/ npm run build          （部署到 <user>.github.io 根目录）
 */
function resolveBase(mode) {
  const fromEnv = process.env.VITE_BASE
  if (fromEnv) return fromEnv.endsWith('/') ? fromEnv : `${fromEnv}/`
  return mode === 'development' ? '/' : '/CalculusLab/'
}

export default defineConfig(({ mode }) => ({
  base: resolveBase(mode),
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    open: false
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          // 把体量较大的数学/绘图库拆包，首屏更轻
          math: ['mathjs'],
          graph: ['jsxgraph'],
          tex: ['katex']
        }
      }
    }
  }
}))
