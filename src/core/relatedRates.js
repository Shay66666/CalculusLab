/**
 * ============================================================
 * 相关变化率内核（四个物理 / 几何模型）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / DOM / JSXGraph，可被 node --test 直接加载。
 *
 * 核心思想只有一句话：**约束方程对时间求导，把已知的变化率传成未知的变化率。**
 * 四个案例分别用四种不同的求导技术：
 *   圆柱水箱    —— 一元链式法则（V 与 h 线性相关）
 *   圆锥水箱    —— 乘积 + 链式法则（V 与 h³ 相关），且有空箱奇点
 *   路灯影子    —— 相似三角形 + 商的求导
 *   溶液稀释    —— 商的求导（C = M/V），分子不变分母在变
 *
 * 四条铁律：
 *  1. **解析与数值必须真独立。** 解析一侧是手推公式；数值一侧对**同一个状态函数**
 *     做中心差分。绝不把解析式抄进数值结果。
 *  2. **模型有适用边界，越界要明说。** 水箱注满、空箱奇点、影子几何失效、
 *     溶液超出容量 —— 每种都返回明确的 status，不给一个「看起来正常」的数。
 *  3. **不除零、不假装 0。** 圆锥空箱时 dh/dt 在数学上是 +∞；
 *     如实报告「变化率无界」，而不是显示 0 或一个巨大的有限数。
 *  4. **方向与单位必须显式。** 每个变化率都带符号与单位，界面不能只显示数字。
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/* ================================================================== */
/* 数值工具                                                            */
/* ================================================================== */

/**
 * 对状态函数做中心差分，得到「某个量对时间的变化率」。
 *
 * 这是数值对照的唯一入口。它只吃一个 `(t) => number` 的函数，
 * 不知道解析公式长什么样 —— 独立性由此保证。
 *
 * @param {(t:number)=>number} g 要微分的量（时间 → 数值）
 * @param {number} t 求值时刻
 * @param {Object} [opts]
 * @param {number} [opts.h] 固定步长（不指定则用步长阶梯）
 * @returns {{ok:boolean, value:number|null, h:number|null, method:string, note:string}}
 */
export function numericRate(g, t, opts = {}) {
  const invalid = (note) => ({ ok: false, value: null, h: null, method: '', note })
  if (typeof g !== 'function' || !isNum(t)) return invalid('参数无效')

  const scale = Math.max(1, Math.abs(t))
  const usable = (h) => isNum(h) && h !== 0 && t + h !== t && t - h !== t

  const central = (h) => {
    const fp = g(t + h)
    const fm = g(t - h)
    if (!isNum(fp) || !isNum(fm)) return null
    const q = (fp - fm) / (2 * h)
    return isNum(q) ? q : null
  }

  if (opts.h !== undefined && opts.h !== null) {
    const h = Math.abs(Number(opts.h))
    if (!Number.isFinite(h) || h === 0) return invalid('步长必须是非零有限数')
    if (!usable(h)) return invalid('步长小于该时刻的浮点分辨率')
    const q = central(h)
    if (q === null) return invalid('该时刻邻域内的函数值不可用')
    const f0 = g(t)
    const noise = isNum(f0) ? (8 * EPS * Math.max(Math.abs(f0), 1)) / (2 * h) : null
    return {
      ok: true,
      value: q,
      h,
      method: '固定步长中心差分',
      note: noise === null ? '' : `舍入噪声下限估计 ≈ ${noise.toExponential(2)}`
    }
  }

  const ladder = [1e-3, 1e-4, 1e-5, 1e-6].map((k) => k * scale).filter(usable)
  if (!ladder.length) return invalid('该时刻附近找不到可用的差分步长')

  let fallback = null
  let fbH = null
  for (const h of ladder) {
    const q1 = central(h)
    const q2 = central(h / 2)
    if (q1 === null || q2 === null) continue
    const rich = (4 * q2 - q1) / 3
    if (!isNum(rich)) continue
    if (fallback === null) {
      fallback = rich
      fbH = h
    }
    const spread = Math.abs(q2 - q1)
    if (spread <= 0.05 * Math.max(Math.abs(rich), Number.MIN_VALUE)) {
      return {
        ok: true,
        value: rich,
        h,
        method: '中心差分 + Richardson',
        note: ''
      }
    }
  }
  if (fallback === null) return invalid('该时刻邻域内的函数值不可用')
  return {
    ok: true,
    value: fallback,
    h: fbH,
    method: '中心差分 + Richardson（未收敛）',
    note: '不同步长给出的变化率不一致，该数值只作参考。'
  }
}

/* ================================================================== */
/* 状态基元                                                            */
/* ================================================================== */

/**
 * 统一的状态返回结构。
 * @param {string} status ok | capped | singular | out-of-range | undefined
 */
function makeState(fields) {
  return {
    status: 'ok',
    note: '',
    ...fields
  }
}

function statusNote(status, payload = {}) {
  switch (status) {
    case 'capped':
      return payload.note || '模型已经到达边界，当前假设不再成立。'
    case 'singular':
      return payload.note || '该时刻的表达式出现奇点，变化率没有有限值。'
    case 'out-of-range':
      return payload.note || '该时刻超出模型的适用范围。'
    case 'undefined':
      return payload.note || '该时刻的状态没有定义。'
    default:
      return ''
  }
}

/* ================================================================== */
/* 案例 1：圆柱水箱注水                                                */
/* ================================================================== */

/**
 * 固定半径 R 的圆柱水箱，底部有初始水位 h₀，以恒定流量 Q 注水。
 *
 *   V = πR²h          （几何约束）
 *   dV/dt = Q         （注水流量）
 *   → πR² · dh/dt = Q → dh/dt = Q / (πR²)
 *
 * 注意 dh/dt 与水位无关：圆柱是等截面，水位每上升 1 cm 总要同样多的水。
 * 这正是圆锥案例的对照物。
 *
 * @param {Object} spec
 * @param {number} spec.R 半径
 * @param {number} spec.H 水箱高度（容量上限）
 * @param {number} spec.h0 初始水位
 * @param {number} spec.Q 注水流量（体积 / 时间）
 * @param {string} [spec.unitLength]
 * @param {string} [spec.unitVolume]
 * @param {string} [spec.unitTime]
 */
export function createCylinderTank(spec = {}) {
  const R = Number(spec.R)
  const H = Number(spec.H)
  const h0 = Number(spec.h0 ?? 0)
  const Q = Number(spec.Q ?? 0)

  const valid = isNum(R) && R > 0 && isNum(H) && H > 0 && isNum(h0) && h0 >= 0 && h0 <= H && isNum(Q)
  if (!valid) {
    return {
      ok: false,
      note: '参数无效：需要 R > 0、H > 0、0 ≤ h₀ ≤ H，且 Q 为有限数。',
      stateAt: () => makeState({ t: NaN, status: 'undefined', note: '参数无效' })
    }
  }

  const area = Math.PI * R * R
  const capacity = area * H
  const water0 = area * h0
  /** dh/dt 是常数，与水位无关 */
  const dhdt = Q / area
  /** 注满所需时间（Q > 0 时才有意义） */
  const fillTime = Q > 0 ? (capacity - water0) / Q : null
  /** 抽干所需时间（Q < 0 时才有意义） */
  const emptyTime = Q < 0 ? water0 / Math.abs(Q) : null

  /**
   * 在 t 时刻的状态。
   *
   * 边界处理：t ≥ fillTime 之后水箱已满，无溢流模型失效。
   * 这时不再继续累加水位（那会推出一个不存在的超高水面），
   * 而是把水位钉在 H 并把 status 标为 capped。
   */
  function stateAt(t) {
    if (!isNum(t)) return makeState({ t: NaN, status: 'undefined' })
    if (t < 0) {
      return makeState({
        t,
        h: null,
        V: null,
        water: null,
        dhdt: null,
        dVdt: null,
        status: 'out-of-range',
        note: 't < 0 不在模型讨论范围内（注水从 t = 0 开始）。'
      })
    }

    const rawWater = water0 + Q * t
    const rawH = rawWater / area

    let h = rawH
    let water = rawWater
    let status = 'ok'
    let note = ''

    if (rawH > H) {
      h = H
      water = capacity
      status = 'capped'
      note = Q >= 0
        ? `t = ${fillTime.toFixed(2)} 之后水箱已注满。当前模型没有溢流项，注满之后水位不再变化，` +
          '实际的注水流量会全部溢出。'
        : ''
    } else if (rawH < 0) {
      h = 0
      water = 0
      status = 'capped'
      note = Q < 0 ? '水箱已经抽空，继续以负流量「注水」没有物理意义。' : ''
    }

    // 边界点（正好注满 / 正好抽空）是分段点：左右变化率不同，该点没有导数。
    // 主值显示左侧（模型内的）变化率，并注明右导数为 0 —— 不假装它连续可导。
    const rawHit = Math.abs(rawH - H) <= 1e-12 * Math.max(1, H)
    const rawEmpty = Math.abs(rawH) <= 1e-12 * Math.max(1, H)
    // 只有「真的碰到了边界」才算 kink：
    //  - 注满：rawH 到达 H；
    //  - 抽空：rawH 降到 0，且**不是 t = 0 的初始状态**（h₀ = 0 只是起点，不是碰撞）。
    const hitBoundary = rawHit || (rawEmpty && t > 0)
    if (status === 'ok' && hitBoundary && Q !== 0) {
      return makeState({
        t,
        h,
        V: water,
        water,
        capacity,
        dhdt,
        dVdt: Q,
        area,
        fillTime,
        emptyTime,
        status: 'kink',
        oneSided: { leftDhdt: dhdt, rightDhdt: 0, leftDvdt: Q, rightDvdt: 0 },
        note:
          '水位正好到达边界：左侧变化率 ' + dhdt.toFixed(4) + '，右侧被截断为 0。' +
          '两侧不等，所以这一刻没有导数。'
      })
    }

    const active = status === 'ok'
    return makeState({
      t,
      h,
      V: water,
      water,
      capacity,
      dhdt: active ? dhdt : 0,
      dVdt: active ? Q : 0,
      area,
      fillTime,
      emptyTime,
      status,
      note
    })
  }

  return {
    ok: true,
    kind: 'cylinder',
    params: { R, H, h0, Q },
    area,
    capacity,
    dhdt,
    fillTime,
    emptyTime,
    stateAt,
    /**
     * 解析变化率（供界面显示与数值对照）。
     *
     * v0.4.3 修正：原来是 `() => ({ dhdt, dVdt: Q })`，完全忽略 t，
     * 于是注满之后 analytic 仍返回 1，而 stateAt 返回 0 —— 解析值与状态值打架。
     *
     * 现在按**截断延拓模型**计算：水位达到 H（或降到 0）之后，
     * 模型明确声明「水位钉在边界、变化率为 0」，analytic 必须遵循同一条声明。
     *
     * 边界点本身的说法：
     *  - 左导数 = dh/dt（模型内的变化率）；
     *  - 右导数 = 0（截断后的变化率）；
     *  - 两者不等 ⇒ **该点导数不存在**（返回 oneSided 说明，主值标记 'undefined'）。
     * 绝不把跨界的中心差商当成「实际导数」。
     */
    analytic: (t) => {
      if (!isNum(t)) return { dhdt: null, dVdt: null, status: 'undefined' }
      if (t < 0) return { dhdt: null, dVdt: null, status: 'out-of-range' }
      const rawH = (water0 + Q * t) / area
      const atFill = fillTime !== null && Math.abs(t - fillTime) <= 1e-12 * Math.max(1, Math.abs(fillTime))
      const atEmpty = emptyTime !== null && Math.abs(t - emptyTime) <= 1e-12 * Math.max(1, Math.abs(emptyTime))
      if (atFill || atEmpty) {
        return {
          dhdt: null,
          dVdt: null,
          status: 'kink',
          oneSided: {
            leftDhdt: dhdt,
            rightDhdt: 0,
            leftDvdt: Q,
            rightDvdt: 0
          },
          note:
            '这一刻水位正好碰到边界：左侧按模型内的变化率、右侧按截断后的 0，' +
            '两者不等，所以该点没有导数。界面显示左值并注明「右导数为 0」。'
        }
      }
      if (rawH > H || rawH < 0) {
        return { dhdt: 0, dVdt: 0, status: 'capped' }
      }
      return { dhdt, dVdt: Q, status: 'ok' }
    },
    /**
     * 数值对照：对状态函数 h(t) 做中心差分。
     * 注意它不知道 dhdt 这个公式 —— 独立性由此保证。
     */
    numericRateAt(t, opts = {}) {
      const r = numericRate((x) => stateAt(x).h, t, opts)
      return r
    },
    /** 适用范围 */
    limits: {
      domain: fillTime !== null && fillTime >= 0 ? [0, fillTime] : [0, Infinity],
      capAt: fillTime,
      note: '水位达到水箱高度 H 之后，无溢流模型失效；界面按「截断延拓」处理（水位钉住、变化率为 0）。'
    }
  }
}

/* ================================================================== */
/* 案例 2：倒圆锥水箱注水                                              */
/* ================================================================== */

/**
 * 顶部半径 R、总高 H 的倒圆锥水箱，以恒定流量 Q 注水。
 *
 * 相似三角形：水面半径 r 与水位 h 满足 r/h = R/H，即 r = Rh/H。
 *   V = (π/3) r² h = (π/3) · (R²h²/H²) · h = πR²h³ / (3H²)
 *   对 t 求导：dV/dt = πR²h²/H² · dh/dt = Q
 *   → dh/dt = QH² / (πR²h²)
 *
 * h = 0 时 dh/dt → +∞：容器底部是尖的，一开始水铺在极小面积上，
 * 水位「瞬间」就抬起来了。这是真实物理现象，不是数值错误 ——
 * 但公式在这一点的值是**无界**的，必须如实报告 singular，不能显示 0。
 *
 * 仿真用解析的 V(t)（线性增长）驱动，再反解 h：
 *   h(t) = (3H²V(t) / (πR²))^(1/3)
 * 这样即使 h = 0 也不会除零，水位曲线与流量是严格一致的。
 */
export function createConicalTank(spec = {}) {
  const R = Number(spec.R)
  const H = Number(spec.H)
  const h0 = Number(spec.h0 ?? 0)
  const Q = Number(spec.Q ?? 0)

  const valid = isNum(R) && R > 0 && isNum(H) && H > 0 && isNum(h0) && h0 >= 0 && h0 <= H && isNum(Q)
  if (!valid) {
    return {
      ok: false,
      note: '参数无效：需要 R > 0、H > 0、0 ≤ h₀ ≤ H，且 Q 为有限数。',
      stateAt: () => makeState({ t: NaN, status: 'undefined', note: '参数无效' })
    }
  }

  const k = (Math.PI * R * R) / (3 * H * H) // V = k·h³
  const capacity = k * H * H * H
  const volumeOf = (h) => k * h * h * h
  const heightOf = (V) => (V <= 0 ? 0 : Math.cbrt(V / k))
  const water0 = volumeOf(h0)

  const fillTime = Q > 0 ? (capacity - water0) / Q : null
  const emptyTime = Q < 0 ? water0 / Math.abs(Q) : null

  /** 解析的 dh/dt = Q / (3k h²)。h = 0 时无界。 */
  const dhdtOf = (h) => {
    if (!isNum(h)) return null
    if (h <= 0) return Q === 0 ? 0 : Q > 0 ? Infinity : -Infinity
    return Q / (3 * k * h * h)
  }

  function stateAt(t) {
    if (!isNum(t)) return makeState({ t: NaN, status: 'undefined' })
    if (t < 0) {
      return makeState({
        t,
        h: null,
        r: null,
        V: null,
        dhdt: null,
        dVdt: null,
        status: 'out-of-range',
        note: 't < 0 不在模型讨论范围内。'
      })
    }

    const rawV = water0 + Q * t // 解析驱动：体积随时间线性变化
    const capped = rawV > capacity
    const drained = rawV < 0
    const V = Math.min(capacity, Math.max(0, rawV))
    const h = heightOf(V)
    const r = (R * h) / H

    // 边界点（正好注满 / 正好抽空）：分段点，左右变化率不同
    const atFill = fillTime !== null && Math.abs(t - fillTime) <= 1e-12 * Math.max(1, Math.abs(fillTime))
    const atEmpty = emptyTime !== null && Math.abs(t - emptyTime) <= 1e-12 * Math.max(1, Math.abs(emptyTime))

    if (!capped && !drained && h <= 0) {
      // 空箱：**水位的**变化率无界，但**体积的**变化率就是 Q。
      //
      // v0.4.2 的错误：把整个状态标为 singular，于是 dVdt 也被写成 0 ——
      // 可「水位变化率无界」和「体积没在变」是两件完全不同的事。
      // 流量的单位是体积/时间，任何时刻它都等于 Q。
      const sign = Q > 0 ? '+∞' : Q < 0 ? '−∞' : '0'
      return makeState({
        t,
        h,
        r,
        V,
        capacity,
        Q,
        // 不同物理量分开处理
        dhdt: Q === 0 ? 0 : Q > 0 ? Infinity : -Infinity,
        dVdt: Q,
        dVdtStatus: 'ok',
        dhdtStatus: Q === 0 ? 'ok' : 'singular',
        fillTime,
        emptyTime,
        status: Q === 0 ? 'ok' : 'singular',
        note:
          Q === 0
            ? '流量为 0，水位保持为 0。'
            : `空箱时容器底部是尖点：水铺在趋近于零的面积上，**水位**变化率无界（数学上为 ${sign}）。` +
              '但**体积**变化率就是流量 Q —— 这两件事必须分开说。'
      })
    }

    let status = 'ok'
    let note = ''
    if (capped) {
      status = 'capped'
      note =
        `t = ${fillTime.toFixed(2)} 之后水箱已注满。当前模型没有溢流项，` +
        '注满之后水位不再变化，实际会全部溢出。'
    } else if (drained) {
      status = 'capped'
      note = '水箱已经抽空。'
    }

    // 边界点：左右变化率不同，主值显示左侧（模型内），并注明右侧为 0
    if (status === 'ok' && (atFill || atEmpty) && Q !== 0 && h > 0) {
      return makeState({
        t,
        h,
        r,
        V,
        capacity,
        Q,
        dhdt: dhdtOf(h),
        dVdt: Q,
        fillTime,
        emptyTime,
        status: 'kink',
        oneSided: { leftDhdt: dhdtOf(h), rightDhdt: 0, leftDvdt: Q, rightDvdt: 0 },
        note: '水位正好到达边界：左侧按模型内的变化率、右侧被截断为 0，两侧不等 ⇒ 该点没有导数。'
      })
    }

    return makeState({
      t,
      h,
      r,
      V,
      capacity,
      Q,
      dhdt: status === 'ok' ? dhdtOf(h) : 0,
      dVdt: status === 'ok' ? Q : 0,
      fillTime,
      emptyTime,
      status,
      note
    })
  }

  return {
    ok: true,
    kind: 'cone',
    params: { R, H, h0, Q },
    k,
    capacity,
    fillTime,
    emptyTime,
    heightOf,
    volumeOf,
    stateAt,
    /**
     * 解析变化率，按**截断延拓模型**给出（与 stateAt 遵循同一条声明）。
     * 空箱时 dhdt 无界、dVdt 仍为 Q；边界点标记 kink 并给出左右值。
     */
    analytic: (t) => {
      const st = stateAt(t)
      if (!st || st.status === 'undefined' || st.status === 'out-of-range') {
        return { dhdt: null, dVdt: null, status: st?.status ?? 'undefined' }
      }
      if (st.status === 'kink') {
        return { dhdt: null, dVdt: null, status: 'kink', oneSided: st.oneSided, note: st.note }
      }
      return { dhdt: st.dhdt, dVdt: st.dVdt, status: st.status }
    },
    /**
     * 数值对照：对 h(t) 做中心差分。
     * h(t) = (V(t)/k)^(1/3) 对 t 的导数是 3k h² 分之一乘以 Q —— 与解析式
     * 推导路径不同（这里是从 V 的三次根反解后再差分），所以是独立的一路。
     *
     * 空箱附近 h ∝ t^(1/3)，中心差分会给出一个巨大的有限数（∝ t^(-2/3)），
     * 与解析的「无界」并不矛盾：数值方法无法表达无穷大，只能逼近。
     * 调用方必须结合 status 判断，不能只看数值。
     */
    numericRateAt(t, opts = {}) {
      return numericRate((x) => stateAt(x).h, t, opts)
    },
    limits: {
      domain: fillTime !== null && fillTime >= 0 ? [0, fillTime] : [0, Infinity],
      capAt: fillTime,
      singularAt: Q !== 0 ? 0 : null,
      note: 'h = 0 处 dh/dt 无界；注满后模型失效。'
    }
  }
}

/* ================================================================== */
/* 案例 3：路灯下的影子                                                */
/* ================================================================== */

/**
 * 路灯高 H，行人高 h（H > h > 0），行人与灯柱的水平距离为 x（x ≥ 0），
 * 影子长度 y。由相似三角形：
 *   H / (x + y) = h / y   →   y = hx / (H − h)
 *
 * 于是 dy/dt = h/(H − h) · dx/dt，即影子长度按固定比例跟随行人速度。
 * 影子**末端**的位置是 x + y = Hx/(H − h)，它的速度是
 *   d(x+y)/dt = H/(H − h) · dx/dt
 * —— 比影子长度变化率大，这两个量必须分开显示。
 *
 * 行人从灯柱出发走向远处（x 从 0 增大），dx/dt > 0。
 */
export function createShadow(spec = {}) {
  const H = Number(spec.H)
  const h = Number(spec.h)
  const x0 = Number(spec.x0 ?? 0)
  const v = Number(spec.vx ?? 1)

  const valid =
    isNum(H) && H > 0 && isNum(h) && h > 0 && h < H && isNum(x0) && x0 >= 0 && isNum(v)
  if (!valid) {
    return {
      ok: false,
      note: '参数无效：需要 H > h > 0 且 x₀ ≥ 0。若 h ≥ H，行人不会投出影子。',
      stateAt: () => makeState({ t: NaN, status: 'undefined', note: '参数无效' })
    }
  }

  const ratio = h / (H - h) // y = ratio · x
  const tipRatio = H / (H - h) // 末端位置 = tipRatio · x

  /** 影长变化率比例 dy/dt ÷ dx/dt */
  const dydtFactor = ratio
  /** 末端速度比例 d(x+y)/dt ÷ dx/dt */
  const tipFactor = tipRatio

  function stateAt(t) {
    if (!isNum(t)) return makeState({ t: NaN, status: 'undefined' })
    const x = x0 + v * t
    if (x < 0) {
      return makeState({
        t,
        x,
        y: null,
        tip: null,
        dydt: null,
        dtipdt: null,
        status: 'out-of-range',
        note:
          'x < 0 表示行人走到了灯柱的另一侧，此时相似三角形的画法变了（影子出现在另一侧），' +
          '本模型不再适用。'
      })
    }
    const y = ratio * x
    const tip = x + y
    return makeState({
      t,
      x,
      y,
      tip,
      dxdt: v,
      dydt: dydtFactor * v,
      dtipdt: tipFactor * v,
      ratio,
      tipRatio,
      status: 'ok',
      note: ''
    })
  }

  return {
    ok: true,
    kind: 'shadow',
    params: { H, h, x0, vx: v },
    ratio,
    tipRatio,
    dydtFactor,
    tipFactor,
    stateAt,
    analytic: () => ({ dydt: dydtFactor * v, dtipdt: tipFactor * v, dxdt: v }),
    numericRateAt(t, opts = {}) {
      return numericRate((u) => stateAt(u).y, t, opts)
    },
    numericTipRateAt(t, opts = {}) {
      return numericRate((u) => stateAt(u).tip, t, opts)
    },
    limits: {
      // 声明的时间域必须是**实际可用**的区间，而不是一个宽松的 [0, ∞)。
      // v0.4.4 修正：声明 [0,∞) 但 stateAt 允许部分负时间，两者不一致。
      // 实际可用域由 x(t) = x₀ + v·t ≥ 0 决定：
      //   v > 0 ⇒ t ≥ −x₀/v（允许负时间，但行人仍在灯柱同侧）；
      //   v < 0 ⇒ t ≤ x₀/|v|（走到灯柱为止）；
      //   v = 0 ⇒ 全域。
      domain: (() => {
        if (v > 0) return [-x0 / v, Infinity]
        if (v < 0) return [-Infinity, x0 / Math.abs(v)]
        return [-Infinity, Infinity]
      })(),
      tMin: v > 0 ? -x0 / v : -Infinity,
      tMax: v < 0 ? x0 / Math.abs(v) : Infinity,
      xMin: 0,
      note: 'x ≥ 0：行人必须与影子在同一侧。声明的时间域与 stateAt 的判据一致。'
    },
    /** 该时刻是否在声明的时间域内（与 stateAt 用同一判据） */
    inDomain(t) {
      const x = x0 + v * t
      return Number.isFinite(x) && x >= 0
    }
  }
}

/* ================================================================== */
/* 案例 4：溶液稀释                                                    */
/* ================================================================== */

/**
 * 充分混合的溶液箱：初始体积 V₀、溶质质量 M₀，以恒定流量 Q 注入**纯水**，
 * 同时没有流出（这是简化的模型，不是连续搅拌釜反应器 CSTR）。
 *
 *   V(t) = V₀ + Qt          （体积线性增长）
 *   M(t) = M₀               （溶质质量守恒：只加水，不带进也不带出溶质）
 *   C(t) = M₀ / (V₀ + Qt)   （浓度 = 质量 / 体积）
 *
 * 商的求导：
 *   dC/dt = M₀ · d/dt[1/V] = −M₀ Q / V² = −M₀Q / (V₀ + Qt)²
 *
 * 浓度单调下降、变化率趋于 0，但浓度永远不为 0 —— 这是「稀释」与「清空」的区别。
 */
export function createDilution(spec = {}) {
  const V0 = Number(spec.V0)
  const M0 = Number(spec.M0)
  const Q = Number(spec.Q ?? 0)
  const Vmax = Number(spec.Vmax ?? Infinity)

  const valid =
    isNum(V0) && V0 > 0 && isNum(M0) && M0 >= 0 && isNum(Q) && Q >= 0 &&
    (Vmax === Infinity || (isNum(Vmax) && Vmax > V0))
  if (!valid) {
    return {
      ok: false,
      note: '参数无效：需要 V₀ > 0、M₀ ≥ 0、Q ≥ 0，且容量上限大于初始体积。',
      stateAt: () => makeState({ t: NaN, status: 'undefined', note: '参数无效' })
    }
  }

  const C0 = M0 / V0
  const capTime = Vmax === Infinity || Q <= 0 ? null : (Vmax - V0) / Q

  function stateAt(t) {
    if (!isNum(t)) return makeState({ t: NaN, status: 'undefined' })
    if (t < 0) {
      return makeState({
        t,
        V: null,
        M: null,
        C: null,
        dCdt: null,
        status: 'out-of-range',
        note: 't < 0 不在模型讨论范围内。'
      })
    }

    const rawV = V0 + Q * t
    let V = rawV
    let status = 'ok'
    let note = ''
    if (Vmax !== Infinity && rawV > Vmax) {
      V = Vmax
      status = 'capped'
      note = `t = ${capTime.toFixed(2)} 之后容器已满。模型没有溢流项，满之后浓度不再变化。`
    }

    const M = M0 // 质量守恒
    const C = V > 0 ? M / V : null
    const dCdt = V > 0 ? (-M0 * Q) / (V * V) : null

    if (status === 'capped') {
      return makeState({
        t,
        V,
        M,
        C,
        dCdt: 0,
        dVdt: 0,
        C0,
        initialVolume: V0,
        initialMass: M0,
        capTime,
        status,
        note
      })
    }

    return makeState({
      t,
      V,
      M,
      C,
      dCdt,
      dVdt: Q,
      C0,
      initialVolume: V0,
      initialMass: M0,
      capTime,
      status,
      note
    })
  }

  return {
    ok: true,
    kind: 'dilution',
    params: { V0, M0, Q, Vmax },
    C0,
    capTime,
    stateAt,
    analytic: (t) => {
      const st = stateAt(t)
      return { dCdt: st.dCdt, dVdt: st.dVdt }
    },
    numericRateAt(t, opts = {}) {
      return numericRate((u) => stateAt(u).C, t, opts)
    },
    limits: {
      domain: capTime !== null ? [0, capTime] : [0, Infinity],
      capAt: capTime,
      note: '容量上限之外模型失效；溶质质量守恒要求没有流出。'
    }
  }
}

/* ================================================================== */
/* 案例总表                                                            */
/* ================================================================== */

export const MODEL_FACTORY = {
  cylinder: createCylinderTank,
  cone: createConicalTank,
  shadow: createShadow,
  dilution: createDilution
}

export function createModel(kind, params) {
  const f = MODEL_FACTORY[kind]
  if (!f) return null
  return f(params)
}

/**
 * 把状态里的「变化率」整理成可显示的一行行，带符号与单位。
 * 界面直接用这个结构，避免各处各写一套格式化。
 */
export function rateRows(state, units = {}) {
  const L = units.length ?? 'cm'
  const V3 = units.volume ?? 'cm³'
  const T = units.time ?? 's'
  const rows = []
  const push = (key, label, value, unit, note = '') => {
    rows.push({ key, label, value: isNum(value) ? value : null, infinite: value === Infinity || value === -Infinity, unit, note })
  }
  if (state?.dhdt !== undefined) push('dhdt', '水位变化率 dh/dt', state.dhdt, `${L}/${T}`)
  if (state?.dydt !== undefined) push('dydt', '影长变化率 dy/dt', state.dydt, `${L}/${T}`)
  if (state?.dtipdt !== undefined) push('dtipdt', '影子末端速度 d(x+y)/dt', state.dtipdt, `${L}/${T}`)
  if (state?.dCdt !== undefined) push('dCdt', '浓度变化率 dC/dt', state.dCdt, `质量/${V3}·${T}`)
  if (state?.dVdt !== undefined) push('dVdt', '体积变化率 dV/dt', state.dVdt, `${V3}/${T}`)
  return rows
}
