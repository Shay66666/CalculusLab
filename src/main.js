import { createApp } from 'vue'

import App from './App.vue'
import router from './router'

// 第三方样式（先加载，便于后续覆盖）
import 'katex/dist/katex.min.css'
import './styles/vendor/jsxgraph.css'

// 平台样式
import './styles/tokens.css'
import './styles/base.css'
import './styles/layout.css'

createApp(App).use(router).mount('#app')
