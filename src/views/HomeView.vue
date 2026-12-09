<script setup>
import Icon from '@/components/ui/Icon.vue'
import { chapters, stats } from '@/data/curriculum'

const features = [
  {
    icon: 'function',
    title: '可操作的数学',
    desc: '表达式、参数、视窗全部实时可调。改一个字母、拖一格滑块，图形立刻给出回应。'
  },
  {
    icon: 'target',
    title: '如实呈现定义域',
    desc: '逐点采样 + 间断点判别，遇到无定义就断开曲线，不会把「无穷」伪装成「连续」。'
  },
  {
    icon: 'layers',
    title: '为课堂而生',
    desc: '全屏演示、0.5× 慢速生长、大字号读数，投影到大屏上依然清晰可读。'
  },
  {
    icon: 'code',
    title: '模块化可扩展',
    desc: '数学内核、绘图层、实验逻辑、界面四层分离，新增实验只需独立成模块。'
  }
]

const stack = [
  { name: 'Vue 3', role: '视图框架' },
  { name: 'Vite', role: '构建工具' },
  { name: 'JSXGraph', role: '交互绘图' },
  { name: 'math.js', role: '表达式解析' },
  { name: 'KaTeX', role: '公式渲染' },
  { name: 'Plotly.js', role: '三维可视化 · 规划中' }
]
</script>

<template>
  <main class="home">
    <!-- ================= 首屏 ================= -->
    <section class="hero">
      <div class="hero__grid">
        <div class="hero__copy">
          <span class="hero__eyebrow">
            <span class="dot dot--live" />
            大学微积分 · 交互式数学实验
          </span>

          <h1 class="hero__title">
            把抽象的<em>极限</em>，<br />
            变成可以拖动的东西
          </h1>

          <p class="hero__lead">
            Calculus Lab 面向大学微积分课程，把函数、极限、导数与积分做成可观察、可操作、可探究的数学实验。
            教师可以投屏演示，学生可以反复试错 —— 结论不是被告知的，是被看出来的。
          </p>

          <div class="hero__actions">
            <router-link class="btn btn--primary btn--lg" to="/lab/function-plotter">
              进入动态函数绘制
              <Icon name="arrowRight" :size="15" />
            </router-link>
            <a class="btn btn--lg" href="#curriculum">浏览课程地图</a>
          </div>

          <dl class="hero__stats">
            <div class="stat">
              <dt>章节</dt>
              <dd>{{ stats.chapters }}</dd>
            </div>
            <div class="stat">
              <dt>实验总数</dt>
              <dd>{{ stats.total }}</dd>
            </div>
            <div class="stat">
              <dt>已上线</dt>
              <dd class="stat--accent">{{ stats.ready }}</dd>
            </div>
            <div class="stat">
              <dt>后端依赖</dt>
              <dd>0</dd>
            </div>
          </dl>
        </div>

        <!-- 装饰性示意图：用 SVG 手绘，不引入第二个画板 -->
        <div class="hero__visual">
          <div class="viz-card">
            <div class="viz-card__bar">
              <span class="viz-card__dots"><i /><i /><i /></span>
              <span class="viz-card__title">动态函数绘制</span>
              <span class="chip chip--ok">运行中</span>
            </div>

            <svg class="viz" viewBox="0 0 520 380" role="img" aria-label="函数曲线与切线示意图">
              <defs>
                <pattern id="viz-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M40 0H0v40" fill="none" stroke="#e9eef6" stroke-width="1" />
                </pattern>
                <linearGradient id="viz-curve" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stop-color="#6b8df0" />
                  <stop offset="1" stop-color="#2f5fe0" />
                </linearGradient>
              </defs>

              <rect width="520" height="380" fill="url(#viz-grid)" />

              <path d="M36 200H492" stroke="#c9d3e0" stroke-width="1.3" />
              <path d="M110 26V352" stroke="#c9d3e0" stroke-width="1.3" />
              <text x="486" y="193" class="viz__axis-label">x</text>
              <text x="117" y="36" class="viz__axis-label">y</text>

              <path
                class="viz__curve"
                d="M40 250 C 110 250 140 110 200 110 C 255 110 265 250 320 250 C 380 250 400 100 480 100"
              />

              <path class="viz__tangent" d="M152 110H252" />
              <circle class="viz__point" cx="200" cy="110" r="4.6" />

              <g class="viz__tag">
                <rect x="264" y="76" width="128" height="26" rx="6" fill="#ffffff" stroke="#dfe6f2" />
                <text x="276" y="93" class="viz__tag-text">f ′(x₀) = 0</text>
              </g>

              <text x="424" y="130" class="viz__curve-label">f(x)</text>
            </svg>

            <div class="viz-card__foot">
              <span class="chip chip--plain">a = 1.6</span>
              <span class="chip chip--plain">b = 1.0</span>
              <span class="chip chip--plain">c = 0.0</span>
              <span class="viz-card__foot-spacer" />
              <span class="viz-card__hint">从左向右生长</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ================= 特性 ================= -->
    <section class="features">
      <div class="features__grid">
        <article v-for="f in features" :key="f.title" class="feature">
          <span class="feature__icon"><Icon :name="f.icon" :size="17" /></span>
          <h3 class="feature__title">{{ f.title }}</h3>
          <p class="feature__desc">{{ f.desc }}</p>
        </article>
      </div>
    </section>

    <!-- ================= 课程地图 ================= -->
    <section id="curriculum" class="curriculum">
      <header class="section-head">
        <div>
          <span class="eyebrow">Curriculum</span>
          <h2 class="section-head__title">课程地图</h2>
        </div>
        <p class="section-head__note">
          9 个章节、30 个实验已全部上线。每个实验都有可操作的图像、教学原理与思考题，不做没有内容的假功能。
        </p>
      </header>

      <div class="chapters">
        <article v-for="chapter in chapters" :key="chapter.id" class="cc">
          <div class="cc__head">
            <span class="cc__index">{{ chapter.index }}</span>
            <div class="cc__titles">
              <h3 class="cc__title">{{ chapter.title }}</h3>
              <p class="cc__sub">{{ chapter.subtitle }}</p>
            </div>
          </div>

          <ul class="cc__list">
            <li v-for="exp in chapter.experiments" :key="exp.slug">
              <router-link
                :to="`/lab/${exp.slug}`"
                class="cc__exp"
                :class="{ 'is-planned': exp.status !== 'ready' }"
              >
                <span class="cc__exp-mark" :class="exp.status" />
                <span class="cc__exp-title">{{ exp.title }}</span>
                <span v-if="exp.status === 'ready'" class="chip chip--ok cc__exp-chip">可实验</span>
                <span v-else class="cc__exp-planned">待开发</span>
              </router-link>
            </li>
          </ul>
        </article>
      </div>
    </section>

    <!-- ================= 技术栈 ================= -->
    <section class="stack">
      <span class="eyebrow">Built with</span>
      <ul class="stack__list">
        <li v-for="item in stack" :key="item.name" class="stack__item">
          <span class="stack__name">{{ item.name }}</span>
          <span class="stack__role">{{ item.role }}</span>
        </li>
      </ul>
      <p class="stack__note">
        纯前端架构：无数据库、无后端服务，部署后打开网址即可使用，便于在机房、教室和个人电脑上直接部署。
        （页面需要能访问托管地址；当前版本未接入离线缓存，断网刷新会失败。）
      </p>
    </section>

    <footer class="home-footer">
      <span class="home-footer__mark">∫</span>
      <p>
        Calculus Lab · 微积分交互式可视化教学平台 ·
        <span class="mono">v1.0.0-rc.1</span> · 全部 30 个实验
      </p>
    </footer>
  </main>
</template>

<style scoped>
.home {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background:
    radial-gradient(1100px 520px at 78% -8%, rgba(47, 95, 224, 0.09), transparent 62%),
    radial-gradient(760px 420px at 6% 4%, rgba(11, 138, 106, 0.055), transparent 60%),
    var(--shell);
}

/* ---------------- 首屏 ---------------- */
.hero {
  max-width: 1240px;
  margin: 0 auto;
  padding: 56px 32px 40px;
}

.hero__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.92fr);
  gap: 56px;
  align-items: center;
}

.hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--ink-500);
  padding: 4px 10px 4px 8px;
  border-radius: var(--r-full);
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--line);
  backdrop-filter: blur(4px);
}

.dot--live {
  background: var(--ok);
  box-shadow: 0 0 0 3px rgba(11, 122, 90, 0.14);
}

.hero__title {
  margin: 18px 0 0;
  font-family: var(--font-serif);
  font-size: clamp(30px, 3.6vw, 46px);
  font-weight: 600;
  line-height: 1.28;
  letter-spacing: -0.015em;
  color: var(--ink-900);
}

.hero__title em {
  font-style: normal;
  color: var(--accent);
  position: relative;
}

.hero__title em::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 2px;
  height: 8px;
  background: rgba(47, 95, 224, 0.14);
  border-radius: 2px;
  z-index: -1;
}

.hero__lead {
  margin-top: 16px;
  max-width: 46ch;
  font-size: 14px;
  line-height: 1.85;
  color: var(--ink-500);
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 26px;
}

.hero__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 30px;
  margin: 34px 0 0;
  padding-top: 20px;
  border-top: 1px solid rgba(201, 211, 224, 0.7);
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.stat dt {
  font-size: 10.5px;
  letter-spacing: 0.05em;
  color: var(--ink-400);
}

.stat dd {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 600;
  color: var(--ink-800);
  letter-spacing: -0.02em;
}

.stat--accent {
  color: var(--accent);
}

/* ---------------- 示意图 ---------------- */
.viz-card {
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow: var(--sh-3);
  overflow: hidden;
  transform: perspective(1400px) rotateY(-3.2deg) rotateX(1.4deg);
  transition: transform 0.5s var(--ease);
}

.viz-card:hover {
  transform: perspective(1400px) rotateY(0deg) rotateX(0deg);
}

.viz-card__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 38px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line-soft);
  background: linear-gradient(180deg, #fff, var(--paper-2));
}

.viz-card__dots {
  display: flex;
  gap: 5px;
}

.viz-card__dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #dde3ed;
}

.viz-card__title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-500);
}

.viz-card__bar .chip {
  margin-left: auto;
}

.viz {
  display: block;
  width: 100%;
  height: auto;
  background: #fdfefe;
}

.viz__axis-label {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 12px;
  fill: #8b9aac;
}

.viz__curve {
  fill: none;
  stroke: url(#viz-curve);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-dasharray: 620;
  stroke-dashoffset: 620;
  animation: draw 2.4s cubic-bezier(0.4, 0.1, 0.3, 1) 0.3s forwards;
}

@keyframes draw {
  to {
    stroke-dashoffset: 0;
  }
}

.viz__tangent {
  stroke: #e8590c;
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
  opacity: 0;
  animation: fade 0.5s ease 2.5s forwards;
}

.viz__point {
  fill: #e8590c;
  stroke: #fff;
  stroke-width: 2;
  opacity: 0;
  animation: fade 0.5s ease 2.5s forwards;
}

.viz__tag {
  opacity: 0;
  animation: fade 0.5s ease 2.7s forwards;
}

.viz__tag-text {
  font-family: var(--font-mono);
  font-size: 11px;
  fill: #46586d;
}

.viz__curve-label {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 13px;
  fill: #2f5fe0;
  opacity: 0;
  animation: fade 0.5s ease 2.2s forwards;
}

@keyframes fade {
  to {
    opacity: 1;
  }
}

.viz-card__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
  border-top: 1px solid var(--line-soft);
  background: var(--paper-2);
}

.viz-card__foot-spacer {
  flex: 1;
}

.viz-card__hint {
  font-size: 10.5px;
  color: var(--ink-400);
}

/* ---------------- 特性 ---------------- */
.features {
  max-width: 1240px;
  margin: 0 auto;
  padding: 0 32px 12px;
}

.features__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.feature {
  padding: 18px;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  backdrop-filter: blur(3px);
  transition: border-color 0.18s var(--ease), transform 0.18s var(--ease),
    box-shadow 0.18s var(--ease);
}

.feature:hover {
  border-color: var(--line-strong);
  transform: translateY(-2px);
  box-shadow: var(--sh-2);
}

.feature__icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  margin-bottom: 11px;
}

.feature__title {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--ink-800);
}

.feature__desc {
  margin-top: 5px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-500);
}

/* ---------------- 课程地图 ---------------- */
.curriculum {
  max-width: 1240px;
  margin: 0 auto;
  padding: 46px 32px 20px;
}

.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.section-head__title {
  margin-top: 4px;
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ink-900);
}

.section-head__note {
  max-width: 48ch;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--ink-400);
}

.chapters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(272px, 1fr));
  gap: 14px;
}

.cc {
  display: flex;
  flex-direction: column;
  padding: 16px 16px 10px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-1);
}

.cc__head {
  display: flex;
  gap: 10px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--line-soft);
}

.cc__index {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-300);
  padding-top: 2px;
}

.cc__title {
  font-size: 14px;
  font-weight: 650;
  color: var(--ink-900);
  letter-spacing: 0.01em;
}

.cc__sub {
  margin-top: 1px;
  font-size: 11.5px;
  color: var(--ink-400);
}

.cc__list {
  display: flex;
  flex-direction: column;
  padding: 6px 0 4px;
}

.cc__exp {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 7px;
  margin: 0 -7px;
  border-radius: var(--r-sm);
  text-decoration: none;
  color: var(--ink-600);
  transition: background 0.14s var(--ease), color 0.14s var(--ease);
}

.cc__exp:hover {
  background: var(--paper-3);
  color: var(--ink-900);
}

.cc__exp-mark {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
  background: var(--ink-300);
}

.cc__exp-mark.ready {
  background: var(--ok);
  box-shadow: 0 0 0 2.5px rgba(11, 122, 90, 0.12);
}

.cc__exp-title {
  flex: 1;
  font-size: 12.5px;
  line-height: 1.4;
}

.cc__exp.is-planned .cc__exp-title {
  color: var(--ink-400);
}

.cc__exp-chip {
  height: 17px;
  font-size: 9.5px;
  padding: 0 5px;
}

.cc__exp-planned {
  font-size: 9.5px;
  color: var(--ink-300);
  letter-spacing: 0.02em;
}

/* ---------------- 技术栈 ---------------- */
.stack {
  max-width: 1240px;
  margin: 0 auto;
  padding: 30px 32px 40px;
}

.stack__list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.stack__item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 11px;
  border-radius: var(--r-full);
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid var(--line);
}

.stack__name {
  font-size: 12px;
  font-weight: 650;
  color: var(--ink-800);
}

.stack__role {
  font-size: 10.5px;
  color: var(--ink-400);
}

.stack__note {
  margin-top: 14px;
  max-width: 70ch;
  font-size: 12px;
  line-height: 1.75;
  color: var(--ink-400);
}

/* ---------------- 页脚 ---------------- */
.home-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 22px 32px 34px;
  font-size: 11.5px;
  color: var(--ink-400);
  border-top: 1px solid rgba(201, 211, 224, 0.6);
  max-width: 1240px;
  margin: 0 auto;
}

.home-footer__mark {
  font-family: var(--font-serif);
  font-size: 16px;
  color: var(--accent);
  opacity: 0.6;
}

/* ---------------- 响应式 ---------------- */
@media (max-width: 1080px) {
  .hero__grid {
    grid-template-columns: 1fr;
    gap: 36px;
  }

  .hero__visual {
    max-width: 560px;
  }

  .features__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .hero {
    padding: 34px 18px 26px;
  }

  .features,
  .curriculum,
  .stack {
    padding-left: 18px;
    padding-right: 18px;
  }

  .hero__stats {
    gap: 20px;
  }

  .features__grid {
    grid-template-columns: 1fr;
  }

  .viz-card {
    transform: none;
  }
}
</style>
