/**
 * ============================================================
 * 运动学实验记录 → CSV
 * ------------------------------------------------------------
 * 纯函数，不依赖 DOM / Vue，便于直接测试。
 *
 * 表头注释必须带上三样东西，否则导出的数据过几天就没人看得懂了：
 *   1. 单位（每一个量的单位都写在列名里）
 *   2. 模型类型与参数取值
 *   3. 每一行的数值状态（解析值 / 数值推导 / 该时刻不存在）
 *
 * v0.4.1 修正：**每一行自带预设与参数快照**。
 * 原来的实现只写一份「当前参数」表头，记录里却可能混着改参数之前取的行，
 * 于是旧行被一个它根本不属于的模型解释了。现在如果记录跨了多组参数，
 * CSV 会按参数分组输出，每组前面单独写一段注释。
 * ============================================================
 */

export const CSV_HEADERS = [
  '时间t(s)',
  '位置s(m)',
  '速度v(m/s)',
  '加速度a(m/s^2)',
  '累计路程(m)',
  '位移(m)',
  '运动状态',
  '数值状态'
]

const STATUS_TEXT = {
  ok: 'ok（解析值）',
  uncertain: 'uncertain（数值模型）',
  singular: 'singular（该时刻加速度不存在）',
  undefined: 'undefined（无定义）'
}

const KIND_TEXT = {
  A: 'A 型：给定位置 s(t)',
  B: 'B 型：给定 v(t) 与初位置 s₀',
  C: 'C 型：给定 a(t)、v₀、s₀'
}

function cell(v) {
  return Number.isFinite(v) ? String(v) : ''
}

/** 一行记录的参数描述；优先用该行自己的快照，没有才退回当前值 */
function rowParamText(row, preset, params) {
  const p = row?.params ?? params
  const schema = preset?.paramSchema ?? []
  const items = schema.map((s) => `${s.label}=${p?.[s.key]}${s.unit ? ' ' + s.unit : ''}`)
  if (!items.length) {
    // 预设没变、参数未知时，至少把对象里的数值列出来
    const extra = Object.entries(p ?? {}).map(([k, v]) => `${k}=${v}`)
    return extra.join('；')
  }
  return items.join('；')
}

/**
 * @param {Object} opts
 * @param {Object} opts.preset 预设对象（用 name / kind / paramSchema）
 * @param {Object} opts.params 当前参数取值
 * @param {Array} opts.records 记录行（每行可带 presetId / presetName / params 快照）
 * @returns {string} 带 BOM 的 CSV 文本
 */
export function buildRecordsCsv({ preset, params = {}, records = [] }) {
  const lines = []
  lines.push('# Calculus Lab · 一维运动学实验记录')
  lines.push(`# 预设：${preset?.name ?? '—'}`)
  lines.push(`# 模型：${KIND_TEXT[preset?.kind] ?? 'A 型：给定位置 s(t)'}`)
  lines.push(`# 参数：${rowParamText(null, preset, params) || '无'}`)
  lines.push('# 单位：t 秒(s)，s 米(m)，v 米/秒(m/s)，a 米/秒²(m/s²)，累计路程与位移 米(m)')
  lines.push(
    '# 数值状态：ok=解析值；uncertain=数值模型；singular=该时刻加速度不存在；undefined=无定义'
  )

  // 按「预设 + 参数」分组：同一组只写一次注释
  const groups = []
  const keyOf = (r) => `${r.presetId ?? preset?.id ?? ''}|${JSON.stringify(r.params ?? params ?? {})}`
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
    lines.push(`# 注意：本文件的 ${records.length} 行来自 ${groups.length} 组不同的预设 / 参数，下面按组分别列出。`)
  }

  for (const g of groups) {
    if (groups.length > 1) {
      const name = g.head.presetName ?? preset?.name ?? '—'
      lines.push('')
      lines.push(`# --- 分组：${name}；参数：${rowParamText(g.head, preset, params) || '无'} ---`)
    }
    lines.push(CSV_HEADERS.join(','))
    for (const r of g.rows) {
      lines.push(
        [
          cell(r.t),
          cell(r.s),
          cell(r.v),
          cell(r.a),
          cell(r.path),
          cell(r.displacement),
          r.motion ?? '',
          STATUS_TEXT[r.status] ?? r.status ?? ''
        ].join(',')
      )
    }
  }

  if (!records.length) lines.push(CSV_HEADERS.join(','))

  return '\ufeff' + lines.join('\n') + '\n'
}
