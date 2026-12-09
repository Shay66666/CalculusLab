# Calculus Lab · 微积分交互式可视化教学平台

把抽象微积分变成**可以拖动、可以实时观察、可以自己试错**的交互式数学实验。

面向大学微积分课程：教师可以投到大屏上边讲边改参数，学生可以自己在浏览器里反复试验 ——
结论不是被告诉的，是被看出来的。

> 当前版本 **v1.0.0**（正式发布）· **9 个章节 / 30 个实验全部上线** · 纯前端，无需后端
>
> 线上地址：<https://shay66666.github.io/CalculusLab/>

---

## 目录

1. [这个平台是什么](#1-这个平台是什么)
2. [功能一览](#2-功能一览)
3. [安装与启动](#3-安装与启动)
4. [部署](#4-部署)
5. [怎么用](#5-怎么用)
6. [技术栈与目录](#6-技术栈与目录)
7. [测试](#7-测试)
8. [已知限制](#8-已知限制)
9. [文档索引](#9-文档索引)

---

## 1. 这个平台是什么

一个纯前端的微积分教学平台：30 个可交互数学实验，覆盖大学微积分全部主要章节。
每个实验都包含可操作的图像、2–4 组教学预设、数学公式推导与 2–3 道思考题。

- **不给答案，给现象**：参数一拖，图像、读数、结论一起变；
- **不只画得好看，还要算得对**：数学内核与绘图层分离，核心结论都有单元测试；
- **能投影**：1920×1080 下布局完整，支持课堂全屏。

## 2. 功能一览

| 章节 | 实验（共 30 个） |
| --- | --- |
| **01 函数与极限** | 动态函数绘制 · 数列极限 ε-N · 左右极限与 ε-δ · 无穷小的阶与等价替换 · 连续性与间断点 |
| **02 导数与微分** | 切线斜率与导数定义 · 原函数与导函数联动 · 泰勒多项式 |
| **03 中值定理与导数应用** | 罗尔 / 拉格朗日中值定理 · 单调性与极值 · 凹凸性与拐点 · 洛必达法则 |
| **04 不定积分** | 原函数族与积分曲线 · 换元积分 |
| **05 定积分及其应用** | 黎曼和与定积分定义 · 变上限积分与基本定理 · 旋转体体积 · 弧长与曲面面积 |
| **06 多元微积分** | 二元函数曲面与等高线 · 偏导数与切平面 · 二重积分的分割求和 |
| **07 无穷级数** | 幂级数与收敛半径 · 傅里叶级数逼近方波 |
| **08 微分方程** | 一阶微分方程的向量场 · 欧拉法与数值解精度 |
| **09 物理情景与建模** | 一维运动学 · 二维抛体 · 最优化建模 · 相关变化率 · 累积量与总量 |

平台级能力：

- 统一实验页面框架（主图 / 参数面板 / 教学原理 / 思考题）；
- 参数与视窗状态自动保存到本机，刷新后恢复；
- 课堂全屏、参数抽屉、投影字号放大；
- 表达式输入用 math.js 解析，公式用 KaTeX 渲染；
- 二维图用 SVG / JSXGraph，三维图用 Plotly（**按需加载**，不影响二维实验首屏）。

## 3. 安装与启动

```bash
# 环境要求：Node.js >= 18（开发使用 v22.23.4）
node -v

# 安装依赖
npm ci            # 有锁文件时用 ci，确保可复现；首次开发也可用 npm install

# 启动开发服务器（默认 http://127.0.0.1:5173）
npm run dev

# 生产构建（输出到 dist/）
npm run build

# 本地预览构建产物（路径带 /CalculusLab/ 前缀）
npm run preview
```

打开 `http://127.0.0.1:5173/` 进入首页，从课程地图进入任一实验。

## 4. 部署

### 4.1 GitHub Pages（自动）

仓库已包含 `.github/workflows/deploy.yml`：推送到 `main` 或在 Actions 页面手动触发，
会自动 `npm ci` → 跑全量测试 → 按仓库名设置 `VITE_BASE` → 构建 → 上传并部署到 Pages。

首次启用需要在仓库 **Settings → Pages → Source** 选择 **GitHub Actions**。

### 4.2 GitHub Pages（手动）

```bash
npm ci
npm run build                      # base 默认为 /CalculusLab/
# 仓库名不同：VITE_BASE=/<repo>/ npm run build
# 用户站点根目录：VITE_BASE=/ npm run build

npx vite preview --port 4173       # 本地核对 http://127.0.0.1:4173/CalculusLab/
```

把 `dist/` 推到 `gh-pages` 分支即可。`public/.nojekyll` 会随构建进入产物，
保证 `_` 开头的资源不被 Jekyll 过滤；路由使用 **hash 模式**，深层页面刷新不会 404。

### 4.3 关键配置

| 项 | 做法 | 原因 |
| --- | --- | --- |
| `base` | 构建时 `/CalculusLab/`，开发时 `/`，可用 `VITE_BASE` 覆盖 | 静态资源必须用绝对前缀，否则深层路由刷新会 404 |
| 路由 | `createWebHashHistory()` | Pages 无法配置「所有路径 → index.html」回退 |
| `.nojekyll` | `public/.nojekyll` | 阻止 Jekyll 忽略带下划线的资源 |

## 5. 怎么用

**教师**：见 [`docs/TEACHER-GUIDE.md`](docs/TEACHER-GUIDE.md) —— 打开方式、30 个实验与课时建议、
操作要点、5 分钟课堂演示案例、浏览器要求与已知限制。

**一句话上手**：

1. 左侧选实验 → 右侧面板点「教学预设」换案例；
2. 拖滑块调参数，看主图与读数同步变化；
3. 右上角 ⤢ 进课堂全屏（`Esc` 退出）；
4. 下方「教学原理 / 思考题」配合讲解。

> 状态保存在本机浏览器（`localStorage`），换电脑不同步；面板底部「恢复默认」可重置。

## 6. 技术栈与目录

Vue 3 + Vite 5 + math.js + KaTeX + JSXGraph + Plotly.js（按需加载），无后端、无数据库。

```
src/
├── core/          纯数学内核（无 Vue / 无 DOM）
├── graphics/      绘图几何（纯函数）
├── experiments/   每个实验一个目录（控制器 + 视图 + 预设 + 教学内容）
├── components/    通用 UI 组件
├── views/         路由页面
└── data/          课程地图
tests/             数学内核单元测试（node:test）
scripts/           浏览器验收脚本（Playwright）
docs/              开发文档、教师指南、发布清单、历史文档
```

开发规范见 [`AGENTS.md`](AGENTS.md)：四层架构、数学准确性红线、冻结期规则。

## 7. 测试

```bash
npm test              # 全量 780 条（node:test，约 25 s）
npm run verify:all    # 30 个实验入口的浏览器验收（需先 npm run preview）
npm run verify:mv     # 多元微积分三个实验的专项验收
```

浏览器验收依赖 Playwright（已在 `devDependencies`）。首次使用需装浏览器：
`npx playwright install chromium`（本机亦可使用已安装的 Chrome）。

## 8. 已知限制

- **纯前端 ≠ 支持离线**：没有 Service Worker，断网后刷新会失败；
  机房离线建议本机跑 `npx vite preview` 后局域网访问。
- 浏览器：Chrome / Edge 实测通过（本地与线上）；**Firefox / Safari 未测试**（当前环境
  Playwright 的 Firefox / WebKit 二进制不可用）。
- 三维实验需 WebGL；首次进入需下载约 3 MB 绘图库，有 1–3 秒加载提示。
- 二重积分网格每方向上限 34（总数 ≤ 1200），画面抽样绘制，计算用全部格子。
- 泰勒自定义表达式只支持可符号求导的式子，阶数上限 12；中值定理检测不到相切型重根；
  弧长在端点导数发散时从 1e-6 起采样（圆弧少算约 0.09%）。

更多技术债分级见 [`docs/FINAL-ACCEPTANCE.md`](docs/FINAL-ACCEPTANCE.md)（当前无 P0）。

## 9. 文档索引

| 文件 | 用途 |
| --- | --- |
| [`docs/TEACHER-GUIDE.md`](docs/TEACHER-GUIDE.md) | **教师使用指南**（推荐先读） |
| [`docs/RELEASE-CHECKLIST.md`](docs/RELEASE-CHECKLIST.md) | 发布检查清单：测试、验收、修复、限制、部署 |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | 逐版本开发记录与踩过的坑 |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | 阶段规划与后续方向 |
| [`docs/FINAL-ACCEPTANCE.md`](docs/FINAL-ACCEPTANCE.md) | 技术债分级（P0/P1/P2） |
| [`AGENTS.md`](AGENTS.md) | 开发规范与红线 |
| [`docs/HISTORY.md`](docs/HISTORY.md) | 旧版 README（逐实验细节、表达式语法、测试演进） |
