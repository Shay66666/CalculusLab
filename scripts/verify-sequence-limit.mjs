/**
 * 数列极限实验 · 浏览器实测
 *
 * 覆盖：真实交互（切预设、调 ε、设 N、缩放视窗）、读数正确性、
 *       发散数列的状态、状态保存、移动端无横向溢出、控制台 0 error。
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/CalculusLab'
const URL = `${BASE}/#/lab/sequence-limit`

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
const near = (a, e, tol) => Number.isFinite(a) && Math.abs(a - e) <= tol
const num = (s) => {
  const t = String(s ?? '').replace(/[^\d.eE+-]/g, '')
  return Number(t)
}
const note = (m) => console.log(`\n${m}`)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`))

/* ------------------------------------------------------------------ */

note('[0] 首页：数列极限已上线')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const homeReady = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && el.textContent.trim() === '数列极限的 ε-N 演示'
  )
  if (!nodes.length) return 'notfound'
  let p = nodes[0]
  for (let i = 0; i < 6 && p; i += 1) {
    const txt = (p.textContent || '').trim()
    if (txt.includes('数列极限') && !/左右极限|动态函数绘制/.test(txt)) {
      return /待开发/.test(txt) ? 'pending' : 'ready'
    }
    p = p.parentElement
  }
  return 'unknown'
})
expect(homeReady === 'ready', `首页条目状态为 ready（实际 ${homeReady}）`)

note('[1] 打开实验（先清掉上次残留的本地状态）')
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => {
  try {
    localStorage.removeItem('calculus-lab:sequence-limit:v1')
  } catch {
    /* 忽略 */
  }
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
expect((await page.locator('.seqplot__svg').count()) === 1, '主图已渲染')
const dotCount = await page.locator('.seqplot__dot').count()
expect(dotCount > 20, `数列点已绘制（${dotCount} 个）`)
expect((await page.locator('.seqplot__band').count()) === 1, 'ε 误差带已绘制')
// 尾部区域与 N 竖线只在 N 落在当前视窗内时才画 —— 这是设计好的行为。
const tailInView = await page.evaluate(() => {
  const bar = document.querySelector('.transport')?.textContent ?? ''
  return /n ≤ (\d+)/.exec(bar)?.[1] ?? null
})
expect(Number(tailInView) >= 11, `视窗上限覆盖 N = 10（读到 n ≤ ${tailInView}）`)
expect((await page.locator('.seqplot__tail').count()) >= 1, '尾部区域已绘制')
expect((await page.locator('.seqplot__n-line').count()) >= 1, 'N 竖线已绘制')

const insText = async () => await page.locator('.ins').textContent()

note('[2] 1/n、ε=0.1 时严格 N = 10')
const t2 = (await insText()).replace(/\s+/g, ' ')
expect(/严格 N（解析）\s*10/.test(t2) || /严格 N（解析）.*?10/.test(t2), '严格 N 显示为 10')
expect(/数值候选 N（扫描）\s*10/.test(t2) || /数值候选 N（扫描）.*?10/.test(t2), '数值候选 N 也是 10')
expect(/解析与数值扫描一致/.test(t2), '界面说明解析与数值一致')

note('[3] 判定栏：N = 10 无例外')
const verdictOk = await page.locator('.verdict.is-ok').count()
expect(verdictOk === 1, '判定栏显示「没有反例」')
const vtext = await page.locator('.verdict').textContent()
expect(/n > 10/.test(vtext), `判定栏点名 n > 10（实际「${vtext.trim().slice(0, 40)}」）`)

note('[4] 手动把 N 改成 9，必须出现反例')
await page.locator('.ins__num').nth(1).fill('9')
await page.locator('.ins__num').nth(1).dispatchEvent('input')
await page.locator('.ins__num').nth(1).press('Enter')
await page.waitForTimeout(600)
const verdictBad = await page.locator('.verdict.is-bad').count()
expect(verdictBad === 1, 'N = 9 时判定栏变成「有反例」')
const viol = await page.locator('.viol li').first().textContent().catch(() => '')
expect(/n = 10/.test(viol), `第一个反例是 n = 10（实际「${viol.trim()}」）`)

note('[5] 点「回到严格的 N」恢复')
await page.getByRole('button', { name: /回到严格的 N/ }).click()
await page.waitForTimeout(500)
expect((await page.locator('.verdict.is-ok').count()) === 1, '恢复后重新显示「没有反例」')

note('[6] 切到 1/√n，N 应为 100')
await page.getByRole('button', { name: 'aₙ = 1/√n' }).first().click()
await page.waitForTimeout(700)
const t6 = (await insText()).replace(/\s+/g, ' ')
expect(/严格 N（解析）.*?100/.test(t6), '1/√n 在 ε=0.1 时 N = 100')

note('[7] 切到几何数列，N 应为 10（ε=0.1）')
await page.getByRole('button', { name: /aₙ = qⁿ/ }).first().click()
await page.waitForTimeout(700)
const t7 = (await insText()).replace(/\s+/g, ' ')
expect(/严格 N（解析）.*?10/.test(t7), `几何数列在 ε=0.1 时 N = 10（读到：${t7.match(/严格 N[^数]*(\d+)/)?.[1]}）`)

note('[8] 切到 (−1)ⁿ：必须显示不收敛且没有 N')
// 精确匹配：(−1)ⁿ 与 (−1)ⁿ/n 两个按钮前缀相同，必须用 exact
await page.getByRole('button', { name: 'aₙ = (−1)ⁿ', exact: true }).first().click()
await page.waitForTimeout(700)
const t8 = (await insText()).replace(/\s+/g, ' ')
expect(/不收敛/.test(t8), '显示「不收敛」')
expect(/严格 N（解析）.*?—/.test(t8), '严格 N 显示为 —（不是假值）')
expect((await page.locator('.verdict').count()) === 0, '没有 N 就不显示判定栏')
const chip8 = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/不收敛/.test(chip8), `顶部状态徽标为「不收敛」（实际「${chip8.trim()}」）`)

note('[9] 切到 aₙ = n：趋于 +∞')
await page.getByRole('button', { name: 'aₙ = n', exact: true }).first().click()
await page.waitForTimeout(700)
const chip9 = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/∞/.test(chip9), `顶部状态为无穷（实际「${chip9.trim()}」）`)
const t9 = (await insText()).replace(/\s+/g, ' ')
expect(!/L = [\d]/.test(t9), '不得显示一个假的有限极限')

note('[10] 调 ε 到 0.001，1/n 的 N 变为 1000')
await page.getByRole('button', { name: 'aₙ = 1/n', exact: true }).first().click()
await page.waitForTimeout(600)
await page.locator('.pill').filter({ hasText: '0.001' }).first().click()
await page.waitForTimeout(700)
const t10 = (await insText()).replace(/\s+/g, ' ')
expect(/严格 N（解析）.*?1000/.test(t10), '1/n 在 ε=0.001 时 N = 1000')

note('[11] 视窗缩放：点数受控，不卡死')
await page.evaluate(() => {
  const r = document.querySelector('.transport__range')
  r.value = '600'
  r.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(900)
const dotsAfter = await page.locator('.seqplot__dot').count()
expect(dotsAfter < 400, `视窗放大后点数仍受控（${dotsAfter} 个）`)
const t11 = await page.locator('.transport').textContent()
expect(/n ≤ 600/.test(t11), '播放条显示当前视窗上限')

note('[12] 收敛速度对比面板')
await page.getByRole('button', { name: /收敛速度对比/ }).click()
await page.waitForTimeout(500)
const rateRows = await page.locator('.tbl tbody tr').count()
expect(rateRows >= 4, `对比表至少 4 行（实际 ${rateRows}）`)

note('[13] 逐项出现动画')
await page.locator('.stage__bar .btn--icon').first().click()
await page.waitForTimeout(400)
const dotsMid = await page.locator('.seqplot__dot').count()
expect(dotsMid < dotsAfter, `动画过程中点数少于全部（${dotsMid} < ${dotsAfter}）`)
await page.waitForTimeout(2200)

note('[14] 状态保存：改 ε 后刷新，ε 保留')
await page.locator('.pill').filter({ hasText: '0.01' }).first().click()
await page.waitForTimeout(500)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
const t14 = (await insText()).replace(/\s+/g, ' ')
expect(/ε = 0\.01|0\.01/.test(t14), '刷新后 ε 仍是 0.01')

note('[15] 切换思考题')
await page.getByRole('button', { name: /思考题/ }).first().click()
await page.waitForTimeout(600)
const qCount = await page.locator('.qs__list > li').count()
expect(qCount >= 8, `思考题至少 8 道（实际 ${qCount}）`)

note('[16] 移动端 375 宽无横向溢出')
const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
await m.goto(URL, { waitUntil: 'networkidle' })
await m.waitForTimeout(1600)
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
expect(overflow <= 2, `无横向溢出（超出 ${overflow}px）`)
expect((await m.locator('.seqplot__svg').count()) === 1, '移动端主图仍渲染')
await m.close()

note('[17] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 4))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
