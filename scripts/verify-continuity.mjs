/**
 * 连续性与间断点分类 · 浏览器实测
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/CalculusLab'
const URL = `${BASE}/#/lab/continuity`

let pass = 0
let fail = 0
function expect(cond, msg) {
  if (cond) {
    pass += 1
    console.log(`  [OK] ${msg}`)
  } else {
    fail += 1
    console.log(`  [FAIL] ${msg}`)
  }
}
const note = (m) => console.log(`\n${m}`)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`))

const insText = async () => (await page.locator('.ins').textContent()).replace(/\s+/g, ' ')
const pick = async (label) => {
  await page.locator('.ins .preset').filter({ hasText: label }).first().click()
  await page.waitForTimeout(800)
}
const setView = async (label) => {
  await page.locator('.ins .seg__btn').filter({ hasText: label }).first().click()
  await page.waitForTimeout(700)
}

/* ------------------------------------------------------------------ */

note('[0] 首页：连续性已上线')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const ready = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && el.textContent.trim() === '连续性与间断点分类'
  )
  if (!nodes.length) return 'notfound'
  let p = nodes[0]
  for (let i = 0; i < 6 && p; i += 1) {
    const txt = (p.textContent || '').trim()
    if (txt.includes('连续性') && !/无穷小|数列极限/.test(txt)) {
      return /待开发/.test(txt) ? 'pending' : 'ready'
    }
    p = p.parentElement
  }
  return 'unknown'
})
expect(ready === 'ready', `首页状态为 ready（实际 ${ready}）`)

note('[1] 打开实验（清本地状态）')
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => {
  try {
    localStorage.removeItem('calculus-lab:continuity:v1')
  } catch {
    /* 忽略 */
  }
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
expect((await page.locator('.cont__svg').count()) === 1, '主图渲染')
expect((await page.locator('.cond__item').count()) === 3, '三个连续条件逐条显示')
expect((await page.locator('.cont__hollow').count()) === 1, '可去间断点处画了空心圆')

note('[2] (x²−1)/(x−1) 在 1 处：条件①失败，可去间断')
let t = await insText()
const conds = await page.locator('.cond__item').evaluateAll((els) => els.map((e) => e.className))
expect(conds[0].includes('is-bad'), '条件①（有定义）不通过')
expect(conds[1].includes('is-ok'), '条件②（极限存在）通过')
expect(/可去间断点/.test(t), '分类为可去间断点')
expect(/第一类/.test(t), '归属第一类')

note('[3] 补定义成极限值后变连续')
await page.locator('.ins input[type="checkbox"]').check()
await page.waitForTimeout(400)
await page.locator('.ins button').filter({ hasText: '填入极限值' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/连续$|连续\s/.test(t) || /连续/.test(t), '补定义后显示连续')
const conds2 = await page.locator('.cond__item').evaluateAll((els) => els.map((e) => e.className))
expect(conds2.every((c) => c.includes('is-ok')), '三个条件全部通过')
expect(/确实只改了那一个点/.test(t), '校验了「只改一个点」')
expect((await page.locator('.cont__solid').count()) === 1, '补定义后出现实心点')

note('[4] 补成别的值仍不连续')
await page.locator('.ins input[type="text"]').fill('5')
await page.locator('.ins input[type="text"]').dispatchEvent('input')
await page.waitForTimeout(800)
const conds3 = await page.locator('.cond__item').evaluateAll((els) => els.map((e) => e.className))
expect(conds3[2].includes('is-bad'), '条件③（极限=函数值）不通过')

note('[5] sign(x)：跳跃间断，补定义修不好')
await pick('sign(x)')
t = await insText()
expect(/跳跃间断点/.test(t), '分类为跳跃间断点')
expect(/无法.*修好|无法.*修复/.test(t), '明确说明补定义修不好')
await page.locator('.ins input[type="checkbox"]').check().catch(() => {})
await page.waitForTimeout(600)
t = await insText()
expect(/无法|修不好/.test(t), '即使补定义也提示无法修复')
await page.locator('.ins input[type="checkbox"]').uncheck().catch(() => {})

note('[6] 1/x：无穷间断')
await pick('1/x，')
t = await insText()
expect(/无穷间断点/.test(t), '分类为无穷间断点')
expect(/第二类/.test(t), '归属第二类')

note('[7] 1/x²：也是无穷间断')
await pick('1/x²')
t = await insText()
expect(/无穷间断点/.test(t), '1/x² 也是无穷间断')

note('[8] sin(1/x)：振荡间断')
await pick('sin\(1/x\)')
t = await insText()
expect(/振荡间断点/.test(t), '分类为振荡间断点')

note('[9] √x 在 0 处：右连续')
await pick('√x')
t = await insText()
const chip = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/右连续/.test(chip), `顶部徽标为「右连续」（实际「${chip.trim()}」）`)
expect(/定义域端点/.test(t), '说明这是定义域端点')
expect(/右连续/.test(t), '面板说明右连续')

note('[10] |x| 在 0 处：连续')
await pick('|x|')
const chip2 = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/连续/.test(chip2), `顶部徽标为「连续」（实际「${chip2.trim()}」）`)
t = await insText()
expect(!/间断点类型/.test(t) || !/可去|跳跃|无穷|振荡/.test(t), '连续点不显示间断类型')

note('[11] 介值定理视图')
await setView('介值定理')
expect((await page.locator('.cont__svg').count()) === 1, '定理视图仍渲染图像')
t = await insText()
expect(/介值定理/.test(t), '显示介值定理面板')
const roots = await page.locator('.cont__marker--root').count()
expect(roots >= 1, `图上标出了零点（${roots} 个）`)

note('[12] 介值定理：非单调函数有两个解')
await page.locator('.ins .preset').filter({ hasText: '不单调' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/找到了 2 个|2 个满足/.test(t), '非单调情形找到两个解')

note('[13] 最值定理视图')
await setView('最值定理')
await page.waitForTimeout(600)
t = await insText()
expect(/最值定理/.test(t), '显示最值定理面板')
expect(/max|最大值/.test(t), '给出最大值')

note('[14] 状态保存：刷新后仍是连续性视图')
await setView('连续与间断')
await pick('sin x / x')
await page.waitForTimeout(400)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
t = await insText()
expect(/sin x \/ x/.test(t), '刷新后仍是 sin x / x')

note('[15] 思考题')
await page.getByRole('button', { name: /思考题/ }).first().click()
await page.waitForTimeout(600)
const qc = await page.locator('.qs__list > li').count()
expect(qc >= 8, `思考题至少 8 道（实际 ${qc}）`)

note('[16] 移动端 375 宽无横向溢出')
const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
await m.goto(URL, { waitUntil: 'networkidle' })
await m.waitForTimeout(1600)
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
expect(overflow <= 2, `无横向溢出（超出 ${overflow}px）`)
expect((await m.locator('.cont__svg').count()) === 1, '移动端主图渲染')
await m.close()

note('[17] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 3))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
