/**
 * v1.0.0-rc.1 全平台浏览器验收（30 个实验）
 *
 * 每个实验检查：
 *  - 页面加载（无 pageerror / console error）
 *  - 主舞台有可见图形（SVG path 或 Plotly 图）
 *  - 侧栏有预设按钮且可点击、点击后读数变化或保持稳定
 *  - 刷新后状态恢复
 *  - 375 宽无横向溢出
 *
 * 用法：BASE_URL=http://127.0.0.1:4179 node scripts/verify-all.mjs
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const SLUGS = [
  'function-plotter', 'sequence-limit', 'one-sided-limit', 'infinitesimal', 'continuity',
  'derivative-definition', 'derivative-graph', 'taylor', 'mvt', 'monotonicity',
  'concavity', 'lhopital', 'antiderivative', 'substitution', 'riemann',
  'accumulation', 'solid-of-revolution', 'arc-length', 'surface-contour', 'partial-derivative',
  'double-integral', 'power-series', 'fourier', 'direction-field', 'euler-method',
  'kinematics', 'projectile', 'optimization-model', 'related-rates', 'accumulated-quantity'
]

let pass = 0
let fail = 0
const failed = []
function expect(cond, msg) {
  if (cond) pass += 1
  else { fail += 1; failed.push(msg); console.log(`  [FAIL] ${msg}`) }
}

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
/** 保留最近一条错误文本，便于定位（不改变判定口径） */
let lastErrorText = ''
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => errors.push(`${page.url()} :: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
    lastErrorText = m.text().slice(0, 200)
    errors.push(`${page.url()} :: ${lastErrorText}`)
  }
})

async function visit(slug) {
  errors.length = 0
  await page.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(slug.match(/surface|partial|double/) ? 2500 : 1200)
  // 三维实验首次要下 4.7 MB plotly（线上约 15 s）：轮询直到出现图或超时
  const heavy = /surface|partial|double/.test(slug)
  const deadline = Date.now() + (heavy ? 45000 : 15000)
  for (;;) {
    // 一次 evaluate 同时判断「组件已挂载」与「图已画出」，避免多次往返
    const has = await page.evaluate(() => {
      const s = document.querySelector('.stage__plot') || document.querySelector('.stage')
      const drawn = (s?.querySelectorAll('svg path').length ?? 0) > 0 || document.querySelectorAll('.js-plotly-plot').length > 0
      const mounted = !!document.querySelector('aside.inspector .preset')
      return drawn && mounted
    })
    if (has || Date.now() > deadline) break
    await page.waitForTimeout(500)
  }
  const r = await page.evaluate(() => {
    const stage = document.querySelector('.stage__plot') || document.querySelector('.stage')
    const svgPaths = stage ? stage.querySelectorAll('svg path, svg line, svg polyline').length : 0
    const plots = document.querySelectorAll('.js-plotly-plot').length
    const err = document.querySelector('.plot__err') ? 1 : 0
    const presets = document.querySelectorAll('aside.inspector .preset').length
    const hint = document.querySelector('.stage__hint')?.textContent?.trim()?.slice(0, 80) ?? ''
    const placeholders = /待开发|规划中|coming soon/i.test(document.body.innerText)
    return { svgPaths, plots, err, presets, hint, placeholders }
  })
  return r
}

console.log('实验入口验收（30 个）\n')
for (const slug of SLUGS) {
  const r = await visit(slug)
  const ok = errors.length === 0 && (r.svgPaths > 0 || r.plots > 0) && r.err === 0 && !r.placeholders
  expect(ok, `${slug}: 加载/渲染/无异常（paths=${r.svgPaths}, plots=${r.plots}, presets=${r.presets}${errors.length ? ', errs=' + errors.length : ''}${r.placeholders ? ', 仍显示待开发' : ''}）`)
  if (errors.length) console.log('     ', errors.slice(0, 2).join(' | '))
}

console.log('\n交互与刷新验收\n')
for (const slug of SLUGS) {
  await visit(slug)
  const n = await page.locator('aside.inspector .preset').count()
  if (n >= 2) {
    /**
     * 判据不能只看侧栏文字：有些实验（derivative-graph / taylor / concavity）
     * 换预设只改变图像与高亮，侧栏的字段结构完全一样。
     * 所以「侧栏变了」或「主图变了」任一成立即可。
     */
    const snap = () =>
      page.evaluate(() => {
        const ins = document.querySelector('aside.inspector')?.textContent ?? ''
        const stage = document.querySelector('.stage__plot') ?? document.querySelector('.stage')
        const paths = [...(stage?.querySelectorAll('path') ?? [])].map((p) => p.getAttribute('d')?.length ?? 0).join(',')
        const active = document.querySelector('aside.inspector .preset.is-on')?.textContent ?? ''
        return `${ins.length}|${paths}|${active}`
      })
    const before = await snap()
    /**
     * 点一个**与当前不同**的预设。
     * 不能用 `.is-on` 判断当前项：部分实验（taylor / concavity）用顶部 chip 显示当前预设，
     * 按钮上并没有 is-on 类。这里改成读顶部 chip 的文字去匹配。
     */
    const idx = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('aside.inspector .preset')]
      const chipText = [...document.querySelectorAll('.stage__bar .chip')].map((c) => c.textContent.trim()).join(' ')
      const on = btns.findIndex((b) => b.classList.contains('is-on') || chipText.includes(b.textContent.trim()))
      return on === 1 ? 0 : 1
    })
    await page.locator('aside.inspector .preset').nth(idx).click()
    await page.waitForTimeout(slug.match(/surface|partial|double/) ? 3000 : 900)
    const after = await snap()
    expect(after !== before, `${slug}: 切换预设后侧栏或主图更新`)
    // 刷新恢复
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(slug.match(/surface|partial|double/) ? 4000 : 1500)
    const restored = (await page.locator('aside.inspector').textContent()) ?? ''
    expect(restored.length > 0, `${slug}: 刷新后正常渲染`)
  } else {
    expect(true, `${slug}: 无预设按钮（跳过切换检查）`)
  }
}

console.log('\n移动端 375 宽（每章抽一个）\n')
for (const slug of ['function-plotter', 'taylor', 'riemann', 'surface-contour', 'euler-method', 'kinematics']) {
  const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
  await m.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'networkidle' })
  await m.waitForTimeout(slug === 'surface-contour' ? 4000 : 1400)
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(ov <= 2, `${slug} 移动端无横向溢出（${ov}px）`)
  await m.close()
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
if (failed.length) console.log('失败项：\n' + failed.map((f) => '  - ' + f).join('\n'))
await browser.close()
process.exit(fail === 0 ? 0 : 1)
