/**
 * v0.4.1 最优化建模 · 浏览器实测脚本（开发期工具，不参与构建）
 *
 * 用法：
 *   npm run build && npm run preview     # 起在 4173 端口
 *   node scripts/verify-optimization.mjs
 *
 * 跑的是构建产物（/CalculusLab/ 子目录 + hash 路由），因此同时验证了
 * GitHub Pages 的部署路径；截图直接写进 docs/screenshots/。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:4173/CalculusLab/'
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const errors = []
const failures = []

function note(s) {
  process.stdout.write(s + '\n')
}

function expect(cond, label) {
  if (cond) {
    note(`  ✓ ${label}`)
  } else {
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

/* ----------------------------------------------------------------- 1 */
note('[1] 课程地图出现最优化建模入口，且标记为可实验')
await page.goto(`${BASE}#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const homeText = await page.locator('body').textContent()
expect(/最优化建模/.test(homeText), '首页课程地图有「最优化建模」')
const navText = await page.locator('.chapter-nav, aside, nav').first().textContent().catch(() => homeText)
expect(/最优化建模/.test(navText) || /最优化建模/.test(homeText), '导航里能找到该入口')

/* ----------------------------------------------------------------- 2 */
note('\n[2] 打开实验：主图、示意图、面板都在')
await page.goto(url('optimization-model'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
expect((await page.locator('.optchart__svg').count()) === 1, '目标函数主图已渲染')
expect((await page.locator('.optchart__curve').count()) >= 1, '函数曲线已画出')
expect((await page.locator('.optchart__band').count()) >= 1, '可行域阴影已画出')
expect((await page.locator('.boxview__face').count()) === 5, '盒子示意有 5 个面（底面 + 4 侧）')
expect((await page.locator('.boxview__cut').count()) === 4, '四个剪角都画出来了')

/* ----------------------------------------------------------------- 3 */
note('\n[3] 默认纸板 30×20 的最大体积与最优剪角')
const insText = async () => await page.locator('.ins').textContent()
let t = await insText()
expect(/3\.9237/.test(t), `最优剪角出现在面板里（x* ≈ 3.9237）`)
expect(/1056\.3/.test(t), `最大体积出现在面板里（V* ≈ 1056.3）`)
// 原始浏览器数值：直接从页面里的读数解析
const bestX = Number((t.match(/x\* = ([\d.]+)/) || [])[1])
expect(Number.isFinite(bestX) && Math.abs(bestX - 3.92375) < 1e-3, `最优点数值正确（实际 ${bestX}）`)

/* ----------------------------------------------------------------- 4 */
note('\n[4] 长宽互换后最优结果不变')
const sliderL = page.locator('.ins input[type="range"]').nth(0)
const sliderW = page.locator('.ins input[type="range"]').nth(1)
await sliderL.fill('20')
await page.waitForTimeout(400)
await sliderW.fill('30')
await page.waitForTimeout(900)
t = await insText()
const swappedX = Number((t.match(/x\* = ([\d.]+)/) || [])[1])
expect(Math.abs(swappedX - bestX) < 1e-3, `互换后最优剪角不变（${swappedX} vs ${bestX}）`)
// 还原
await sliderL.fill('30')
await page.waitForTimeout(300)
await sliderW.fill('20')
await page.waitForTimeout(800)

/* ----------------------------------------------------------------- 5 */
note('\n[5] 正方形纸板的最优剪角是边长的 1/6')
await sliderL.fill('20')
await page.waitForTimeout(400)
await sliderW.fill('20')
await page.waitForTimeout(900)
t = await insText()
const squareX = Number((t.match(/x\* = ([\d.]+)/) || [])[1])
expect(Math.abs(squareX - 20 / 6) < 1e-2, `正方形纸板 x* ≈ 3.333（实际 ${squareX}）`)
await sliderL.fill('30')
await page.waitForTimeout(300)
await sliderW.fill('20')
await page.waitForTimeout(800)

/* ----------------------------------------------------------------- 6 */
note('\n[6] 圆柱：有盖 h* = 2r*，无盖 h* = r*')
await page.getByRole('button', { name: /圆柱的最省材料/ }).first().click()
await page.waitForTimeout(1000)
expect((await page.locator('.cylview__side').count()) === 1, '圆柱示意图已渲染')
let cylHint = await page.locator('.cylview__hint').textContent()
expect(/h \/ r = 2\.000/.test(cylHint), `有盖时 h/r = 2（实际「${cylHint.trim()}」）`)

const lidSlider = page.locator('.ins input[type="range"]').nth(1)
await lidSlider.fill('0')
await page.waitForTimeout(900)
cylHint = await page.locator('.cylview__hint').textContent()
expect(/h \/ r = 1\.000/.test(cylHint), `无盖时 h/r = 1（实际「${cylHint.trim()}」）`)
expect((await page.locator('.cylview__top.is-open').count()) === 1, '无盖时顶面画成开口虚线')
t = await insText()
expect(/一致/.test(t), '解析解与独立数值优化一致')
await page.screenshot({ path: `${OUT}/v0.4.1-optimization-cylinder.png` })

/* ----------------------------------------------------------------- 7 */
note('\n[7] 固定周长矩形：最优是正方形')
await page.getByRole('button', { name: /固定周长的最大面积/ }).first().click()
await page.waitForTimeout(1000)
t = await insText()
const rectX = Number((t.match(/x\* = ([\d.]+)/) || [])[1])
expect(Math.abs(rectX - 10) < 1e-2, `P = 40 时 x* = 10（实际 ${rectX}）`)
expect(/100/.test(t), '最大面积 100 出现在面板里')
await page.screenshot({ path: `${OUT}/v0.4.1-optimization-rectangle.png` })

/* ----------------------------------------------------------------- 8 */
note('\n[8] 数学极值模式：八组预设与分类')
await page.getByRole('button', { name: /数学极值探究/ }).first().click()
await page.waitForTimeout(1000)
const presetButtons = await page.locator('.preset__item').count()
expect(presetButtons >= 8, `极值预设至少 8 组（实际 ${presetButtons}）`)

const checkPreset = async (pattern, expectText, label) => {
  const btn = page.getByRole('button', { name: pattern }).first()
  if (!(await btn.count())) {
    expect(false, `${label}：找不到预设按钮`)
    return
  }
  await btn.click()
  await page.waitForTimeout(800)
  const txt = await page.locator('.ins').textContent()
  expect(new RegExp(expectText).test(txt), label)
}

await checkPreset(/x³：驻点不是极值/, '不是极值', 'x³：0 是驻点但不是极值')
await checkPreset(/x⁴：f″ = 0 但仍是极小/, '极小值', 'x⁴：f″ = 0 但仍是极小')
await checkPreset(/−x⁴：f″ = 0 但是极大/, '极大值', '−x⁴：f″ = 0 但是极大')
await checkPreset(/\|x\|：不可导点也可以是极值/, '极小值', '|x|：不可导点也是极小值')
await checkPreset(/x³ − x：多个临界点/, '极大值', 'x³ − x：两个驻点（含极大）')
await checkPreset(/受限区间上的单调函数/, '端点', '单调函数：最值在端点')
await page.screenshot({ path: `${OUT}/v0.4.1-optimization-math.png` })

/* ----------------------------------------------------------------- 9 */
note('\n[9] 二阶判据失效的说明必须在界面上（不能只说「没有极值」）')
await page.getByRole('button', { name: /x⁴：f″ = 0 但仍是极小/ }).first().click()
await page.waitForTimeout(800)
t = await insText()
expect(/f″/.test(t), '面板显示 f″ 的数值')
expect(!/没有极值/.test(t), '不得出现「f″ = 0 就没有极值」这类断言')

/* ----------------------------------------------------------------- 10 */
note('\n[10] 候选点标记与最优解动画')
await page.getByRole('button', { name: /实际最优化建模/ }).first().click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: /盒子的最大体积/ }).first().click()
await page.waitForTimeout(900)
const dotsBefore = await page.locator('.optchart__dot').count()
expect(dotsBefore >= 3, `候选点已标出（${dotsBefore} 个：两个端点 + 一个驻点）`)
const bestBtn = page.getByRole('button', { name: /走到最优解/ }).first()
await bestBtn.click()
await page.waitForTimeout(1200)
t = await insText()
expect(/已在最优点/.test(t), '动画走到最优解后读数显示「已在最优点」')

/* ----------------------------------------------------------------- 11 */
note('\n[11] 拖动游标：读数随位置变化')
const svgBox = await page.locator('.optchart__svg').boundingBox()
await page.mouse.move(svgBox.x + svgBox.width * 0.3, svgBox.y + svgBox.height * 0.5)
await page.mouse.down()
await page.mouse.move(svgBox.x + svgBox.width * 0.6, svgBox.y + svgBox.height * 0.5, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(700)
const afterDrag = await insText()
const dragX = Number((afterDrag.match(/x([\d.]+) cm/) || [])[1])
expect(Number.isFinite(dragX) && dragX > 3, `拖动后游标移动（x = ${dragX}）`)

/* ----------------------------------------------------------------- 12 */
note('\n[12] 显示开关：导函数叠加 / 可行域')
await page.getByRole('button', { name: '导函数', exact: true }).first().click()
await page.waitForTimeout(700)
expect((await page.locator('.optchart__derivative').count()) >= 1, '导函数曲线已叠加显示')
await page.getByRole('button', { name: '导函数', exact: true }).first().click()
await page.waitForTimeout(500)
expect((await page.locator('.optchart__derivative').count()) === 0, '再点一次可隐藏导函数')

await page.getByRole('button', { name: '可行域', exact: true }).first().click()
await page.waitForTimeout(600)
expect((await page.locator('.optchart__band').count()) === 0, '可行域阴影可隐藏')
await page.getByRole('button', { name: '可行域', exact: true }).first().click()
await page.waitForTimeout(500)

/* ----------------------------------------------------------------- 13 */
note('\n[13] 数据记录')
await page.getByRole('button', { name: /记录当前点/ }).first().click()
await page.waitForTimeout(400)
t = await insText()
expect(/1 行/.test(t), '记录一行后计数变成 1')

/* ----------------------------------------------------------------- 14 */
note('\n[14] 刷新后状态从 localStorage 恢复')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1400)
const afterReload = await insText()
expect(/盒子的最大体积|盒子/.test(afterReload), '刷新后仍停在同一案例')
expect(/3\.9237/.test(afterReload), '刷新后最优解仍在')

/* ----------------------------------------------------------------- 15 */
note('\n[15] 极端参数与退化判断')
// 纸板缩到最小时，最优剪角应当同步缩小（不是固定值），且仍然有解
await page.locator('.ins input[type="range"]').nth(0).fill('6')
await page.waitForTimeout(300)
await page.locator('.ins input[type="range"]').nth(1).fill('4')
await page.waitForTimeout(900)
t = await insText()
const tinyX = Number((t.match(/x\* = ([\d.]+)/) || [])[1])
expect(Number.isFinite(tinyX) && tinyX > 0 && tinyX <= 2, `小纸板 6×4 的最优剪角合理（${tinyX}，应 ≤ 2）`)
expect(!/退化/.test(await page.locator('.boxview__warn').textContent().catch(() => '')),
  '6×4 的纸板不是退化情形（不该报退化）')

// 圆柱：把容积调到最小，解析解仍然可用
await page.getByRole('button', { name: /圆柱的最省材料/ }).first().click()
await page.waitForTimeout(900)
const volSlider = page.locator('.ins input[type="range"]').nth(0)
await volSlider.fill('100')
await page.waitForTimeout(900)
t = await insText()
expect(/一致/.test(t), '小容积下解析解与数值优化仍一致')

await page.locator('.ins input[type="range"]').nth(0).fill('30')
await page.waitForTimeout(300)
await page.getByRole('button', { name: /盒子的最大体积/ }).first().click()
await page.waitForTimeout(800)

/* ----------------------------------------------------------------- 16 */
note('\n[16] 移动端视口不溢出')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(900)
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 2, `无横向溢出（${overflow}px）`)
await page.screenshot({ path: `${OUT}/v0.4.1-optimization-mobile.png` })
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(400)

/* ----------------------------------------------------------------- 17 */
note('\n[17] 已有五个实验不受影响')
for (const slug of ['function-plotter', 'riemann', 'accumulation', 'derivative-definition', 'kinematics']) {
  await page.goto(url(slug), { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const found = await page.locator('.stage__canvas svg, .board svg, .pane__board, .sim__svg, .triple__svg').count()
  expect(found > 0, `${slug} 正常渲染（${found} 个绘图节点）`)
}

/* ----------------------------------------------------------------- 18 */
note('\n[18] 运动学修复项在页面上仍然成立')
await page.goto(url('kinematics'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.getByRole('button', { name: /制动至停止/ }).first().click()
await page.waitForTimeout(1000)
const aSegs = await page.locator('polyline.triple__curve--a').count()
expect(aSegs === 2, `加速度曲线在 t* 处断开（${aSegs} 段）`)
const inPanel = await page.evaluate(() => {
  const svg = document.querySelector('.triple__svg')
  if (!svg) return 1
  const rects = [...svg.querySelectorAll('.triple__panel')].map((r) => ({
    y: Number(r.getAttribute('y')),
    h: Number(r.getAttribute('height'))
  }))
  let bad = 0
  ;[...svg.querySelectorAll('polyline')].forEach((poly, i) => {
    const box = rects[i]
    if (!box) return
    for (const pt of (poly.getAttribute('points') || '').trim().split(/\s+/)) {
      const y = Number(pt.split(',')[1])
      if (Number.isFinite(y) && (y < box.y - 1 || y > box.y + box.h + 1)) bad += 1
    }
  })
  return bad
})
expect(inPanel === 0, `三图所有点都在面板内（越界 ${inPanel} 个）`)

/* ----------------------------------------------------------------- 19 */
note('\n[19] 控制台无报错')
expect(errors.length === 0, `无控制台错误（${errors.length} 条）`)
if (errors.length) errors.slice(0, 10).forEach((e) => note(`    ${e}`))

await browser.close()

note(`\n结果：${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}`)
if (failures.length) {
  failures.forEach((f) => note(`  - ${f}`))
  process.exitCode = 1
}
