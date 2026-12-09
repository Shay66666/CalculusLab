/**
 * v0.4.3 累积量与总量 · 浏览器实测脚本（开发期工具，不参与构建）
 *
 * 用法：
 *   npm run build && npm run preview
 *   node scripts/verify-accumulated-quantity.mjs
 *
 * 只测本次新增的模块（增量测试策略）。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:4173/CalculusLab/'
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const errors = []
const failures = []
const note = (s) => process.stdout.write(s + '\n')

function expect(cond, label) {
  if (cond) note(`  ✓ ${label}`)
  else {
    note(`  ✗ ${label}`)
    failures.push(label)
  }
}

const url = (slug) => `${BASE}#/lab/${slug}`

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`))

const insText = async () => await page.locator('.ins').textContent()

/** 读四个量的读数行 */
const readQuants = async () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.quants__row')].map((r) => ({
      label: r.querySelector('.quants__label')?.textContent?.trim() ?? '',
      value: r.querySelector('.quants__value')?.textContent?.trim() ?? '',
      unit: r.querySelector('.quants__unit')?.textContent?.trim() ?? ''
    }))
  )

/** 精确设置游标（step="any"，可以直接设端点） */
const seek = async (v) => {
  const actual = await page.evaluate((tv) => {
    const r = document.querySelector('.transport__range')
    r.value = String(tv)
    r.dispatchEvent(new Event('input', { bubbles: true }))
    return Number(r.value)
  }, v)
  await page.waitForTimeout(600)
  return actual
}

const seekEnd = async () => await seek(await page.evaluate(() => Number(document.querySelector('.transport__range').max)))

/**
 * 读「四个量」里的某一类。
 * 名字跟着情景走：水箱的累计总量叫「累计搬运总量」，电流叫「累计双向电荷转移量」，
 * 所以这里按语义关键词匹配，而不是写死一个标签。
 */
const pickBy = (rows, kind) => {
  const patterns = {
    gross: /累计总量|累计搬运|累计双向|累计电能总量|累计做功总量/,
    net: /净变化量|净电荷|净电能|净功/,
    pos: /累计进水量|正向电荷|正向电能|正功/,
    neg: /累计排水量|反向电荷|回馈电能|负功/,
    current: /当前量|储水体积|当前物理量/
  }
  return rows.find((r) => patterns[kind]?.test(r.label)) ?? null
}

const pickCase = async (name) => {
  await page.getByRole('button', { name }).first().click()
  await page.waitForTimeout(1100)
}

/* ----------------------------------------------------------------- 1 */
note('[1] 课程地图里累积量实验标记为可实验')
await page.goto(`${BASE}#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const home = await page.locator('body').textContent()
expect(/累积量与总量/.test(home), '首页出现「累积量与总量」')

/* ----------------------------------------------------------------- 2 */
note('\n[2] 打开实验：示意 + 双图都在，且布局不挤压')
await page.goto(url('accumulated-quantity'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
expect((await page.locator('.scene__svg').count()) === 1, '情景示意已渲染')
expect((await page.locator('.dual__svg').count()) === 2, '双图都已渲染')
expect((await page.locator('.dual__rate').count()) === 1, '变化率曲线已画出')
expect((await page.locator('.dual__net').count()) === 1, '净变化量曲线已画出')
expect((await page.locator('.dual__gross').count()) === 1, '累计总量曲线已画出')

const layout = await page.evaluate(() => {
  const g = (s) => {
    const e = document.querySelector(s)
    return e ? Math.round(e.getBoundingClientRect().width) : null
  }
  return { stage: g('.stage'), ins: g('.ins'), charts: g('.pane--charts') }
})
expect(layout.ins <= 380, `右侧面板宽度受控（${layout.ins}px，应 ≤ 380）`)
expect(layout.charts > layout.ins * 1.8, `中央绘图区明显宽于面板（${layout.charts} vs ${layout.ins}）`)

/* ----------------------------------------------------------------- 3 */
note('\n[3] 水箱恒定流量：V = V₀ + q₀t')
const t0 = await seekEnd()
let q = await readQuants()
const near = (a, b, tol) => Math.abs(a - b) <= tol
const num = (s) => Number(String(s).replace(/[^\d.eE+-]/g, ''))
expect(near(num(q.find((r) => r.label.includes('当前量') || r.label.includes('储水体积'))?.value ?? 'NaN'), 30, 0.01),
  `恒定流量终点储水 = 30 cm³（实际 ${q.find((r) => r.label.includes('储水'))?.value}）`)
expect(pickBy(q, 'gross')?.unit === 'cm³', `单位是 cm³（实际 ${pickBy(q, 'gross')?.unit}）`)

/* ----------------------------------------------------------------- 4 */
note('\n[4] 水箱周期流量：净变化量回到 0，累计总量保持 16')
await page.getByRole('button', { name: /周期流量/ }).first().click()
await page.waitForTimeout(1300)
await seekEnd()
q = await readQuants()
const pick = (k) => q.find((r) => r.label.includes(k))
const gross16 = pickBy(q, 'gross')
expect(near(num(pick('净变化量')?.value ?? 'NaN'), 0, 0.001), `净变化量 = 0（实际 ${pick('净变化量')?.value}）`)
expect(near(num(pickBy(q, 'gross')?.value ?? 'NaN'), 16, 0.01), `累计总量 = 16（实际 ${pickBy(q, 'gross')?.value}）`)
expect(near(num(pickBy(q, 'pos')?.value ?? 'NaN'), 8, 0.01), `累计进水量 = 8（实际 ${pickBy(q, 'pos')?.value}）`)
expect(near(num(pickBy(q, 'neg')?.value ?? 'NaN'), 8, 0.01), `累计排水量 = 8（实际 ${pickBy(q, 'neg')?.value}）`)
expect((await page.locator('.dual__area').count()) >= 2, '正负填色区域都出现')
await page.screenshot({ path: `${OUT}/v0.4.3-aq-tank.png` })

/* ----------------------------------------------------------------- 5 */
note('\n[5] 累计总量单调不减：沿时间推进不下降')
const grossAt = async (frac) => {
  const max = await page.evaluate(() => Number(document.querySelector('.transport__range').max))
  await seek(max * frac)
  const rows = await readQuants()
  return num(pickBy(rows, 'gross')?.value ?? 'NaN')
}
const g1 = await grossAt(0.2)
const g2 = await grossAt(0.45)
const g3 = await grossAt(0.7)
const g4 = await grossAt(1)
expect(g1 <= g2 + 1e-6 && g2 <= g3 + 1e-6 && g3 <= g4 + 1e-6, `累计总量单调不减（${g1} → ${g2} → ${g3} → ${g4}）`)

/* ----------------------------------------------------------------- 6 */
note('\n[6] 分段流量：净 4、累计总量 20，分段点有竖直虚线')
await page.getByRole('button', { name: /分段流量/ }).first().click()
await page.waitForTimeout(1300)
await seekEnd()
q = await readQuants()
expect(near(num(pickBy(q, 'net')?.value ?? 'NaN'), 4, 0.01), `净变化量 = 4（实际 ${pickBy(q, 'net')?.value}）`)
expect(near(num(pickBy(q, 'gross')?.value ?? 'NaN'), 20, 0.01), `累计总量 = 20（实际 ${pickBy(q, 'gross')?.value}）`)

/* ----------------------------------------------------------------- 7 */
note('\n[7] 电流交流：净电荷 0、累计双向电荷 16 C')
await pickCase(/电流与电荷/)
await page.getByRole('button', { name: /正弦交流/ }).first().click()
await page.waitForTimeout(1300)
await seekEnd()
q = await readQuants()
expect(near(num(pickBy(q, 'net')?.value ?? 'NaN'), 0, 0.001), `净电荷 = 0（实际 ${pickBy(q, 'net')?.value}）`)
expect(near(num(pickBy(q, 'gross')?.value ?? 'NaN'), 16, 0.01), `累计双向电荷 = 16 C（实际 ${pickBy(q, 'gross')?.value}）`)
expect(pickBy(q, 'gross')?.unit === 'C', `单位是 C（实际 ${pickBy(q, 'gross')?.unit}）`)
await page.screenshot({ path: `${OUT}/v0.4.3-aq-current.png` })

/* ----------------------------------------------------------------- 8 */
note('\n[8] 功率：1000 W × 2 h = 7.2×10⁶ J = 2 kWh')
await pickCase(/功率与电能/)
await seekEnd()
q = await readQuants()
const parseSci = (s2) => {
  const t = String(s2 ?? '').trim()
  const m = t.match(/^([\d.]+)\s*×\s*10\^\s*(-?\d+)$/)
  if (m) return Number(m[1]) * Math.pow(10, Number(m[2]))
  return Number(t.replace(/[^\d.eE+-]/g, ''))
}
const energyVal = parseSci(pickBy(q, 'gross')?.value)
expect(near(energyVal, 7.2e6, 100), `电能 = 7.2×10⁶ J（实际 ${pickBy(q, 'gross')?.value}）`)
expect(pickBy(q, 'gross')?.unit === 'J', `单位是 J（实际 ${pickBy(q, 'gross')?.unit}）`)
await page.screenshot({ path: `${OUT}/v0.4.3-aq-power.png` })

/* ----------------------------------------------------------------- 9 */
note('\n[9] 变力做功：弹簧 ½kx² = 0.9 J，横轴是 x')
await pickCase(/变力做功/)
await page.getByRole('button', { name: /理想弹簧/ }).first().click()
await page.waitForTimeout(1300)
await seekEnd()
q = await readQuants()
expect(near(num(pickBy(q, 'net')?.value ?? 'NaN'), 0.9, 0.001), `净功 = 0.9 J（实际 ${pickBy(q, 'net')?.value}）`)
const axisText = await page.locator('.stage__hint .mono').first().textContent()
expect(/x\s*=/.test(axisText), `横轴单位是位移 x（实际「${axisText.trim()}」）`)
await page.screenshot({ path: `${OUT}/v0.4.3-aq-work.png` })

/* ----------------------------------------------------------------- 10 */
note('\n[10] 运动学案例：跳转卡片 + 占位说明 + 跳转按钮')
await pickCase(/运动学累积量/)
expect((await page.locator('.goto__title').count()) === 1, '有「不重复实现」的说明卡片')
expect((await page.locator('.placeholder').count()) === 1, '图形区显示占位说明')
const goBtn = page.getByRole('button', { name: /打开一维运动学实验/ }).first()
expect((await goBtn.count()) >= 1, '有跳转按钮')
await page.screenshot({ path: `${OUT}/v0.4.3-aq-kinematics.png` })

/* ----------------------------------------------------------------- 11 */
note('\n[11] 跳转按钮真的能进运动学实验')
await goBtn.first().click()
await page.waitForTimeout(1800)
const nowUrl = page.url()
expect(/kinematics/.test(nowUrl), `跳转到运动学（${nowUrl.split('#')[1]}）`)
expect((await page.locator('.triple__svg').count()) === 1, '运动学三图已渲染')
await page.goto(url('accumulated-quantity'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)

/* ----------------------------------------------------------------- 12 */
note('\n[12] 播放 / 暂停 / 单步')
const readCursor = async () => await page.locator('.transport__value').textContent()
await seek(0)
const c0 = await readCursor()
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(900)
const c1 = await readCursor()
expect(c1 !== c0, `播放后游标推进（${c0} → ${c1}）`)
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(400)
const c2 = await readCursor()
await page.waitForTimeout(600)
const c3 = await readCursor()
expect(c2 === c3, '暂停后游标不再变化')

/* ----------------------------------------------------------------- 13 */
note('\n[13] 倍速不改变同一位置的读数')
await seek(3)
const rows1 = await readQuants()
const speedBtns = page.locator('.transport__speed')
if ((await speedBtns.count()) >= 2) {
  await speedBtns.nth(1).click()
  await page.waitForTimeout(400)
}
await seek(3)
const rows2 = await readQuants()
expect(
  JSON.stringify(rows1.map((r) => r.value)) === JSON.stringify(rows2.map((r) => r.value)),
  '换倍速后同一游标位置的读数完全一致'
)

/* ----------------------------------------------------------------- 14 */
note('\n[14] 记录与参数快照')
await page.getByRole('button', { name: /记录当前点/ }).first().click()
await page.waitForTimeout(400)
const t1 = await insText()
expect(/1 行/.test(t1), '记录后计数为 1')

/* ----------------------------------------------------------------- 15 */
note('\n[15] 刷新后状态恢复')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1700)
const t2 = await insText()
expect(/累积量|水箱|电流|功率|变力/.test(t2), '刷新后仍在同一实验')
const cAfter = await readCursor()
expect(/\d/.test(cAfter), `刷新后游标读数仍在（${cAfter}）`)

/* ----------------------------------------------------------------- 16 */
note('\n[16] 移动端不溢出')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(900)
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 2, `无横向溢出（${overflow}px）`)
await page.screenshot({ path: `${OUT}/v0.4.3-aq-mobile.png` })
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(400)

/* ----------------------------------------------------------------- 17 */
note('\n[17] 控制台无报错')
expect(errors.length === 0, `无控制台错误（${errors.length} 条）`)
if (errors.length) errors.slice(0, 8).forEach((e) => note(`    ${e}`))

await browser.close()

note(`\n结果：${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}`)
if (failures.length) {
  failures.forEach((f) => note(`  - ${f}`))
  process.exitCode = 1
}
