/**
 * ============================================================
 * 相关变化率实验记录 → CSV
 * ------------------------------------------------------------
 * 纯函数，不依赖 DOM / Vue，便于直接测试。
 *
 * 表头注释必须带上：单位、模型假设、参数取值、数值状态。
 * 每条记录自带参数快照 —— 改过参数之后导出，旧行不会被新参数解释。
 * ============================================================
 */

const KIND_TEXT = {
  cylinder: '圆柱水箱：V = πR²h，dh/dt = Q/(πR²)（与水位无关）',
  cone: '倒圆锥水箱：V = πR²h³/(3H²)，dh/dt = QH²/(πR²h²)（h=0 处无界）',
  shadow: '路灯影子：y = hx/(H−h)，dy/dt = h/(H−h)·dx/dt，末端 d(x+y)/dt = H/(H−h)·dx/dt',
  dilution: '溶液稀释：C = M₀/(V₀+Qt)，dC/dt = −M₀Q/V²（质量守恒）'
}

const STATUS_TEXT = {
  ok: 'ok（模型有效）',
  capped: 'capped（已达容量边界，模型失效）',
  singular: 'singular（该时刻变化率无界）',
  'out-of-range': 'out-of-range（超出模型适用范围）',
  undefined: 'undefined（无定义）'
}

function cell(v) {
  if (v === Infinity) return 'Infinity'
  if (v === -Infinity) return '-Infinity'
  return Number.isFinite(v) ? String(v) : ''
}

function paramText(row, caseDef, params) {
  const p = row?.params ?? params ?? {}
  const schema = caseDef?.paramSchema ?? []
  if (!schema.length) return Object.entries(p).map(([k, v]) => `${k}=${v}`).join('；')
  return schema.map((s) => `${s.label}=${p[s.key]}${s.unit ? ' ' + s.unit : ''}`).join('；')
}

/**
 * @param {Object} opts
 * @param {Object} opts.caseDef 案例定义（paramSchema / units / id）
 * @param {Object} opts.params 当前参数
 * @param {Array} opts.records 记录行
 * @returns {string} 带 BOM 的 CSV
 */
export function buildRecordsCsv({ caseDef, params = {}, records = [] }) {
  const u = caseDef?.units ?? {}
  const pLabel = caseDef?.symbolLabel ?? '主量'
  const rLabel = caseDef?.primaryRateLabel ?? '变化率'

  const headers = [
    '时间t(s)',
    `${pLabel}(${u.length || u.volume || ''})`,
    `${rLabel}(${caseDef?.primaryRateUnit ?? ''})`,
    '数值状态'
  ]

  const lines = []
  lines.push('# Calculus Lab · 相关变化率实验记录')
  lines.push(`# 案例：${caseDef?.name ?? '—'}`)
  lines.push(`# 约束与结论：${KIND_TEXT[caseDef?.id] ?? '—'}`)
  lines.push(`# 参数：${paramText(null, caseDef, params) || '无'}`)
  lines.push(
    `# 单位：t 秒(s)；长度 ${u.length || '—'}；体积 ${u.volume || '—'}；` +
      `主量单位见列名；变化率单位见列名`
  )
  lines.push(
    '# 数值状态：ok=模型有效；capped=已达容量边界（模型失效）；' +
      'singular=该时刻变化率无界；out-of-range=超出模型适用范围'
  )

  // 按「案例 + 参数」分组，避免用最新参数解释旧行
  const groups = []
  const keyOf = (r) => `${r.caseId ?? caseDef?.id ?? ''}|${JSON.stringify(r.params ?? params ?? {})}`
  for (const r of records) {
    const k = keyOf(r)
    let g = groups.find((x) => x.key === k)
    if (!g) {
      g = { key: k, head: r, rows: [] }
      groups.push(g)
    }
    g.rows.push(r)
  }

  if (groups.length > 1) {
    lines.push(`# 注意：本文件的 ${records.length} 行来自 ${groups.length} 组不同的案例 / 参数，下面按组分别列出。`)
  }

  for (const g of groups) {
    if (groups.length > 1) {
      lines.push('')
      lines.push(
        `# --- 分组：${g.head.caseName ?? caseDef?.name ?? '—'}；参数：${paramText(g.head, caseDef, params) || '无'} ---`
      )
    }
    lines.push(headers.join(','))
    for (const r of g.rows) {
      lines.push([cell(r.t), cell(r.primary), cell(r.rate), STATUS_TEXT[r.status] ?? r.status ?? ''].join(','))
    }
  }

  if (!records.length) lines.push(headers.join(','))

  return '\ufeff' + lines.join('\n') + '\n'
}
