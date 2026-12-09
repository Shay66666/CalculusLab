# 发布检查清单 · v1.0.0

> **状态：正式发布（v1.0.0）。**
> 线上部署与验收已完成。
>
> - 仓库：<https://github.com/Shay66666/CalculusLab>
> - 站点：<https://shay66666.github.io/CalculusLab/>
>
> 验收日期：2026-12-09　基线提交：`b4d395d`（v0.7.0）

---

## 一、全量测试实际结果

| 项 | 结果 |
| --- | --- |
| 命令 | `npm test` |
| 用例总数 | **780**（原 762 + 18 条验收回归） |
| 通过 | **780** |
| 失败 / 跳过 / 取消 | 0 / 0 / 0 |
| 耗时 | 约 25 s（无超时） |
| Node | v22.23.4 |

修复期间只跑对应回归（`node --test <file>`），全部修完后统一跑了一次完整测试。
**没有删除任何测试，没有放宽任何断言的数学口径**；唯一修改的既有断言是欧拉稳定域边界
（v0.7.0 已把 `|1−λh| = 1` 收紧为「临界振荡、不算渐近稳定」，测试同步收紧）。

| 测试文件 | 用例 | 覆盖 |
| --- | --- | --- |
| `core.test.mjs` | 45 | 表达式、采样、间断点、定义域、LaTeX |
| `integration.test.mjs` | 55 | 黎曼和、自适应 Simpson、奇点、反常积分 |
| `accumulation.test.mjs` / `accumulatedQuantity.test.mjs` | 32 / 48 | 累积表、差商、跳跃、断口语义 |
| `differentiation.test.mjs` | 120 | 导数定义、可导性、五类不可导 |
| `kinematics.test.mjs` / `projectile.test.mjs` | 40 / 40 | 三图联动、等比例轨迹、守恒 |
| `optimization.test.mjs` / `relatedRates.test.mjs` | 54 / 51 | 极值判别、相关变化率 |
| `sequenceLimit` / `functionLimit` / `infinitesimal` / `continuity` | 24 / 25 / 19 / 29 | 极限四件套 |
| `derivativeApps.test.mjs` | 56 | 泰勒、中值定理、单调性、凹凸性、洛必达 |
| `integralApps.test.mjs` | 35 | 原函数族、换元、旋转体、弧长 |
| `seriesOde.test.mjs` | 35 | 幂级数、傅里叶、方向场、欧拉法 |
| `multivariable.test.mjs` | 31 | 曲面、等高线、偏导、二重积分 |
| `acceptance.test.mjs` | **18** | 本轮 7 项修复的回归（关键用例直接驱动真实控制器，不用模拟数据） |

## 二、30 个实验验收状态

全部 **通过**。脚本：`scripts/verify-all.mjs`（**87 项全过**）。每个入口检查：加载、
主图渲染（SVG 路径数 / Plotly 图数）、侧栏预设切换、刷新恢复、无 JS 异常。

| 章节 | 实验 |
| --- | --- |
| 01 函数与极限（5） | function-plotter、sequence-limit、one-sided-limit、infinitesimal、continuity |
| 02 导数与微分（3） | derivative-definition、derivative-graph、taylor |
| 03 中值定理与导数应用（4） | mvt、monotonicity、concavity、lhopital |
| 04 不定积分（2） | antiderivative、substitution |
| 05 定积分及其应用（4） | riemann、accumulation、solid-of-revolution、arc-length |
| 06 多元微积分（3） | surface-contour、partial-derivative、double-integral |
| 07 无穷级数（2） | power-series、fourier |
| 08 微分方程（2） | direction-field、euler-method |
| 09 物理情景与建模（5） | kinematics、projectile、optimization-model、related-rates、accumulated-quantity |

三维三个实验另跑 `scripts/verify-multivariable.mjs`（39 项全过），含 Plotly 加载、
`err` 提示不出现、WebGL 失败文案存在、卸载释放。

## 三、已修复问题（本轮）

| # | 问题 | 修复 | 回归测试 |
| --- | --- | --- | --- |
| 1 | `contourLines` 等值线压在网格线上时整条漏画 | 求交判据改闭区间；整条边落在 level 上单独成段 | 验收-01/01b/01c/01d |
| 2 | 网格上限声明 1200 实际允许 1600 | 统一 `MAX_PER_AXIS=34`；界面显示「计算 N / 绘制 M」 | 验收-02 |
| 3 | `mesh3d` intensity 数量是顶点数的 1/8 | 每顶点一个颜色值 | 验收-03 |
| 4 | `doubleIntegral({n:NaN})` / `riemann2D(NaN)` 返回 ok:true | 参数校验 | 验收-04/04b/04c |
| 5 | 无定义点跳过后的残值被当积分 | `ok:false`、数值置 null；界面显示「不可用」 | 验收-05/05b |
| 6 | `numericPartial` 接受非法步长 / 非有限结果 | 步长有限正数校验；非有限返回 null | 验收-06/06b/06c |
| 7 | 触到上限仍声称「细化一倍」 | `capped` 标记；4 倍改写为渐近规律 | 验收-07/07b |

**历史技术债分级**：A-01 ~ A-50 全部复查，**无 P0**；本轮顺带修掉 2 条 P1
（模板里 32 处未渲染的 `**加粗**`、过时的「阶段一 / 待开发」文案）。
其余条目均为 P2（极端参数、通用算法局限、额外功能），保留为已知限制。

## 四、剩余已知限制（P2，不阻塞发布）

- 幂级数部分和逐项相加，N 很大时有浮点累积（A-43）；
- 傅里叶峰值是离散采样最大值（A-44）；
- 方向场暂无「解跑出有限区间」的预设（A-45）；
- 欧拉法未与 RK4 做界面级对照（A-46）；
- Plotly 按需加载约 3 MB（A-47）；小柱体网格 > 400 时抽样绘制（A-48）；
- 二重积分只支持矩形区域（A-49）；偏导数数值核对用 1e-6 相对步长（A-50）；
- 泰勒自定义表达式只接受 math.js 能符号求导的式子，阶数上限 12；
- 中值定理检测不到相切型重根；洛必达的 `df/dg` 是手写而非自动求导；
- 弧长在端点导数发散时从 1e-6 起采样，圆弧少算约 0.09%。

## 五、验证结果：本地 vs 线上

### 5.1 本地验证（已完成）

| 项 | 结果 |
| --- | --- |
| 全量测试 `npm test` | 780 条全过，0 失败 / 0 跳过 |
| 生产构建 `npm run build` | 成功；产物 9.3 MB / 147 个资源；plotly 独立分包 |
| 30 入口浏览器验收 | **87 项全过**（`scripts/verify-all.mjs`） |
| 三维专项验收 | **39 项全过**（`scripts/verify-multivariable.mjs`） |
| 桌面 1440×900 | 30 个入口全部正常 |
| 课堂投影 1920×1080 | 无横向溢出，舞台自适应 |
| 移动端 375×780 | 抽查 6 个入口（每章一个）无横向溢出 |
| 深层路由刷新 | `#/lab/double-integral`、`#/lab/surface-contour` 刷新后 Plotly 重建正常 |
| base 路径 | `/CalculusLab/`（可用 `VITE_BASE` 覆盖）；index.html 引用 `/CalculusLab/assets/…` |
| `.nojekyll` | 已在 `public/` 并在构建产物中 |
| 敏感信息 | 扫描 `sk-` / `ghp_` / `AIza` 等模式，**未发现**；`node_modules`、`dist` 均在 `.gitignore` |
| CI 工作流 | `.github/workflows/deploy.yml` 已通过 YAML 结构检查；Node 22 / `npm ci` / 测试 / 构建 / 上传 / 部署 |

### 5.2 跨浏览器冒烟（`scripts/smoke-browsers.mjs`）

| 引擎 | 结果 |
| --- | --- |
| Chromium（系统 Chrome 158） | **PASS** —— 首页 + 4 个实验 + 深层刷新全部正常 |
| Firefox | **UNAVAILABLE** —— Playwright 的 Firefox 二进制未下载成功 |
| WebKit | **UNAVAILABLE** —— 同上 |

> 结论：**只在 Chrome / Chromium 内核上验证过**。Firefox / Safari 未验证，
> 不作为「已支持」宣称。CI 里若需要，可在 `deploy.yml` 前加一步
> `npx playwright install --with-deps firefox webkit` 补测。

### 5.3 线上验证（已完成）

站点：<https://shay66666.github.io/CalculusLab/>　部署方式：GitHub Actions（`main` 推送自动触发）

| 项 | 结果 |
| --- | --- |
| 线上首页 | **200**，标题 / 描述 / favicon 正常 |
| 静态资源 | `index-*.js`、`index-*.css` 及 plotly chunk 全部 **200** |
| 30 个实验入口 `verify-all.mjs` | **87 项全过** |
| 三维专项 `verify-multivariable.mjs` | **39 项全过** |
| 跨浏览器冒烟 `smoke-browsers.mjs` | Chromium **PASS 5/5**；Firefox / WebKit 不可用 |
| 深层路由刷新 | 14 个代表实验逐个刷新：**0 个 4xx/5xx、0 个 JS 异常** |
| WebGL | 可用（三维图正常渲染） |
| 构建产物 | 入口 chunk 随修复更新（`index-C35I3fGN.js`） |

#### 正式版（v1.0.0）线上复验

提交 `842e29b` / 标签 `v1.0.0`，Actions 部署完成后线上入口 chunk 更新为 `index-5AxobPPM.js`，
顶栏显示 `v1.0.0`。复验结果：

| 项 | 结果 |
| --- | --- |
| `verify-all.mjs` | **87 / 87** |
| `verify-multivariable.mjs` | **39 / 39** |
| `smoke-browsers.mjs` | Chromium **PASS 5/5**；Firefox / WebKit 不可用 |
| 线上版本标识 | 顶栏 `v1.0.0` |

#### 线上发现并修复的问题

**现象**：首次进入三维实验偶发 `Error: Async component timed out after 20000ms`，
页面停在「正在加载三维绘图…」。

**原因**：线上要下载 4.7 MB 的 plotly chunk，实测约 15 s；慢网络下超过
`defineAsyncComponent` 的 `timeout: 20000`。

**修复**（提交 `d79dfd5`）：全部异步组件 `timeout` 放宽到 60000（仅兜底）；
加载提示写明需下载约 4.7 MB；验收脚本改为轮询等待出图，不再固定 sleep。

修复后线上复验：`partial-derivative` 14 s 正常出图，零错误；全量 87 项通过。

### 可重复的部署方法

**A. 自动部署（推荐，工作流已就绪）**

```bash
# 1. 在 GitHub 上创建一个**空仓库**（不要勾选初始化 README / .gitignore）
# 2. 本地连接远程并推送（main 分支）
git remote add origin https://github.com/<user>/<repo>.git
git branch -M main
git push -u origin main

# 3. 仓库 Settings → Pages → Source 选择 "GitHub Actions"
# 4. 之后每次推送到 main，或到 Actions 页面点 "Run workflow" 手动触发，
#    都会自动：npm ci → npm test → 按仓库名设置 VITE_BASE → build → 上传 → 部署
```

工作流会按仓库名自动决定 `VITE_BASE`：`<user>.github.io` 用 `/`，其它仓库用 `/<repo>/`。

**B. 手动部署（备用）**

```bash
npm ci
npm run build                  # base 默认为 /CalculusLab/
# 仓库名不同：VITE_BASE=/<repo>/ npm run build；用户站点根目录：VITE_BASE=/ npm run build
npx vite preview --port 4173   # 本地核对 http://127.0.0.1:4173/CalculusLab/
git subtree push --prefix dist origin gh-pages
```

**C. 线上验收清单**（部署后执行）

```bash
BASE_URL=https://<user>.github.io/<repo> node scripts/verify-all.mjs
BASE_URL=https://<user>.github.io/<repo> node scripts/smoke-browsers.mjs
```

手工核对：首页 → 一个二维实验 → 一个三维实验 → 在深层路由（如 `#/lab/double-integral`）
刷新页面 → 确认静态资源 200、无 404、无控制台报错。

## 六、是否达到正式发布条件

**是。已达到正式发布条件，已发布 v1.0.0。**

| 条件 | 状态 |
| --- | --- |
| 全量测试 780 条通过，无跳过 / 无伪造 | ✅ |
| 30 个入口浏览器验收（本地 + 线上） | ✅ 87 / 87 |
| 三维专项验收（本地 + 线上） | ✅ 39 / 39 |
| 线上深层路由刷新、静态资源 | ✅ 0 个 4xx/5xx |
| 历史技术债无 P0 / P1 残留 | ✅ |
| 生产构建 / base 路径 / `.nojekyll` / 无密钥 | ✅ |
| 自动部署工作流 | ✅ 已实际跑通 |
| 教师指南与精简版 README | ✅ |

**未覆盖**：Firefox / Safari（当前环境 Playwright 二进制不可用），
已在 README 与教师指南中如实标注为「未测试」，不作为「已支持」宣称。
