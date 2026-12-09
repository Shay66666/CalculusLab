# Calculus Lab v1.0.0-rc.1 审查包

> 主题：**集中验收（Release Candidate）**
> 基线：`b4d395d`（v0.7.0）
> 9 个章节、30 个教学实验全部上线。本轮**停止新增功能**，只做验收、修复与文档收尾。

## 一、全量测试

| 项 | 结果 |
| --- | --- |
| `npm test` | **779 条，全部通过**，0 失败 / 0 跳过 / 0 超时 |
| 耗时 | 约 25 s（Node v22.23.4） |
| 生产构建 | 成功，产物 9.3 MB / 147 个资源，plotly 独立分包 |

762 条历史 + 17 条本轮验收回归。**未删除任何测试，未放宽任何断言的数学口径。**

## 二、本轮修复（7 项）

| # | 问题 | 修复 |
| --- | --- | --- |
| 1 | `contourLines` 等值线压在网格线上时整条漏画 | 求交判据改闭区间比较；「整条边落在 level 上」单独成段。`f=x, level=0, 9×9` 现给出完整 x=0；鞍面零等值线恢复 |
| 2 | 二重积分声明上限 1200，实际允许 40×40=1600 | 统一 `MAX_CELLS=1200` / `MAX_PER_AXIS=34`，控制器、状态恢复、计算、滑块共用；界面显示「计算 N 块 / 绘制 M 块」 |
| 3 | `mesh3d` 的 intensity 只有顶点数的 1/8 | 每个顶点一个颜色值，正负柱体颜色与几何一致 |
| 4 | `doubleIntegral({n:NaN})` / `riemann2D(NaN)` 返回 ok:true | 参数校验：n ≥ 2、分割数 ≥ 1 的有限数 |
| 5 | 有采样点无定义时把跳过区域的残值当积分 | `ok:false`，`signed/absolute` 置 null；二重积分与弧长面板显示「不可用」 |
| 6 | `numericPartial` 接受非法步长 / 非有限结果 | 步长必须有限正数；求值非有限、步长不可分辨时返回 null |
| 7 | 触到上限仍声称「细化一倍」 | 二重积分返回 `capped`；弧长 n > 200 时不给倍数；「4 倍」改写为**渐近**规律 |

## 三、历史技术债分级

A-01 ~ A-50 全部复查：**无 P0**；顺带修掉 2 条 P1（模板里 32 处未渲染的 `**加粗**`、
过时的「阶段一 / 待开发」文案）；其余为 P2（极端参数、通用算法局限、额外功能），
保留为已知限制，不阻塞发布。

## 四、全平台浏览器验收

`scripts/verify-all.mjs`：**30 个入口 + 交互 + 刷新 + 移动端 = 87 项全过**。
三维三个实验另跑 `scripts/verify-multivariable.mjs`（39 项全过，含 Plotly 加载与失败提示）。

| 布局 | 结果 |
| --- | --- |
| 桌面 1440×900 | 30 个入口全部正常 |
| 课堂投影 1920×1080 | 无横向溢出，舞台自适应 |
| 移动端 375×780 | 抽查 6 个入口无横向溢出 |
| 深层刷新 | `#/lab/double-integral` 刷新后 Plotly 重建正常 |
| 浏览器 | 仅实测 **Chrome**；Firefox / Safari **未测试** |

## 五、部署准备

- base 默认 `/CalculusLab/`，可用 `VITE_BASE` 覆盖；index.html 引用绝对前缀；
- `public/.nojekyll` 已随构建进入产物；
- 扫描 `sk-` / `ghp_` / `AIza` 等模式，**未发现敏感信息**；
- 部署步骤写入 `README.md` 与 `docs/RELEASE-CHECKLIST.md`，可重复执行。

**本轮只准备发布候选版，未公开发布到 GitHub。**

## 六、怎么复现

```bash
npm ci
npm test                                    # 779 条
npm run build
npx vite preview --port 4173
BASE_URL=http://127.0.0.1:4173 node scripts/verify-all.mjs
BASE_URL=http://127.0.0.1:4173 node scripts/verify-multivariable.mjs
```

## 七、交付物

| 文件 | 说明 |
| --- | --- |
| `docs/RELEASE-CHECKLIST.md` | 发布检查清单（测试结果、30 实验状态、修复、限制、浏览器与部署、发布结论） |
| `tests/acceptance.test.mjs` | 本轮 17 条验收回归 |
| `scripts/verify-all.mjs` | 30 入口全平台验收脚本 |
| `README.md` | 新增「教师怎么用」「部署到 GitHub Pages」 |
| `AGENTS.md` | 新增冻结期规则 |
| `PROGRESS.md` / `ROADMAP.md` / `FINAL-ACCEPTANCE.md` | 同步 v1.0.0-rc.1 状态 |

## 八、发布条件结论

**达到 Release Candidate 条件。** 发布前建议：Firefox / Safari 各跑一次冒烟；
在真实 GitHub Pages 上做一次预发；补一份 5 分钟课堂投屏说明。
