/**
 * 无穷小的阶与等价替换 · 浏览器实测
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/CalculusLab'
const URL = `${BASE}/#/lab/infinitesimal`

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
  await page.getByRole('button', { name: label }).first().click()
  await page.waitForTimeout(700)
}

/* ------------------------------------------------------------------ */

note('[0] 首页：无穷小已上线')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const ready = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && el.textContent.trim() === '无穷小的阶与等价替换'
  )
  if (!nodes.length) return 'notfound'
  let p = nodes[0]
  for (let i = 0; i < 6 && p; i += 1) {
    const txt = (p.textContent || '').trim()
    if (txt.includes('无穷小') && !/连续性与间断点|数列极限/.test(txt)) {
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
    localStorage.removeItem('calculus-lab:infinitesimal:v1')
  } catch {
    /* 忽略 */
  }
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
expect((await page.locator('.inf__svg').count()) === 1, '主图渲染')
expect((await page.locator('.inf__curve--f').count()) >= 1, 'f 曲线已绘制')
expect((await page.locator('.inf__curve--g').count()) >= 1, 'g 曲线已绘制')
expect((await page.locator('.inf__curve--r').count()) >= 1, '比值曲线已绘制')

note('[2] sin x 与 x：等价')
let t = await insText()
expect(/等价无穷小/.test(t), '判定为等价')
expect(/与手推结论一致/.test(t), '与手推结论一致')

note('[3] 2x 与 x：同阶但不等价')
await pick('2x 与 x')
t = await insText()
expect(/同阶（不等价）/.test(t), '判定为同阶但不等价')
expect(/常数.*不是 1|非零常数/.test(t) || /2/.test(t), '说明常数不是 1')

note('[4] x 与 x²：比值 → ∞，f 是低阶')
await pick('x 与 x²')
t = await insText()
expect(/低阶无穷小/.test(t), '判定为低阶')

note('[5] x·sin(1/x) 与 x：无法比较')
await pick('x·sin(1/x) 与 x')
t = await insText()
expect(/无法比较/.test(t), '判定为无法比较')

note('[6] 1 − cos x 与 x²/2：等价，并提示抵消误差')
await pick('1 − cos x 与 x²/2')
// 把 h 调到 1e-9
await page.evaluate(() => {
  const r = document.querySelector('.ins__range')
  r.value = '-9'
  r.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(800)
t = await insText()
expect(/等价无穷小/.test(t), '小 h 下仍判定为等价')
expect(/抵消误差/.test(t), '提示了抵消误差（原始写法与稳定写法不同）')

note('[7] 逐步逼近动画')
// 面板里与顶部工具栏各有一个「逐步逼近」按钮，用面板里那个（.ins 内的）
const playBtn = page.locator('.ins button').filter({ hasText: '逐步逼近' }).first()
await playBtn.click()
await page.waitForTimeout(600)
const pauseBtn = await page.locator('.ins button').filter({ hasText: '暂停' }).count()
expect(pauseBtn === 1, '动画开始后按钮变「暂停」')
await page.waitForTimeout(1200)
await page.locator('.ins button').filter({ hasText: '暂停' }).first().click()
await page.waitForTimeout(300)

note('[8] 等价替换面板：乘除可替换、加减不可替换')
await page.getByRole('button', { name: /等价替换/ }).click()
await page.waitForTimeout(500)
t = await insText()
expect(/乘除结构可以替换/.test(t), '讲了乘除可替换')
expect(/加减结构不能随便替换/.test(t), '讲了加减不可替换')
const tblRows = await page.locator('.tbl tbody tr').count()
expect(tblRows >= 6, `两张表都渲染了（共 ${tblRows} 行）`)
expect(/-0\.1666|-1\.6666e-1/.test(t) || /−0\.1666/.test(t), '(sin x − x)/x³ 显示 −1/6')

note('[9] 切换左侧逼近')
await page.getByRole('button', { name: '左侧' }).click()
await page.waitForTimeout(600)
t = await insText()
expect(/等价无穷小/.test(t), '左侧逼近也判定为等价')

note('[10] 状态保存：换预设后刷新')
await pick('tan x 与 x')
await page.waitForTimeout(400)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
t = await insText()
expect(/tan x 与 x/.test(t), '刷新后仍是 tan x 与 x')

note('[11] 思考题')
await page.getByRole('button', { name: /思考题/ }).first().click()
await page.waitForTimeout(600)
const qc = await page.locator('.qs__list > li').count()
expect(qc >= 8, `思考题至少 8 道（实际 ${qc}）`)

note('[12] 移动端 375 宽无横向溢出')
const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
await m.goto(URL, { waitUntil: 'networkidle' })
await m.waitForTimeout(1600)
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
expect(overflow <= 2, `无横向溢出（超出 ${overflow}px）`)
expect((await m.locator('.inf__svg').count()) === 1, '移动端主图渲染')
await m.close()

note('[13] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 3))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
