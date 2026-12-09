/**
 * v0.7.0 多元微积分 · 浏览器实测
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
  // Plotly 首次要下载 chunk，多等一会儿
  await page.waitForTimeout(4500)
}
const pick = async (label) => { await page.locator('aside.inspector .preset').filter({ hasText: label }).first().click(); await page.waitForTimeout(2000) }

note('[0] 首页 30/30')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const stat = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('*')].filter((el) => el.children.length <= 1)
  const num = (label) => { for (const el of cells) if ((el.textContent || '').trim() === label) { const v = el.parentElement?.textContent?.match(/\d+/); if (v) return Number(v[0]) } return null }
  return { total: num('实验总数'), ready: num('已上线') }
})
expect(stat.total === 30, `实验总数 30（实际 ${stat.total}）`)
expect(stat.ready === 30, `已上线 30（实际 ${stat.ready}）`)
const body = await page.evaluate(() => document.body.innerText)
for (const t of ['二元函数曲面与等高线', '偏导数与切平面', '二重积分的分割求和']) expect(body.includes(t), `首页可见：${t}`)

note('[1] surface-contour：三维曲面 + 等高线共享当前点')
await open('surface-contour')
const plotCount1 = await page.locator('.js-plotly-plot').count()
expect(plotCount1 >= 2, `Plotly 图已渲染（${plotCount1} 张：曲面 + 等高线）`)
expect((await page.locator('.plot__err').count()) === 0, '没有渲染失败提示')
let t = await insText()
expect(/∂f\/∂x/.test(t) && /∂f\/∂y/.test(t), '给出两个偏导数读数')
expect(/梯度/.test(t), '给出梯度读数')
// 拖当前点，两侧读数同步变化
const before = await page.locator('.stage__bar').textContent()
await page.locator('aside.inspector input[type="range"]').first().fill('1.4')
await page.waitForTimeout(1500)
expect((await page.locator('.stage__bar').textContent()) !== before, '拖动当前点后 z 读数变化')
await pick('鞍面')
t = await insText()
expect(/鞍点/.test(t), '鞍面预设说明鞍点')
await page.screenshot({ path: `${SHOT_DIR}/v0.7.0-surface-contour.png` })

note('[2] partial-derivative：切平面 + 两条切线')
await open('partial-derivative')
expect((await page.locator('.js-plotly-plot').count()) >= 1, 'Plotly 三维图已渲染')
t = await insText()
expect(/f_x\(x₀, y₀\)/.test(t) && /f_y\(x₀, y₀\)/.test(t), '给出两个偏导数')
expect(/中心差商/.test(t), '给出数值核对（两条路径）')
expect(/偏导数 ≠ 可微|不能推出函数可微/.test(t), '说明偏导数存在 ≠ 可微')
// 切点拖到原点：抛物面 fx=fy=0
const ranges = page.locator('aside.inspector input[type="range"]')
await ranges.nth(0).fill('0')
await ranges.nth(1).fill('0')
await page.waitForTimeout(1500)
t = await insText()
expect(/z = 0|f\(x₀, y₀\)0/.test(t), '原点处切平面退化为 z = 0')
await page.screenshot({ path: `${SHOT_DIR}/v0.7.0-partial-derivative.png` })

note('[3] double-integral：分割求和、有向 vs 体积')
await open('double-integral')
expect((await page.locator('.js-plotly-plot').count()) >= 1, 'Plotly 三维图已渲染')
t = await insText()
expect(/分割求和（近似）/.test(t), '给出分割求和近似值')
expect(/有向积分（参考）/.test(t), '给出有向积分参考值')
expect(/几何体积/.test(t), '给出几何体积')
expect(/0\.66/.test(t), '抛物面近似值接近 2/3')
await pick('1 − x − y')
t = await insText()
expect(/正负抵消|负值/.test(t), '说明正负抵消')
// 数值可能是 6.3e-19 这类科学计数，所以按「接近 0」判断而不是匹配普通小数
const m = t.match(/有向积分（参考）(-?[\d.eE+-]+)/)
expect(m && Math.abs(Number(m[1])) < 1e-5, `有向积分 ≈ 0（实际 ${m?.[1]}）`)
expect(/几何体积 ∫\|f\|0\.333/.test(t), '几何体积 ≈ 1/3，与有向积分明显不同')
// 网格上限
const nx = page.locator('aside.inspector input[type="range"]').first()
await nx.fill('40')
await page.locator('aside.inspector input[type="range"]').nth(1).fill('40')
await page.waitForTimeout(2500)
t = await insText()
expect(/1600 块|上限 1200/.test(t), '网格数量有上限提示')
await page.screenshot({ path: `${SHOT_DIR}/v0.7.0-double-integral.png` })

note('[4] 修复回归：方向场初值 / Logistic 奇点')
await open('direction-field')
await pick('Logistic')
t = await insText()
const ys = page.locator('aside.inspector input[type="range"]').nth(1)
await ys.fill('5')
await page.waitForTimeout(1000)
t = await page.locator('.stage__hint').textContent()
expect(/解区间：\(-1\.6|解区间：\(−1\.6/.test(t), `y₀=5 时解区间左侧有界（${t.trim()}）`)
await ys.fill('2')
await page.waitForTimeout(900)
expect(/全体实数/.test(await page.locator('.stage__hint').textContent()), 'y₀=2 时解在全实轴')

note('[5] 修复回归：傅里叶 / 欧拉 / 几何级数')
await open('fourier')
t = await insText()
expect(/左极限-1|左极限-1/.test(t.replace(/\s+/g, '')) || /左极限\s*-1/.test(t), '方波左极限 −1')
expect(/右极限1/.test(t.replace(/\s+/g, '')), '方波右极限 +1')
await pick('锯齿波')
t = await insText()
expect(/锯齿波/.test(t) && /不.*套用|不复用/.test(t), '锯齿波峰值单独计算')

await open('euler-method')
t = await insText()
expect(/不适用/.test(t), 'y′=y 的稳定性判据标为不适用')
await pick('−10y')
t = await insText()
expect(/临界|渐近稳定/.test(t) || /λh/.test(t), '衰减方程给出 λh 读数')

await open('power-series')
t = await insText()
expect(/振荡型发散/.test(t), 'x = −1 标为振荡型发散')
expect(!/既不发散也不收敛/.test(t), '不再出现「既不发散也不收敛」')

note('[6] 状态保存')
await open('partial-derivative')
await pick('鞍面')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(4500)
expect(/鞍面/.test(await insText()), '刷新后仍是鞍面')

note('[7] 移动端 375')
for (const slug of ['surface-contour', 'partial-derivative', 'double-integral']) {
  const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
  await m.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'networkidle' })
  await m.waitForTimeout(4000)
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(ov <= 2, `${slug} 无横向溢出（${ov}px）`)
  await m.close()
}

note('[8] 控制台')
const realErrors = errors.filter((e) => !/Failed to load resource/.test(e))
expect(realErrors.length === 0, `0 个真实 console error（实际 ${realErrors.length}）`)
if (realErrors.length) console.log(realErrors.slice(0, 5))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
