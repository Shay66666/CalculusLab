/**
 * v0.6.0 无穷级数与微分方程 · 浏览器实测
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const SHOT_DIR = process.env.SHOT_DIR ?? 'docs/screenshots'

let pass = 0
let fail = 0
function expect(cond, msg) {
  if (cond) { pass += 1; console.log(`  [OK] ${msg}`) } else { fail += 1; console.log(`  [FAIL] ${msg}`) }
}
const note = (m) => console.log(`\n${m}`)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`))
const insText = async () => (await page.locator('aside.inspector').textContent()).replace(/\s+/g, ' ')

async function open(slug) {
  await page.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((s) => { try { for (const k of Object.keys(localStorage)) if (k.includes(s)) localStorage.removeItem(k) } catch {} }, slug)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1300)
}
const pick = async (label) => { await page.locator('aside.inspector .preset').filter({ hasText: label }).first().click(); await page.waitForTimeout(800) }

note('[0] 首页 27/30')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const stat = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('*')].filter((el) => el.children.length <= 1)
  const num = (label) => { for (const el of cells) if ((el.textContent || '').trim() === label) { const v = el.parentElement?.textContent?.match(/\d+/); if (v) return Number(v[0]) } return null }
  return { total: num('实验总数'), ready: num('已上线') }
})
expect(stat.total === 30 && stat.ready === 27, `27/30（实际 ${stat.ready}/${stat.total}）`)
const body = await page.evaluate(() => document.body.innerText)
for (const t of ['幂级数与收敛半径', '傅里叶级数逼近方波', '一阶微分方程的向量场', '欧拉法与数值解精度']) expect(body.includes(t), `首页可见：${t}`)

note('[1] power-series：部分和、端点结论')
await open('power-series')
let t = await insText()
expect(/收敛半径 R/.test(t), '给出收敛半径')
expect(/x = −1：发散/.test(t) && /x = 1：发散/.test(t), '几何级数两端点都发散')
await pick('ln(1+x)')
t = await insText()
expect(/x = −1：发散/.test(t), 'ln 在 −1 发散')
expect(/x = 1：收敛/.test(t), 'ln 在 1 收敛')
expect(/不能宣布级数收敛|不能用有限项/.test(t), '说明不能用有限项证明收敛')
await page.screenshot({ path: `${SHOT_DIR}/v0.6.0-power-series.png` })

note('[2] fourier：吉布斯、间断点平均值')
await open('fourier')
t = await insText()
expect(/1\.17|1\.18/.test(t), '给出峰值读数')
expect(/收敛到|平均值/.test(t), '说明间断点收敛到平均值')
t = await insText()
expect(/相对平台/.test(t) && /相对跳变/.test(t), '两种超调基准都列出')
await pick('锯齿波')
await page.waitForTimeout(300)
t = await insText()
expect(/锯齿/.test(t), '锯齿波预设可切换')
await page.locator('aside.inspector .preset').filter({ hasText: '方波（奇函数' }).first().click()
await page.waitForTimeout(600)
await page.screenshot({ path: `${SHOT_DIR}/v0.6.0-fourier.png` })

note('[3] direction-field：斜率场、初值、平衡解')
await open('direction-field')
expect((await page.locator('.ode__seg').count()) > 100, '斜率场线段已渲染')
expect((await page.locator('.ode__curve').count()) >= 1, '解曲线存在')
expect((await page.locator('.ode__eq').count()) >= 1, '平衡解水平线存在')
await pick('Logistic')
t = await insText()
expect(/y = 0/.test(t) && /y = 4/.test(t), 'Logistic 两个平衡解都列出')
expect(/渐近稳定/.test(t) && /不稳定/.test(t), '稳定性标注齐全')
await page.screenshot({ path: `${SHOT_DIR}/v0.6.0-direction-field.png` })

note('[4] euler-method：步长、误差、不稳定')
await open('euler-method')
t = await insText()
expect(/最大误差/.test(t), '给出最大误差')
expect(/步长减半/.test(t), '给出步长减半的收敛比')
await pick('−10y')
t = await insText()
expect(/不稳定|振荡发散/.test(t), 'h=0.25 时判为数值不稳定')
expect(/1 − λh/.test(t), '给出放大因子 1−λh')
await page.locator('aside.inspector button').filter({ hasText: 'h / 2' }).first().click()
await page.locator('aside.inspector button').filter({ hasText: 'h / 2' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/稳定/.test(t), '缩小步长后恢复稳定')
await page.screenshot({ path: `${SHOT_DIR}/v0.6.0-euler.png` })

note('[5] 修复回归：换元方向、washer、原函数族')
await open('substitution')
t = await insText()
expect(/x=\\varphi\(t\)|x = φ\(t\)|φ\(t\)/.test(t), '换元写成 x = φ(t)')
await pick('ln(x)/x')
t = await insText()
expect(/e\^\{t\}|eᵗ|e\^t/.test(t), 'ln 预设的 φ 是 exp(t)')

await open('solid-of-revolution')
await pick('圆环')
t = await insText()
expect(/0\.94247/.test(t), '圆环体积仍正确')

await open('antiderivative')
await pick('sin x')
const cBefore = await page.locator('.stage__bar').textContent()
await page.locator('aside.inspector input[type="range"]').first().fill('2')
await page.waitForTimeout(700)
const cAfter = await page.locator('.stage__bar').textContent()
expect(cBefore !== cAfter, '普通预设拖 C 时读数与图像都联动')

note('[6] 状态保存')
await open('fourier')
await pick('锯齿波')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1300)
t = await insText()
expect(/锯齿/.test(t), '刷新后仍是锯齿波')

note('[7] 移动端 375')
for (const slug of ['power-series', 'fourier', 'direction-field', 'euler-method']) {
  const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
  await m.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'networkidle' })
  await m.waitForTimeout(1200)
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(ov <= 2, `${slug} 无横向溢出（${ov}px）`)
  await m.close()
}

note('[8] 控制台')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 5))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
