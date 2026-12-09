/**
 * 函数极限实验 · 浏览器实测
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/CalculusLab'
const URL = `${BASE}/#/lab/one-sided-limit`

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

const pick = async (label, exact = false) => {
  await page.getByRole('button', { name: label, exact }).first().click()
  await page.waitForTimeout(700)
}
const setMode = async (m) => {
  await page.locator('.stage__bar .seg__btn').filter({ hasText: m }).first().click()
  await page.waitForTimeout(700)
}
const insText = async () => (await page.locator('.ins').textContent()).replace(/\s+/g, ' ')

/* ------------------------------------------------------------------ */

note('[0] 首页：左右极限已上线')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const ready = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && el.textContent.trim() === '左右极限与极限存在性'
  )
  if (!nodes.length) return 'notfound'
  let p = nodes[0]
  for (let i = 0; i < 6 && p; i += 1) {
    const txt = (p.textContent || '').trim()
    if (txt.includes('左右极限') && !/数列极限|动态函数绘制/.test(txt)) {
      return /待开发/.test(txt) ? 'pending' : 'ready'
    }
    p = p.parentElement
  }
  return 'unknown'
})
expect(ready === 'ready', `首页条目状态为 ready（实际 ${ready}）`)

note('[1] 打开实验（清掉本地状态）')
await page.goto(URL, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => {
  try {
    localStorage.removeItem('calculus-lab:function-limit:v1')
  } catch {
    /* 忽略 */
  }
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(2000)
expect((await page.locator('.flim__svg').count()) === 1, '主图已渲染')
expect((await page.locator('.flim__curve').count()) >= 1, '函数曲线已绘制')
const appCount = await page.locator('.flim__app').count()
expect(appCount >= 12, `左右逼近点已绘制（${appCount} 个）`)

note('[2] x² 在 1 处：解析与数值都是 1')
let t = await insText()
expect(/双侧极限\s*1/.test(t), `双侧极限显示 1（${t.match(/双侧极限\s*([\d.]+)/)?.[1]}）`)
expect(/双侧极限存在/.test(t), '状态标签为「双侧极限存在」')

note('[3] 切到 sign(x)：左右不等，双侧不存在')
await pick(/f\(x\) = sign/)
t = await insText()
expect(/左右极限不等/.test(t), '状态标签为「左右极限不等」')
expect(/-1/.test(t) && /1/.test(t), '左右极限分别显示 −1 与 1')
const chip = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/左右不等/.test(chip), `顶部徽标为「左右不等」（实际「${chip.trim()}」）`)
// 曲线应在 0 处断开成两段
expect((await page.locator('.flim__curve').count()) >= 2, 'sign(x) 的曲线在 0 处断开')

note('[4] 切到 1/x：两侧分别趋于 −∞ 与 +∞')
await pick(/f\(x\) = 1\/x，/)
t = await insText()
expect(/无穷极限/.test(t), '状态为无穷极限')
expect(/−∞/.test(t) && /\+∞/.test(t), '左右分别显示 −∞ 与 +∞')
expect((await page.locator('.flim__asymptote').count()) >= 1, '绘制了竖直渐近线')

note('[5] 切到 1/x²：两侧都是 +∞')
await pick(/f\(x\) = 1\/x²/)
t = await insText()
expect(/无穷极限/.test(t), '状态为无穷极限')

note('[6] 切到 sin(1/x)：振荡，不得给出有限极限')
await pick(/sin\(1\/x\)/)
t = await insText()
expect(/振荡/.test(t), '状态为振荡')
const chip6 = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/振荡/.test(chip6), `顶部徽标为「振荡」（实际「${chip6.trim()}」）`)
expect((await page.locator('.flim__curve').count()) >= 3, '振荡曲线被切成多段')

note('[7] 切到 √x：只有右极限')
await pick(/f\(x\) = √x/)
t = await insText()
const chip7 = await page.locator('.stage__bar .chip').nth(1).textContent()
expect(/单侧极限/.test(chip7), `顶部徽标为「单侧极限」（实际「${chip7.trim()}」）`)

note('[8] 切到可去间断点：极限 2，f(1) 无定义，空心圆')
await pick(/f\(x\) = \(x²−1\)\/\(x−1\)/)
t = await insText()
expect(/双侧极限\s*2/.test(t), '双侧极限显示 2')
expect(/无定义/.test(t), 'f(x₀) 显示无定义')
expect((await page.locator('.flim__hollow').count()) === 1, '绘制了空心圆')

note('[9] 补定义：f(1) = 5 但极限仍是 2（空心 + 实心）')
await pick(/补定义/)
t = await insText()
expect(/双侧极限\s*2/.test(t), '极限仍是 2')
expect((await page.locator('.flim__solid').count()) === 1, '绘制了实心点（f(x₀) = 5）')
expect((await page.locator('.flim__hollow').count()) === 1, '同时绘制空心圆（极限位置被挖掉）')

note('[10] ε-δ 模式：ε 带与去心的 δ 带')
await pick(/f\(x\) = x²/)
await setMode('ε-δ')
expect((await page.locator('.flim__eps').count()) === 1, 'ε 横向带已绘制')
const deltaBands = await page.locator('.flim__delta').count()
expect(deltaBands === 2, `δ 带被 x₀ 切成两半（去心），实际 ${deltaBands} 块`)
t = await insText()
expect(/解析 δ/.test(t), '面板显示解析 δ')
expect(/抽查 \d+ 个点，没有发现反例/.test(t), '显示「抽查…没有发现反例」而不是「已验证」')

note('[11] 把 δ 手动调到很大，必须抓到反例')
const deltaInput = page.locator('.ins__num').nth(1)
await deltaInput.fill('0.9')
await deltaInput.dispatchEvent('input')
await deltaInput.press('Enter')
await page.waitForTimeout(800)
const badCount = await page.locator('.verdict.is-bad').count()
expect(badCount === 1, 'δ 过大时判定栏变成「发现反例」')
const ceCount = await page.locator('.flim__ce').count()
expect(ceCount >= 1, `图上标出了反例点（${ceCount} 个）`)

note('[12] 点「用解析 δ」恢复')
await page.getByRole('button', { name: /用解析 δ/ }).click()
await page.waitForTimeout(700)
expect((await page.locator('.verdict.is-ok').count()) === 1, '恢复后重新显示「没有发现反例」')

note('[13] 调小 ε，δ 跟着变小')
const epsInput = page.locator('.ins__num').nth(0)
const readDelta = async () => {
  const txt = await insText()
  return Number(txt.match(/当前 δ\s*([\d.eE+-]+)/)?.[1])
}
const d1 = await readDelta()
await epsInput.fill('0.01')
await epsInput.dispatchEvent('input')
await epsInput.press('Enter')
await page.waitForTimeout(800)
const d2 = await readDelta()
expect(Number.isFinite(d1) && Number.isFinite(d2) && d2 < d1, `ε 变小后 δ 也变小（${d1} → ${d2}）`)

note('[14] 左右逼近动画')
await setMode('左右逼近')
await pick(/f\(x\) = 1\/x，/)
const before = await page.locator('.flim__app').count()
await page.getByRole('button', { name: /开始逼近/ }).click()
await page.waitForTimeout(500)
const animating = await page.getByRole('button', { name: /暂停/ }).count()
expect(animating === 1, '动画开始后按钮变成「暂停」')
await page.waitForTimeout(800)
expect((await page.locator('.flim__app').count()) === before, '逼近点数保持不变（只是更靠近 x₀）')

note('[15] 状态保存：切到 ε-δ + 换预设后刷新')
await pick(/f\(x\) = sin x \/ x/)
await setMode('ε-δ')
await page.waitForTimeout(400)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
const t15 = await insText()
expect(/sin x \/ x/.test(t15), '刷新后仍是 sin x / x')
const modeOn = await page.locator('.stage__bar .seg__btn.is-on').first().textContent()
expect(/ε-δ/.test(modeOn), `刷新后仍是 ε-δ 模式（实际「${modeOn.trim()}」）`)

note('[16] 思考题')
await page.getByRole('button', { name: /思考题/ }).first().click()
await page.waitForTimeout(600)
const qc = await page.locator('.qs__list > li').count()
expect(qc >= 8, `思考题至少 8 道（实际 ${qc}）`)

note('[17] 移动端 375 宽无横向溢出')
const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
await m.goto(URL, { waitUntil: 'networkidle' })
await m.waitForTimeout(1600)
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
expect(overflow <= 2, `无横向溢出（超出 ${overflow}px）`)
expect((await m.locator('.flim__svg').count()) === 1, '移动端主图仍渲染')
await m.close()

note('[18] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 4))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
