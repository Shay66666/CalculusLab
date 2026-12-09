/**
 * ============================================================
 * 课程数据：章节 → 实验目录
 * ------------------------------------------------------------
 * status:
 *   'ready'   已实现，可进入实验
 *   'planned' 规划中，仅保留入口，不提供任何伪造功能
 * ============================================================
 */

export const chapters = [
  {
    id: 'ch-01',
    index: '01',
    title: '函数与极限',
    subtitle: '先看懂图形，再谈极限',
    experiments: [
      {
        slug: 'function-plotter',
        title: '动态函数绘制',
        status: 'ready',
        phase: '第一阶段',
        summary: '自定义表达式、参数滑块、多曲线对比、从左向右生长绘制。',
        focus: ['定义域', '间断点', '参数对图形的影响']
      },
      {
        slug: 'sequence-limit',
        title: '数列极限的 ε-N 演示',
        status: 'ready',
        phase: 'v0.5.0',
        summary: '给定 ε 找 N，区分解析的严格 N 与有限扫描的数值候选。',
        focus: ['ε-N 定义', '收敛速度']
      },
      {
        slug: 'one-sided-limit',
        title: '左右极限与极限存在性',
        status: 'ready',
        phase: 'v0.5.0',
        summary: '左右分别逼近，并给出 ε-δ 的去心邻域判定与反例检索。',
        focus: ['单侧极限', '极限存在定理']
      },
      {
        slug: 'infinitesimal',
        title: '无穷小的阶与等价替换',
        status: 'ready',
        phase: 'v0.5.1',
        summary: '比值 f/g 趋于 0、非零常数还是 ∞：高阶、同阶、等价与无法比较。',
        focus: ['高阶无穷小', '等价无穷小']
      },
      {
        slug: 'continuity',
        title: '连续性与间断点分类',
        status: 'ready',
        phase: 'v0.5.1',
        summary: '逐条检查连续三条件，分类四类间断，并演示介值定理与最值定理。',
        focus: ['连续定义', '间断点四分类']
      }
    ]
  },
  {
    id: 'ch-02',
    index: '02',
    title: '导数与微分',
    subtitle: '切线是局部最好的线性逼近',
    experiments: [
      {
        slug: 'derivative-definition',
        title: '切线斜率与导数定义',
        status: 'ready',
        phase: '第二阶段',
        summary: '让 Δx 趋于 0，观察割线如何收敛到切线；上下双图同步给出导函数。',
        focus: ['导数定义', '差商与切线', '左右导数', '微分与局部线性']
      },
      {
        slug: 'derivative-graph',
        title: '原函数与导函数联动',
        status: 'ready',
        phase: 'v0.5.2',
        summary: '上下双图共用横轴：切点怎么动，f′ 的值与符号就怎么变；不可导点处 f′ 直接断开。',
        focus: ['f 与 f′ 的关系', '单调性判据', '驻点与不可导点']
      },
      {
        slug: 'taylor',
        title: '高阶逼近与泰勒多项式',
        status: 'ready',
        phase: 'v0.5.2',
        summary: '逐阶添加项，观察多项式如何在一点附近贴合曲线；误差曲线与余项估计同步给出。',
        focus: ['泰勒展开', '余项', '收敛半径']
      }
    ]
  },
  {
    id: 'ch-03',
    index: '03',
    title: '微分中值定理与导数应用',
    subtitle: '从“存在性”到“形态分析”',
    experiments: [
      {
        slug: 'mvt',
        title: '罗尔定理与拉格朗日中值定理',
        status: 'ready',
        phase: 'v0.5.2',
        summary: '拖动区间端点，割线与平行切线同步更新；逐条核对定理前提，并给出两个条件不满足的反例。',
        focus: ['中值定理', '定理条件', '反例']
      },
      {
        slug: 'monotonicity',
        title: '单调性与极值判别',
        status: 'ready',
        phase: 'v0.5.2',
        summary: 'f 与 f′ 双层联动：符号区间着色、驻点与极值标记，两条充分条件并排对照。',
        focus: ['单调区间', '第一 / 第二充分条件', '驻点不一定是极值']
      },
      {
        slug: 'concavity',
        title: '凹凸性与拐点',
        status: 'ready',
        phase: 'v0.5.2',
        summary: '二阶导数符号与曲线弯曲方向同步呈现，明确「f″ = 0 不是拐点」的判定口径。',
        focus: ['凹凸性', '拐点判定', '术语约定']
      },
      {
        slug: 'lhopital',
        title: '洛必达法则的可视化验证',
        status: 'ready',
        phase: 'v0.5.2',
        summary: '同时画出原比值与导数比值的逼近轨迹，并给出两组「法则失效」的反例。',
        focus: ['未定式', '洛必达法则', '失效条件']
      }
    ]
  },
  {
    id: 'ch-04',
    index: '04',
    title: '不定积分',
    subtitle: '求导的逆运算',
    experiments: [
      {
        slug: 'antiderivative',
        title: '原函数族与积分曲线',
        status: 'ready',
        phase: 'v0.5.3',
        summary: '拖动常数 C，整族积分曲线上下平移；1/x 这类函数的两支各自带一个常数。',
        focus: ['原函数族', '积分常数', '定义区间']
      },
      {
        slug: 'substitution',
        title: '换元积分的几何直观',
        status: 'ready',
        phase: 'v0.5.3',
        summary: 'x 与 t 两张图对照，微分因子被单独拎出来；漏掉 φ′ 的错答案与正解并排显示。',
        focus: ['第一换元法', '微分因子', '换限']
      }
    ]
  },
  {
    id: 'ch-05',
    index: '05',
    title: '定积分及其应用',
    subtitle: '分割、近似、求和、取极限',
    experiments: [
      {
        slug: 'riemann',
        title: '黎曼和与定积分定义',
        status: 'ready',
        phase: 'v0.2.0',
        summary: '调节分割数与取点方式，观察和式如何收敛到面积；分辨有向积分与几何面积。',
        focus: ['黎曼和', '可积性', '正负面积', '误差阶']
      },
      {
        slug: 'accumulation',
        title: '变上限积分与微积分基本定理',
        status: 'ready',
        phase: 'v0.2.1',
        summary: '拖动积分上限，看面积如何累积成函数；用差商与数值导数独立检验 F′ = f。',
        focus: ['变上限积分', '基本定理', '差商', '累积量']
      },
      {
        slug: 'solid-of-revolution',
        title: '旋转体体积',
        status: 'ready',
        phase: 'v0.5.3',
        summary: '圆盘法与圆环法：平面区域、椭圆柱片示意与体积积分同步，切片数只影响示意。',
        focus: ['微元法', '圆盘法', '圆环法']
      },
      {
        slug: 'arc-length',
        title: '弧长与旋转曲面面积',
        status: 'ready',
        phase: 'v0.5.3',
        summary: '折线逐段加密逼近弧长，收敛速度可读；曲面面积按 2π∫|y|ds 计算。',
        focus: ['弧微分', '曲面面积', '收敛阶']
      }
    ]
  },
  {
    id: 'ch-06',
    index: '06',
    title: '多元函数微积分',
    subtitle: '把一元世界抬升一个维度',
    experiments: [
      {
        slug: 'surface-contour',
        title: '二元函数曲面与等高线',
        status: 'planned',
        phase: '第四阶段',
        summary: '三维曲面与等高线图联动，支持旋转与剖面。',
        focus: ['二元函数', '等高线']
      },
      {
        slug: 'partial-derivative',
        title: '偏导数与切平面',
        status: 'planned',
        phase: '第四阶段',
        summary: '沿两个坐标方向的切线共同张成切平面。',
        focus: ['偏导数', '全微分']
      },
      {
        slug: 'double-integral',
        title: '二重积分的分割求和',
        status: 'planned',
        phase: '第四阶段',
        summary: '网格细分时，小柱体体积和逼近曲顶柱体体积。',
        focus: ['二重积分', '累次积分']
      }
    ]
  },
  {
    id: 'ch-07',
    index: '07',
    title: '无穷级数',
    subtitle: '用无限项去逼近',
    experiments: [
      {
        slug: 'power-series',
        title: '幂级数与收敛半径',
        status: 'ready',
        phase: 'v0.6.0',
        summary: '部分和逐步贴合目标函数；收敛半径只给开区间，两个端点单独判定。',
        focus: ['收敛半径', '收敛区间与端点', '部分和']
      },
      {
        slug: 'fourier',
        title: '傅里叶级数逼近方波',
        status: 'ready',
        phase: 'v0.6.0',
        summary: '叠加奇次谐波：间断点收敛到左右极限的平均值，吉布斯超调不随项数消失。',
        focus: ['傅里叶级数', '间断点平均值', '吉布斯现象']
      }
    ]
  },
  {
    id: 'ch-08',
    index: '08',
    title: '微分方程',
    subtitle: '从变化率反推运动',
    experiments: [
      {
        slug: 'direction-field',
        title: '一阶微分方程的向量场',
        status: 'ready',
        phase: 'v0.6.0',
        summary: '斜率场铺开，拖动初值看解曲线；平衡解单独标出，解不越过奇点。',
        focus: ['斜率场', '平衡解', '初值问题']
      },
      {
        slug: 'euler-method',
        title: '欧拉法与数值解精度',
        status: 'ready',
        phase: 'v0.6.0',
        summary: '步长决定精度也决定稳定性；误差随 h 线性下降，y′=−λy 会数值振荡发散。',
        focus: ['数值解法', '截断误差', '稳定域']
      }
    ]
  },
  {
    id: 'ch-09',
    index: '09',
    title: '物理情景与数学建模',
    subtitle: '把求导与积分用到真实问题上',
    experiments: [
      {
        slug: 'kinematics',
        title: '一维运动学：位置、速度与加速度',
        status: 'ready',
        phase: 'v0.4.0',
        summary:
          '三种建模路径（给定 s(t) / v(t) / a(t)）并排呈现，仿真与三图联动，位移与累计路程分别积分，并用独立数值路径核对微积分闭环。',
        focus: ['v = s′ 与 a = v′', '位移与路程', '加速/减速判据', '折返与静止', '微积分闭环']
      },
      {
        slug: 'projectile',
        title: '二维抛体运动与微积分建模',
        status: 'ready',
        phase: 'v0.4.4',
        summary: '把一维运动的结论扩展到两个方向，消参得轨迹方程，并研究最优抛射角。',
        focus: ['运动的分解', '参数方程', '轨迹方程']
      },
      {
        slug: 'optimization-model',
        title: '最优化建模：从实际问题到最优解',
        status: 'ready',
        phase: 'v0.4.1',
        summary: '把现实翻成目标函数与约束，用导数找候选、比较候选、验证最优解。',
        focus: ['目标函数', '极值判别', '约束条件']
      },
      {
        slug: 'related-rates',
        title: '相关变化率：两个量之间的传导',
        status: 'ready',
        phase: 'v0.4.2',
        summary: '把几何或物理约束写成方程，对时间求导，已知的变化率传成未知的变化率。',
        focus: ['链式法则', '隐函数求导', '约束方程']
      },
      {
        slug: 'accumulated-quantity',
        title: '累积量与总量：定积分的物理应用',
        status: 'ready',
        phase: 'v0.4.3',
        summary: '把变化率积起来得到累积量，并区分净变化量与累计总量。',
        focus: ['净变化', '累计总量', '积分建模']
      }
    ]
  }
]

/** 扁平化的实验索引 */
export const experimentIndex = chapters.flatMap((chapter) =>
  chapter.experiments.map((exp, i) => ({
    ...exp,
    chapterId: chapter.id,
    chapterIndex: chapter.index,
    chapterTitle: chapter.title,
    order: i + 1
  }))
)

/** 按 slug 查找 */
export function findExperiment(slug) {
  return experimentIndex.find((e) => e.slug === slug) ?? null
}

/** 统计信息 */
export const stats = {
  total: experimentIndex.length,
  ready: experimentIndex.filter((e) => e.status === 'ready').length,
  chapters: chapters.length
}
