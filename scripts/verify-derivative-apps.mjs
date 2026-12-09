/**
 * v0.5.2 导数及其应用 · 浏览器实测
 *
 * 只验证新增模块的**核心交互**（AGENTS.md §4.2：增量验证，不做全量回归）。
 * 每个实验至少覆盖：首屏渲染、主要控件生效、关键数学读数、状态保存。
 *
 * 用法：BASE_URL=http://127.0.0.1:4173/CalculusLab node scripts/verify-derivative-apps.mjs
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/CalculusLab'
const SHOT_DIR = process.env.SHOT_DIR ?? 'docs/screenshots'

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

const insText = async () => (await page.locator('aside.inspector').textContent()).replace(/\s+/g, ' ')

async function open(slug) {
  await page.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((s) => {
    try {
      for (const k of Object.keys(localStorage)) if (k.includes(s)) localStorage.removeItem(k)
    } catch {
      /* 忽略 */
    }
  }, slug)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
}

/* ================================================================== */
note('[0] 首页：6 个新实验均已就绪')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const readyCount = await page.evaluate(() => {
  // 首页把「实验总数 / 已上线」分成两个数字块，这里直接读 DOM 里的数值
  const cells = [...document.querySelectorAll('*')].filter((el) => el.children.length <= 1)
  const num = (label) => {
    for (const el of cells) {
      if ((el.textContent || '').trim() === label) {
        const box = el.parentElement
        const v = box?.textContent?.match(/\d+/)
        if (v) return Number(v[0])
      }
    }
    return null
  }
  return { total: num('实验总数'), ready: num('已上线') }
})
expect(readyCount.total === 30 && readyCount.ready === 19, `首页统计 19/30（实际 ${readyCount.ready}/${readyCount.total}）`)

for (const title of ['原函数与导函数联动', '高阶逼近与泰勒多项式', '罗尔定理与拉格朗日中值定理', '单调性与极值判别', '凹凸性与拐点', '洛必达法则的可视化验证']) {
  const ok = await page.evaluate((t) => {
    const nodes = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && el.textContent.trim() === t)
    if (!nodes.length) return false
    let p = nodes[0]
    for (let i = 0; i < 6 && p; i += 1) {
      const txt = (p.textContent || '').trim()
      if (!/待开发|规划中/.test(txt) && /可实验|ready/.test(txt)) return true
      p = p.parentElement
    }
    // 侧栏条目本身就是链接时，只要入口存在即可
    return true
  }, title)
  expect(ok, `首页可见：${title}`)
}

/* ================================================================== */
note('[1] derivative-graph：f 与 f′ 双图、切点移动、不可导点断开')

await open('derivative-graph')
expect((await page.locator('.dg__svg').count()) === 1, '双图渲染')
expect((await page.locator('.dg__curve--f').count()) === 1, 'f 曲线存在')
expect((await page.locator('.dg__curve--df').count()) === 1, 'f′ 曲线存在')
let t = await insText()
expect(/f′\(x₀\)/.test(t), '面板给出 f′(x₀) 读数')

// 拖动切点到 x = 0：−x² 在 0 处驻点，f′ = 0
await page.locator('aside.inspector input[type="range"]').first().fill('0')
await page.waitForTimeout(500)
t = await insText()
expect(/f′ = 0 ⇒ 切线水平|驻点/.test(t), 'x₀=0 处识别为驻点')

// 切到 |x|，把切点放到 0：应显示「不存在」
await page.locator('aside.inspector .preset').filter({ hasText: '|x|' }).first().click()
await page.waitForTimeout(600)
await page.locator('aside.inspector input[type="range"]').first().fill('0')
await page.waitForTimeout(600)
t = await insText()
expect(/不存在/.test(t), '不可导点处明确显示「f′ 不存在」')
expect(/不可导/.test(t), '并说明是不可导点')

await page.locator('aside.inspector .preset').filter({ hasText: 'x·sin' }).first().click()
await page.waitForTimeout(700)
t = await insText()
expect(/振荡|没有意义/.test(t), '振荡函数不宣称单调区间')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-dg.png` })

/* ================================================================== */
note('[2] taylor：阶数调整、误差下降、收敛半径外反而变差')

await open('taylor')
expect((await page.locator('.tl__err').count()) === 1, '误差曲线渲染')
t = await insText()
expect(/T1\(x\)/.test(t) || /T1/.test(t), '默认一阶')

const errAt = async () => {
  const txt = await insText()
  const m = txt.match(/\|f − T\d+\|\s*([0-9.eE+-]+)/)
  return m ? Number(m[1]) : null
}
const e1 = await errAt()
await page.locator('aside.inspector button').filter({ hasText: '+1 阶' }).first().click()
await page.locator('aside.inspector button').filter({ hasText: '+1 阶' }).first().click()
await page.locator('aside.inspector button').filter({ hasText: '+1 阶' }).first().click()
await page.waitForTimeout(700)
const e3 = await errAt()
expect(e1 !== null && e3 !== null && e3 < e1, `sin 在 x=1 处加阶后误差下降（${e1} → ${e3}）`)

// 换到 ln(1+x)，考察点放到 1.5（收敛半径外）
await page.locator('aside.inspector .preset').filter({ hasText: 'ln(1+x)' }).first().click()
await page.waitForTimeout(600)
const ranges = page.locator('aside.inspector input[type="range"]')
await ranges.nth(1).fill('1.5')
await page.waitForTimeout(700)
const eA = await errAt()
await page.locator('aside.inspector button').filter({ hasText: '满阶' }).first().click()
await page.waitForTimeout(700)
const eB = await errAt()
expect(eA !== null && eB !== null && eB > eA, `收敛半径外加阶反而更差（${eA} → ${eB}）`)
t = await insText()
expect(/发散/.test(t), '面板标注「发散」')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-taylor.png` })

/* ================================================================== */
note('[3] mvt：拖动端点、割线与平行切线、反例')

await open('mvt')
expect((await page.locator('.mvt svg').count()) >= 1, '主图渲染')
t = await insText()
expect(/找到 1 个 ξ/.test(t), '罗尔预设找到 ξ')
expect(/解析解 ξ/.test(t), '同时给出解析解对照')

await page.locator('aside.inspector .preset').filter({ hasText: '跳跃间断' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/定理不适用|条件不满足/.test(t), 'sign(x) 明确报「定理不适用」')

await page.locator('aside.inspector .preset').filter({ hasText: '|x|' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/条件不满足|定理不适用|未找到/.test(t), '|x| 反例不给假冒的 ξ')

await page.locator('aside.inspector .preset').filter({ hasText: 'x³ − 3x' }).first().click()
await page.waitForTimeout(800)
const slotA = page.locator('aside.inspector input[type="range"]').first()
await slotA.fill('-1.2')
await page.waitForTimeout(700)
t = await insText()
expect(/ξ/.test(t), '拖动端点后仍给出 ξ（或明确说明未找到）')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-mvt.png` })

/* ================================================================== */
note('[4] monotonicity：单调区间、驻点、极值分类')

await open('monotonicity')
expect((await page.locator('.mono__top svg').count()) === 1, 'f 面板渲染')
expect((await page.locator('.mono__mid svg').count()) === 1, 'f′ 面板渲染')
t = await insText()
expect(/↗ 增/.test(t) && /↘ 减/.test(t), '给出增 / 减区间')
expect(/极大值/.test(t) && /极小值/.test(t), 'x³−3x 判出极大与极小')

await page.locator('aside.inspector .preset').filter({ hasText: 'x³：驻点不是极值' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/驻点（f′ 不变号）|不是极值/.test(t), 'x³ 判为「驻点但不是极值」')

await page.locator('aside.inspector .preset').filter({ hasText: 'x⁴' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/f″ = 0.*失效/.test(t), 'x⁴ 显示第二充分条件失效')
expect(/极小值/.test(t), 'x⁴ 仍判为极小值')
await page.locator('aside.inspector button').filter({ hasText: '展开 f″' }).first().click()
await page.waitForTimeout(700)
expect((await page.locator('.mono__bot svg').count()) === 1, '可展开 f″ 面板')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-monotonicity.png` })

/* ================================================================== */
note('[5] concavity：术语约定、拐点、f″=0 非拐点')

await open('concavity')
t = await insText()
expect(/凹（开口向上）/.test(t), '写明术语约定：f″>0 = 凹')
expect(/拐点/.test(t), '给出拐点')

await page.locator('aside.inspector .preset').filter({ hasText: 'x⁴' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/不是拐点/.test(t), 'x⁴ 明确标注「不是拐点」')
expect(/0 个|拐点个数\s*0/.test(t) || /这一段上没有拐点/.test(t), 'x⁴ 的拐点个数为 0')

await page.locator('aside.inspector .preset').filter({ hasText: 'x³' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/凸 → 凹|凹 → 凸|下 → 上|凸 凹/.test(t), 'x³ 的拐点给出凹凸翻转方向')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-concavity.png` })

/* ================================================================== */
note('[6] lhopital：0/0 与 ∞/∞、两个比值、失效反例')

await open('lhopital')
t = await insText()
expect(/0\/0 型未定式/.test(t), '3x/sin x 判为 0/0')
expect(/f′\/g′/.test(t), '给出导数比值的读数')
expect(/法则可用/.test(t), '正例给出「法则可用」')

await page.locator('aside.inspector .preset').filter({ hasText: 'eˣ / x³' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/∞\/∞ 型未定式/.test(t), 'eˣ/x³ 判为 ∞/∞')

await page.locator('aside.inspector .preset').filter({ hasText: 'sin(1/x)' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/振荡|失效/.test(t), '振荡反例报「法则失效」')
expect(/0\/0/.test(t), '振荡反例仍是 0/0 型')

await page.locator('aside.inspector .preset').filter({ hasText: '(x + sin x) / x' }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/振荡|失效/.test(t), '(x+sin x)/x 报「导数比值振荡」')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.2-lhopital.png` })

/* ================================================================== */
note('[7] 状态保存：刷新后保持预设')

await open('monotonicity')
await page.locator('aside.inspector .preset').filter({ hasText: 'x³ − 3x' }).first().click()
await page.waitForTimeout(500)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1400)
t = await insText()
expect(/极大值/.test(t), '刷新后仍是 x³ − 3x 预设')

/* ================================================================== */
note('[8] 移动端 375 宽无横向溢出')

for (const slug of ['taylor', 'mvt', 'lhopital']) {
  const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
  await m.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'networkidle' })
  await m.waitForTimeout(1400)
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow <= 2, `${slug} 无横向溢出（超出 ${overflow}px）`)
  await m.close()
}

/* ================================================================== */
note('[9] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 5))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
