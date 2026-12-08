/**
 * ============================================================
 * LaTeX 层：把表达式 AST 转成 KaTeX 可渲染的字符串
 * 依赖 mathjs 的 toTex，再做一次“排版清理”，
 * 让输出更接近教材里手写公式的样子。
 * ============================================================
 */

import { parse } from 'mathjs'

/** 清理 mathjs 生成的 TeX 里的冗余空格与记号 */
function tidyTex(tex) {
  if (!tex) return ''
  return (
    tex
      // mathjs 用 ~ 表示窄空格，这里换成标准的 \, 更稳定
      .replace(/~/g, '\\,')
      // \mathrm{ln} → \ln
      .replace(/\\mathrm\{(ln|lg|log|sin|cos|tan|cot|sec|csc|exp)\}/g, '\\$1')
      // mathjs 偶尔把变量名包成 \mathrm{b}，去掉这层包装
      .replace(/\\mathrm\{([a-zA-Z]{1,3})\}/g, '$1')
      // { x} → x ：去掉单字母外面多余的花括号
      .replace(/\{\s*([a-zA-Z])\s*\}/g, '$1')
      // \left( x\right) → \left(x\right)
      .replace(/\\left\(\s+/g, '\\left(')
      .replace(/\s+\\right\)/g, '\\right)')
      .replace(/\\left\|\s+/g, '\\left|')
      .replace(/\s+\\right\|/g, '\\right|')
      // 压缩连续空格
      .replace(/ {2,}/g, ' ')
      .trim()
  )
}

/**
 * AST 节点 → TeX
 * @param {*} node mathjs 节点
 * @param {{parenthesis?: 'auto'|'keep'|'all'}} [opts]
 */
export function nodeToTex(node, opts = {}) {
  if (!node) return ''
  try {
    return tidyTex(node.toTex({ parenthesis: opts.parenthesis ?? 'auto', implicit: 'hide' }))
  } catch {
    return ''
  }
}

/**
 * 字符串 → TeX（失败时返回空串，由调用方降级为纯文本）
 * @param {string} raw
 */
export function expressionToTex(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  try {
    return nodeToTex(parse(s))
  } catch {
    return ''
  }
}

/**
 * 数字格式化（用于实时读数）
 * @param {number} v
 * @param {number} [digits]
 * @returns {string}
 */
export function formatNumber(v, digits = 4) {
  if (v === null || v === undefined) return '—'
  if (typeof v !== 'number' || Number.isNaN(v)) return '无定义'
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : '-∞'
  // 浮点噪声（如 4.16e-12）在教学场景下应视为 0
  if (Math.abs(v) < 1e-9) return '0'
  if (v === 0) return '0'
  const abs = Math.abs(v)
  if (abs >= 1e6 || abs < 1e-4) {
    return v.toExponential(2).replace('e', '×10^').replace('+', '')
  }
  // 去掉多余的尾随 0
  const fixed = v.toFixed(digits)
  return fixed.replace(/\.?0+$/, '') || '0'
}

/** 数字 → TeX（用于把读数嵌进公式） */
export function numberToTex(v, digits = 4) {
  if (typeof v !== 'number' || Number.isNaN(v)) return '\\text{无定义}'
  if (!Number.isFinite(v)) return v > 0 ? '+\\infty' : '-\\infty'
  if (Math.abs(v) >= 1e6 || (Math.abs(v) < 1e-4 && v !== 0)) {
    const exp = Math.floor(Math.log10(Math.abs(v)))
    const mant = v / 10 ** exp
    return `${formatNumber(mant, 2)}\\times10^{${exp}}`
  }
  return formatNumber(v, digits)
}

/** 极限值 → 人类可读文本 */
export function formatLimit(limit) {
  if (!limit) return '不存在'
  if (limit.kind === 'finite') return formatNumber(limit.value)
  if (limit.kind === 'infinite') return limit.sign > 0 ? '+∞' : '-∞'
  if (limit.kind === 'undefined') return '无定义'
  return '不存在（振荡）'
}
