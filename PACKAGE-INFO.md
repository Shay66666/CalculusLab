# Calculus Lab v1.0.0 审查包（正式发布）

> 主题：**正式发布 v1.0.0**
> 线上：<https://shay66666.github.io/CalculusLab/>
> 仓库：<https://github.com/Shay66666/CalculusLab>
> 基线：`287dc49`（v1.0.0-rc.1）

## 一、线上验收结果

| 项 | 结果 |
| --- | --- |
| `verify-all.mjs`（30 入口 + 交互 + 刷新 + 移动端） | **87 项全过** |
| `verify-multivariable.mjs`（三维专项） | **39 项全过** |
| `smoke-browsers.mjs`（跨浏览器） | Chromium **PASS 5/5**；Firefox / WebKit 二进制不可用（如实记录） |
| 深层路由刷新 | 14 个代表实验逐个刷新：0 个 4xx/5xx、0 个 JS 异常 |
| 静态资源 | `index-*.js`、`index-*.css`、plotly chunk 全部 200 |
| 首页 | 200，标题 / 描述 / favicon 正常 |
| WebGL | 可用 |

## 二、线上发现并修复的问题

**三维实验首屏卡在「正在加载」**

- 现象：`Error: Async component timed out after 20000ms`，页面停在「正在加载三维绘图…」；
- 原因：线上需下载 4.7 MB 的 plotly chunk，实测约 15 s，超过 `defineAsyncComponent` 的 20 s 超时；
- 修复（`d79dfd5`）：全部异步组件 `timeout` 放宽到 60 s（仅兜底）；加载提示写明体积；
  验收脚本改为**轮询等待出图**（原固定 sleep 在线上会误判）；
- 复验：`partial-derivative` 14 s 正常出图，零错误；全量 87 项通过。

## 三、顺带修正的验收脚本问题

首页 URL 拼成 `#/lab/`（空页）→ 改 `#/`；预设切换判据不能只看 `.is-on`（部分实验用顶部 chip）；
点击「与当前不同」的预设，避免刷新后默认项恰好是被点项。

## 四、测试与构建

| 项 | 结果 |
| --- | --- |
| `npm test` | **780 条全过**，0 失败 / 0 跳过 |
| `npm run build` | 成功；9.3 MB / 147 资源；plotly 独立分包；`.nojekyll` 随产物 |
| 产物版本标识 | 顶栏 / 侧栏 / 首页均显示 `v1.0.0` |

## 五、版本与部署

- 版本：`1.0.0-rc.1` → **`1.0.0`**（`package.json` + 界面四处）；
- 部署：GitHub Actions（`main` 推送自动触发），已实际跑通；
- 提交：`d79dfd5`（修复）→ 本次发布提交（版本与文档）；
- 标签：`v1.0.0`。

## 六、剩余已知限制（不阻塞发布）

- **Firefox / Safari 未测试**（Playwright 二进制不可用），不作为「已支持」宣称；
- 纯前端 ≠ 支持离线：无 Service Worker，断网刷新会失败；
- 三维首次需下载约 4.7 MB 绘图库（线上 10–20 s），之后走缓存；
- 二重积分网格每方向上限 34（总数 ≤ 1200），画面抽样绘制；
- 泰勒自定义表达式阶数上限 12；中值定理检测不到相切型重根；
  弧长端点竖直时从 1e-6 起采样（圆弧少算约 0.09%）。

## 七、复现

```bash
npm ci
npm test
npm run build
npx vite preview --port 4173
BASE_URL=http://127.0.0.1:4173 node scripts/verify-all.mjs
BASE_URL=http://127.0.0.1:4173 node scripts/verify-multivariable.mjs
BASE_URL=http://127.0.0.1:4173 node scripts/smoke-browsers.mjs

# 线上
BASE_URL=https://shay66666.github.io/CalculusLab node scripts/verify-all.mjs
```
