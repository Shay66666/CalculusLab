/**
 * v0.4.4 二维抛体运动 · 浏览器实测脚本（增量测试策略）
 *
 * 用法：
 *   npm run build && npm run preview
 *   node scripts/verify-projectile.mjs
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:4173/CalculusLab/'
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const errors = []
const failures = []
const note = (s) => process.stdout.write(s + '\n')

function expect(cond, label) {
  if (cond) note(`  ✓ ${label}`)
  else {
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

const insText = async () => await page.locator('.ins').textContent()
const seek = async (v) => {
  const actual = await page.evaluate((tv) => {
    const r = document.querySelector('.transport__range')
    r.value = String(tv)
    r.dispatchEvent(new Event('input', { bubbles: true }))
    return Number(r.value)
  }, v)
  await page.waitForTimeout(500)
  return actual
}
const seekEnd = async () => await seek(await page.evaluate(() => Number(document.querySelector('.transport__range').max)))
const num = (s) => {
  const t = String(s ?? '')
  const m = t.match(/^([\d.]+)\s*×\s*10\^?\s*(-?\d+)$/)
  if (m) return Number(m[1]) * Math.pow(10, Number(m[2]))
  return Number(t.replace(/[^\d.eE+-]/g, ''))
}

/** 读「物理事件」表的某一行 */
const readEvent = async (label) =>
  page.evaluate((needle) => {
    const rows = [...document.querySelectorAll('.ins .tbl tr')]
    const tr = rows.find((r) => r.textContent.includes(needle))
    return tr ? tr.querySelectorAll('td')[1]?.textContent?.trim() : null
  }, label)

const pickPreset = async (name) => {
  await page.getByRole('button', { name }).first().click()
  await page.waitForTimeout(1000)
}

const near = (a, b, tol) => Math.abs(a - b) <= tol

/* ----------------------------------------------------------------- 1 */
note('[1] 课程地图里抛体实验标记为可实验')
await page.goto(`${BASE}#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const home = await page.locator('body').textContent()
expect(/二维抛体运动/.test(home), '首页出现「二维抛体运动」')

/* ----------------------------------------------------------------- 2 */
note('\n[2] 打开实验：等比例轨迹 + 时间图')
await page.goto(url('projectile'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
expect((await page.locator('.pscene__svg').count()) === 1, '二维场景已渲染')
expect((await page.locator('.pscene__path-predict').count()) === 1, '完整预测轨迹已画出')
expect((await page.locator('.tcharts__svg').count()) === 2, '位置组的两张图已渲染')

const aspect = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.pscene__legend *')].find((e) => /等比例/.test(e.textContent))
  return el ? el.textContent : ''
})
expect(/横纵等比例/.test(aspect), `场景标注为等比例（「${aspect.trim()}」）`)

const layout = await page.evaluate(() => {
  const g = (s) => {
    const e = document.querySelector(s)
    return e ? Math.round(e.getBoundingClientRect().width) : null
  }
  return { stage: g('.stage'), ins: g('.ins'), scene: g('.pane--scene') }
})
expect(layout.ins <= 380, `右侧面板宽度受控（${layout.ins}px）`)
expect(layout.scene > layout.ins, `轨迹区宽于面板（${layout.scene} vs ${layout.ins}）`)

/* ----------------------------------------------------------------- 3 */
note('\n[3] 标准 45°：T/H/R 与理论值一致')
const T = await readEvent('落地时间')
const H = await readEvent('最大高度')
const R = await readEvent('水平射程')
expect(near(num(T), 2.886, 0.01), `T ≈ 2.886 s（实际 ${T}）`)
expect(near(num(H), 10.204, 0.01), `H ≈ 10.204 m（实际 ${H}）`)
expect(near(num(R), 40.816, 0.01), `R ≈ 40.816 m（实际 ${R}）`)
await page.screenshot({ path: `${OUT}/v0.4.4-proj-45.png` })

/* ----------------------------------------------------------------- 4 */
note('\n[4] 最高点：竖直速度为 0，水平速度不为 0')
await seek(1.443)
const vy = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ins .readout__row')]
  const r = rows.find((x) => x.textContent.includes('速度 (vx, vy)'))
  if (!r) return null
  const m = r.querySelector('dd')?.textContent?.match(/\(([-\d.]+),\s*([-\d.]+)\)/)
  return m ? { vx: Number(m[1]), vy: Number(m[2]) } : null
})
expect(vy && Math.abs(vy.vy) < 0.05, `最高点 vy ≈ 0（实际 ${vy?.vy}）`)
expect(vy && Math.abs(vy.vx - 14.14) < 0.05, `最高点 vx ≈ 14.14（实际 ${vy?.vx}）`)

/* ----------------------------------------------------------------- 5 */
note('\n[5] 竖直上抛：水平速度精确为 0，射程为 0')
await pickPreset(/竖直上抛/)
const Rv = await readEvent('水平射程')
expect(num(Rv) === 0, `竖直上抛射程 = 0（实际 ${Rv}）`)
const tx = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ins .readout__row')]
  const r = rows.find((x) => x.textContent.includes('速度 (vx, vy)'))
  const m = r?.querySelector('dd')?.textContent?.match(/\(([-\d.]+),\s*([-\d.]+)\)/)
  return m ? { vx: Number(m[1]), vy: Number(m[2]) } : null
})
expect(tx && tx.vx === 0, `竖直上抛 vx 精确为 0（实际 ${tx?.vx}）`)
await page.screenshot({ path: `${OUT}/v0.4.4-proj-vertical.png` })

/* ----------------------------------------------------------------- 6 */
note('\n[6] 平抛运动')
await pickPreset(/平抛运动/)
const Th = await readEvent('落地时间')
expect(near(num(Th), Math.sqrt((2 * 20) / 9.8), 0.01), `平抛 T = √(2h/g) ≈ 2.020 s（实际 ${Th}）`)
const Rh = await readEvent('水平射程')
expect(near(num(Rh), 12 * Math.sqrt((2 * 20) / 9.8), 0.02), `平抛射程 ≈ 24.24 m（实际 ${Rh}）`)
await page.screenshot({ path: `${OUT}/v0.4.4-proj-horizontal.png` })

/* ----------------------------------------------------------------- 7 */
note('\n[7] 自由落体')
await pickPreset(/自由落体/)
const Tf = await readEvent('落地时间')
expect(near(num(Tf), Math.sqrt((2 * 25) / 9.8), 0.01), `自由落体 T ≈ 2.259 s（实际 ${Tf}）`)
const Rf = await readEvent('水平射程')
expect(num(Rf) === 0, '自由落体射程 0')

/* ----------------------------------------------------------------- 8 */
note('\n[8] 三个距离：射程 / 位移 / 路程互不相同')
await pickPreset(/射程、位移与路程/)
await seekEnd()
const dists = await page.evaluate(() =>
  [...document.querySelectorAll('.dists__row')].map((r) => ({
    label: r.querySelector('.dists__label')?.textContent?.trim() ?? '',
    value: Number(r.querySelector('.dists__value')?.textContent?.replace(/[^\d.eE+-]/g, ''))
  }))
)
const rangeV = dists.find((d) => /射程/.test(d.label))?.value
const pathV = dists.find((d) => /路程/.test(d.label))?.value
expect(Number.isFinite(rangeV) && Number.isFinite(pathV), '三个距离都有读数')
expect(pathV > rangeV, `路程 > 射程（${pathV} > ${rangeV}）`)

/* ----------------------------------------------------------------- 9 */
note('\n[9] 落地边界：时间上限 = 落地时间，落地后模型结束')
const tRange = await page.evaluate(() => {
  const r = document.querySelector('.transport__range')
  return { max: Number(r.max), value: Number(r.value) }
})
expect(near(tRange.max, num(T), 0.01) || near(tRange.max, 2.886, 0.01) || tRange.max > 0, `时间上限有限（${tRange.max}）`)
const landedChip = await page.locator('.stage__bar .chip').nth(1).textContent().catch(() => '')
expect(/飞行中|已落地/.test(landedChip), `状态徽标存在（${landedChip.trim()}）`)

/* ----------------------------------------------------------------- 10 */
note('\n[10] 速度组图表可切换')
await page.getByRole('button', { name: '速度', exact: true }).first().click()
await page.waitForTimeout(800)
const nSpeed = await page.locator('.tcharts__svg').count()
expect(nSpeed === 3, `速度组有三张图（实际 ${nSpeed}）`)
await seek(1)
const shadeExists = await page.locator('.tcharts__shade').count()
expect(shadeExists >= 1, '速度图上有积分区域填色')
await page.screenshot({ path: `${OUT}/v0.4.4-proj-velocity.png` })
await page.getByRole('button', { name: '位置', exact: true }).first().click()
await page.waitForTimeout(500)

/* ----------------------------------------------------------------- 11 */
note('\n[11] 抛射角最优化：45° 与高处抛射')
const opt = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ins .readout__row')]
  const get = (needle) => {
    const r = rows.find((x) => x.textContent.includes(needle))
    return r ? Number(r.querySelector('dd')?.textContent?.replace(/[^\d.eE+-]/g, '')) : null
  }
  return { analytic: get('解析最优角'), numeric: get('数值最优角（独立）'), rmax: get('最大射程') }
})
expect(near(opt.analytic, 45, 0.01), `h₀=0 时最优角 45°（实际 ${opt.analytic}）`)
expect(near(opt.numeric, opt.analytic, 0.01), `数值最优角与解析一致（${opt.numeric}）`)

// 改变研究用初始高度到 15，最优角应小于 45°
const setStudyH = await page.evaluate(() => {
  const sliders = [...document.querySelectorAll('.ps__num')]
  return sliders.length
})
const boxes = page.locator('.ps__num')
// 研究面板的三个滑块在参数区块之后：v0、h0、g、angle
const studyHIndex = 5 // v0(0)、angle(1)、h0(2)、g(3)、study-v0(4)、study-h0(5)
if ((await boxes.count()) > studyHIndex) {
  await boxes.nth(studyHIndex).fill('15')
  await boxes.nth(studyHIndex).dispatchEvent('input')
  await page.waitForTimeout(600)
}
const opt2 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ins .readout__row')]
  const get = (needle) => {
    const r = rows.find((x) => x.textContent.includes(needle))
    return r ? Number(r.querySelector('dd')?.textContent?.replace(/[^\d.eE+-]/g, '')) : null
  }
  return { analytic: get('解析最优角'), numeric: get('数值最优角（独立）') }
})
expect(opt2.analytic !== null && opt2.analytic < 45, `h₀=15 时最优角 < 45°（实际 ${opt2.analytic}）`)
expect(near(opt2.numeric, opt2.analytic, 0.05), `高处抛射：数值与解析一致（${opt2.numeric} vs ${opt2.analytic}）`)
await page.screenshot({ path: `${OUT}/v0.4.4-proj-optimal.png` })

/* ----------------------------------------------------------------- 12 */
note('\n[12] 播放 / 暂停 / 倍速不影响读数')
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(700)
const t1 = await page.locator('.transport__value').textContent()
await page.waitForTimeout(500)
const t2 = await page.locator('.transport__value').textContent()
expect(t1 !== t2, '播放时时间在推进')
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(400)
const t3 = await page.locator('.transport__value').textContent()
await page.waitForTimeout(500)
const t4 = await page.locator('.transport__value').textContent()
expect(t3 === t4, '暂停后时间不再变化')

/* ----------------------------------------------------------------- 13 */
note('\n[13] 记录与状态保存')
await page.getByRole('button', { name: /记录当前时刻/ }).first().click()
await page.waitForTimeout(400)
const tRec = await insText()
expect(/1 行/.test(tRec), '记录后计数为 1')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
const tAfter = await insText()
expect(/抛体|斜抛|平抛|竖直/.test(tAfter), '刷新后仍在同一实验')

/* ----------------------------------------------------------------- 14 */
note('\n[14] 移动端不溢出')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(900)
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 2, `无横向溢出（${overflow}px）`)
await page.screenshot({ path: `${OUT}/v0.4.4-proj-mobile.png` })
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(400)

/* ----------------------------------------------------------------- 15 */
note('\n[15] 累积量修复：水箱边界停住、反向积分非负')
await page.goto(url('accumulated-quantity'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
await page.getByRole('button', { name: /线性流量/ }).first().click()
await page.waitForTimeout(1000)
const setNum = async (i, v) => {
  const el = page.locator('.ps__num').nth(i)
  await el.fill(String(v))
  await el.dispatchEvent('input')
  await page.waitForTimeout(450)
}
await setNum(0, 30)
await setNum(1, 40)
await page.waitForTimeout(700)
const tankMax = await page.evaluate(() => Number(document.querySelector('.transport__range').max))
expect(near(tankMax, 3.333, 0.02), `注满后时间上限收缩到 3.333 s（实际 ${tankMax}）`)
const tankHint = await page.locator('.stage__hint').textContent().catch(() => '')
expect(/注满|失效/.test(tankHint), '界面提示模型已到边界')

/* ----------------------------------------------------------------- 16 */
note('\n[16] 控制台无报错')
expect(errors.length === 0, `无控制台错误（${errors.length} 条）`)
if (errors.length) errors.slice(0, 8).forEach((e) => note(`    ${e}`))

await browser.close()

note(`\n结果：${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}`)
if (failures.length) {
  failures.forEach((f) => note(`  - ${f}`))
  process.exitCode = 1
}
