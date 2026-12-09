/**
 * ============================================================
 * 二维抛体运动内核（理想抛体，无空气阻力）
 * ------------------------------------------------------------
 * 纯函数，不依赖 Vue / DOM / JSXGraph，可被 node --test 直接加载。
 *
 * 模型（质点、无阻力、g 恒定竖直向下、地面水平、落地即停）：
 *   x(t) = v₀cosθ · t
 *   y(t) = h₀ + v₀sinθ · t − g t²/2
 *   vx(t) = v₀cosθ            （恒定）
 *   vy(t) = v₀sinθ − g t
 *   ax = 0,  ay = −g          （恒定）
 *   |v(t)| = √(vx² + vy²)
 *
 * 关键约定：
 *  1. **三角函数残差必须清理**。cos(π/2) 在浮点下是 6.1e-17 而不是 0，
 *     若直接拿它算射程，竖直上抛会得到一个虚假的水平位移。
 *     所有「本应为零」的分量都在这里显式归零。
 *  2. **落地即停止模型**。y < 0 之后不再让物体穿过地面，返回 status: 'landed'。
 *  3. **射程 ≠ 位移向量的模 ≠ 累计路程**。三者在本模块里是三个不同的量：
 *     - 射程 range：落地点到抛出点的**水平**距离；
 *     - 位移向量 |Δr|：起点到当前点的直线距离；
 *     - 累计路程 L：∫|v|dt（单调不减）。
 *  4. 参数非法一律拒绝，绝不返回「看起来正常」的 NaN。
 * ============================================================
 */

const EPS = Number.EPSILON

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * 把「本应为零」的量归零。
 *
 * 判据不是绝对阈值，而是相对于同一组参数下的**特征量级**：
 * 水平特征速度 vx 与 v0 相比小到 1e-14 以下时，就认为它是 0。
 */
function snapZero(v, scale) {
  if (!isNum(v)) return v
  const s = Math.abs(scale)
  if (s === 0) return v === 0 ? 0 : v
  return Math.abs(v) <= 1e-14 * s ? 0 : v
}

const DEG = Math.PI / 180

/* ================================================================== */
/* 一、解析解的各个特征量                                              */
/* ================================================================== */

/**
 * 计算一次抛体的全部解析特征量。
 *
 * @param {Object} spec
 * @param {number} spec.v0 初速度大小（m/s），≥ 0
 * @param {number} spec.angleDeg 抛射角（度），0..90
 * @param {number} spec.h0 初始高度（m），≥ 0
 * @param {number} spec.g 重力加速度（m/s²），> 0
 * @returns {Object}
 */
export function projectileSolution(spec = {}) {
  const v0 = Number(spec.v0)
  const angleDeg = Number(spec.angleDeg)
  const h0 = Number(spec.h0)
  const g = Number(spec.g)

  const invalid = (note) => ({
    ok: false,
    note,
    v0,
    angleDeg,
    h0,
    g,
    vx: null,
    vy0: null,
    flightTime: null,
    apexTime: null,
    apexHeight: null,
    range: null,
    landingSpeed: null,
    peakSpeed: null,
    pathLength: null,
    degenerate: true
  })

  if (!isNum(v0) || v0 < 0) return invalid('初速度 v₀ 必须是非负有限数。')
  if (!isNum(angleDeg)) return invalid('抛射角必须是有限数。')
  if (angleDeg < 0 || angleDeg > 90) return invalid('抛射角必须在 0° 到 90° 之间。')
  if (!isNum(h0) || h0 < 0) return invalid('初始高度必须是非负有限数。')
  if (!isNum(g) || g <= 0) return invalid('重力加速度必须是正有限数。')

  const theta = angleDeg * DEG
  const cosT = Math.cos(theta)
  const sinT = Math.sin(theta)

  // 清理三角函数的浮点残差
  const vx = snapZero(v0 * cosT, v0)
  const vy0 = snapZero(v0 * sinT, v0)
  const speed = Math.hypot(vx, vy0)

  /**
   * 落地时间：解 h₀ + vy0·t − g t²/2 = 0，取正根。
   *
   * 注意三种退化情形：
   *  - v0 = 0 且 h0 = 0：物体一开始就在地面且没有速度 ⇒ 飞行时间 0；
   *  - v0 = 0 且 h0 > 0：自由落体，t = √(2h₀/g)；
   *  - vy0 = 0 且 h0 > 0：平抛，同样 t = √(2h₀/g)。
   */
  let flightTime
  if (speed === 0 && h0 === 0) {
    flightTime = 0
  } else {
    const disc = vy0 * vy0 + 2 * g * h0
    flightTime = (vy0 + Math.sqrt(Math.max(0, disc))) / g
  }

  /** 最高点时刻：vy = 0 ⇒ t = vy0/g。只有 vy0 > 0 时才是「真实」的最高点 */
  const apexTime = vy0 > 0 ? vy0 / g : 0
  const hasApexAboveStart = vy0 > 0
  const apexHeight = h0 + (vy0 > 0 ? (vy0 * vy0) / (2 * g) : 0)
  const apexTimeInFlight = hasApexAboveStart && apexTime <= flightTime ? apexTime : null

  /** 水平射程（落地点到抛出点的水平距离） */
  const range = vx * flightTime

  /** 落地瞬时速度 */
  const vyLand = vy0 - g * flightTime
  const landingSpeed = Math.hypot(vx, vyLand)
  /** 落地时的速度分量（供界面显示方向） */
  const landingVx = vx
  const landingVy = vyLand

  /** 起点速率（同时也是「初速度」） */
  const peakSpeed = speed

  return {
    ok: true,
    note: '',
    v0,
    angleDeg,
    h0,
    g,
    theta,
    vx,
    vy0,
    speed,
    flightTime,
    apexTime: apexTimeInFlight,
    apexTimeRaw: apexTime,
    apexHeight,
    apexX: vx * (apexTimeInFlight ?? 0),
    hasApexAboveStart,
    range,
    landingVx,
    landingVy,
    landingSpeed,
    peakSpeed,
    degenerate: flightTime <= 0,
    /** 是否竖直运动（水平速度恰为 0） */
    vertical: vx === 0
  }
}

/* ================================================================== */
/* 二、状态：某一时刻的位置、速度、加速度                              */
/* ================================================================== */

/**
 * 建立抛体模型实例。
 *
 * `stateAt(t)` 的状态语义：
 *  - `ok`         在飞行中；
 *  - `landed`     t > 落地时间，物体已经停在地面（不再穿透）;
 *  - `undefined`  参数非法。
 */
export function createProjectile(spec = {}) {
  const sol = projectileSolution(spec)
  if (!sol.ok) {
    return {
      ok: false,
      note: sol.note,
      solution: sol,
      stateAt: () => ({
        t: NaN,
        status: 'undefined',
        note: sol.note,
        x: null,
        y: null,
        vx: null,
        vy: null,
        speed: null,
        ax: 0,
        ay: null
      })
    }
  }

  const { v0, angleDeg, h0, g, vx, vy0, flightTime } = sol

  /**
   * t 时刻的状态。t < 0 视为越界；t > flightTime 视为已落地。
   */
  function stateAt(t) {
    if (!isNum(t)) return { t: NaN, status: 'undefined', note: '时间必须是有限数。' }

    const tEff = Math.min(t, flightTime)
    const x = vx * tEff
    const y = h0 + vy0 * tEff - 0.5 * g * tEff * tEff
    const vy = vy0 - g * tEff
    const vySafe = snapZero(vy, Math.max(v0, Math.sqrt(2 * g * h0), 1))
    const speed = Math.hypot(vx, vySafe)

    // 浮点误差可能让落地时刻的 y 变成 −1e-16；这里把它钳到 0
    const yClean = Math.abs(y) <= 1e-12 * Math.max(1, h0, sol.apexHeight) ? 0 : y

    if (t < 0) {
      return {
        t,
        status: 'out-of-range',
        note: 't < 0 不在模型讨论范围内（抛出时刻为 0）。',
        x: null,
        y: null,
        vx: null,
        vy: null,
        speed: null,
        ax: 0,
        ay: -g
      }
    }

    if (t > flightTime + 1e-12) {
      // 已落地：位置钉在落地点，速度归零（模型结束）
      return {
        t,
        tEff: flightTime,
        status: 'landed',
        note: `物体已在 t = ${flightTime.toFixed(3)} s 落地。落地之后自由运动模型结束，不再继续穿过地面。`,
        x: sol.range,
        y: 0,
        vx: 0,
        vy: 0,
        speed: 0,
        ax: 0,
        ay: 0
      }
    }

    const landed = Math.abs(t - flightTime) <= 1e-12 * Math.max(1, flightTime)
    return {
      t,
      tEff,
      status: landed ? 'landed' : 'ok',
      note: landed ? '这一刻正好落地：y = 0，模型到此为止。' : '',
      x,
      y: yClean,
      vx,
      vy: vySafe,
      speed,
      ax: 0,
      ay: -g,
      /** 切线斜率 dy/dx = vy/vx；vx = 0 时为 null（垂直切线） */
      slope: vx === 0 ? null : vySafe / vx,
      /** 位移向量（从抛出点算起） */
      dx: x,
      dy: yClean - h0,
      displacement: Math.hypot(x, yClean - h0)
    }
  }

  /**
   * 累计路程：L(t) = ∫₀ᵗ |v(τ)| dτ。
   *
   * 用独立数值积分（不解析求值）—— 解析值这里不给，因为它没有简单闭式，
   * 而且本项目的规矩是「数值一侧不读解析结果」。
   */
  function pathLength(t, opts = {}) {
    // 采样数必须显式合法：v0.4.4 里 `count: NaN` 会让 n 变成 NaN，
    // 循环一次也不进、sum 保持 0，然后返回 ok:true / value:0 / evals:NaN ——
    // 一个看起来成功的假结果。
    if (opts.count !== undefined && opts.count !== null) {
      const raw = Number(opts.count)
      if (!Number.isFinite(raw) || raw < 2) {
        return {
          ok: false,
          value: null,
          evals: null,
          note: `采样数必须是不小于 2 的有限数（收到 ${String(opts.count)}），拒绝计算。`
        }
      }
    }
    const tEndRaw = isNum(t) ? t : NaN
    if (!isNum(tEndRaw)) {
      return { ok: false, value: null, evals: null, note: '时间必须是有限数。' }
    }
    if (tEndRaw < 0) {
      return { ok: false, value: null, evals: null, note: 't < 0 超出模型时间域。' }
    }
    const tEnd = Math.min(tEndRaw, flightTime)
    if (tEnd <= 0) return { ok: true, value: 0, evals: 0, note: '起点处路程为 0。' }
    const n = Math.max(2, Math.floor(Number(opts.count ?? 2000)))
    const h = tEnd / n
    // 复合 Simpson
    let sum = 0
    for (let i = 0; i < n; i += 1) {
      const a = i * h
      const b = (i + 1) * h
      const va = Math.hypot(vx, vy0 - g * a)
      const vb = Math.hypot(vx, vy0 - g * b)
      const vm = Math.hypot(vx, vy0 - g * (a + b) / 2)
      sum += (h / 6) * (va + 4 * vm + vb)
    }
    return { ok: Number.isFinite(sum), value: sum, evals: 2 * n + 1, note: '复合 Simpson（2000 段）' }
  }

  return {
    ok: true,
    note: '',
    params: { v0, angleDeg, h0, g },
    solution: sol,
    stateAt,
    pathLength,
    /** 采样整条轨迹（用于绘图） */
    sampleTrajectory(count = 240) {
      const n = Math.max(2, Math.floor(count))
      const xs = []
      const ys = []
      const ts = []
      for (let i = 0; i < n; i += 1) {
        const t = flightTime === 0 ? 0 : (flightTime * i) / (n - 1)
        const st = stateAt(t)
        ts.push(t)
        xs.push(st.x)
        ys.push(st.y)
      }
      return { xs, ys, ts }
    },
    /** 采样速度曲线 */
    sampleVelocity(count = 240) {
      const n = Math.max(2, Math.floor(count))
      const ts = []
      const vxs = []
      const vys = []
      const speeds = []
      for (let i = 0; i < n; i += 1) {
        const t = flightTime === 0 ? 0 : (flightTime * i) / (n - 1)
        const st = stateAt(t)
        ts.push(t)
        vxs.push(st.vx)
        vys.push(st.vy)
        speeds.push(st.speed)
      }
      return { ts, vxs, vys, speeds }
    }
  }
}

/* ================================================================== */
/* 三、轨迹方程（消去参数 t）                                          */
/* ================================================================== */

/**
 * 由 x 求轨迹上的 y。
 *
 *   y = h₀ + x·tanθ − g x² / (2 v₀² cos²θ)
 *
 * **vx = 0 时（竖直运动）这个式子不成立**：分母为 0，轨迹是一条竖直线。
 * 这时只能回答「x 必须等于 0，y 由竖直运动决定」。
 *
 * @returns {{ok:boolean, y:number|null, kind:'curve'|'vertical', note:string}}
 */
export function trajectoryY(sol, x) {
  if (!sol || !sol.ok) return { ok: false, y: null, kind: 'curve', note: '解无效。' }
  if (!isNum(x)) return { ok: false, y: null, kind: 'curve', note: 'x 必须是有限数。' }

  if (sol.vertical || sol.vx === 0) {
    // 竖直运动：轨迹是竖直线 x = 0
    if (Math.abs(x) > 1e-12 * Math.max(1, sol.h0)) {
      return {
        ok: false,
        y: null,
        kind: 'vertical',
        note: '水平速度为 0：轨迹是一条竖直线，只有 x = 0 这一条线上的点，无法用 y(x) 表示。'
      }
    }
    return { ok: true, y: null, kind: 'vertical', note: '竖直运动：y 由竖直方向的运动单独决定。' }
  }

  const theta = sol.theta
  const cos2 = Math.cos(theta) ** 2
  const y = sol.h0 + x * Math.tan(theta) - (sol.g * x * x) / (2 * sol.v0 * sol.v0 * cos2)
  return { ok: true, y, kind: 'curve', note: '' }
}

/**
 * 轨迹的切线斜率 dy/dx = vy/vx。
 *
 * 三种情形必须分开：
 *  - vx ≠ 0：斜率有限，正常；
 *  - vx = 0 且 vy ≠ 0：**垂直切线**（斜率不存在，不是无穷大）；
 *  - vx = 0 且 vy = 0：速度为零，**切线斜率无法定义**。
 */
export function slopeAt(sol, t, opts = {}) {
  if (!sol || !sol.ok || !isNum(t)) {
    return { ok: false, kind: 'undefined', slope: null, note: '参数无效。' }
  }

  // ---- 时间域与落地语义（v0.5.0 修正）----
  //
  // v0.4.4 的错误：`slopeAt(sol, -1)` 照样返回一个正常斜率（把 t 钳到 0），
  // 而 `stateAt(-1)` 已经报 out-of-range；落地之后也仍返回落地前斜率。
  // 两套语义打架。
  //
  // 现在：
  //  - t < 0 ⇒ 越界，不给斜率；
  //  - t 严格大于落地时刻 ⇒ 模型已结束（物体不再运动），切线不存在；
  //  - 恰好落地（t = T，或 opts.landingSide === 'before'）⇒ 可以给出**落地前**
  //    的瞬时斜率，但必须标成 landing，与「飞行中」明确区分。
  const T = sol.flightTime
  const eps = 1e-9 * Math.max(1, Math.abs(T))
  if (t < -eps) {
    return { ok: false, kind: 'out-of-range', slope: null, note: `t < 0 超出模型时间域（模型从 t = 0 开始）。` }
  }
  if (T <= 0) {
    return { ok: false, kind: 'degenerate', slope: null, note: '飞行时间为 0，没有运动的轨迹与切线。' }
  }
  const atLanding = Math.abs(t - T) <= eps
  const afterLanding = t > T + eps
  if (afterLanding && opts.landingSide !== 'before') {
    return {
      ok: false,
      kind: 'landed',
      slope: null,
      note: '物体已落地，自由运动模型结束：落地之后没有轨迹，也就没有切线斜率。'
    }
  }
  const tEff = Math.min(t, T)
  const vy = sol.vy0 - sol.g * tEff
  const vx = sol.vx
  if (vx === 0 && vy === 0) {
    return {
      ok: false,
      kind: 'degenerate',
      slope: null,
      note: '速度向量为零，切线斜率没有定义（连方向都没有）。'
    }
  }
  if (vx === 0) {
    return {
      ok: false,
      kind: 'vertical',
      slope: null,
      note: '水平速度为 0：轨迹切线是**垂直的**，斜率不存在（不是无穷大）。'
    }
  }
  return {
    ok: true,
    kind: atLanding || afterLanding ? 'landing' : 'finite',
    slope: vy / vx,
    note:
      atLanding || afterLanding
        ? '这是**落地前**的瞬时切线斜率，只在极限意义上描述轨迹末端的方向；落地之后模型已结束。'
        : ''
  }
}

/* ================================================================== */
/* 四、抛射角与射程                                                    */
/* ================================================================== */

/**
 * 固定 v0、h0、g，给定抛射角时的射程。
 */
export function rangeAtAngle(v0, angleDeg, h0, g) {
  const s = projectileSolution({ v0, angleDeg, h0, g })
  return s.ok ? s.range : null
}

/**
 * 解析最优抛射角与最大射程。
 *
 *  - h₀ = 0：R(θ) = v₀² sin(2θ)/g，最优 θ* = 45°；
 *  - h₀ > 0：θ* = arctan(v₀/√(v₀² + 2gh₀))，Rmax = (v₀/g)√(v₀² + 2gh₀)。
 *
 * 注意 h₀ > 0 时 θ* < 45° —— 因为更高的抛出点让「多留一点水平速度」更划算。
 *
 * @returns {{ok:boolean, angleDeg:number|null, range:number|null, note:string}}
 */
export function optimalAngle(v0, h0, g) {
  const V = Number(v0)
  const H = Number(h0)
  const G = Number(g)
  if (!isNum(V) || V < 0 || !isNum(H) || H < 0 || !isNum(G) || G <= 0) {
    return { ok: false, angleDeg: null, range: null, note: '参数无效：需要 v₀ ≥ 0、h₀ ≥ 0、g > 0。' }
  }
  if (V === 0) {
    // 没有初速度：无论什么角度，射程都是 0（直接自由落体）。
    // v0.4.4 返回 angleDeg: 0 —— 那个 0 会被界面显示成「最优角 0°」，
    // 读起来像是一个结论。现在明确返回 null。
    return {
      ok: true,
      angleDeg: null,
      angleRad: null,
      range: 0,
      degenerate: true,
      note: '初速度为 0：所有抛射角的射程都是 0，**不存在唯一最优角**。'
    }
  }
  const angleRad = Math.atan(V / Math.sqrt(V * V + 2 * G * H))
  const angleDeg = (angleRad * 180) / Math.PI
  const range = (V / G) * Math.sqrt(V * V + 2 * G * H)
  return {
    ok: true,
    angleDeg,
    angleRad,
    range,
    at45: Math.abs(angleDeg - 45) < 1e-9,
    note:
      H === 0
        ? 'h₀ = 0：最优角恰为 45°（R = v₀²sin2θ/g 在 θ = 45° 取最大）。'
        : `h₀ > 0：最优角 ${angleDeg.toFixed(3)}° < 45° —— 抛出点更高，留更多水平速度更划算。`
  }
}

/**
 * 独立数值验证：在 [0°, 90°] 上密集采样 + 局部精化，找出射程最大的角度。
 *
 * **它不知道 arctan 那个公式**，只调用射程函数。这样才是真正的交叉验证。
 */
export function numericOptimalAngle(v0, h0, g, opts = {}) {
  const V = Number(v0)
  const H = Number(h0)
  const G = Number(g)
  if (!isNum(V) || V < 0 || !isNum(H) || H < 0 || !isNum(G) || G <= 0) {
    return { ok: false, angleDeg: null, range: null, note: '参数无效。' }
  }
  // v0 = 0：所有角度的射程都是 0，不存在唯一最优角。
  // v0.4.4 的错误：这种情况下仍返回一个具体角度（实测 3.5e-11°），
  // 看起来像「算出了一个最优角」，其实是没有意义的数值噪声。
  if (V === 0) {
    return {
      ok: true,
      angleDeg: null,
      range: 0,
      scanned: 0,
      degenerate: true,
      note: '初速度为 0：所有抛射角的射程都是 0，**不存在唯一最优角**。'
    }
  }

  const n = Math.max(32, Number(opts.count ?? 900))
  const R = (a) => {
    const s = projectileSolution({ v0: V, angleDeg: a, h0: H, g: G })
    return s.ok ? s.range : NaN
  }

  let bestA = 0
  let bestR = -Infinity
  for (let i = 0; i <= n; i += 1) {
    const a = (90 * i) / n
    const r = R(a)
    if (Number.isFinite(r) && r > bestR) {
      bestR = r
      bestA = a
    }
  }

  // 在最好的采样点附近做三分搜索精化
  const step = 90 / n
  let lo = Math.max(0, bestA - step)
  let hi = Math.min(90, bestA + step)
  for (let k = 0; k < 200 && hi - lo > 1e-10; k += 1) {
    const m1 = lo + (hi - lo) / 3
    const m2 = hi - (hi - lo) / 3
    if (R(m1) < R(m2)) lo = m1
    else hi = m2
  }
  const angleDeg = (lo + hi) / 2
  const range = R(angleDeg)
  return {
    ok: true,
    angleDeg,
    range,
    scanned: n + 1,
    note: '密集采样（901 个角度）+ 三分搜索精化，不依赖任何解析最优角公式。'
  }
}

/* ================================================================== */
/* 五、单位与格式化                                                    */
/* ================================================================== */

/** 速度分量 / 速率的常用单位换算（本实验只用 SI，但读数需要量纲标注） */
export const UNITS = {
  length: 'm',
  time: 's',
  speed: 'm/s',
  accel: 'm/s²',
  angle: '°'
}
