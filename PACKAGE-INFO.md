# Calculus Lab v0.5.2 审查包

> 主题：**导数及其应用（6 个实验，集中开发第一版）**
> 提交：`a47a484`（基线 `8abe110` = v0.5.1）
> **导数及其应用章节（ch-02 收尾 + ch-03 全部）一次完成。平台已实现 19/30 个实验。**
> 从本版本起改为**按章节集中开发**，规范见 `AGENTS.md` 第〇节。

## 一、这个版本做了什么

| 实验 | 入口 | 核心交互 | 教学要点 |
| --- | --- | --- | --- |
| 原函数与导函数联动 | `#/lab/derivative-graph` | 切点滑块（吸附驻点 / 不可导点）、f′<0 区间着色、切线 | f′ 的符号 ⇔ f 的升降；不可导点 f′ 直接断开 |
| 泰勒多项式 | `#/lab/taylor` | 阶数 0–12、考察点、误差剖面、余项采样上界、误差随阶数表 | `T₃ = T₄`（偶次系数为 0）；收敛半径外加阶更差 |
| 罗尔 / 拉格朗日中值定理 | `#/lab/mvt` | 拖动端点、割线 + 平行切线、条件逐条核对 | 「定理不适用」≠「定理错误」；解析 ξ 与数值 ξ 双路对照 |
| 单调性与极值 | `#/lab/monotonicity` | f / f′ / f″ 三层联动、临界点分类、单调区间 | 驻点不一定是极值；f″ = 0 时第二充分条件失效 |
| 凹凸性与拐点 | `#/lab/concavity` | 凹凸区间着色、拐点与「f″=0 非拐点」分列 | 术语写死为「f″>0 为凹」；拐点必须 f″ 两侧异号 |
| 洛必达法则 | `#/lab/lhopital` | 两个比值的逼近轨迹、逐档读数表、失效判定 | 判定用对数斜率；两组失效反例 |

### 新增共享层

| 文件 | 作用 |
| --- | --- |
| `src/core/taylor.js` | 阶乘、多项式求值、误差剖面、余项**采样上界**、`symbolicTaylor`（math.js 高阶符号求导） |
| `src/core/calculusTheorems.js` | `signSegments`、`concavitySegments`、`findLagrangePoints` / `findRollePoints`、`checkMvtConditions`、`lhopitalTrace`、`detectIndeterminate` |
| `src/core/derivativeGraph.js` | 单调区间、`slopeAt`（不可导点返回 null，**不**回退到数值差商） |
| `src/graphics/calculusGeometry.js` | `makeScale` / `toPolylines` / `padRange` / `robustRange`（纯几何，不碰 DOM） |
| `src/components/ui/DerivativeAppPlot.vue` | SVG 主图，五个实验共用 |

## 二、测试结果（增量策略）

| 项 | 数量 |
| --- | --- |
| **累计测试**（`tests/` 下全部 14 个文件） | **661** |
| **本次运行** | **275** |
| **通过** | **275** |
| **未运行** | **386** |

本次运行的文件与理由：

| 文件 | 用例 | 为什么跑 |
| --- | --- | --- |
| `tests/derivativeApps.test.mjs` | 56 | 本次新增 |
| `tests/differentiation.test.mjs` | 120 | 导数应用的数学基础，本次新增内核建立在其之上 |
| `tests/core.test.mjs` | 45 | 表达式解析与曲线采样回归 |
| `tests/optimization.test.mjs` | 54 | 极值判别与本次「驻点 / 极值」实现共用判据概念，做交叉回归 |

未运行的 386 条属于 `integration` / `accumulation` / `kinematics` / `relatedRates` /
`accumulatedQuantity` / `projectile` / `sequenceLimit` / `functionLimit` / `infinitesimal` /
`continuity` 十个文件，本次未改动它们的内核。**未运行不等于通过。**

### 新增测试覆盖（`tests/derivativeApps.test.mjs`，56 条）

| 组 | 条数 | 重点 |
| --- | --- | --- |
| A. 泰勒 | 12 | 手推系数、误差随阶数、收敛半径外更差、无定义处误差为 null 而非 0、采样上界、符号求导失败要如实报 |
| B. 单调性与极值 | 7 | 不变号驻点不是极值、`x³−3x` 两临界点方向、`f″=0` 判不出、不可导极值、周期函数临界点位置 |
| C. 凹凸性 | 6 | `x⁴` 不是拐点、`x³` 是拐点、凹凸区间与 `f″` 符号一一对应、极值点与拐点位置不同 |
| D. 中值定理 | 9 | 罗尔 ξ、拉格朗日双 ξ、解析与数值一致、两个反例、端点等高判据、端点无定义、区间退化 |
| E. 洛必达 | 7 | 0/0 与 ∞/∞ 判定、正例两比值同极限、两组失效反例、非未定式识别、轨迹单调 |
| F. 原函数/导函数 | 5 | 不可导点不回退数值差商、采样长度一致、范围函数不退化、手推导数与数值导数一致 |
| G. 共享绘图 | 5 | 合法 path（`M…`）、NaN 断开、刻度、`padRange` 一致、`fmt` 文本 |
| H. 教学内容 | 4 | 每实验 2~3 道思考题、预设 2~5 组、反例齐备、术语约定写到 |

### 本次修掉的内核缺陷（都被测试或浏览器实测抓到）

| # | 现象 | 修复 |
| --- | --- | --- |
| 1 | `toPolylines` 输出缺 `M`，浏览器丢弃整条曲线 | 统一输出 `M… L…`，加测试 `绘图-01` |
| 2 | SVG 内联 `stroke="var(--x)"` 让整组样式失效，曲线全变默认色 | 改 CSS 类 |
| 3 | 同页多张图共用 `clipPath` id，互相裁掉 | 每实例唯一 id |
| 4 | 多面板共用外框，`y` 字段同名覆盖，第二块面板曲线飞出画布 | 每张图都是自己的局部画布（左上角 0,0） |
| 5 | 导数纵轴按 1 兜底，`3x²−3` 被压成平线 | 只用采样极值定轴，退化时才给 ±1 |
| 6 | `x²` 的驻点被拆成「极大 + 极小」两个极值点 | 临界点合并后回原位置两侧重读符号；不变号者进 `flatPoints` |
| 7 | 罗尔判据以 1 为参照，端点值为 0 时把「相差 4」判相等 | 只以端点值量级为参照 |
| 8 | 未定式用绝对阈值判「趋于 0」，`3x`（末档 3e-6）被否 | 改看对数斜率（h 每缩一个量级，\|y\| 是否也掉一个量级） |
| 9 | `safe()` 用 `Number.isFinite` 把 `+∞` 抹成 NaN，未定式判定报「采样失败」 | 只把 NaN / 抛错当取不到值 |
| 10 | 滑块停在 2e-16，`\|x\|` 的不可导点被读成 f′ = 1 | 滑块吸附关键点（容差 1e-2） |

## 三、浏览器实测

`scripts/verify-derivative-apps.mjs`，**51 项全部通过**：

- 首页统计 19/30，六个新入口均可见且非「待开发」；
- 每个实验：主图渲染、核心控件生效、关键数学读数、反例状态正确；
- 状态保存：改预设 → 刷新 → 保留；
- 移动端 375 宽无横向溢出（taylor / mvt / lhopital 三个双面板与表格页）；
- 全程 0 个 console error。

## 四、怎么复现

```bash
npm ci
npm test                                        # 全量 661 条（集中验收时跑）
node --test tests/derivativeApps.test.mjs       # 本次新增 56 条
npm run build
npx vite preview --port 4173
BASE_URL=http://127.0.0.1:4173 node scripts/verify-derivative-apps.mjs
```

## 五、请重点审阅

1. **泰勒的余项上界是采样上界**，界面已注明「可能低估，不是严格不等式」（`FINAL-ACCEPTANCE.md` A-36）。
2. **中值定理的 ξ 搜索检测不到相切型重根**（A-35），界面只提示「可能漏掉重根」。
3. **未定式判定用的是量级趋势**（A-37），四个预设正确，但缓变函数未覆盖。
4. **洛必达每个预设手写 `df` / `dg`**，没有接自动求导（ROADMAP 技术债）。
5. **凹凸性术语**按国内教材口径（`f″>0` 为凹），界面注明与部分英文教材相反。

## 六、已知限制

见 `README.md`「已知限制」与 `docs/FINAL-ACCEPTANCE.md`（本次新增 A-35 ~ A-38，红线 38~44）。
