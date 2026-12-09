/**
 * v0.5.3 不定积分与定积分应用 · 浏览器实测
 *
 * 用法：BASE_URL=http://127.0.0.1:4173 node scripts/verify-integral-apps.mjs
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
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
  await page.waitForTimeout(1400)
}
const pick = async (label) => {
  await page.locator('aside.inspector .preset').filter({ hasText: label }).first().click()
  await page.waitForTimeout(800)
}

/* ------------------------------------------------------------------ */
note('[0] 首页：23/30 就绪，四个新入口可见')
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const stat = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('*')].filter((el) => el.children.length <= 1)
  const num = (label) => {
    for (const el of cells) {
      if ((el.textContent || '').trim() === label) {
        const v = el.parentElement?.textContent?.match(/\d+/)
        if (v) return Number(v[0])
      }
    }
    return null
  }
  return { total: num('实验总数'), ready: num('已上线') }
})
expect(stat.total === 30 && stat.ready === 23, `首页统计 23/30（实际 ${stat.ready}/${stat.total}）`)
const text = await page.evaluate(() => document.body.innerText)
for (const t of ['原函数族与积分曲线', '换元积分的几何直观', '旋转体体积', '弧长与旋转曲面面积']) {
  expect(text.includes(t), `首页可见：${t}`)
}

/* ------------------------------------------------------------------ */
note('[1] antiderivative：C 改变形状不变、1/x 两支独立')
await open('antiderivative')
expect((await page.locator('.dap svg').count()) >= 1, '主图渲染')
let t = await insText()
expect(/F′\(x₀\)/.test(t), '给出 F′ 的数值核对')
const s1 = await page.locator('.stage__bar').textContent()
await page.locator('aside.inspector input[type="range"]').first().fill('2')
await page.waitForTimeout(600)
t = await insText()
expect(/C\s*=\s*2|C2/.test(t) || (await page.locator('.stage__bar').textContent()).includes('2'), '拖动 C 后读数更新')
expect((await page.locator('.stage__bar').textContent()) !== s1, 'C 改变后顶部读数变化')

await pick('1/x')
t = await insText()
expect(/C_b/.test(t), '1/x 预设出现第二个常数 C_b')
expect(/两个/.test(t) && /独立的定义区间/.test(t), '说明两支是两个独立区间')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.3-antiderivative.png` })

/* ------------------------------------------------------------------ */
note('[2] substitution：微分因子、漏掉 φ′ 的错答案')
await open('substitution')
t = await insText()
expect(/微分因子/.test(t), '面板列出微分因子')
expect(/漏掉/.test(t), '给出「漏掉 φ′」的对照')
expect(/换元正确/.test(t), '两条积分路径一致')
const vals = t.match(/∫f\(x\)dx（原积分）([\d.eE+-]+)/)
expect(vals !== null, '给出原积分数值')

await pick('x·e')
t = await insText()
expect(/2t\^?\{?3\}?|2t3/.test(t) || /g\(t\)/.test(t), '换元后的被积函数已显示')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.3-substitution.png` })

/* ------------------------------------------------------------------ */
note('[3] solid-of-revolution：圆盘 / 圆环、切片数不影响体积')
await open('solid-of-revolution')
t = await insText()
expect(/精确积分 V/.test(t), '给出精确积分体积')
const v1 = t.match(/精确积分 V([\d.]+)/)?.[1]
expect(Number(v1).toFixed(3) === '8.378', `圆锥体积 8.378（实际 ${v1}）`)

await page.locator('aside.inspector input[type="range"]').nth(2).fill('60')
await page.waitForTimeout(700)
t = await insText()
const v2 = t.match(/精确积分 V([\d.]+)/)?.[1]
expect(v2 === v1, '改切片数不改变精确体积')

await pick('圆环')
t = await insText()
expect(/R² − r²/.test(t), '圆环法写明 R² − r²')
expect(/0\.94247/.test(t), '圆环体积 3π/10 ≈ 0.94248')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.3-solid.png` })

/* ------------------------------------------------------------------ */
note('[4] arc-length：折线逼近、收敛阶、曲面面积')
await open('arc-length')
t = await insText()
expect(/弧长（积分）L/.test(t), '给出弧长积分值')
expect(/2\.82843/.test(t), '直线弧长 2√2 ≈ 2.82843')
expect(/折线已经精确/.test(t), '直线情形提示折线已精确')

await pick('抛物线')
await page.waitForTimeout(300)
t = await insText()
expect(/缩小\s*4\.0 倍|4\.0 倍/.test(t), '光滑曲线误差约缩 4 倍（O(1/n²)）')
expect(/曲面面积 S/.test(t), '给出曲面面积')
await page.locator('aside.inspector input[type="range"]').nth(2).fill('40')
await page.waitForTimeout(600)
t = await insText()
expect(/折线长度/.test(t), '改分割数后重新给出折线长度')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.3-arclength.png` })

/* ------------------------------------------------------------------ */
note('[5] 修复回归：洛必达 ∞ 案例真的朝 +∞ 走')
await open('lhopital')
await pick('eˣ / x³')
t = await insText()
const tbl = await page.locator('aside.inspector table').textContent()
expect(/1\.00e\+?6|1\.0e\+6|1\.00e6/.test(tbl.replace(/\s+/g, ' ')) || /1\.10e\+5/.test(tbl), '读数表最后一档 x 接近 1e6')
expect(/\+∞/.test(tbl), 'eˣ/x³ 的比值在远端是 +∞')
expect(!/0\.0363|9\.1e-5/.test(tbl), '没有出现贴近 0 的采样点（说明方向正确）')

note('[6] 修复回归：中值定理 √x 满足条件、ξ 随端点重算')
await open('mvt')
await pick('√x')
t = await insText()
const okRows = await page.locator('.mvt-ins .cond__item').evaluateAll((els) => els.map((e) => e.className))
expect(!okRows[0].includes('is-bad'), '√x 在 [0,4] 上连续一项通过')
expect(!okRows[1].includes('is-bad'), '端点不可导不算违反（可导一项通过）')
expect(/ξ ≈ 1|ξ ≈ 0\.999|ξ ≈ 1\.0/.test(t), '解析 ξ = 1')

await pick('x³ − 3x')
await page.locator('aside.inspector input[type="range"]').first().fill('-2')
await page.locator('aside.inspector input[type="range"]').nth(1).fill('1')
await page.waitForTimeout(800)
t = await insText()
expect(/解析解 ξ-?0?\.?999|-0\.999|−0\.999|解析解 ξ-1/.test(t) || /ξ-1|ξ≈-1/.test(t), '端点改为 [−2,1] 后解析 ξ 重算为 −1')
await page.screenshot({ path: `${SHOT_DIR}/v0.5.3-fixes.png` })

/* ------------------------------------------------------------------ */
note('[7] 状态保存')
await open('solid-of-revolution')
await pick('抛物线')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1400)
t = await insText()
expect(/抛物线/.test(t) && /8π|25\.13/.test(t), '刷新后仍是抛物线预设')

note('[8] 移动端 375 宽')
for (const slug of ['antiderivative', 'substitution', 'solid-of-revolution']) {
  const m = await browser.newPage({ viewport: { width: 375, height: 780 } })
  await m.goto(`${BASE}/#/lab/${slug}`, { waitUntil: 'networkidle' })
  await m.waitForTimeout(1300)
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(ov <= 2, `${slug} 无横向溢出（${ov}px）`)
  await m.close()
}

note('[9] 控制台无错误')
expect(errors.length === 0, `0 个 console error（实际 ${errors.length}）`)
if (errors.length) console.log(errors.slice(0, 5))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
await browser.close()
process.exit(fail === 0 ? 0 : 1)
