/**
 * ============================================================
 * 表达式层：字符串 → 规范化 → 校验 → 可编译求值对象
 * ------------------------------------------------------------
 * 设计原则：
 *  1. 只负责“能不能算”，不负责“怎么画”和“怎么显示”。
 *  2. 所有错误都转成中文可读信息，并尽量给出修改建议。
 *  3. 严格白名单：只允许初等函数 + 变量 x + 参数 a/b/c。
 * ============================================================
 */

import { parse } from 'mathjs'

/** 允许出现的自变量与可调参数 */
export const VARIABLE = 'x'
export const PARAM_NAMES = ['a', 'b', 'c']

/** 允许出现的常量（mathjs 内置） */
const ALLOWED_CONSTANTS = new Set(['e', 'pi', 'PI', 'E'])

/** 允许出现的函数（规范化之后的数学名） */
const ALLOWED_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh',
  'log', 'log10', 'log2',
  'sqrt', 'cbrt', 'nthRoot',
  'abs', 'exp',
  'floor', 'ceil', 'round', 'sign',
  'min', 'max', 'mod', 'pow'
])

/** 允许出现的运算符 */
const ALLOWED_OPERATORS = new Set([
  '+', '-', '*', '/', '^', 'unaryMinus', 'unaryPlus', 'mod', '%'
])

/** 比较 / 逻辑运算符：单独给出更友好的提示 */
const RELATIONAL_OPERATORS = new Set([
  'smaller', 'larger', 'smallerEq', 'largerEq', 'equal', 'unequal',
  '<', '>', '<=', '>=', '==', '!=',
  'and', 'or', 'not', 'xor'
])

/** 常见写法 → 规范化写法（按顺序替换，注意先长后短） */
const ALIAS_RULES = [
  [/\barcsin\b/gi, 'asin'],
  [/\barccos\b/gi, 'acos'],
  [/\barctan\b/gi, 'atan'],
  [/\bln\b/gi, 'log'],
  [/\blg\b/gi, 'log10'],
  [/\btg\b/gi, 'tan'],
  [/\bctg\b/gi, 'cot'],
  [/\bsh\b/gi, 'sinh'],
  [/\bch\b/gi, 'cosh'],
  [/\bth\b/gi, 'tanh']
]

/** 表达式长度上限，防止粘贴超长内容导致卡顿 */
const MAX_LENGTH = 240

const SUPERSCRIPTS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }

/**
 * 规范化：把各种“人类写法”转成 mathjs 能解析的写法。
 * @param {string} raw
 * @returns {{ text: string, notes: string[] }}
 */
export function normalize(raw) {
  const notes = []
  let s = String(raw ?? '')

  // 全角字符与数学符号
  s = s
    .replace(/[\uFF08]/g, '(')
    .replace(/[\uFF09]/g, ')')
    .replace(/[\uFF0C\u3001]/g, ',')
    .replace(/[\u2212\u2013\u2014\uFF0D]/g, '-')
    .replace(/[\u00D7\u22C5\u00B7]/g, '*')
    .replace(/[\u00F7\u2044]/g, '/')
    .replace(/[\u03C0]/g, 'pi')
    .replace(/[\u00A0\u3000]/g, ' ')

  // 上标数字：x² → x^2
  if (/[\u2070\u00B9\u00B2\u00B3\u2074-\u2079\u207B]/.test(s)) {
    s = s.replace(/([\u2070\u00B9\u00B2\u00B3\u2074-\u2079\u207B]+)/g, (m) => {
      const digits = [...m].map((ch) => SUPERSCRIPTS[ch] ?? '').join('')
      return '^' + digits
    })
    notes.push('已把上标数字转换为幂运算，如 x² → x^2')
  }

  // 根号：√(x+1) → sqrt(x+1)；√x → sqrt(x)
  if (s.includes('\u221A')) {
    s = s.replace(/\u221A\s*\(/g, 'sqrt(')
    s = s.replace(/\u221A\s*([a-zA-Z0-9.]+)/g, 'sqrt($1)')
    notes.push('已把 √ 转换为 sqrt()')
  }

  // 只压缩空白，不能整体删除：
  // "sin x" 必须保留空格才能被识别为“函数名误用”，否则会变成未知符号 sinx
  s = s.replace(/\s+/g, ' ').trim()
  // 常见幂写法 ** → ^
  s = s.replace(/\*\*/g, '^')

  // 允许用户顺手写成 y = ... ，直接取右侧；
  // 但 f(x)=... 这类函数定义式要拦下来，引导只写右侧表达式
  const eq = s.indexOf('=')
  if (eq >= 0) {
    const left = s.slice(0, eq).trim()
    if (/^y$/i.test(left)) {
      s = s.slice(eq + 1).trim()
      notes.push('已自动忽略等号左侧的 y =')
    }
  }

  for (const [re, to] of ALIAS_RULES) s = s.replace(re, to)

  return { text: s, notes }
}

/**
 * 把 mathjs 的英文报错翻译成中文提示。
 */
function translateSyntaxError(err, text) {
  const msg = String(err?.message || '')
  const char = typeof err?.char === 'number' ? err.char : null

  let message = '表达式语法有误'
  let hint = '请检查括号是否成对、运算符两侧是否都有内容。'

  if (/Unexpected end of expression/i.test(msg)) {
    message = '表达式不完整'
    hint = '末尾似乎缺少内容，例如 x^ 后面还需要指数，sin( 后面还需要参数。'
  } else if (/Value expected/i.test(msg)) {
    message = '运算符后缺少数值'
    hint = '检查是否连续写了两个运算符，例如 2**3、x+-、*x 这类写法。'
  } else if (/Unexpected operator|Unexpected part/i.test(msg)) {
    message = '出现了无法识别的内容'
    hint = '请只使用数字、x、a、b、c、四则运算、^ 以及标准函数名。'
  } else if (/Parenthesis \) expected|Parenthesis .* expected/i.test(msg)) {
    message = '括号不匹配'
    hint = '左括号和右括号数量不一致，请补齐。'
  } else if (/Unexpected type of argument/i.test(msg)) {
    message = '函数参数不合法'
    hint = '请确认函数调用形式正确，例如 sin(x)、log(x+1)、sqrt(abs(x))。'
  } else if (/Undefined symbol/i.test(msg)) {
    message = '出现了未定义的符号'
    hint = '本实验的自变量是 x，可调参数是 a、b、c。'
  }

  // 定位到出错位置，给出可视化的指针
  let pointer = null
  if (char !== null && char >= 0) {
    const at = Math.min(char, text.length)
    pointer = {
      index: at,
      preview: `${text.slice(0, at)}⟦${text.slice(at) || ' '}`
    }
    if (text.slice(0, at).length) {
      message += `（第 ${at + 1} 个字符附近）`
    }
  }

  return { message, hint, pointer }
}

/**
 * 递归校验 AST，只允许白名单内的节点。
 * @throws {Error} 携带 code 的自定义错误
 */
function validateNode(node, ctx) {
  if (!node || typeof node.type !== 'string') {
    throw makeError('PARSE', '无法解析表达式结构', '请重新输入一个数学表达式。')
  }

  switch (node.type) {
    case 'ConstantNode':
      return

    case 'ParenthesisNode':
      validateNode(node.content, ctx)
      return

    case 'SymbolNode': {
      const name = node.name
      if (name === VARIABLE) {
        ctx.usesX = true
        return
      }
      if (PARAM_NAMES.includes(name)) {
        if (!ctx.usedParams.includes(name)) ctx.usedParams.push(name)
        return
      }
      if (ALLOWED_CONSTANTS.has(name)) return
      if (ALLOWED_FUNCTIONS.has(name)) {
        throw makeError(
          'FUNC_NO_CALL',
          `函数 ${name} 后面缺少括号`,
          `请写成 ${name}(...)，例如 ${name}(x) 或 ${name}(2*x+1)。`
        )
      }
      throw makeError(
        'UNKNOWN_SYMBOL',
        `未识别的符号 “${name}”`,
        '自变量请用 x，可调参数请用 a、b、c；常数可用 pi、e。'
      )
    }

    case 'FunctionNode': {
      const fn = node.fn
      if (fn?.type !== 'SymbolNode') {
        throw makeError('FUNC_FORM', '函数调用形式不支持', '请直接写标准函数名，例如 sin(x)。')
      }
      if (!ALLOWED_FUNCTIONS.has(fn.name)) {
        throw makeError(
          'UNKNOWN_FUNCTION',
          `不支持的函数 “${fn.name}”`,
          `可用函数：sin、cos、tan、cot、ln/log、log10、sqrt、abs、exp、asin、sinh 等。`
        )
      }
      ctx.features[fn.name] = true
      const args = node.args || []
      if (args.length === 0) {
        throw makeError('FUNC_EMPTY', `函数 ${fn.name} 缺少参数`, `请写成 ${fn.name}(x)。`)
      }
      args.forEach((a) => validateNode(a, ctx))
      return
    }

    case 'OperatorNode': {
      if (RELATIONAL_OPERATORS.has(node.op)) {
        throw makeError(
          'UNSUPPORTED_NODE',
          '暂不支持不等式或逻辑运算',
          '请输入一个函数表达式，例如 x^2-3*x+1、sin(x)、1/(x-1)。'
        )
      }
      if (!ALLOWED_OPERATORS.has(node.op)) {
        throw makeError(
          'UNKNOWN_OPERATOR',
          `不支持的运算符 “${node.op}”`,
          '可用运算符：+ - * / ^ 以及括号。'
        )
      }
      if (node.op === '/') ctx.features.division = true
      if (node.op === '^') ctx.features.power = true
      ;(node.args || []).forEach((a) => validateNode(a, ctx))
      return
    }

    case 'AssignmentNode':
    case 'FunctionAssignmentNode':
      throw makeError(
        'ASSIGNMENT',
        '这里只需要输入等号右侧的表达式',
        '不要写 f(x) = ... 或 x = ...，直接输入例如 x^2-3*x+1 即可。'
      )

    case 'ConditionalNode':
      throw makeError('CONDITIONAL', '暂不支持分段函数写法', '第一阶段暂只支持单个初等函数表达式。')

    case 'ArrayNode':
    case 'ObjectNode':
    case 'IndexNode':
    case 'RangeNode':
    case 'BlockNode':
    case 'RelationalNode':
      throw makeError('UNSUPPORTED_NODE', '表达式类型不受支持', '请只输入一个初等函数表达式。')

    default:
      throw makeError('UNSUPPORTED_NODE', `表达式包含不支持的语法（${node.type}）`, '请简化表达式后重试。')
  }
}

/**
 * 构造带 code 的错误对象
 */
export function makeError(code, message, hint = '') {
  const err = new Error(message)
  err.code = code
  err.hint = hint
  err.isExpressionError = true
  return err
}

/**
 * 收集表达式里所有“分母”子树。
 * 用途：仅靠采样很难命中 x=0 这类单点奇点（例如 sin(x)/x），
 * 但分母的零点一定是候选间断点，可以精确求出来。
 *
 * @param {*} node mathjs AST
 * @returns {Array} 分母节点列表
 */
export function extractDenominators(node) {
  const list = []
  const seen = new Set()

  const walk = (n) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'OperatorNode' && n.op === '/' && n.args?.length === 2) {
      const den = n.args[1]
      const key = den.toString()
      if (!seen.has(key)) {
        seen.add(key)
        list.push(den)
      }
    }
    if (n.args) n.args.forEach(walk)
    if (n.content) walk(n.content)
  }

  walk(node)
  return list
}

/**
 * 根据用到的结构给出“定义域提醒”
 */
function buildDomainNotes(features) {
  const notes = []
  if (features.division) notes.push('含除法：分母为 0 的点不在定义域内')
  if (features.log) notes.push('含对数：真数必须大于 0')
  if (features.log10) notes.push('含常用对数：真数必须大于 0')
  if (features.sqrt) notes.push('含偶次根号：被开方数必须非负')
  if (features.tan) notes.push('含正切：x = π/2 + kπ 处无定义')
  if (features.cot) notes.push('含余切：x = kπ 处无定义')
  if (features.sec) notes.push('含正割：cos x = 0 处无定义')
  if (features.csc) notes.push('含余割：sin x = 0 处无定义')
  if (features.asin || features.acos) notes.push('反三角函数：自变量须在 [-1, 1] 内')
  return notes
}

/**
 * 解析并编译一个表达式。
 *
 * @param {string} raw 用户输入的原始字符串
 * @param {(raw:string)=>string} [toTex] LaTeX 转换函数（避免循环依赖，由调用方注入）
 * @returns {{
 *   ok: true, raw: string, normalized: string, tex: string,
 *   compiled: any, usedParams: string[], usesX: boolean,
 *   features: object, notes: string[]
 * } | { ok: false, raw: string, code: string, message: string, hint: string, pointer: any }}
 */
export function compileExpression(raw, toTex) {
  const source = String(raw ?? '').trim()

  if (!source) {
    return {
      ok: false,
      raw: source,
      code: 'EMPTY',
      message: '表达式为空',
      hint: '请输入例如 x^2-3*x+1、sin(x)、ln(x)、1/(x^2-1) 这样的表达式。'
    }
  }

  if (source.length > MAX_LENGTH) {
    return {
      ok: false,
      raw: source,
      code: 'TOO_LONG',
      message: '表达式过长',
      hint: `请控制在 ${MAX_LENGTH} 个字符以内。`
    }
  }

  const { text, notes: normalizeNotes } = normalize(source)

  if (!text) {
    return {
      ok: false,
      raw: source,
      code: 'EMPTY',
      message: '表达式为空',
      hint: '请输入一个含 x 的表达式。'
    }
  }

  // 明显的非法字符直接拦下（mathjs 对中文变量名比较宽容，这里要收紧）
  const illegal = text.match(/[^\x20-\x7E]/)
  if (illegal) {
    return {
      ok: false,
      raw: source,
      code: 'ILLEGAL_CHAR',
      message: `含有无法识别的字符 “${illegal[0]}”`,
      hint: '请使用英文半角符号输入，例如把“，”改成“,”，把“－”改成“-”。'
    }
  }

  let node
  try {
    node = parse(text)
  } catch (err) {
    const t = translateSyntaxError(err, text)
    return {
      ok: false,
      raw: source,
      code: 'SYNTAX',
      message: t.message,
      hint: t.hint,
      pointer: t.pointer
    }
  }

  const ctx = { usesX: false, usedParams: [], features: {} }
  try {
    validateNode(node, ctx)
  } catch (err) {
    if (err.isExpressionError) {
      return {
        ok: false,
        raw: source,
        code: err.code,
        message: err.message,
        hint: err.hint
      }
    }
    return {
      ok: false,
      raw: source,
      code: 'VALIDATE',
      message: '表达式校验失败',
      hint: String(err?.message || err)
    }
  }

  if (!ctx.usesX && ctx.usedParams.length === 0) {
    // 纯常数也允许（水平线），但给出提示
    normalizeNotes.push('这是常值表达式，图像是一条水平直线')
  }

  let compiled
  try {
    compiled = node.compile()
  } catch (err) {
    return {
      ok: false,
      raw: source,
      code: 'COMPILE',
      message: '表达式无法编译',
      hint: String(err?.message || err)
    }
  }

  // 编译通过后做一次试算，尽早暴露“能编译但算不了”的情况
  const probe = safeEvaluate(compiled, 0.7213, { a: 1, b: 1, c: 0 })
  if (probe.error && probe.error.code === 'UNDEFINED_SYMBOL') {
    return {
      ok: false,
      raw: source,
      code: 'UNKNOWN_SYMBOL',
      message: '出现了未定义的符号',
      hint: '自变量请用 x，可调参数请用 a、b、c。'
    }
  }

  let tex = ''
  try {
    tex = typeof toTex === 'function' ? toTex(node) : ''
  } catch {
    tex = ''
  }

  const domainNotes = buildDomainNotes(ctx.features)

  return {
    ok: true,
    raw: source,
    normalized: text,
    tex,
    node,
    compiled,
    denominators: extractDenominators(node),
    usedParams: ctx.usedParams,
    usesX: ctx.usesX,
    features: ctx.features,
    notes: [...normalizeNotes, ...domainNotes]
  }
}

/**
 * 安全求值：永远返回 { value } 或 { value: NaN, error }
 * @param {*} compiled mathjs 编译结果
 * @param {number} x
 * @param {{a:number,b:number,c:number}} params
 */
export function safeEvaluate(compiled, x, params) {
  const scope = {
    x,
    a: params?.a ?? 1,
    b: params?.b ?? 1,
    c: params?.c ?? 0
  }
  try {
    const value = compiled.evaluate(scope)
    if (typeof value !== 'number') {
      // 复数或其它类型：本阶段一律视为不可绘制
      if (value && typeof value.re === 'number' && typeof value.im === 'number') {
        return { value: NaN, error: { code: 'COMPLEX', message: '结果为复数，超出实函数绘制范围' } }
      }
      return { value: NaN, error: { code: 'NOT_NUMBER', message: '计算结果不是实数' } }
    }
    return { value }
  } catch (err) {
    const msg = String(err?.message || '')
    if (/Undefined symbol/i.test(msg)) {
      return { value: NaN, error: { code: 'UNDEFINED_SYMBOL', message: '未定义的符号' } }
    }
    return { value: NaN, error: { code: 'EVAL', message: msg || '无法计算' } }
  }
}

/**
 * 生成一个高性能求值器：复用同一个 scope 对象，避免每次求值都分配内存。
 * @param {*} compiled
 * @param {{a:number,b:number,c:number}} params
 * @returns {(x:number)=>number}
 */
export function createEvaluator(compiled, params) {
  const scope = {
    x: 0,
    a: params?.a ?? 1,
    b: params?.b ?? 1,
    c: params?.c ?? 0
  }
  return function evaluate(x) {
    scope.x = x
    try {
      const v = compiled.evaluate(scope)
      return typeof v === 'number' ? v : NaN
    } catch {
      return NaN
    }
  }
}
