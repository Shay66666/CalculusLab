/**
 * 泰勒多项式 · 教学预设
 *
 * 系数全部手推，**不从数值差商反推**：
 *  eˣ  : 1/k!
 *  sin : 0, 1, 0, −1/3!, …
 *  cos : 1, 0, −1/2!, 0, …
 *  ln(1+x) : 0, 1, −1/2, 1/3, …
 *  1/(1−x) : 1,1,1,…（收敛半径 1，|x| > 1 时多项式反而越来越远）
 *
 * 每个预设给出 `nextDeriv`（第 n+1 阶导数的解析式），用于**采样上界**的余项估计。
 * 数值上它只能给出「采样到的最大值」，界面必须写成「采样上界」，不能写成「严格上界」。
 */

/** 通用：解析余项 M 的取值函数 */
const expNext = () => Math.exp
const sinNext = (n) => (n % 4 === 0 ? Math.sin : n % 4 === 1 ? Math.cos : n % 4 === 2 ? (x) => -Math.sin(x) : (x) => -Math.cos(x))
const cosNext = (n) => {
  const k = n % 4
  return k === 0 ? Math.cos : k === 1 ? (x) => -Math.sin(x) : k === 2 ? (x) => -Math.cos(x) : Math.sin
}

export const presets = [
  {
    id: 'exp',
    name: 'eˣ（在 0 处展开）',
    expr: 'e^x',
    tex: String.raw`e^{x}=1+x+\frac{x^{2}}{2!}+\frac{x^{3}}{3!}+\cdots`,
    f: Math.exp,
    coefs: (n) => {
      const out = []
      let fac = 1
      for (let k = 0; k <= n; k += 1) {
        if (k > 0) fac *= k
        out.push(1 / fac)
      }
      return out
    },
    nextDeriv: () => expNext(),
    view: { xmin: -3, xmax: 3, ymin: -3, ymax: 12 },
    x0: 0,
    radius: Infinity,
    radiusNote: '收敛半径 ∞：整条实轴上都收敛，但「收敛」不等于「这一刻就贴得紧」。',
    goal: '每加一阶，贴合范围明显变宽。阶数再高，远处也一定失效 —— 需要 xⁿ⁺¹ 足够小。',
    obs: Math.E
  },
  {
    id: 'sin',
    name: 'sin x（在 0 处展开）',
    expr: 'sin(x)',
    tex: String.raw`\sin x=x-\frac{x^{3}}{3!}+\frac{x^{5}}{5!}-\cdots`,
    f: Math.sin,
    coefs: (n) => {
      const out = []
      let fac = 1
      for (let k = 0; k <= n; k += 1) {
        if (k > 0) fac *= k
        let c = 0
        if (k % 2 === 1) {
          const m = (k - 1) / 2
          c = ((m % 2 === 0 ? 1 : -1) * 1) / fac
        }
        out.push(c)
      }
      return out
    },
    nextDeriv: (n) => sinNext(n + 1),
    view: { xmin: -8, xmax: 8, ymin: -3, ymax: 3 },
    x0: 0,
    radius: Infinity,
    radiusNote: 'sin 是奇函数：偶数阶系数全为 0，所以 T₄ 与 T₃ 长得完全一样。',
    goal: '奇阶才能补上新的弯。把阶数在 3 与 4 之间切换：曲线一动不动 —— 因为 4 次项系数是 0。',
    obs: 0
  },
  {
    id: 'cos',
    name: 'cos x（在 0 处展开）',
    expr: 'cos(x)',
    tex: String.raw`\cos x=1-\frac{x^{2}}{2!}+\frac{x^{4}}{4!}-\cdots`,
    f: Math.cos,
    coefs: (n) => {
      const out = []
      let fac = 1
      for (let k = 0; k <= n; k += 1) {
        if (k > 0) fac *= k
        let c = 0
        if (k % 2 === 0) {
          const m = k / 2
          c = (m % 2 === 0 ? 1 : -1) / fac
        }
        out.push(c)
      }
      return out
    },
    nextDeriv: (n) => cosNext(n + 1),
    view: { xmin: -7, xmax: 7, ymin: -3, ymax: 3 },
    x0: 0,
    radius: Infinity,
    radiusNote: 'cos 是偶函数：奇数阶系数全为 0，T₃ 与 T₂ 相同。',
    goal: '偶阶补上新的弯。注意 T₂ = 1 − x²/2 在 |x| < 1 附近就已经很贴，但到 |x| ≈ 2 就明显掉下去。',
    obs: 1
  },
  {
    id: 'log',
    name: 'ln(1+x)（在 0 处展开）',
    expr: 'ln(1+x)',
    tex: String.raw`\ln(1+x)=x-\frac{x^{2}}{2}+\frac{x^{3}}{3}-\cdots`,
    f: (x) => (x <= -1 ? NaN : Math.log1p(x)),
    coefs: (n) => {
      const out = []
      for (let k = 0; k <= n; k += 1) {
        if (k === 0) out.push(0)
        else out.push(((k % 2 === 1 ? 1 : -1) * 1) / k)
      }
      return out
    },
    nextDeriv: (n) => {
      // dⁿ⁺¹/dxⁿ⁺¹ ln(1+x) = (−1)ⁿ n! /(1+x)^{n+1}
      const k = n + 1
      let fac = 1
      for (let i = 2; i <= k; i += 1) fac *= i
      const sign = k % 2 === 1 ? 1 : -1
      return (x) => (x <= -1 ? NaN : (sign * fac) / Math.pow(1 + x, k))
    },
    view: { xmin: -0.9, xmax: 2.4, ymin: -3, ymax: 1.6 },
    x0: 0,
    radius: 1,
    radiusNote: '收敛半径 R = 1：|x| < 1 内收敛，x > 1 时多项式发散 —— 加阶反而更差。',
    goal: '在 x = 1.5 处把阶数从 3 调到 11：多项式越来越**远离** ln(1+x)。收敛半径不是装饰。',
    obs: Math.log(1.5) * 0 + Math.log(2.5)
  },
  {
    id: 'geom',
    name: '1/(1−x)（在 0 处展开）',
    expr: '1/(1-x)',
    tex: String.raw`\frac{1}{1-x}=1+x+x^{2}+x^{3}+\cdots`,
    f: (x) => (x === 1 ? NaN : 1 / (1 - x)),
    coefs: (n) => new Array(n + 1).fill(1),
    nextDeriv: (n) => {
      const k = n + 1
      let fac = 1
      for (let i = 2; i <= k; i += 1) fac *= i
      return (x) => (x >= 1 ? NaN : fac / Math.pow(1 - x, k + 1))
    },
    view: { xmin: -1.6, xmax: 1.9, ymin: -4, ymax: 6 },
    x0: 0,
    radius: 1,
    radiusNote: '所有系数都是 1，但收敛半径仍是 1 —— 系数不变大也会发散。',
    goal: '这是「加阶反而更差」最极端的样子：x = 1.2 处 Tₙ 一路增大，离 1/(1−1.2) = −5 越来越远。',
    obs: -5
  }
]

export function presetById(id) {
  return presets.find((p) => p.id === id) ?? presets[0]
}
