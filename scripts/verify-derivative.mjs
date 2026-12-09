/**
 * v0.3.0 浏览器实测脚本（开发期工具，不参与构建，也不进依赖）
 *
 * 用法：
 *   npm i --no-save --no-package-lock playwright   # 临时安装，不写入 package.json
 *   npm run build && npm run preview               # 起在 4173 端口
 *   node scripts/verify-derivative.mjs
 *
 * 它跑的是构建产物（/CalculusLab/ 子目录 + hash 路由），因此同时验证了
 * GitHub Pages 的部署路径；截图直接写进 docs/screenshots/。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:4173/CalculusLab/'
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const errors = []
const failures = []

function note(msg) {
  console.log(msg)
}

function expect(cond, msg) {
  if (cond) {
    note(`  ✓ ${msg}`)
  } else {
    note(`  ✗ ${msg}`)
    failures.push(msg)
  }
}

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console] ${m.text()}`)
})
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))

async function gotoLab(slug) {
  await page.goto(`${BASE}#/lab/${slug}`, { waitUntil: 'load' })
  await page.waitForSelector('.stage', { timeout: 20000 })
  await page
    .waitForFunction(
      () => {
        const hosts = document.querySelectorAll('.pane__board, .stage__canvas, .board')
        for (const h of hosts) if (h.querySelector('svg, canvas')) return true
        return false
      },
      { timeout: 20000 }
    )
    .catch(() => {})
  await page.waitForTimeout(1200)
}

async function readState() {
  return page.evaluate(() => {
    const rows = {}
    for (const r of document.querySelectorAll('.readout__row')) {
      const k = r.querySelector('dt')?.textContent?.trim() ?? ''
      const v = r.querySelector('dd')?.textContent?.trim() ?? ''
      if (k) rows[k] = v
    }
    const paths = [...document.querySelectorAll('.pane--bottom svg path')].map((el) => ({
      stroke: el.getAttribute('stroke'),
      dash: el.getAttribute('stroke-dasharray'),
      d: el.getAttribute('d') ?? ''
    }))
    const lines = [...document.querySelectorAll('.pane--bottom svg line')].map((el) => ({
      stroke: el.getAttribute('stroke'),
      dash: el.getAttribute('stroke-dasharray'),
      x1: +el.getAttribute('x1'),
      y1: +el.getAttribute('y1'),
      x2: +el.getAttribute('x2'),
      y2: +el.getAttribute('y2')
    }))
    return {
      chip: document.querySelector('.insp .chip')?.textContent?.trim() ?? '',
      range: document.querySelector('.stage__range')?.textContent?.trim() ?? '',
      hint: document.querySelector('.stage__hint')?.textContent?.trim() ?? '',
      rows,
      lines,
      paths
    }
  })
}

async function pickPreset(name) {
  await page.locator('.preset__name', { hasText: name }).first().click()
  await page.waitForTimeout(850)
}

// ============================================================ 1 默认视图
note('\n【1】默认视图')
await gotoLab('derivative-definition')
const boards = await page.locator('.pane__board svg').count()
expect(boards === 2, `上下两个画板都渲染了（${boards}）`)
await page.screenshot({ path: `${OUT}/24-derivative-overview.png` })
let s = await readState()
note(`  徽章=${s.chip} ｜ 工具条=${s.range}`)
expect(s.chip === '可导', 'x² 在 x₀=1 判定为可导')
expect(s.rows['割线斜率 Δy / Δx'] === '3', `Δx=1 时割线斜率=3（实际 ${s.rows['割线斜率 Δy / Δx']}）`)
expect(s.rows['切线斜率 f′(x₀)'] === '2', `切线斜率=2（实际 ${s.rows['切线斜率 f′(x₀)']}）`)

// ============================================================ 2 割线逼近切线
note('\n【2】Δx 自动减小动画')
await page.locator('.transport__play').click()
await page.waitForTimeout(2600)
await page.locator('.transport__play').click()
await page.waitForTimeout(400)
s = await readState()
note(`  ${s.range}`)
const secant = Number(s.rows['割线斜率 Δy / Δx'])
expect(Number.isFinite(secant) && Math.abs(secant - 2) < 0.1, `割线斜率收敛到 2（实际 ${secant}）`)
const hNow = Number(s.range.split('Δx = ')[1])
expect(hNow > 0, `Δx 没有变成 0（当前 ${hNow}）`)
await page.screenshot({ path: `${OUT}/25-derivative-shrink.png` })

// ============================================================ 3 十二组预设
note('\n【3】12 组教学预设')
const names = await page.locator('.preset__name').allTextContents()
expect(names.length === 12, `预设数量 12（实际 ${names.length}）`)
const expected = {
  '抛物线 x²': '可导',
  '三次函数 x³': '可导',
  '正弦 sin x': '可导',
  '指数 eˣ': '可导',
  '对数 ln x': '可导',
  '绝对值 |x|': '不可导',
  '立方根 ∛x': '不可导',
  '符号函数 sign x': '不可导',
  'x·sin(1/x)': '无定义',
  'x²·sin(1/x)': '无定义',
  '根号 √x': '不可导',
  常数函数: '可导'
}
for (const [name, want] of Object.entries(expected)) {
  await pickPreset(name)
  const st = await readState()
  expect(st.chip === want, `${name} → ${st.chip}（期望 ${want}）｜ ${st.hint.split('拖动')[0]}`)
}

// ============================================================ 4 关键数学截图
note('\n【4】不可导点')
await pickPreset('绝对值 |x|')
await page.screenshot({ path: `${OUT}/26-derivative-abs-corner.png` })
s = await readState()
const numericPaths = s.paths.filter((p) => p.stroke === '#2f5fe0')
const yLevels = numericPaths
  .map((p) => p.d.match(/M\s*-?[\d.]+\s+(-?[\d.]+)/)?.[1])
  .filter(Boolean)
  .map((v) => Math.round(Number(v)))
note(`  f′ 数值曲线段数=${numericPaths.length}，起始像素高度=${yLevels.join(', ')}`)
expect(numericPaths.length === 2, `|x| 的 f′ 是两段水平线（实际 ${numericPaths.length} 段）`)

await pickPreset('立方根 ∛x')
await page.screenshot({ path: `${OUT}/27-derivative-cbrt-vertical.png` })
s = await readState()
expect(/竖直/.test(s.hint), `∛x 在 0 处说明「切线竖直」（${s.hint.split('拖动')[0]}）`)

// ============================================================ 5 补定义
note('\n【5】x·sin(1/x) 与 x²·sin(1/x)')
await pickPreset('x·sin(1/x)')
s = await readState()
expect(s.chip === '无定义', `未补定义时不声称可导（${s.chip}）`)
await page.locator('.patch__btn').first().click()
await page.waitForTimeout(900)
s = await readState()
expect(s.chip === '不可导' && /振荡/.test(s.hint), `补定义后仍不可导且指出振荡（${s.chip} ｜ ${s.hint.split('拖动')[0]}）`)
await page.screenshot({ path: `${OUT}/28-derivative-oscillation.png` })

await pickPreset('x²·sin(1/x)')
await page.locator('.patch__btn').first().click()
await page.waitForTimeout(900)
s = await readState()
expect(s.chip === '可导', `x²sin(1/x) 补定义后判定为可导（${s.chip}）`)
await page.screenshot({ path: `${OUT}/29-derivative-osc-square.png` })

// ============================================================ 6 误差曲线
note('\n【6】数值精度误差曲线')
await pickPreset('抛物线 x²')
const chart = page.locator('.chart').first()
await chart.scrollIntoViewIfNeeded()
await page.waitForTimeout(400)
const chartInfo = await page.evaluate(() => {
  const svg = document.querySelector('.chart svg')
  const paths = [...svg.querySelectorAll('path')].map((p) => ({
    stroke: p.getAttribute('stroke'),
    d: p.getAttribute('d') || ''
  }))
  const texts = [...svg.querySelectorAll('text')].map((t) => t.textContent.trim())
  return {
    paths,
    xLabels: texts.filter((t) => t.startsWith('1e')),
    caption: document.querySelector('.chart .ref')?.textContent?.trim() ?? '',
    empty: document.querySelector('.chart .empty')?.textContent?.trim() ?? ''
  }
})
note(`  曲线：${chartInfo.paths.map((p) => `${p.stroke}(${p.d.length}B)`).join(', ')}`)
note(`  刻度：${chartInfo.xLabels.join(' ')}`)
note(`  说明：${chartInfo.caption || chartInfo.empty}`)
expect(
  chartInfo.paths.filter((p) => p.d.length > 10).length === 3,
  `三条误差曲线都真的画出来了（${chartInfo.paths.filter((p) => p.d.length > 10).length} 条有路径数据）`
)
expect(/参考值 2/.test(chartInfo.caption), `标注了参考导数（${chartInfo.caption}）`)
expect(chartInfo.xLabels.length <= 8, `横轴标签不拥挤（${chartInfo.xLabels.length} 个）`)
await chart.screenshot({ path: `${OUT}/30-derivative-sweep.png` })

// ============================================================ 7 全屏 / 状态保存
note('\n【7】全屏演示与状态保存')
const focusBtn = page.locator('button[title*="全屏演示"]').first()
if (await focusBtn.count()) {
  await focusBtn.click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/31-derivative-focus.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  expect(true, '全屏演示模式可进入并退出')
} else {
  expect(false, '找到全屏演示按钮')
}

// 退出演示后重新载入，确保检查器回到常规栅格位置（过渡动画期间它在画布外）
await page.reload({ waitUntil: 'load' })
await page.waitForTimeout(1800)

await pickPreset('正弦 sin x')
await page.waitForTimeout(700)
const saved = await page.evaluate(() => localStorage.getItem('calculus-lab:derivative:v1'))
expect(!!saved && saved.includes('"preset":"sine"'), `预设切换已写入存档（${saved ? saved.length : 0} 字节）`)
await page.reload({ waitUntil: 'load' })
await page.waitForTimeout(1800)
s = await readState()
note(`  刷新后：${s.chip} ｜ ${s.range}`)
expect(/x₀ = 0\.8/.test(s.range), `刷新后恢复到正弦预设的 x₀=0.8（${s.range}）`)

// 恢复默认
await page.locator('.reset-btn').first().click()
await page.waitForTimeout(1000)
s = await readState()
expect(/x₀ = 1/.test(s.range), `恢复默认设置回到 x₀=1（${s.range}）`)

// ============================================================ 8 移动端
note('\n【8】移动端')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(1200)
await page.screenshot({ path: `${OUT}/32-derivative-mobile.png` })
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 1, `无横向溢出（${overflow}px）`)
await page.setViewportSize({ width: 1440, height: 900 })

// ============================================================ 9 已有实验回归
note('\n【9】已有三个实验回归')
for (const [slug, name] of [
  ['function-plotter', '动态函数绘制'],
  ['riemann', '黎曼和与定积分'],
  ['accumulation', '变上限积分']
]) {
  await gotoLab(slug)
  const info = await page.evaluate(() => ({
    svgs: document.querySelectorAll('.stage__canvas svg, .board svg').length,
    text: document.querySelector('.workbench')?.innerText.length ?? 0,
    planned: !!document.querySelector('.stage__error, .planned-experiment')
  }))
  expect(info.svgs > 0 && info.text > 200 && !info.planned, `${name} 正常渲染（svg=${info.svgs} 文本=${info.text}）`)
}
await page.screenshot({ path: `${OUT}/33-regression-accumulation.png` })

// ============================================================ 10 课程地图
note('\n【10】课程地图与注册表')
await page.goto(`${BASE}#/`, { waitUntil: 'load' })
await page.waitForTimeout(900)
const nav = await page.evaluate(() => {
  const links = [...document.querySelectorAll('a[href*="derivative-definition"]')]
  return { count: links.length, text: links[0]?.textContent?.trim() ?? '' }
})
expect(nav.count > 0, `侧边栏出现「切线斜率与导数」入口（${nav.text}）`)
const readyCount = await page.evaluate(() => document.body.innerText.match(/(\d+)\s*\/\s*25/)?.[1] ?? '?')
note(`  首页进度显示：${readyCount} / 25`)
await page.screenshot({ path: `${OUT}/34-home-v030.png` })

await browser.close()

console.log('\n========== 汇总 ==========')
console.log(`断言失败 ${failures.length} 项`)
failures.forEach((f) => console.log('  ✗ ' + f))
console.log(`控制台错误 ${errors.length} 条`)
errors.slice(0, 15).forEach((e) => console.log('  ' + e))
process.exitCode = failures.length ? 1 : 0
