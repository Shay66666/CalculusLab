# 发布检查清单 · v1.0.0-rc.1

> 发布候选版（Release Candidate）。**未公开发布到 GitHub**，仅准备可重复执行的部署方法。
> 验收日期：2026-12-09　基线提交：`b4d395d`（v0.7.0）

---

## 一、全量测试实际结果

| 项 | 结果 |
| --- | --- |
| 命令 | `npm test` |
| 用例总数 | **779**（原 762 + 本轮 17 条验收回归） |
| 通过 | **779** |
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
| `acceptance.test.mjs` | **17（新增）** | 本轮 7 项修复的回归 |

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

## 五、浏览器与部署验证

| 项 | 结果 |
| --- | --- |
| 桌面 1440×900 | 30 个入口全部正常 |
| 课堂投影 1920×1080 | 无横向溢出，舞台自适应 |
| 移动端 375×780 | 抽查 6 个入口（每章一个）无横向溢出 |
| 深层路由刷新 | `#/lab/double-integral` 刷新后 Plotly 图正常重建 |
| 浏览器 | 仅实测 **Chrome（Playwright bundled channel）**；Firefox / Safari **未测试** |
| 构建 | `npm run build` 成功；产物 9.3 MB / 147 个资源；plotly 独立分包 |
| base 路径 | `/CalculusLab/`（可用 `VITE_BASE` 覆盖）；index.html 引用 `/CalculusLab/assets/...` |
| `.nojekyll` | 已在 `public/` 并在构建产物中 |
| 敏感信息 | 扫描 `sk-` / `ghp_` / `AIza` 等模式，**未发现** |

### 可重复的部署方法

```bash
# 1. 安装与构建
npm ci
npm run build                  # 产物在 dist/，base 默认为 /CalculusLab/

# 2. 本地验证
npx vite preview --port 4173   # 打开 http://127.0.0.1:4173/CalculusLab/

# 3. 发布到 GitHub Pages（项目站点）
#    - 仓库名不是 CalculusLab 时：VITE_BASE=/<repo>/ npm run build
#    - 部署到用户站点根目录：VITE_BASE=/ npm run build
#    把 dist/ 推到 gh-pages 分支，或在仓库 Settings → Pages 选择 GitHub Actions
git subtree push --prefix dist origin gh-pages   # 或在 CI 里用 actions/deploy-pages
```

## 六、是否达到正式发布条件

**是（Release Candidate）**：

- 全量 779 条测试通过，无跳过、无伪造；
- 30 个入口 87 项浏览器验收全过，无未处理异常；
- 7 项新问题全部修复并有回归测试；历史技术债无 P0、无 P1 残留；
- 生产构建、base 路径、`.nojekyll`、深层刷新、敏感信息检查均通过。

**发布前的建议动作**（不属于本轮范围）：

1. 在 Firefox / Safari 各跑一次冒烟（当前只测了 Chrome）；
2. 在真实 GitHub Pages 上做一次预发部署，确认 `base` 与 404 兜底；
3. 若要让教师长期使用，建议补一份 5 分钟的课堂投屏操作说明。
