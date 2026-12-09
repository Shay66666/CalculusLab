/**
 * 傅里叶级数逼近方波 · 教学预设
 *
 * 标准方波（周期 2π、幅值 ±1、在 0 处取 0 的奇函数）：
 *
 *   S_N(x) = (4/π) Σ_{k=0}^{N−1} sin((2k+1)x) / (2k+1)
 *
 * 只用奇次谐波、系数 4/(π(2k+1))，这是教材里的标准形式。
 * 方波在 x = kπ 处跳跃，左极限与右极限相反，Fourier 级数在那里收敛到**平均值 0**。
 *
 * 关于「17.9%」：跳变幅度是 2，超调量约 0.17898，相对**跳变幅度**是 8.95%；
 * 但若拿它和「平台半幅 1」比，就是 17.9%。两种说法都对，界面上必须写清是哪个基准 ——
 * 早期文案写「9%」却没说是对跳变还是对幅值，容易读错。
 */

/**
 * 目标方波：sign(sin x)，在跳跃点取 0（即左右极限的平均值）。
 *
 * x = 0 处：x 从负到正穿过 0 时 sin x 从负变正，
 * 所以 **左极限 = −1、右极限 = +1**（跳变幅度 2）。
 * （早期文案把两者写反了。四个跳变点的方向：
 *   x = 0    : 左 −1，右 +1
 *   x = π    : 左 +1，右 −1
 *   x = −π   : 左 +1，右 −1
 *   x = 2π   : 左 +1，右 −1）
 */
export function squareWave(x) {
  const s = Math.sin(x)
  if (Math.abs(s) < 1e-12) return 0
  return s > 0 ? 1 : -1
}

/** 第 k 项（k 从 0 起）：4/π · sin((2k+1)x)/(2k+1) */
export function fourierTerm(x, k) {
  const m = 2 * k + 1
  return (4 / Math.PI) * (Math.sin(m * x) / m)
}

/**
 * 部分和 S_N(x)：k = 0 … N−1。
 * N 是**谐波个数**（不是最高频率）。
 */
export function fourierPartial(x, N) {
  let s = 0
  const n = Math.max(0, Math.round(N))
  for (let k = 0; k < n; k += 1) s += fourierTerm(x, k)
  return s
}

/**
 * 吉布斯超调的估计值：界面上不能直接算 sin 的离散最大值就宣布结论，
 * 所以这里用密集采样 + 峰值搜索，并明确标注它是**数值观察**。
 *
 * 理论上超调约为 1.17898（≈ 9% of 跳变幅度 2），不随 N 消失。
 */
/**
 * 锯齿波的峰值搜索（不复用方波那一个：两者的极限不同）。
 * 锯齿波 T_N(x) = (2/π)Σ(−1)^{k+1}sin(kx)/k，同样在跳变附近超调。
 */
export function sawtoothPeak(N, opts = {}) {
  const samples = Math.max(4001, Math.round(opts.samples ?? 12001))
  const span = 2 * Math.PI
  let best = -Infinity
  let bestX = null
  for (let i = 0; i < samples; i += 1) {
    const x = (span * i) / (samples - 1)
    let v = 0
    for (let k = 1; k <= N; k += 1) v += ((2 / Math.PI) * ((k % 2 === 1 ? 1 : -1) * Math.sin(k * x))) / k
    if (v > best) {
      best = v
      bestX = x
    }
  }
  return { peak: best, x: bestX, overshoot: best - 1 }
}

export function gibbsPeak(N, opts = {}) {
  const samples = Math.max(4001, Math.round(opts.samples ?? 20001))
  const span = 2 * Math.PI
  let best = 0
  let bestX = null
  for (let i = 0; i < samples; i += 1) {
    const x = (span * i) / (samples - 1)
    const v = fourierPartial(x, N)
    if (v > best) {
      best = v
      bestX = x
    }
  }
  // 超调相对**跳变幅度 2** 与相对**平台幅度 1** 分开给，避免歧义
  return { peak: best, x: bestX, overshoot: best - 1, relToJump: (best - 1) / 2, relToPlateau: best - 1 }
}

/** 给定跳跃点，返回左右极限（按 sign(sin x) 的实际走向） */
export function jumpLimits(x0) {
  // sin 在该点左侧的符号决定左极限
  const eps = 1e-9
  const left = Math.sin(x0 - eps) > 0 ? 1 : -1
  const right = Math.sin(x0 + eps) > 0 ? 1 : -1
  return { left, right, average: (left + right) / 2 }
}

export const presets = [
  {
    id: 'square',
    name: '方波（奇函数，±1）',
    tex: String.raw`S_N(x)=\frac{4}{\pi}\sum_{k=0}^{N-1}\frac{\sin\left((2k+1)x\right)}{2k+1}`,
    target: squareWave,
    partial: fourierPartial,
    view: { xmin: -2 * Math.PI, xmax: 2 * Math.PI, ymin: -1.6, ymax: 1.6 },
    kind: 'square',
    jumpAt: [0, Math.PI, -Math.PI, 2 * Math.PI, -2 * Math.PI],
    goal: '只加奇次谐波。N 越大，平台的平坦部分越平，但跳变处的尖峰**永远**留着。',
    note: '跳变点 x = kπ 处级数收敛到 0，正好是左极限 1 与右极限 −1 的平均值。'
  },
  {
    id: 'square3',
    name: '方波（只取前 2 个谐波，看形状）',
    tex: String.raw`S_2(x)=\frac{4}{\pi}\left(\sin x+\frac{\sin 3x}{3}\right)`,
    target: squareWave,
    partial: fourierPartial,
    view: { xmin: -2 * Math.PI, xmax: 2 * Math.PI, ymin: -1.8, ymax: 1.8 },
    fixedN: 2,
    kind: 'square',
    jumpAt: [0, Math.PI, -Math.PI, 2 * Math.PI, -2 * Math.PI],
    goal: '两个谐波就能看出「方」的雏形：基本周期 + 三次谐波把顶部压平一点。',
    note: '这就是傅里叶的想法：任何周期波形都可以拆成一系列正弦的叠加。'
  },
  {
    id: 'sawtooth',
    name: '锯齿波（对照）',
    tex: String.raw`T_N(x)=\frac{2}{\pi}\sum_{k=1}^{N}\frac{(-1)^{k+1}\sin(kx)}{k}`,
    target: (x) => {
      // 周期 2π 的锯齿波，取值在 (−1, 1)
      const t = x - 2 * Math.PI * Math.floor(x / (2 * Math.PI) + 0.5)
      return t / Math.PI
    },
    partial: (x, N) => {
      let s = 0
      for (let k = 1; k <= N; k += 1) s += ((2 / Math.PI) * ((k % 2 === 1 ? 1 : -1) * Math.sin(k * x))) / k
      return s
    },
    view: { xmin: -2 * Math.PI, xmax: 2 * Math.PI, ymin: -1.4, ymax: 1.4 },
    // 锯齿波的超调要单独算；跳变点在 ±π、±3π…
    kind: 'sawtooth',
    jumpAt: [Math.PI, -Math.PI],
    goal: '锯齿波用**全部**谐波（不只是奇次），系数按 1/k 衰减。',
    note: '对比方波：方波系数按 1/(2k+1) 衰减，锯齿波按 1/k —— 衰减越慢，逼近越「毛糙」，吉布斯越明显。'
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
