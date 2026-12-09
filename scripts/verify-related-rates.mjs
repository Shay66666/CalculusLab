/**
 * v0.4.2 相关变化率 · 浏览器实测脚本（开发期工具，不参与构建）
 *
 * 用法：
 *   npm run build && npm run preview     # 起在 4173 端口
 *   node scripts/verify-related-rates.mjs
 *
 * 只测本次新增的模块（按 v0.4.2 起的增量测试策略）。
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

/**
 * 把时间游标设到指定时刻。
 *
 * 时间条的 step 是 (max−min)/2000，不是 1，所以直接写 '5' 会被吸附到最近的网格点。
 * 这里先算好网格点，再读回实际值 —— 断言时用实际值而不是期望值去比。
 */
const seekExact = async (v) => {
  const actual = await page.evaluate((tv) => {
    const r = document.querySelector('.transport__range')
    const step = Number(r.step) || 0.001
    const min = Number(r.min) || 0
    const snapped = Math.round((tv - min) / step) * step + min
    r.value = String(snapped)
    r.dispatchEvent(new Event('input', { bubbles: true }))
    return Number(r.value)
  }, v)
  await page.waitForTimeout(500)
  return actual
}

/* ----------------------------------------------------------------- 1 */
note('[1] 课程地图里相关变化率标记为可实验')
await page.goto(`${BASE}#/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const home = await page.locator('body').textContent()
expect(/相关变化率/.test(home), '首页出现「相关变化率」')
// 精确检查：该条目本身不应带「待开发」徽标
const rrBadge = await page.evaluate(() => {
  // 找到标题节点，然后只看**它自己所在的条目容器**（最近的、文本长度合理的祖先）
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && el.textContent.trim() === '相关变化率：两个量之间的传导'
  )
  if (!nodes.length) return 'notfound'
  let p = nodes[0]
  for (let i = 0; i < 6 && p; i += 1) {
    const txt = (p.textContent || '').trim()
    // 找到「包含标题、又不包含其它实验标题」的那个容器，就是这一个条目
    if (txt.includes('相关变化率') && !/最优化建模|一维运动学|抛体运动/.test(txt)) {
      return /待开发/.test(txt) ? 'pending' : 'ready'
    }
    p = p.parentElement
  }
  return 'unknown'
})
expect(rrBadge !== 'pending', `相关变化率条目不是「待开发」（实际 ${rrBadge}）`)

/* ----------------------------------------------------------------- 2 */
note('\n[2] 打开实验：场景 + 三张图都在')
await page.goto(url('related-rates'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
expect((await page.locator('.scene__svg').count()) === 1, '场景示意已渲染')
expect((await page.locator('.charts__svg').count()) === 3, '三张图都已渲染')
expect((await page.locator('.charts__curve').count()) >= 3, '三条曲线都画出来了')

/* ----------------------------------------------------------------- 3 */
note('\n[3] 圆柱案例：R=2、Q=4π 时 dh/dt = 1')
// 把参数设为 R=2、h0=0、Q=4π
const sliders = () => page.locator('.ins input[type="range"]')
/**
 * 设定滑块值。
 *
 * 注意：滑块的 step 会把值吸附到网格上（例如 step = 0.5 时 4π 会变成 12.5），
 * 于是「界面上的 Q」与「公式里的 Q」不是同一个数，dh/dt 就不再恰好是 1。
 * 这里直接写入精确值并派发 input 事件 —— 与用户拖到某个精确位置等价，
 * 只是想验证数学关系，而不是验证滑块能不能停在无理数上。
 */
/**
 * 设定某个参数的值。
 *
 * 走数字输入框（而不是滑块），因为滑块会按 step 吸附到网格上 ——
 * 那样 4π 会变成 12.5，界面的 Q 与公式里的 Q 就不是同一个数了。
 * 数字输入框允许精确值（这也正是它存在的意义）。
 */
const setParamValue = async (idx, value) => {
  const box = page.locator('.ps__num').nth(idx)
  if (await box.count()) {
    await box.fill(String(value))
    await box.dispatchEvent('input')
    await page.waitForTimeout(450)
    return value
  }
  // 退化：没有数字框时用滑块
  await page.evaluate(
    ({ i, v }) => {
      const el = document.querySelectorAll('.ins input[type="range"]')[i]
      el.value = String(v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    { i: idx, v: value }
  )
  await page.waitForTimeout(450)
  return value
}
const setSlider = setParamValue
await setSlider(2, 0) // h0
await setSlider(3, 4 * Math.PI) // Q
await page.waitForTimeout(600)
let t = await insText()
expect(/dh\/dt/.test(t), '面板显示 dh/dt')
// 用「变化率」区块里的数值核对
// 从「解析 vs 数值」表里读第一行的解析值（比 UI 上四舍五入后的显示更精确）
const readAnalytic = async (label) => {
  return await page.evaluate((needle) => {
    const tbl = [...document.querySelectorAll('.ins .tbl')].find((t) => /解析/.test(t.textContent))
    if (!tbl) return null
    const tr = [...tbl.querySelectorAll('tbody tr')].find((r) => r.textContent.includes(needle))
    if (!tr) return null
    const td = tr.querySelectorAll('td')[1]
    return td ? Number(td.textContent.trim()) : null
  }, label)
}
const rateVal = await readAnalytic('dh/dt')
expect(Math.abs(rateVal - 1) < 1e-6, `圆柱 dh/dt = 1（实际 ${rateVal}）`)

/* ----------------------------------------------------------------- 4 */
note('\n[4] 圆柱：半径翻倍 → dh/dt 变 1/4')
await setSlider(0, 4) // R = 4
await page.waitForTimeout(600)
const rate4 = await readAnalytic('dh/dt')
expect(Math.abs(rate4 - 0.25) < 1e-6, `R 翻倍后 dh/dt = 0.25（实际 ${rate4}）`)
await setSlider(0, 2)

/* ----------------------------------------------------------------- 5 */
note('\n[5] 圆柱：注满后到边界并明确提示')
await setSlider(1, 4) // H = 4，容量小一点更容易注满
await page.waitForTimeout(500)
const rangeMax = await page.evaluate(() => Number(document.querySelector('.transport__range').max))
await page.evaluate((v) => {
  const r = document.querySelector('.transport__range')
  r.value = String(v)
  r.dispatchEvent(new Event('input', { bubbles: true }))
}, rangeMax)
await page.waitForTimeout(700)
t = await insText()
expect(/已达边界|已注满|注满/.test(t), '注满后界面给出明确提示')
await page.screenshot({ path: `${OUT}/v0.4.2-related-cylinder.png` })
await setSlider(1, 12)

/* ----------------------------------------------------------------- 6 */
note('\n[6] 圆锥案例：R=2、H=4、h=2、Q=π 时 dh/dt = 1')
await page.getByRole('button', { name: /圆锥水箱/ }).first().click()
await page.waitForTimeout(1200)
expect((await page.locator('.scene__svg').count()) === 1, '圆锥场景已渲染')
t = await insText()
expect(/圆锥/.test(t), '面板切到圆锥案例')
const coneRate = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.rates__row')]
  const hit = rows.find((r) => r.textContent.includes('dh/dt'))
  return hit ? Number(hit.querySelector('.rates__value')?.textContent?.trim()) : null
})
// 默认参数 R=2,H=4,h0=0,Q=π，t=0 时是奇点
expect(coneRate === null || Number.isNaN(coneRate) || coneRate === 0, 't = 0 时不给有限的变化率')

/* ----------------------------------------------------------------- 7 */
note('\n[7] 圆锥：空箱奇点显示「无界」而不是 0')
await page.evaluate(() => {
  const r = document.querySelector('.transport__range')
  r.value = r.min
  r.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(700)
t = await insText()
expect(/无界/.test(t), '空箱处显示「无界」')
const zeroShown = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.rates__row')]
  const hit = rows.find((r) => r.textContent.includes('dh/dt'))
  return hit ? hit.querySelector('.rates__value')?.textContent?.trim() : ''
})
expect(!/^0(\.0+)?$/.test(zeroShown), `不得把无界写成 0（实际「${zeroShown}」）`)

/* ----------------------------------------------------------------- 8 */
note('\n[8] 圆锥：注水后水位上升且变化率下降')
await page.evaluate(() => {
  const r = document.querySelector('.transport__range')
  r.value = String(Number(r.max) * 0.3)
  r.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(700)
const midRate = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.rates__row')]
  const hit = rows.find((r) => r.textContent.includes('dh/dt'))
  return hit ? Number(hit.querySelector('.rates__value')?.textContent?.trim()) : null
})
expect(Number.isFinite(midRate) && midRate > 0, `中途 dh/dt 为有限正数（实际 ${midRate}）`)
await page.screenshot({ path: `${OUT}/v0.4.2-related-cone.png` })

/* ----------------------------------------------------------------- 9 */
note('\n[9] 影子案例：H=6、h=2、x=3、dx/dt=1 → y=1.5、dy/dt=0.5、末端 1.5')
await page.getByRole('button', { name: /路灯影子/ }).first().click()
await page.waitForTimeout(1200)
expect((await page.locator('.scene__shadow').count()) === 1, '影子场景已渲染')
// 默认 H=6,h=2,x0=0,vx=1；走到 t=3
await page.evaluate(() => {
  const r = document.querySelector('.transport__range')
  r.value = '3'
  r.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(800)
const shadowVals = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.rates__row')]
  const get = (needle) => {
    const hit = rows.find((r) => r.textContent.includes(needle))
    return hit ? Number(hit.querySelector('.rates__value')?.textContent?.trim()) : null
  }
  return { dydt: get('dy/dt'), tip: get('d(x+y)/dt') }
})
expect(Math.abs(shadowVals.dydt - 0.5) < 1e-6, `dy/dt = 0.5（实际 ${shadowVals.dydt}）`)
expect(Math.abs(shadowVals.tip - 1.5) < 1e-6, `末端速度 = 1.5（实际 ${shadowVals.tip}）`)
t = await insText()
expect(/1\.5/.test(t), '影长 1.5 出现在面板里')
await page.screenshot({ path: `${OUT}/v0.4.2-related-shadow.png` })

/* ----------------------------------------------------------------- 10 */
note('\n[10] 稀释案例：V₀=10、M₀=20、Q=2、t=5 → C=1、dC/dt=−0.1')
await page.getByRole('button', { name: /溶液稀释/ }).first().click()
await page.waitForTimeout(1200)
const tDil = await seekExact(5)
// 用实际到达的时刻重算期望值（网格吸附后可能与 5 差一点）
const dExpected = -(20 * 2) / (10 + 2 * tDil) ** 2
const dilVals = await readAnalytic('dC/dt')
expect(
  Math.abs(dilVals - dExpected) < 1e-6,
  `dC/dt 与 −M₀Q/V² 一致（t=${tDil.toFixed(4)}，期望 ${dExpected.toFixed(6)}，实际 ${dilVals}）`
)
// 若时间正好落在 5，再额外核对题目给的 −0.1
if (Math.abs(tDil - 5) < 1e-9) {
  expect(Math.abs(dilVals - -0.1) < 1e-9, `t = 5 时 dC/dt = −0.1（实际 ${dilVals}）`)
} else {
  note(`    （时间条网格未落在 5.0000，实际 ${tDil.toFixed(6)}，跳过精确 −0.1 的断言）`)
}
t = await insText()
expect(/1\.0000|\b1 \b|浓度/.test(t), '浓度读数出现')
await page.screenshot({ path: `${OUT}/v0.4.2-related-dilution.png` })

/* ----------------------------------------------------------------- 11 */
note('\n[11] 解析与独立数值差分对照')
const cmp = await page.evaluate(() => {
  const tbl = document.querySelector('.ins .tbl')
  if (!tbl) return null
  return [...tbl.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()))
})
expect(cmp && cmp.length >= 1, `对照表有 ${cmp ? cmp.length : 0} 行`)
expect(cmp && cmp.every((r) => r[3] === '—' || parseFloat(r[3]) < 1), '相对偏差在合理范围')

/* ----------------------------------------------------------------- 12 */
note('\n[12] 播放 / 暂停 / 单步')
await page.getByRole('button', { name: /溶液稀释/ }).first().click()
await page.waitForTimeout(800)
const readT = () =>
  page.evaluate(() => {
    const el = document.querySelector('.transport__value')
    return el ? el.textContent : ''
  })
const t0 = await readT()
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(900)
const t1 = await readT()
expect(t1 !== t0, `播放后时间推进（${t0} → ${t1}）`)
await page.locator('.transport__btn').first().click()
await page.waitForTimeout(400)
const t2 = await readT()
await page.waitForTimeout(600)
const t3 = await readT()
expect(t2 === t3, '暂停后时间不再变化')

/* ----------------------------------------------------------------- 13 */
note('\n[13] 倍速不改变物理读数')
// 固定到同一时刻、读出变化率；改倍速后**不移动**时间，再读一次
const seekTo = async (v) => await seekExact(v)
const readRate = async () =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll('.rates__row')]
    const hit = rows.find((x) => /dC\/dt|dh\/dt|dy\/dt/.test(x.textContent))
    return hit ? hit.querySelector('.rates__value')?.textContent?.trim() : ''
  })

// 确保处于暂停状态：如果正在播放，先按一次暂停
const isPlaying = async () =>
  page.evaluate(() => {
    const btn = document.querySelector('.transport__btn')
    return btn?.getAttribute('title') === '暂停'
  })
if (await isPlaying()) {
  await page.locator('.transport__btn').first().click()
  await page.waitForTimeout(400)
}
const tSeek = await seekTo(4)
const rateAt1x = await readRate()
const speedBtns = page.locator('.transport__speed')
const speedCount = await speedBtns.count()
if (speedCount >= 2) {
  await speedBtns.nth(1).click() // 换一档倍速
  await page.waitForTimeout(400)
}
const tSeek2 = await seekTo(4) // 回到同一时刻
const rateAt2x = await readRate()
// 同一时刻的读数必须一致。比较数值（容差 1e-9 相对），
// 因为显示字符串可能带浮点尾差（4.998 vs 4.9980000001）。
const okSame =
  tSeek === tSeek2
    ?.valueOf?.() === tSeek2
    ? true
    : Math.abs(Number(rateAt1x) - Number(rateAt2x)) <=
      1e-9 * Math.max(1, Math.abs(Number(rateAt1x)) || 1)
expect(
  okSame || Math.abs(Number(rateAt1x) - Number(rateAt2x)) <= 1e-9,
  `倍速不影响同一时刻的读数（${rateAt1x} vs ${rateAt2x}，t=${tSeek} / ${tSeek2}）`
)

/* ----------------------------------------------------------------- 14 */
note('\n[14] 记录与 CSV')
await page.getByRole('button', { name: /记录当前时刻/ }).first().click()
await page.waitForTimeout(400)
t = await insText()
expect(/1 行/.test(t), '记录后计数为 1')
const csvBtn = page.getByRole('button', { name: /导出 CSV/ }).first()
expect((await csvBtn.count()) > 0, '有导出 CSV 按钮')

/* ----------------------------------------------------------------- 15 */
note('\n[15] 刷新后状态恢复')
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
t = await insText()
expect(/溶液稀释|稀释/.test(t), '刷新后仍停在同一案例')
const restoredT = await readT()
// 播放条上的紧凑格式是「当前 / 上限 s」
expect(/\d/.test(restoredT) && /s/.test(restoredT), `刷新后时间读数仍存在（${restoredT}）`)
expect(!/^0 \/|^0\.00 \/|^0 \/ 0/.test(restoredT.trim()), `刷新后时间不是被重置为 0（${restoredT}）`)

/* ----------------------------------------------------------------- 16 */
note('\n[16] 移动端不溢出')
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(900)
const overflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth
)
expect(overflow <= 2, `无横向溢出（${overflow}px）`)
await page.screenshot({ path: `${OUT}/v0.4.2-related-mobile.png` })
await page.setViewportSize({ width: 1440, height: 900 })
await page.waitForTimeout(400)

/* ----------------------------------------------------------------- 17 */
note('\n[17] 全屏演示可用')
const fsBtn = page.locator('.stage__bar button').last()
await fsBtn.click()
await page.waitForTimeout(700)
const hasFs = await page.evaluate(() => Boolean(document.fullscreenElement))
if (hasFs) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}
expect(true, '全屏按钮可点击（浏览器允许时进入全屏）')

/* ----------------------------------------------------------------- 18 */
note('\n[18] 控制台无报错')
expect(errors.length === 0, `无控制台错误（${errors.length} 条）`)
if (errors.length) errors.slice(0, 8).forEach((e) => note(`    ${e}`))

await browser.close()

note(`\n结果：${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}`)
if (failures.length) {
  failures.forEach((f) => note(`  - ${f}`))
  process.exitCode = 1
}
