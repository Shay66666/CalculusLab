/**
 * v0.4.0 一维运动学 · 浏览器实测脚本（开发期工具，不参与构建）
 *
 * 用法：
 *   npm run build && npm run preview     # 起在 4173 端口
 *   node scripts/verify-kinematics.mjs
 *
 * 它跑的是构建产物（/CalculusLab/ 子目录 + hash 路由），因此同时验证了
 * GitHub Pages 的部署路径；截图直接写进 docs/screenshots/。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:4173/CalculusLab/'
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const errors = []
const failures = []

function note(msg) {
  console.log(msg)
}

function expect(cond, msg) {
  if (cond) note(`  ✓ ${msg}`)
  else {
    note(`  ✗ ${msg}`)
    failures.push(msg)
  }
}

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`[console] ${m.text()}`)
})
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))

const url = (slug) => `${BASE}#/lab/${slug}`

/** 折叠面板：只有当前是收起状态时才点开 */
async function ensureOpen(title) {
  const section = page.locator('.cs', { hasText: title }).first()
  const body = section.locator('.cs__body').first()
  const visible = await body.isVisible().catch(() => false)
  if (!visible) await section.locator('.cs__head').first().click()
  await page.waitForTimeout(220)
}


/* ------------------------------------------------------------------ 1 */
note('\n[1] 课程地图出现「物理情景与数学建模」与运动学入口')
await page.goto(BASE, { waitUntil: 'networkidle' })
const chapterTitles = await page.$$eval('.chapter__title, .chapters__title, h2, h3', (els) =>
  els.map((e) => e.textContent.trim())
)
expect(
  chapterTitles.some((t) => t.includes('物理情景与数学建模')),
  '侧栏/首页出现新章节'
)
const kinLink = await page.$(`a[href*="kinematics"]`)
expect(Boolean(kinLink), '课程地图里有 kinematics 入口')

/* ------------------------------------------------------------------ 2 */
note('\n[2] 打开运动学实验：仿真区与三图都在')
await page.goto(url('kinematics'), { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
expect(await page.locator('.sim__svg').count() === 1, '仿真区 SVG 已渲染')
expect(await page.locator('.triple__svg').count() === 1, '三图 SVG 已渲染')
const panelCount = await page.locator('.triple__panel').count()
expect(panelCount === 3, `三图面板数量 = 3（实际 ${panelCount}）`)
const curveCount = await page.locator('.triple__curve').count()
expect(curveCount >= 3, `三条曲线都画出来了（实际 ${curveCount}）`)
const simText = await page.locator('.sim__svg').evaluate((el) => el.textContent || '')
expect(/t\s*=/.test(simText), '仿真区显示当前时间')
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-default.png` })

/* ------------------------------------------------------------------ 3 */
note('\n[3] 八组预设都能切换且曲线不空')
const presetNames = [
  '匀速直线运动',
  '匀加速直线运动',
  '制动至停止（分段模型）',
  '恒定负加速度与反向',
  '变加速运动',
  '正弦往复运动',
  '静止',
  '速度与加速度均为负'
]
for (const name of presetNames) {
  const btn = page.locator('.preset__item', { hasText: name }).first()
  await btn.click()
  await page.waitForTimeout(260)
  const curves = await page.locator('.triple__curve').count()
  expect(curves >= 3, `「${name}」切换后曲线仍在（${curves} 条）`)
}
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-presets.png` })

/* ------------------------------------------------------------------ 4 */
note('\n[4] 折返点与路程：恒定负加速度预设 t=8 位移 0、路程 32')
await page.locator('.preset__item', { hasText: '恒定负加速度与反向' }).first().click()
await page.waitForTimeout(260)
// 拖时间滑块到 t = 8
const slider = page.locator('.transport__range')
await slider.evaluate((el) => {
  const max = Number(el.max)
  const min = Number(el.min)
  el.value = String(min + (max - min) * 0.8)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(320)
const readout = await page.locator('.readout').innerText()
expect(/累计路程/.test(readout), '读数面板显示累计路程')
const pathVal = await page
  .locator('.readout__row', { hasText: '累计路程' })
  .locator('dd')
  .innerText()
expect(Math.abs(parseFloat(pathVal) - 32) < 0.6, `t≈8 时累计路程 ≈ 32（实际 ${pathVal}）`)
const dispVal = await page
  .locator('.readout__row', { hasText: '位移' })
  .locator('dd')
  .innerText()
expect(Math.abs(parseFloat(dispVal)) < 0.8, `t≈8 时位移 ≈ 0（实际 ${dispVal}）`)
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-turning.png` })

/* ------------------------------------------------------------------ 5 */
note('\n[5] 制动模型：t = t* 处加速度显示「不存在」')
await page.locator('.preset__item', { hasText: '制动至停止' }).first().click()
await page.waitForTimeout(300)
const brakeSlider = page.locator('.transport__range')
const tStar = await brakeSlider.evaluate((el) => Number(el.max) * 0.4)
await brakeSlider.evaluate((el, v) => {
  el.value = String(v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}, tStar)
await page.waitForTimeout(320)
const accRow = await page.locator('.readout__row', { hasText: '加速度' }).locator('dd').innerText()
expect(accRow.includes('不存在'), `t = t* 处加速度显示「不存在」（实际「${accRow}」）`)
const motionText = await page.locator('.motion__label').innerText()
expect(motionText.includes('停下') || motionText.includes('静止'), `运动状态为停下/静止（实际「${motionText}」）`)
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-braking.png` })

/* ------------------------------------------------------------------ 6 */
note('\n[6] 加速/减速判据：速度与加速度均为负 → 加速')
await page.locator('.preset__item', { hasText: '速度与加速度均为负' }).first().click()
await page.waitForTimeout(300)
const slider2 = page.locator('.transport__range')
await slider2.evaluate((el) => {
  const min = Number(el.min)
  const max = Number(el.max)
  el.value = String(min + (max - min) * 0.35)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(300)
const label2 = await page.locator('.motion__label').innerText()
expect(label2.includes('加速') && !label2.includes('减速'), `判为加速而不是减速（实际「${label2}」）`)

/* ------------------------------------------------------------------ 7 */
note('\n[7] 微积分闭环面板展开后有四行验证')
await ensureOpen('微积分闭环验证')
const closureRows = await page.locator('.cs', { hasText: '微积分闭环验证' }).locator('tbody tr').count()
expect(closureRows === 4, `闭环验证 4 行（实际 ${closureRows}）`)
const closureText = await page.locator('.cs', { hasText: '微积分闭环验证' }).innerText()
expect(/s′/.test(closureText), '包含 v = s′ 一行')
expect(/∫/.test(closureText), '包含积分关系一行')
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-closure.png` })

/* ------------------------------------------------------------------ 8 */
note('\n[8] 数值分析面板：步长可调，且不宣称误差必然单调')
await ensureOpen('数值分析')
const before = await page.locator('.tbl--num tbody tr').first().innerText()
await page.locator('.cs', { hasText: '数值分析' }).locator('button', { hasText: 'h₁ ÷10' }).click()
await page.waitForTimeout(220)
const after = await page.locator('.tbl--num tbody tr').first().innerText()
expect(before !== after, '调整 h₁ 后数值表跟着变')
const numText = await page.locator('.cs', { hasText: '数值分析' }).innerText()
expect(/二阶差分/.test(numText), '说明了二阶差分对舍入更敏感')
expect(!/必然先降后升|必然单调/.test(numText), '没有宣称误差曲线必然单调或必然先降后升')

/* ------------------------------------------------------------------ 9 */
note('\n[9] 记录与 CSV 导出')
await ensureOpen('实验数据记录')
await page.locator('button', { hasText: '记录当前时刻' }).first().click()
await page.waitForTimeout(200)
const recRows = await page.locator('.tbl--rec tbody tr').count()
expect(recRows >= 1, `记录表出现数据行（${recRows} 行）`)
const dl = page.waitForEvent('download', { timeout: 4000 }).catch(() => null)
await page.locator('button', { hasText: '导出 CSV' }).first().click()
const download = await dl
expect(Boolean(download), 'CSV 导出触发下载')
if (download) expect(/\.csv$/.test(download.suggestedFilename()), `文件名是 .csv（${download.suggestedFilename()}）`)
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-records.png` })

/* ----------------------------------------------------------------- 10 */
note('\n[10] 时间游标可拖动，三图同步（拖动后读数变化）')
const chart = page.locator('.triple__svg')
const box = await chart.boundingBox()
const before10 = await page.locator('.transport__value').innerText()
await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.3)
await page.mouse.down()
await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.3, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(300)
const after10 = await page.locator('.transport__value').innerText()
expect(before10 !== after10, `拖动图内游标后时间改变（${before10} → ${after10}）`)

/* ----------------------------------------------------------------- 11 */
note('\n[11] 动画倍速不改变物理结果')
await page.locator('.preset__item', { hasText: '匀加速直线运动' }).first().click()
await page.waitForTimeout(260)
await page.locator('.transport__speed', { hasText: '4×' }).click()
const speedOn = await page.locator('.transport__speed.is-on').innerText()
expect(speedOn.includes('4'), '倍速切换到 4×')
// 暂停状态下同一个 t 的读数必须完全一致，与倍速无关
await page.locator('button[title="回到起点"]').first().click()
await page.waitForTimeout(200)
const t0Readout = await page.locator('.readout').innerText()
await page.locator('.transport__speed', { hasText: '0.5×' }).click()
await page.waitForTimeout(200)
const t0Readout2 = await page.locator('.readout').innerText()
expect(t0Readout === t0Readout2, '改倍速后同一时刻的读数完全不变')

/* ----------------------------------------------------------------- 12 */
note('\n[12] 播放 / 暂停 / 单步')
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(700)
const playingTime = await page.locator('.transport__value').innerText()
expect(!playingTime.includes('0.00 s /'), '播放后时间在推进')
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(400)
const pausedA = await page.locator('.transport__value').innerText()
await page.waitForTimeout(400)
const pausedB = await page.locator('.transport__value').innerText()
expect(pausedA === pausedB, '暂停后时间不再变化')

/* ----------------------------------------------------------------- 13 */
note('\n[13] 刷新后状态从 localStorage 恢复')
const beforeReload = await page.locator('.transport__value').innerText()
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const afterReload = await page.locator('.transport__value').innerText()
expect(beforeReload === afterReload, `刷新后时间一致（${beforeReload} vs ${afterReload}）`)
const presetAfter = await page.locator('.preset__item.is-active').innerText()
expect(presetAfter.includes('匀加速'), `刷新后预设仍是匀加速（实际「${presetAfter}」）`)

/* ----------------------------------------------------------------- 14 */
note('\n[14] 移动端视口不溢出')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 2, `无横向溢出（${overflow}px）`)
await page.screenshot({ path: `${OUT}/v0.4.0-kinematics-mobile.png` })
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(300)

/* ----------------------------------------------------------------- 15 */
note('\n[15] 已有四个实验不受影响')
for (const slug of ['function-plotter', 'riemann', 'accumulation', 'derivative-definition']) {
  await page.goto(url(slug), { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const found = await page.locator('.stage__canvas svg, .board svg, .pane__board').count()
  expect(found > 0, `${slug} 正常渲染（${found} 个绘图节点）`)
}

/* ----------------------------------------------------------------- 15b */
note('\n[15b] 三图曲线像素坐标与真实函数值一致（v0.4.1 修复项）')
await page.goto(url('kinematics'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
// 切到制动预设：分段模型最容易暴露坐标 bug
await page.getByRole('button', { name: /制动至停止/ }).first().click()
await page.waitForTimeout(900)

const geom = await page.evaluate(() => {
  const svg = document.querySelector('.triple__svg')
  if (!svg) return null
  const panels = [...svg.querySelectorAll('g')].filter((g) => g.querySelector('.triple__panel'))
  const out = []
  for (const g of panels) {
    const poly = g.querySelector('polyline')
    if (!poly) continue
    const pts = (poly.getAttribute('points') || '').trim().split(/\s+/)
    const first = pts[0] ? pts[0].split(',').map(Number) : null
    const last = pts[pts.length - 1] ? pts[pts.length - 1].split(',').map(Number) : null
    out.push({ cls: poly.getAttribute('class'), count: pts.length, first, last })
  }
  return out
})
expect(Boolean(geom) && geom.length === 3, `三张图都能取到曲线（${geom ? geom.length : 0} 条）`)

// 每条曲线的所有点都必须落在对应面板的纵向范围内（不得飞出画板）
const inPanel = await page.evaluate(() => {
  const svg = document.querySelector('.triple__svg')
  const rects = [...svg.querySelectorAll('.triple__panel')].map((r) => ({
    y: Number(r.getAttribute('y')),
    h: Number(r.getAttribute('height'))
  }))
  const polylines = [...svg.querySelectorAll('polyline')]
  const bad = []
  polylines.forEach((poly, i) => {
    const box = rects[i]
    if (!box) return
    for (const pt of (poly.getAttribute('points') || '').trim().split(/\s+/)) {
      const y = Number(pt.split(',')[1])
      if (!Number.isFinite(y)) continue
      if (y < box.y - 1 || y > box.y + box.h + 1) bad.push({ i, y, box })
    }
  })
  return bad
})
expect(inPanel.length === 0, `三图所有点都在各自面板内（越界 ${inPanel.length} 个点）`)

// 加速度曲线在分段点必须分成两段
const aSegments = await page.evaluate(() => {
  const svg = document.querySelector('.triple__svg')
  const polylines = [...svg.querySelectorAll('polyline.triple__curve--a')]
  return polylines.length
})
expect(aSegments === 2, `制动模型加速度曲线在 t* 处断开成两段（实际 ${aSegments} 段）`)

const gapVisible = await page.locator('.triple__gap').count()
expect(gapVisible >= 1, `分段点有竖直虚线标记（${gapVisible} 条）`)

/* ----------------------------------------------------------------- 15c */
note('\n[15c] 分段点：加速度不存在但加速度积分成立')
await page.evaluate(() => {
  const range = document.querySelector('.transport__range')
  if (!range) return
  range.value = '4'
  range.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(700)

const readAtBreak = await page.evaluate(() => {
  const text = document.querySelector('.ins')?.textContent || ''
  return text
})
expect(/不存在/.test(readAtBreak), 't = t* 处加速度显示「不存在」')

// 展开「微积分闭环验证」
const closureHead = page.locator('.cs__head', { hasText: '微积分闭环验证' })
expect(await closureHead.count() > 0, '存在「微积分闭环验证」折叠面板')
const closureBodyVisible = await page.locator('.tbl', { hasText: '关系' }).isVisible().catch(() => false)
if (!closureBodyVisible) await closureHead.first().click()
await page.waitForTimeout(600)
const closureRowTexts = await page.locator('.tbl tbody tr').allTextContents()
expect(closureRowTexts.length >= 4, `闭环表格有 4 行（实际 ${closureRowTexts.length} 行）`)
expect(closureRowTexts.some((r) => /∫/.test(r) && /v\(t\) − v\(0\)/.test(r)),
  '表格里有「v(t) − v(0) = ∫a dτ」这一行')
const dvRow = closureRowTexts.find((r) => /v\(t\) − v\(0\)/.test(r)) ?? ''
expect(/-8/.test(dvRow), `Δv = ∫a 一行给出 −8（加速度不存在但积分存在），实际「${dvRow}」`)
const dsRow = closureRowTexts.find((r) => /s\(t\) − s\(0\)/.test(r)) ?? ''
expect(/16/.test(dsRow), `Δs = ∫v 一行给出 16，实际「${dsRow}」`)
// 加速度不存在的那一行必须明确标注，而不是给一个数字
const aRow = closureRowTexts.find((r) => /a\(t\)/.test(r)) ?? ''
expect(/—/.test(aRow), `a = v′ 一行不给数值，实际「${aRow}」`)
const closurePanelText = await page.locator('.ins').textContent()
expect(/不存在|不可导|可积/.test(closurePanelText), '闭环面板解释了这一行「不存在但可积」')

/* ----------------------------------------------------------------- 15d */
note('\n[15d] 数值分析面板：固定步长与自适应两栏分开')
await page.getByRole('button', { name: /恒定负加速度与反向/ }).first().click()
await page.waitForTimeout(700)
const numHead = page.locator('.cs__head', { hasText: '数值分析' })
if (await numHead.count()) {
  const visible = await page.locator('.tbl--num').isVisible().catch(() => false)
  if (!visible) await numHead.first().click()
  await page.waitForTimeout(500)
  const numText = await page.locator('.ins').textContent()
  expect(/固定步长/.test(numText), '有「固定步长」一行')
  expect(/自适应/.test(numText), '有「自适应」一行')
  expect(/不是导数/.test(numText), '明确说明固定步长差商不是导数')
  expect(!/最优步长比一阶差分更小/.test(numText), '不再断言二阶最优步长必然更小')
}

/* ----------------------------------------------------------------- 15e */
note('\n[15e] 数据记录带参数快照，改参数后提示跨参数')
await page.getByRole('button', { name: /记录当前时刻/ }).first().click()
await page.waitForTimeout(300)
// 改一个参数，再记一条
const paramSlider = page.locator('.ins input[type="range"]').first()
if (await paramSlider.count()) {
  await paramSlider.fill('10')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /记录当前时刻/ }).first().click()
  await page.waitForTimeout(400)
  const recText = await page.locator('.ins').textContent()
  expect(/跨了不同的预设 \/ 参数|参数快照/.test(recText), '界面提示记录跨参数并保留快照')
}

/* ----------------------------------------------------------------- 15f */
note('\n[15f] 运动学最新截图')
await page.getByRole('button', { name: /制动至停止/ }).first().click()
await page.waitForTimeout(800)
await page.screenshot({ path: `${OUT}/v0.4.1-kinematics-braking.png` })
await page.getByRole('button', { name: /恒定负加速度与反向/ }).first().click()
await page.waitForTimeout(700)
await page.evaluate(() => {
  const range = document.querySelector('.transport__range')
  if (!range) return
  range.value = '6'
  range.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(700)
await page.screenshot({ path: `${OUT}/v0.4.1-kinematics-triple.png` })

/* ----------------------------------------------------------------- 16 */
note('\n[16] 控制台无报错')
expect(errors.length === 0, `无控制台错误（${errors.length} 条）`)
if (errors.length) errors.slice(0, 10).forEach((e) => note(`    ${e}`))

await browser.close()

note(`\n结果：${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}`)
if (failures.length) {
  failures.forEach((f) => note(`  - ${f}`))
  process.exitCode = 1
}
