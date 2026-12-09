# Calculus Lab v1.0.0-rc.1 审查包（发布准备）

> 主题：**发布前收尾 + GitHub Pages 自动部署 + 教师交付材料**
> 基线：`80737f2`（v1.0.0-rc.1 集中验收）
> **状态：仍是候选版。未实际部署 —— 当前仓库没有 Git remote，未创建 / 连接 GitHub 仓库。**

## 一、发布前收尾

| 项 | 结果 |
| --- | --- |
| Playwright 入依赖 | `devDependencies.playwright ^1.65.2`，锁文件同步，测试可复现 |
| 验收测试改造 | 关键回归改为**直接驱动真实控制器**（网格上限、mesh3d intensity、弧长触顶），不再用模拟数据 |
| README 精简 | 2401 行 → 约 230 行；旧版全文归档为 `docs/HISTORY.md` |
| 离线承诺修正 | README / 教师指南 / 首页统一写明「纯前端 ≠ 支持离线，断网刷新会失败」 |
| 跨浏览器冒烟 | 新增 `scripts/smoke-browsers.mjs`：**Chromium PASS 5/5**；Firefox / WebKit 二进制不可用（如实记录） |

**顺带修掉的隐患**：弧长分割数上限在 `ratio` 判据里写死 400、滑块上限却是 200，两者不一致；
现统一为 `MAX_SEGMENTS = 400`，并把「触顶」定义为「n×2 超过上限、做不出倍率对照」。

## 二、测试与验收（本地）

| 项 | 结果 |
| --- | --- |
| `npm test` | **780 条全过**，0 失败 / 0 跳过 |
| `npm run build` | 成功，9.3 MB / 147 资源，plotly 独立分包，`.nojekyll` 随产物 |
| `scripts/verify-all.mjs` | **87 项全过**（30 个入口 + 交互 + 刷新 + 移动端） |
| `scripts/verify-multivariable.mjs` | **39 项全过** |
| `scripts/smoke-browsers.mjs` | Chromium 5/5；Firefox / WebKit 不可用 |

## 三、GitHub Pages 自动部署

新增 `.github/workflows/deploy.yml`：

- Node.js 22，`npm ci` 安装，先跑 `npm test`；
- 按仓库名自动推导 `VITE_BASE`（用户站点 `/`，其它仓库 `/<repo>/`）；
- 构建后校验 `dist/index.html` 与 `dist/.nojekyll` 存在；
- `actions/configure-pages` → `upload-pages-artifact` → `deploy-pages`；
- 触发：推送 `main` + `workflow_dispatch` 手动触发；`concurrency: pages` 防并发。
- 权限最小化：`contents: read` / `pages: write` / `id-token: write`；
- `.gitignore` 已排除 `node_modules/`、`dist/`，工作流与产物中无任何密钥。

**未执行**：仓库不存在，无法推送、无法触发部署。

## 四、教师交付材料

新增 `docs/TEACHER-GUIDE.md`：打开方式、9 章 30 实验与课时建议、操作要点、
5 分钟课堂演示串联（切线 → 导函数联动 → 极值 → 拐点 → 黎曼和 → 基本定理）、
浏览器要求、已知限制、离线说明、常见问题。

## 五、未完成事项（阻塞 v1.0.0）

1. **创建 GitHub 仓库并授权推送**（当前 `git remote -v` 为空）；
2. **线上验证**：首页、二维、三维、深层路由刷新、静态资源加载；
3. （可选）Firefox / Safari 冒烟。

完成后才升级版本号至 `v1.0.0`、打 tag、生成正式发布包。

### 用户需要做的三件事

```bash
# 1. 在 GitHub 上创建空仓库（不要初始化 README），然后：
git remote add origin https://github.com/<user>/<repo>.git
git branch -M main
git push -u origin main

# 2. 仓库 Settings → Pages → Source 选择 "GitHub Actions"

# 3. 部署完成后做线上验收：
BASE_URL=https://<user>.github.io/<repo> node scripts/verify-all.mjs
BASE_URL=https://<user>.github.io/<repo> node scripts/smoke-browsers.mjs
```

## 六、怎么复现本地验证

```bash
npm ci
npm test
npm run build
npx vite preview --port 4173
BASE_URL=http://127.0.0.1:4173 node scripts/verify-all.mjs
BASE_URL=http://127.0.0.1:4173 node scripts/verify-multivariable.mjs
BASE_URL=http://127.0.0.1:4173 node scripts/smoke-browsers.mjs
```

## 七、结论

**本地验证全部通过，自动部署已就绪，教师材料已齐备。**
**但线上验证未进行，因此不升级为 v1.0.0、不打 tag、不声称发布成功。**
详情见 `docs/RELEASE-CHECKLIST.md`（第五节区分本地 / 线上，第六节列出阻塞项）。
