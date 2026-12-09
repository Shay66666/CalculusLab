/**
 * 跨浏览器冒烟（v1.0.0 发布前）
 *
 * 只跑「能不能用」：首页、一个二维实验、一个三维实验、深层刷新。
 * 不做功能级判定 —— 那是 verify-all.mjs 的职责（仍在 Chrome 上跑）。
 *
 * 用法：BASE_URL=http://127.0.0.1:4182 node scripts/smoke-browsers.mjs
 */
import { chromium, firefox, webkit } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
/**
 * Chromium 用系统安装的 Chrome（channel: 'chrome'），因为 Playwright 自带的
 * chromium 二进制在本机未下载；Firefox / WebKit 用 Playwright 自带二进制。
 * 任何引擎不可用都如实记为 UNAVAILABLE，不是「通过」。
 */
const ENGINES = [
  ['chromium', chromium, { channel: 'chrome' }],
  ['firefox', firefox, {}],
  ['webkit', webkit, {}]
]
const CASES = [
  // 线上（GitHub Pages）首屏要下载 chunk，等待时间按线上留足；本地跑多等一会儿无害
  { slug: '', name: '首页', wait: 2500 },
  { slug: 'function-plotter', name: '二维：动态函数绘制', wait: 4000 },
  { slug: 'riemann', name: '二维：黎曼和', wait: 4500 },
  { slug: 'surface-contour', name: '三维：曲面与等高线', wait: 8000 },
  { slug: 'double-integral', name: '三维：二重积分', wait: 8000 }
]

const rows = []
for (const [name, engine, launchOpts] of ENGINES) {
  let browser
  try {
    browser = await engine.launch(launchOpts ?? {})
  } catch (e) {
    rows.push({ browser: name, status: 'UNAVAILABLE', detail: String(e.message).split('\n')[0].slice(0, 90) })
    continue
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 90)))
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 90))
  })

  let ok = 0
  const problems = []
  for (const c of CASES) {
    errors.length = 0
    try {
      const url = c.slug ? `${BASE}/#/lab/${c.slug}` : `${BASE}/#/`
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      // 轮询等待「有图」或超时：线上首次要下 4.7 MB 的 plotly，固定等待不可靠
      const deadline = Date.now() + (c.maxWait ?? 40000)
      let r = null
      for (;;) {
        r = await page.evaluate(() => {
        const stage = document.querySelector('.stage__plot') || document.querySelector('.stage')
        return {
          paths: stage ? stage.querySelectorAll('svg path, svg line, svg polyline').length : 0,
          plots: document.querySelectorAll('.js-plotly-plot').length,
          err: document.querySelector('.plot__err') ? 1 : 0,
          text: (document.body.innerText || '').trim().length
        }
        })
        const drawnNow = c.slug === '' ? r.text > 60 : r.paths > 0 || r.plots > 0
        if (drawnNow || Date.now() > deadline) break
        await page.waitForTimeout(500)
        await page.waitForLoadState('networkidle').catch(() => {})
      }
      // 首页没有绘图舞台，判页面有正文即可；实验页必须有图形
      const drawn = c.slug === '' ? r.text > 60 : r.paths > 0 || r.plots > 0
      if (drawn && r.err === 0 && errors.length === 0) ok += 1
      else problems.push(`${c.name}(paths=${r.paths},plots=${r.plots},err=${r.err},js=${errors.length})`)
    } catch (e) {
      problems.push(`${c.name}: ${String(e.message).split('\n')[0].slice(0, 60)}`)
    }
  }

  // 深层刷新
  let deepOk = false
  try {
    await page.goto(`${BASE}/#/lab/surface-contour`, { waitUntil: 'domcontentloaded' })
    for (let i = 0; i < 30; i += 1) {
      if ((await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length)) > 0) break
      await page.waitForTimeout(1000)
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    for (let i = 0; i < 30; i += 1) {
      if ((await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length)) > 0) break
      await page.waitForTimeout(1000)
    }
    const r = await page.evaluate(() => document.querySelectorAll('.js-plotly-plot').length)
    deepOk = r > 0
  } catch {
    deepOk = false
  }

  rows.push({
    browser: name,
    version: browser.version(),
    status: ok === CASES.length && deepOk ? 'PASS' : 'PARTIAL',
    detail: `${ok}/${CASES.length} 页面正常；深层刷新 ${deepOk ? 'OK' : 'FAIL'}${problems.length ? '；问题：' + problems.join(' | ') : ''}`
  })
  await browser.close()
}

for (const r of rows) console.log(`${r.browser.padEnd(9)} ${String(r.status).padEnd(12)} ${r.version ?? ''} ${r.detail}`)
const pass = rows.filter((r) => r.status === 'PASS').length
console.log(`\n通过 ${pass} / 可用 ${rows.filter((r) => r.status !== 'UNAVAILABLE').length} / 共 ${rows.length}`)
