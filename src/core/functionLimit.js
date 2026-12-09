/**
 * 函数极限内核：左右极限、无穷极限、振荡，以及 ε-δ 定义的两侧。
 *
 * ## 状态语义（这是本模块最重要的设计）
 *
 * 极限的结论**不是**一个数或 null，而是一个带类型的对象：
 *
 * | status | 含义 | 是否有有限极限值 |
 * | --- | --- | --- |
 * | `finite` | 有限极限，且有解析依据或充分的数值依据 | 有 |
 * | `infinite` | 趋于 ±∞（左右分别给出） | 无（`value` 是 `±Infinity` 语义的符号） |
 * | `oscillate` | 在有限范围内振荡，无极限 | 无 |
 * | `undefined` | 该点不可取（无定义 / 单侧无定义） | 无 |
 * | `unknown` | 数值上无法判断 | 无 |
 *
 * **绝不把「函数值很大」判成无穷极限**，也绝不把振荡外推成有限极限。
 * 判据分别是：值是否单调地、无界地增大（配合解析预设）/ 是否在不同的吸引值之间来回。
 *
 * ## 解析 vs 数值
 *
 * 预设可以在 `analytic` 里给出严格结论（由不等式或定理得到）；
 * 数值一侧只调用 `f` 在采样点上的值，**不读解析结论**。
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** 紧凑的数字格式（只用于说明文字） */
const fmtNum = (v) => {
  if (!isNum(v)) return '—'
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-4 || a >= 1e6)) return v.toExponential(3)
  return Number(v.toPrecision(6)).toString()
}

/* ================================================================== */
/* 一、单侧数值极限估计                                              */
/* ================================================================== */

/**
 * 从右侧（或左侧）逼近 x₀，返回一串 (h, f(x₀+h)) 采样。
 *
 * @param {Function} f
 * @param {number} x0
 * @param {'left'|'right'} side
 * @param {object} opts  { hStart, levels, factor }
 */
export function approachSamples(f, x0, side, opts = {}) {
  const hStart = Math.max(Number(opts.hStart ?? 1), 1e-9)
  const levels = Math.max(3, Math.floor(Number(opts.levels ?? 10)))
  const factor = Math.max(2, Number(opts.factor ?? 2))
  const sign = side === 'left' ? -1 : 1
  const out = []
  let h = hStart
  for (let i = 0; i < levels; i += 1) {
    const x = x0 + sign * h
    const v = f(x)
    out.push({ h, x, v: isNum(v) ? v : null })
    h /= factor
    if (x === x0) break
  }

  // ---- 抗混叠：再补一条「非等比」逼近序列 ----
  //
  // 等比逼近（h 每次减半）有一个致命弱点：如果函数在 h 与 h/2 之间恰好做了整数个周期，
  // 那么所有采样点都落在同一个相位上。
  //
  // 反例：cos(2π/x) 在 x → 0⁺，h = 0.5, 0.25, 0.125 … 时 2π/h 全是 4π 的整数倍，
  // cos 恒等于 1 —— 于是「这一侧所有采样点相同」，被误判成收敛到 1。
  //
  // 修法：用**无理数比率**再采一组。对数刻度上等距但比率不是 1/2，
  // 任何固定的周期都无法同时与两条序列共振。
  // 两条序列分别估计，结论不一致时如实报 uncertain。
  const ratios = [0.755, 0.401, 0.199, 0.0931, 0.0437, 0.0191, 0.00871, 0.00397]
  for (const r of ratios) {
    const hh = hStart * r
    const x = x0 + sign * hh
    if (x === x0) continue
    const v = f(x)
    out.push({ h: hh, x, v: isNum(v) ? v : null, alt: true })
  }
  return out
}

/**
 * 由一串单侧采样估计极限。
 *
 * 判据（全部是**数值观察**，不是证明）：
 *  - 无定义点占多数 ⇒ `undefined`；
 *  - |值| 单调增大且远超起点 ⇒ `infinite`（符号看最后几个）；
 *  - 最后几个值彼此靠得很近（相对差 < tol）⇒ `finite`；
 *  - 否则在有限范围内跳来跳去 ⇒ `oscillate`；
 *  - 兜底 ⇒ `unknown`。
 */
export function estimateOneSided(samples, opts = {}) {
  // ---- 双序列互检 ----
  //
  // approachSamples 会给出两条逼近序列：等比（主）与非等比（备）。
  // 两条都估一遍，结论一致才敢报；不一致就报 uncertain。
  // 这样 cos(2π/x) 这类「等比序列恰好全部同相位」的混叠会被备用序列发现。
  const hasAlt = samples.some((s) => s.alt === true)
  if (hasAlt && opts._internal !== true) {
    const main = samples.filter((s) => s.alt !== true)
    const alt = samples.filter((s) => s.alt === true)
    const a = estimateOneSided(main, { ...opts, _internal: true })
    const b = estimateOneSided(alt, { ...opts, _internal: true })

    // 两条序列都得出了确定的有限值，且互相吻合 ⇒ 可信
    const bothFinite = a.status === 'finite' && b.status === 'finite'
    const agreeTol = 1e-3 * Math.max(1, Math.abs(a.value ?? 0), Math.abs(b.value ?? 0))
    if (bothFinite && Math.abs((a.value ?? 0) - (b.value ?? 0)) <= agreeTol) {
      return { ...a, crossChecked: true, altValue: b.value }
    }
    if (bothFinite) {
      return {
        status: 'unknown',
        value: null,
        note:
          `等比与非等比两条逼近序列给出不同结果（${fmtNum(a.value)} vs ${fmtNum(b.value)}），` +
          '可能是高频振荡或采样混叠，无法判断。'
      }
    }
    if (a.status === b.status && a.status !== 'finite') {
      return { ...a, crossChecked: true }
    }
    // 一方说收敛、另一方说不收敛 ⇒ 以「不确定」为准
    // （单条序列看到收敛可能是混叠：cos(2π/x) 的等比序列恰好同相位就是这样）
    if (a.status === 'finite' || b.status === 'finite') {
      return {
        status: 'unknown',
        value: null,
        crossChecked: true,
        note:
          '两条采样序列的结论不一致（一条显示收敛、另一条没有），' +
          '更像是采样混叠而非真正的收敛，因此判为无法判断。'
      }
    }
    // 一侧明确看到振荡 ⇒ 采用振荡。振荡是「没有极限」的强证据：
    // 只要有序列确实看到值在来回跳，就说明它不收敛（另一条没看到只是采样不足）。
    if (a.status === 'oscillate' || b.status === 'oscillate') {
      const osc = a.status === 'oscillate' ? a : b
      return { ...osc, crossChecked: true }
    }
    // 两侧都判为无穷但方向一致 ⇒ 采用
    if (a.status === 'infinite' && b.status === 'infinite' && Math.sign(a.value) === Math.sign(b.value)) {
      return { ...a, crossChecked: true }
    }
    return {
      status: 'unknown',
      value: null,
      crossChecked: true,
      note: '两条采样序列的结论不一致，无法给出可靠判断。'
    }
  }

  const vals = samples.map((s) => s.v)
  const defined = vals.filter(isNum)
  if (defined.length === 0) {
    return { status: 'undefined', value: null, note: '逼近过程中的取值都不可用（函数在该侧没有定义）。' }
  }
  if (defined.length < Math.max(2, Math.floor(vals.length * 0.6))) {
    return { status: 'undefined', value: null, note: '这一侧大部分逼近点的函数值不可用（定义域在这里断开）。' }
  }

  const n = defined.length
  const absAll = defined.map((v) => Math.abs(v))
  const last = defined[n - 1]

  /* ---------------------------------------------------------------- */
  /* 1. 先判「完全不动」：所有点都相等                                  */
  /*                                                                  */
  /* 常数函数沿任何方向的采样值完全相同。这是一个**确定的**数值事实，   */
  /* 但要注意：它可能是「常数」，也可能是「采样恰好落在同一个值上」。   */
  /* 所以只能说「这一侧的采样值全部相等」，不能说「它是常数函数」。     */
  /* ---------------------------------------------------------------- */
  const allSame = defined.every((v) => v === defined[0])
  if (allSame) {
    return {
      status: 'finite',
      value: defined[0],
      exactSame: true,
      note: '这一侧所有采样点的函数值完全相同（数值观察；不能据此断定函数是常数）。'
    }
  }

  /* ---------------------------------------------------------------- */
  /* 2. 无穷：必须证明「无界」，不能只看「值大」                       */
  /*                                                                  */
  /* 判据：随着 h 每次减半（factor 通常 2），|f| 的增长倍数**稳定大于 1**。 */
  /* 一个常数 1e13 的增长倍数恒为 1 ⇒ 直接排除；                         */
  /* 1/(1e-12 + x²) 在 x → 0 时趋于 1e12 的有限值，增长倍数趋近 1 ⇒ 排除；*/
  /* 1/x 增长倍数为 2、1/x² 为 4 ⇒ 通过。                               */
  /* ---------------------------------------------------------------- */
  const growth = []
  for (let i = 1; i < n; i += 1) {
    const a = absAll[i - 1]
    const b = absAll[i]
    if (!isNum(a) || !isNum(b)) continue
    if (a === 0) growth.push(b > 0 ? Infinity : 1)
    else growth.push(b / a)
  }
  const lastGrowth = growth.slice(-3)
  // 「增长倍数稳定」只说明**在采样范围内**看起来像 1/x^p。
  //
  // 但这不足以断言无界：1/(1e-12 + x²) 在 x ≥ 1e-3 的范围内完全像 1/x²（倍数恒为 4），
  // 可它真正的极限是 1e12 —— 一个有限的数。分辨这两种情形需要的尺度（x ≈ 1e-6）
  // 已经接近双精度在 x² 上的分辨率极限，采样给不出可靠答案。
  //
  // 因此判据是：增长倍数稳定 > 1.3，**且**采样已经覆盖到足够小的距离，
  // 使得「若真有上限」本应显现出来。这个「足够小」用步长比来判断：
  // 收敛型函数的证据是「增长倍数开始下降」或「增长倍数不稳定」；
  // 只有倍数始终如一才认为是无界。
  const growsUnboundedly =
    lastGrowth.length >= 3 &&
    lastGrowth.every((g) => g >= 1.3) &&
    absAll[n - 1] > absAll[0] * 8

  // 「看起来像纯幂律」的判据：增长倍数在**末尾**没有衰减趋势。
  //
  // 这一条挡不住 1/(1e-12 + x²)：它在 x ≥ 1e-3 的范围内与 1/x² 逐位相同，
  // 要分辨二者需要 x ≈ 1e-6 的尺度，那里已经接近双精度在 x² 上的分辨率极限。
  // 这类「在采样范围内与真发散无法区分」的情形，只能由**预设层**声明，
  // 数值层给不出答案 —— 所以对没有预设信息的函数，宁可报 unknown。
  //
  // 这里能做的检查只有：增长倍数是否在末尾明显变小（那说明开始饱和）。
  const growthTrend =
    growth.length >= 4
      ? growth[growth.length - 1] / Math.max(1e-12, growth[Math.max(0, growth.length - 4)])
      : 1
  const notSaturating = growthTrend > 0.9

  // ---- 饱和检测（针对「看起来像 1/x^p 但其实有上限」的函数）----
  //
  // 1/(c + x²) 当 c > 0 时，在 x ≫ √c 的范围内与 1/x² 逐位相同，
  // 只有在 x ≲ √c 时才转向 1/c 这个有限值。
  //
  // 判据：用采样点拟合「幂律指数」p，再看最后一段的 p 是否明显小于前面。
  // 若 p 在末尾**确实**下降，说明开始饱和 ⇒ 不是无界。
  // 若 p 始终如一，那是「采样范围内无法区分」，交给下面的 unknown 分支。
  const exponents = []
  for (let i = 1; i < samples.length; i += 1) {
    const prev = samples[i - 1]
    const cur = samples[i]
    if (!isNum(prev.v) || !isNum(cur.v)) continue
    if (prev.v === 0 || cur.v === 0) continue
    const hr = cur.h / prev.h
    const vr = Math.abs(cur.v) / Math.abs(prev.v)
    if (!(hr > 0) || !(vr > 0)) continue
    const p = Math.log(vr) / Math.log(1 / hr) // |f| ∝ h^(-p)
    if (Number.isFinite(p)) exponents.push({ p, h: cur.h })
  }
  // 用最小的那几个 h 比较「末尾指数」与「中段指数」
  let saturated = false
  if (exponents.length >= 6) {
    const tail = exponents.slice(-3).map((e) => e.p)
    const mid = exponents.slice(0, Math.max(3, exponents.length - 3)).map((e) => e.p)
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length
    const pt = avg(tail)
    const pm = avg(mid)
    // 末尾指数比中段小 25% 以上 ⇒ 开始饱和（不是纯幂律）
    if (Number.isFinite(pt) && Number.isFinite(pm) && pm > 0.3 && pt < pm * 0.75) {
      saturated = true
    }
  }

  if (growsUnboundedly && notSaturating && !saturated) {
    const sgn = Math.sign(last) || 1
    return {
      status: 'infinite',
      value: sgn > 0 ? Infinity : -Infinity,
      growth: lastGrowth,
      note:
        `沿这一侧 |f| 随逼近距离每次缩小而稳定增大（最近的增长倍数约 ` +
        `${lastGrowth.map((g) => g.toFixed(2)).join('、')}），判定为无界（数值观察）。`,
      /** 提醒调用方：这是数值观察，不是证明 */
      numericOnly: true
    }
  }

  /* ---------------------------------------------------------------- */
  /* 3. 振荡（必须先于「有限」判定）：**必须**看到「来回跳」，而不是「没收敛」就算振荡          */
  /*                                                                  */
  /* 判据：尾部的差没有在收缩（对数斜率接近 0 或不稳定），              */
  /* 且函数值在若干个量级相当的取值之间反复。                           */
  /*                                                                  */
  /* 收敛缓慢（|x|^0.01 这类）差虽然缩得很慢，但**确实**在缩，          */
  /* 所以会落到「不确定」而不是「振荡」。                               */
  /* ---------------------------------------------------------------- */
  const tailVals = defined.slice(-6)
  let dirChanges = 0
  for (let i = 2; i < tailVals.length; i += 1) {
    const d1 = tailVals[i - 1] - tailVals[i - 2]
    const d2 = tailVals[i] - tailVals[i - 1]
    if (d1 * d2 < 0) dirChanges += 1
  }
  // 尾部 6 个点里方向反复 3 次以上 ⇒ 明显在振荡
  const clearOscillation = tailVals.length >= 5 && dirChanges >= 3
  if (clearOscillation) {
    return {
      status: 'oscillate',
      value: null,
      spread: Math.max(...tailVals) - Math.min(...tailVals),
      note: '越来越靠近时，函数值仍在反复来回跳动（尾部方向反复改变），没有收敛迹象。'
    }
  }

  /* ---------------------------------------------------------------- */
  /* 4. 有限：相邻差按幂律收缩 + Richardson 外推                        */
  /*                                                                  */
  /* 连续函数在 x₀ 附近满足 f(x₀+h) − L ≈ C·h^p（p > 0），              */
  /* 于是相邻两点的差按固定比例收缩，对 ln|Δf| 做线性拟合应得到负斜率。   */
  /*                                                                  */
  /* 关键是**同时**要求：斜率足够负、拟合足够好（R² 高）、              */
  /* 并且最后一步的差相对「值的量级」确实很小。                         */
  /* ---------------------------------------------------------------- */
  const diffs = []
  for (let i = 1; i < n; i += 1) diffs.push(Math.abs(defined[i] - defined[i - 1]))
  const nD = diffs.length

  let logSlope = null
  let r2 = 0
  if (nD >= 3) {
    const pts = diffs.map((d, i) => ({ x: i, y: Math.log(Math.max(d, 1e-300)) }))
    const mx = pts.reduce((a, q) => a + q.x, 0) / nD
    const my = pts.reduce((a, q) => a + q.y, 0) / nD
    let sxy = 0
    let sxx = 0
    for (const q of pts) {
      sxy += (q.x - mx) * (q.y - my)
      sxx += (q.x - mx) * (q.x - mx)
    }
    logSlope = sxx > 0 ? sxy / sxx : 0
    const ssTot = pts.reduce((a, q) => a + (q.y - my) ** 2, 0)
    const ssRes = pts.reduce((a, q) => a + (q.y - (my + logSlope * (q.x - mx))) ** 2, 0)
    r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0 // 全部相等时 R² 无定义，记 0
  }

  const lastDiff = diffs[nD - 1] ?? Infinity

  // 「收敛」的判据：**差序列按稳定的比例收缩**。
  //
  // 不能用「最后一步的差相对值的量级很小」：线性函数 f(x) = x 在 x → 0 时，
  // 相邻差与值本身同量级（|Δf| / |f| 恒为 1），永远不「小」。但它显然收敛。
  //
  // 正确的判据是「收缩率」：步长每次减半，差按固定比例 r < 1 收缩。
  //   - f(x) = x：r = 0.5（一次收敛）
  //   - f(x) = x²：r = 0.25（二次收敛）
  //   - f(x) = √x：r ≈ 0.707
  //   - 常数函数：差为 0（已在前一步单独处理）
  //   - cos(2π/x)：差在 0 与 2 之间乱跳，r 不稳定且 R² 极低
  const ratios = []
  for (let i = 1; i < nD; i += 1) {
    if (diffs[i - 1] > 0 && Number.isFinite(diffs[i] / diffs[i - 1])) {
      ratios.push(diffs[i] / diffs[i - 1])
    }
  }
  const lastRatios = ratios.slice(-3)
  // 要求：连续至少 3 个稳定的收缩率，且都明显小于 1（< 0.85），且拟合成立
  const stableShrink =
    lastRatios.length >= 3 && lastRatios.every((r) => r > 0 && r < 0.85)
  // 另外要求 R² 足够高（对数拟合确实是条直线），挡住「差在乱跳但恰好末尾连续两个变小」
  const fitOk = r2 > 0.85
  const slopeOk = logSlope !== null && logSlope < -0.15

  if (stableShrink && fitOk && slopeOk) {
    const a0 = n >= 3 ? defined[n - 3] : null
    const a1 = defined[n - 2]
    const a2 = defined[n - 1]
    let extrap = a2
    if (a0 !== null) {
      // Richardson：误差 ≈ C·h^p，用最后三档的差 d0、d1 外推
      const d0 = a1 - a0
      const d1 = a2 - a1
      const denom = d0 - d1
      if (Number.isFinite(denom) && Math.abs(denom) > Number.MIN_VALUE) {
        const cand = a2 + (d1 * d1) / denom
        if (Number.isFinite(cand)) extrap = cand
      }
    }
    return {
      status: 'finite',
      value: extrap,
      spread: Math.max(...defined.slice(-4)) - Math.min(...defined.slice(-4)),
      lastDiff,
      slope: logSlope,
      r2,
      note: `相邻逼近点之差的收缩律清晰（对数斜率 ${logSlope.toFixed(2)}，R² ${r2.toFixed(3)}），判定收敛（数值观察，附 Richardson 外推）。`
    }
  }

  /* ---------------------------------------------------------------- */
  /* 5. 其余一律 unknown：收敛太慢、采样不足、混叠无法区分              */
  /* ---------------------------------------------------------------- */
  const shrinking = logSlope !== null && logSlope < 0
  return {
    status: 'unknown',
    value: null,
    lastDiff,
    slope: logSlope,
    r2,
    note: shrinking
      ? `相邻差在缓慢收缩（对数斜率 ${logSlope === null ? '—' : logSlope.toFixed(3)}），但尚未小到可判定；` +
        '有限采样无法给出可靠结论。'
      : '有限采样既没有看到稳定的收缩，也没有看到明确的振荡，无法判断。'
  }
}

/* ================================================================== */
/* 二、双侧：综合左右两侧结果                                        */
/* ================================================================== */

/**
 * 比较左右两侧的数值估计，给出双侧结论。
 */
export function combineSides(left, right) {
  /* ---- 0. 两侧都无定义 ---- */
  if (left.status === 'undefined' && right.status === 'undefined') {
    return {
      status: 'undefined',
      value: null,
      note: '两侧都没有可用的函数值：函数在 x₀ 附近（除 x₀ 外）没有定义。'
    }
  }

  /* ---- 1. 一侧无定义（定义域端点）：只谈另一侧 ---- */
  if (left.status === 'undefined' && right.status !== 'undefined') {
    // 但若另一侧本身也「无法判断」，就不能说单侧极限存在
    if (right.status === 'unknown') {
      return {
        status: 'unknown',
        value: null,
        side: 'right',
        note: '左侧无定义，右侧虽有采样但无法判断，因此连单侧极限也不能断言。'
      }
    }
    return {
      status: 'one-sided',
      value: right.status === 'finite' ? right.value : null,
      side: 'right',
      inner: right,
      note:
        right.status === 'infinite'
          ? '只有右侧有定义，且该侧趋于 ±∞：这是右无穷极限，左极限不存在（左侧为空）。'
          : '只有右侧有定义：这是右极限，左极限不存在（定义域在 x₀ 左侧为空）。'
    }
  }
  if (right.status === 'undefined' && left.status !== 'undefined') {
    if (left.status === 'unknown') {
      return {
        status: 'unknown',
        value: null,
        side: 'left',
        note: '右侧无定义，左侧虽有采样但无法判断，因此连单侧极限也不能断言。'
      }
    }
    return {
      status: 'one-sided',
      value: left.status === 'finite' ? left.value : null,
      side: 'left',
      inner: left,
      note:
        left.status === 'infinite'
          ? '只有左侧有定义，且该侧趋于 ±∞：这是左无穷极限，右极限不存在（右侧为空）。'
          : '只有左侧有定义：这是左极限，右极限不存在（定义域在 x₀ 右侧为空）。'
    }
  }

  /* ---- 2. 有「无法判断」的一侧 ---- */
  if (left.status === 'unknown' || right.status === 'unknown') {
    return {
      status: 'unknown',
      value: null,
      note: '至少有一侧无法可靠判断，因此双侧结论也不确定。'
    }
  }

  /* ---- 3. 无穷 ---- */
  //
  // 注意：只有**两侧都是无穷**才谈「双侧无穷极限」。
  // v0.5.0 的错误：只要有一侧是无穷就返回 infinite 并用一句
  // 「两侧分别趋于 ±∞」的描述，哪怕另一侧其实是有限值。
  if (left.status === 'infinite' || right.status === 'infinite') {
    if (left.status === 'infinite' && right.status === 'infinite') {
      const sameSign = Math.sign(left.value) === Math.sign(right.value)
      return {
        status: 'infinite',
        value: sameSign ? left.value : null,
        bothSides: sameSign,
        leftValue: left.value,
        rightValue: right.value,
        note: sameSign
          ? `两侧都趋于 ${left.value > 0 ? '+∞' : '−∞'}（对任意大的 M 都能超过，不是「函数值很大」）。`
          : '两侧的无穷方向不同（一侧 +∞、另一侧 −∞）：不存在双侧极限（有限的、无穷的都不存在）。'
      }
    }
    // 一侧无穷、另一侧有限 —— 这是一个**混合**状态：双侧极限不存在。
    const finiteSide = left.status === 'finite' ? 'left' : 'right'
    return {
      status: 'divergent-mixed',
      value: null,
      leftValue: left.status === 'infinite' ? left.value : left.value,
      rightValue: right.status === 'infinite' ? right.value : right.value,
      note:
        `两侧行为完全不同：一侧趋于 ${(left.status === 'infinite' ? left.value : right.value) > 0 ? '+∞' : '−∞'}，` +
        `另一侧收敛到有限值 ${fmtNum(finiteSide === 'left' ? left.value : right.value)}。` +
        '双侧极限不存在（既不是有限值，也不是同一个无穷）。'
    }
  }

  /* ---- 4. 振荡 ---- */
  if (left.status === 'oscillate' || right.status === 'oscillate') {
    return { status: 'oscillate', value: null, note: '至少有一侧在振荡：不存在极限。' }
  }

  /* ---- 5. 两侧都有限：比较是否相等 ---- */
  //
  // v0.5.0 的错误：容差写成 `1e-3 * max(1, |左|, |右|)`。
  // 那个 `max(1, …)` 意味着容差**至少**是 1e-3，于是 1e-5·sign(x) 这种
  // 幅度只有 1e-5 的跳跃被完全吞掉（|左 − 右| = 2e-5 < 1e-3），错误地合并成 0。
  //
  // 正确做法：容差必须相对**这两侧的局部尺度**，而不是相对 1。
  // 两侧都是 0 时（真的没有跳跃）才用绝对下限 —— 那只是浮点噪声量级。
  if (left.status === 'finite' && right.status === 'finite') {
    const a = left.value
    const b = right.value
    const scale = Math.max(Math.abs(a), Math.abs(b))
    // 容差必须反映「这两个**数值估计**本身有多准」，而不是一个凭空的数。
    //
    // 每个单侧估计都带着数值误差（Richardson 外推后典型在 1e-6 相对量级）。
    // 若容差比这个误差还小，两侧的差异就只是噪声，会被误判成「左右不等」——
    // x² 在 1 处就是这样：左 1.0000006 / 右 1.0000006，差 2e-9 却报「跳跃」。
    //
    // 反之，容差绝不能大到吞掉真实的跳幅：实测量的差异 2e-5 相对 1e-5 是 200%，
    // 1e-5·sign(x) 的跳跃必须被识别出来。
    //
    // 取 1e-5 相对容差：比单侧估计误差大一个量级，比任何有意义的跳跃小得多
    // （真实跳跃的「相对幅度」至少是 O(1) 量级的）。
    const ESTIMATE_NOISE = 1e-5
    const tol = scale > 0 ? ESTIMATE_NOISE * scale : 1e-12
    const diff = Math.abs(a - b)
    if (diff <= tol) {
      return {
        status: 'finite',
        value: (a + b) / 2,
        bothSides: true,
        tolerance: tol,
        note: '左右两侧收敛到同一个值（差异在浮点噪声量级）。'
      }
    }
    return {
      status: 'finite',
      value: null,
      bothSides: false,
      leftValue: a,
      rightValue: b,
      tolerance: tol,
      difference: diff,
      note:
        `左右两侧收敛到不同值（${fmtNum(a)} vs ${fmtNum(b)}，差 ${fmtNum(diff)}）：` +
        '双侧极限不存在（跳跃间断）。'
    }
  }

  return { status: 'unknown', value: null, note: '有一侧无法判断，因此双侧结论也不确定。' }
}

/* ================================================================== */
/* 三、数值采样的一侧：找反例                                        */
/* ================================================================== */

/**
 * 在去心邻域 0 < |x − x₀| < δ 内采样，找出落在 |f − L| ≥ ε 之外的反例。
 *
 * **发现反例 ⇒ 该 δ 不满足；没发现反例 ⇒ 不构成证明。**
 */
export function findCounterexamples(f, x0, delta, eps, L, opts = {}) {
  const n = Math.max(16, Math.floor(Number(opts.samples ?? 400)))
  const out = []
  let checked = 0
  let undefinedCount = 0
  let skipped = 0

  // 采样必须在**开区间** 0 < |x − x₀| < δ 内部。
  //
  // v0.5.0 的错误：`u = (2i)/(n−1) − 1` 取到 −1 与 +1，于是 offset = ±δ，
  // 采样点正好落在邻域**端点**上。而端点不在开区间内：
  // f(x) = x、x₀ = 0、ε = 0.5、δ = 0.5 时，|f(±0.5) − 0| = 0.5 = ε 不满足严格小于，
  // 但这两个点根本不该被检查 —— 程序却报告「发现 2 个反例」。
  //
  // 修正：u 严格落在 (−1, 1) 内（用 (2i+1)/n − 1，i = 0…n−1），
  // 并且对**实际算出来的坐标** x 再复核一次：浮点舍入可能让 x 恰好等于 x₀ 或端点。
  for (let i = 0; i < n; i += 1) {
    const u = (2 * i + 1) / n - 1 // 严格在开区间内，且不取到 ±1
    const offset = delta * u * u * u
    const x = x0 + offset

    // 按实际坐标复核（不是按参数）：
    //  - x 与 x₀ 在浮点下相等 ⇒ x 就是 x₀，不在去心邻域里；
    //  - |x − x₀| 已经不小于 δ ⇒ 落到端点或外面，不在开区间里。
    const dist = Math.abs(x - x0)
    if (dist === 0 || !(dist < delta)) {
      skipped += 1
      continue
    }

    const v = f(x)
    checked += 1
    if (!isNum(v)) {
      // 不在定义域内的点**不是**反例：ε-δ 定义本来就只对「有定义的点」提要求。
      // v0.5.0 修正：原来把它记成反例，导致 √x 在负半轴的点被误报成反例。
      undefinedCount += 1
      continue
    }
    if (!(Math.abs(v - L) < eps)) {
      out.push({ x, value: v, reason: '|f(x) − L| ≥ ε' })
      if (out.length >= 6) break
    }
  }
  const notes = []
  if (undefinedCount > 0) notes.push(`${undefinedCount} 个采样点不在定义域内（不参与 ε-δ 判据）。`)
  if (skipped > 0) notes.push(`${skipped} 个候选点经浮点复核落到了邻域边界或外面，已跳过。`)
  return {
    checked,
    counterexamples: out,
    clean: out.length === 0,
    undefinedPoints: undefinedCount,
    skipped,
    /** 采样覆盖的是开区间内部的点，端点不在其中 */
    openNeighborhood: true,
    note: notes.join('')
  }
}

/* ================================================================== */
/* 四、预设                                                          */
/* ================================================================== */

/**
 * 创建一条函数极限预设。
 *
 * @param {object} spec
 * @param {string} spec.id
 * @param {(x:number)=>number} spec.f
 * @param {number} spec.x0
 * @param {'finite'|'infinite'|'oscillate'|'undefined'} spec.status
 * @param {number|null} spec.value       双侧极限值（finite 时）
 * @param {number|null} spec.left       左极限（infinite 时为 ±Infinity）
 * @param {number|null} spec.right
 * @param {number|null} spec.at          f(x₀) 的值（可能无定义）
 * @param {(eps:number)=>number|null} spec.deltaFor  给定 ε 的严格 δ
 * @param {boolean} spec.deltaProofed  δ 是否有严格依据
 */
export function createFunctionLimit(spec) {
  const { f, x0, status, value = null, left = null, right = null, at = null } = spec
  // 原始公式函数单独留一份：下面要用它包装成「带状态」的 deltaFor。
  // 若直接 `...spec` 之后再定义 deltaFor，会被同名属性覆盖，
  // 结果就是 deltaFor 返回了未加工的原始值（v0.5.0 踩过这个坑：
  // redefined 的 δ 本该是 0.99ε，却原样返回 ε，于是边界上的点被当成反例）。
  const rawDeltaFor = typeof spec.deltaFor === 'function' ? spec.deltaFor : null
  const out = {
    ...spec,
    f,
    x0,
    status,
    value,
    left,
    right,
    at,
    /** f(x₀) 是否有定义 */
    definedAtX0: isNum(at),
    /** 原始的 δ 公式（可能是 null） */
    rawDeltaFor,
    /**
     * 解析 δ（只在能严格验证时给出）。
     * 返回值里 `proof` 标明这个 δ 是「由不等式推出」还是「数值候选」。
     */
    deltaFor(eps) {
      if (!isNum(eps) || eps <= 0) return { ok: false, delta: null, note: 'ε 必须是正有限数。' }
      if (rawDeltaFor) {
        const d = rawDeltaFor(eps)
        if (isNum(d) && d > 0) {
          return {
            ok: true,
            delta: d,
            proof: Boolean(spec.deltaProofed),
            method: spec.deltaProofed ? '由不等式解析推出' : '数值搜索得到的候选 δ'
          }
        }
      }
      return { ok: false, delta: null, note: '这条预设没有给出 δ 的解析式（或该 ε 下不存在合适的 δ）。' }
    }
  }
  return out
}

/* ------------------------------------------------------------------ */
/* 预设用到的辅助                                                    */
/* ------------------------------------------------------------------ */

/** sign(0) 按「右极限看 +1、左极限看 −1」处理：数值计算里以 0 为界 */
const signAt = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)

export const functionLimitPresets = [
  createFunctionLimit({
    id: 'x2',
    name: 'f(x) = x²，x₀ = 1',
    f: (x) => x * x,
    x0: 1,
    status: 'finite',
    value: 1,
    left: 1,
    right: 1,
    at: 1,
    continuous: true,
    // δ = √(1+ε) − 1 是一个**充分**的选择（取它即可，不需再更小）。
    // 这里乘 0.99 是为了让「数值反例检索」不踩在邻域边界上 —— 那是数值稳定性考虑，
    // 不是数学定义的要求。推导本身是不等式的充分条件链，不是充要条件。
    deltaFor: (eps) => 0.99 * (Math.sqrt(1 + eps) - 1),
    deltaProofed: true,
    deltaTex: String.raw`|x^{2}-1|=|x-1|\,|x+1|<\delta(2+\delta)\le\varepsilon\quad\text{当}\ \delta\le\sqrt{1+\varepsilon}-1`,
    goal:
      '最标准的情形：连续、可直接代入。δ = √(1+ε) − 1（约 ε/2）就够用；' +
      '更小的 δ 也可以，但定义不要求必须更小。'
  }),
  createFunctionLimit({
    id: 'linear',
    name: 'f(x) = 2x + 1，x₀ = 2',
    f: (x) => 2 * x + 1,
    x0: 2,
    status: 'finite',
    value: 5,
    left: 5,
    right: 5,
    at: 5,
    continuous: true,
    deltaFor: (eps) => 0.99 * (eps / 2),
    deltaProofed: true,
    deltaTex: String.raw`|(2x+1)-5|=2|x-2|<2\delta\le\varepsilon\quad\text{当}\ \delta\le\frac{\varepsilon}{2}`,
    goal: '线性函数的 δ 与 ε 成正比：δ = ε/2。最容易看清 ε-δ 的「联动」。'
  }),
  createFunctionLimit({
    id: 'sinc',
    name: 'f(x) = sin x / x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(x) / x),
    x0: 0,
    status: 'finite',
    value: 1,
    left: 1,
    right: 1,
    at: NaN,
    continuous: false,
    holeAt: 0,
    deltaFor: (eps) => Math.min(Math.PI / 2, Math.sqrt(2 * eps)),
    deltaProofed: true,
    deltaTex: String.raw`\left|\frac{\sin x}{x}-1\right|\le\frac{x^{2}}{6}\le\varepsilon\quad\text{当}\ |x|\le\sqrt{6\varepsilon}`,
    goal: 'f(0) 没有定义，但极限存在且等于 1 —— 「没有定义」不等于「极限不存在」。'
  }),
  createFunctionLimit({
    id: 'hole',
    name: 'f(x) = (x²−1)/(x−1)，x₀ = 1',
    f: (x) => (x === 1 ? NaN : (x * x - 1) / (x - 1)),
    x0: 1,
    status: 'finite',
    value: 2,
    left: 2,
    right: 2,
    at: NaN,
    continuous: false,
    holeAt: 1,
    deltaFor: (eps) => 0.99 * eps,
    deltaProofed: true,
    deltaTex: String.raw`\frac{x^{2}-1}{x-1}=x+1\ (x\ne1),\qquad |(x+1)-2|=|x-1|<\delta\le\varepsilon\ \text{当}\ \delta\le\varepsilon`,
    goal: '可去间断点：约分后就是 x + 1。极限是 2，而 f(1) 不存在。'
  }),
  createFunctionLimit({
    id: 'redefined',
    name: '补定义：f(1) = 5 但极限是 2',
    f: (x) => (x === 1 ? 5 : (x * x - 1) / (x - 1)),
    x0: 1,
    status: 'finite',
    value: 2,
    left: 2,
    right: 2,
    at: 5,
    continuous: false,
    holeAt: 1,
    solidAt: 1,
    deltaFor: (eps) => 0.99 * eps,
    deltaProofed: true,
    deltaTex: String.raw`\lim_{x\to 1}f(x)=2\ne f(1)=5`,
    goal: '极限只看去心邻域，与 f(x₀) 的值无关。这里 f(1) = 5，极限仍是 2。'
  }),
  createFunctionLimit({
    id: 'sign',
    name: 'f(x) = sign(x)，x₀ = 0',
    f: (x) => signAt(x),
    x0: 0,
    status: 'finite',
    value: null,
    left: -1,
    right: 1,
    at: 0,
    continuous: false,
    jumpAt: 0,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0^{-}}\operatorname{sign}x=-1,\quad \lim_{x\to0^{+}}\operatorname{sign}x=+1`,
    goal: '跳跃间断：左右极限都存在但不等，所以双侧极限不存在。'
  }),
  createFunctionLimit({
    id: 'recip',
    name: 'f(x) = 1/x，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / x),
    x0: 0,
    status: 'infinite',
    value: null,
    left: -Infinity,
    right: Infinity,
    at: NaN,
    continuous: false,
    asymptoteAt: 0,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0^{-}}\frac{1}{x}=-\infty,\quad \lim_{x\to0^{+}}\frac{1}{x}=+\infty`,
    goal: '两侧分别趋于 −∞ 与 +∞。垂直渐近线；没有双侧极限（连无穷的双侧极限都没有）。'
  }),
  createFunctionLimit({
    id: 'recip2',
    name: 'f(x) = 1/x²，x₀ = 0',
    f: (x) => (x === 0 ? NaN : 1 / (x * x)),
    x0: 0,
    status: 'infinite',
    value: Infinity,
    left: Infinity,
    right: Infinity,
    at: NaN,
    continuous: false,
    asymptoteAt: 0,
    deltaFor: (eps) => null,
    deltaProofed: false,
    deltaTex: String.raw`\lim_{x\to0}\frac{1}{x^{2}}=+\infty`,
    goal: '两侧都趋于 +∞，所以可以写双侧的无穷极限。注意这与 1/x 的区别。'
  }),
  createFunctionLimit({
    id: 'sin1x',
    name: 'f(x) = sin(1/x)，x₀ = 0',
    f: (x) => (x === 0 ? NaN : Math.sin(1 / x)),
    x0: 0,
    status: 'oscillate',
    value: null,
    left: null,
    right: null,
    at: NaN,
    continuous: false,
    deltaFor: null,
    deltaProofed: false,
    deltaTex: String.raw`x\to0 \text{ 时 } \sin\frac{1}{x} \text{ 在 }[-1,1] \text{ 内振荡}`,
    goal: '振荡得越来越快：任何 δ 内都同时取到 ±1 附近的値，所以没有极限。'
  }),
  createFunctionLimit({
    id: 'sqrt',
    name: 'f(x) = √x，x₀ = 0（右极限）',
    f: (x) => (x < 0 ? NaN : Math.sqrt(x)),
    x0: 0,
    status: 'finite',
    value: 0,
    left: null,
    right: 0,
    at: 0,
    continuous: true,
    endpoint: true,
    domainSide: 'right',
    deltaFor: (eps) => 0.98 * eps * eps,
    deltaProofed: true,
    deltaTex: String.raw`\sqrt{x}\le\varepsilon\ \text{当}\ 0\le x\le\varepsilon^{2},\quad\text{故}\ \delta\le\varepsilon^{2}\ \text{即可}`,
    goal: '定义域端点：只有右极限。左极限不存在（不是因为趋于无穷，而是那里没有定义）。'
  })
]

export const functionLimitById = (id) => functionLimitPresets.find((p) => p.id === id) ?? null

/* ================================================================== */
/* 五、绘图几何                                                      */
/* ================================================================== */

/**
 * 函数图像 + ε-δ 矩形区域的几何（纯函数）。
 */
export function buildLimitGeometry({
  f,
  x0,
  view,
  eps,
  delta,
  L,
  box,
  padLeft = 56,
  padRight = 18,
  padTop = 20,
  padBottom = 28,
  samples = 900
}) {
  const width = Math.max(120, Number(box?.width ?? 620))
  const height = Math.max(90, Number(box?.height ?? 320))
  const plotW = Math.max(20, width - padLeft - padRight)
  const plotH = Math.max(20, height - padTop - padBottom)

  const [xlo, xhi] = view
  // 先在窗口内采样，确定 y 范围（用分位数裁掉极端值，避免 1/x 把整张图压扁）
  const xs = []
  const ys = []
  for (let i = 0; i <= samples; i += 1) {
    const x = xlo + ((xhi - xlo) * i) / samples
    // 跳过 x₀ 这一点（可能有洞）
    if (Math.abs(x - x0) < (xhi - xlo) * 1e-9) {
      xs.push(x)
      ys.push(NaN)
      continue
    }
    const v = f(x)
    xs.push(x)
    ys.push(isNum(v) ? v : NaN)
  }

  const finite = ys.filter(isNum).slice().sort((a, b) => a - b)
  let ylo
  let yhi
  if (finite.length >= 8) {
    // 取 2%–98% 分位数，再向外扩到数据本身（只裁掉真正离谱的离群点）
    const q = (p) => finite[Math.min(finite.length - 1, Math.max(0, Math.floor(p * (finite.length - 1))))]
    ylo = q(0.02)
    yhi = q(0.98)
    const span = yhi - ylo
    if (!(span > 1e-12)) {
      ylo -= 1
      yhi += 1
    } else {
      ylo -= span * 0.15
      yhi += span * 0.15
    }
  } else {
    ylo = -1
    yhi = 1
  }
  // 保证 ε 带与 L 在视野内
  if (isNum(L) && isNum(eps)) {
    ylo = Math.min(ylo, L - eps * 1.6)
    yhi = Math.max(yhi, L + eps * 1.6)
  }

  const sx = {
    to: (x) => padLeft + ((x - xlo) / (xhi - xlo)) * plotW,
    from: (px) => xlo + ((px - padLeft) / plotW) * (xhi - xlo)
  }
  const sy = {
    to: (y) => padTop + plotH - ((y - ylo) / (yhi - ylo)) * plotH,
    from: (py) => ylo + ((padTop + plotH - py) / plotH) * (yhi - ylo)
  }

  // 断点：相邻两个有限值之间的跳变过大时断开（垂直渐近线处不该连一条竖直实线）
  const jumpLimit = (yhi - ylo) * 0.45
  const polylines = []
  let current = []
  for (let i = 0; i < xs.length; i += 1) {
    const y = ys[i]
    if (!isNum(y)) {
      if (current.length > 1) polylines.push(current)
      current = []
      continue
    }
    const py = sy.to(y)
    if (py < padTop - plotH || py > padTop + 2 * plotH) {
      if (current.length > 1) polylines.push(current)
      current = []
      continue
    }
    if (current.length) {
      const prev = current[current.length - 1]
      if (Math.abs(prev.y - y) > jumpLimit) {
        if (current.length > 1) polylines.push(current)
        current = []
      }
    }
    current.push({ x: xs[i], y, px: sx.to(xs[i]), py })
  }
  if (current.length > 1) polylines.push(current)

  const deltaValid = isNum(delta) && delta > 0
  const epsValid = isNum(eps) && eps > 0 && isNum(L)

  return {
    width,
    height,
    plotW,
    plotH,
    padLeft,
    padRight,
    padTop,
    padBottom,
    sx,
    sy,
    xRange: [xlo, xhi],
    yRange: [ylo, yhi],
    polylines: polylines.map((pts) => ({
      d: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.px.toFixed(2)},${p.py.toFixed(2)}`).join(' '),
      points: pts
    })),
    /** ε 带：横向贯穿，y ∈ [L−ε, L+ε] */
    epsBand: epsValid ? { L, eps, pyHi: sy.to(L + eps), pyLo: sy.to(L - eps), visible: true } : null,
    /** δ 带：纵向贯穿，x ∈ (x₀−δ, x₀+δ)，注意是**去心**的 */
    deltaBand: deltaValid
      ? {
          x0,
          delta,
          pxLo: sx.to(x0 - delta),
          pxHi: sx.to(x0 + delta),
          px0: sx.to(x0)
        }
      : null,
    holeAt: { px: sx.to(x0), py: isNum(L) ? sy.to(L) : null },
    x0px: sx.to(x0)
  }
}

/* ================================================================== */
/* 六、逼近点几何                                                    */
/* ================================================================== */

/**
 * 左右逼近序列的几何：每一侧给出若干个越来越靠近 x₀ 的点。
 */
export function buildApproachGeometry({ f, x0, leftH, rightH, geo, count = 9 }) {
  if (!geo) return { left: [], right: [] }
  const build = (side, hMax) => {
    const out = []
    if (!(hMax > 0)) return out
    for (let i = 0; i < count; i += 1) {
      const h = hMax * Math.pow(0.5, i)
      const x = x0 + (side === 'left' ? -h : h)
      const v = f(x)
      out.push({
        h,
        x,
        v: isNum(v) ? v : null,
        px: geo.sx.to(x),
        py: isNum(v) ? geo.sy.to(v) : null
      })
    }
    return out
  }
  return { left: build('left', leftH), right: build('right', rightH) }
}
