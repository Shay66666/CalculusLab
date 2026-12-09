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

function cell(v) {
  return Number.isFinite(v) ? String(v) : ''
}

/**
 * @param {Object} opts
 * @param {Object} opts.preset 预设对象（用 name / kind / paramSchema）
 * @param {Object} opts.params 当前参数取值
 * @param {Array} opts.records 记录行
 * @returns {string} 带 BOM 的 CSV 文本
 */
export function buildRecordsCsv({ preset, params = {}, records = [] }) {
  const lines = []
  lines.push('# Calculus Lab · 一维运动学实验记录')
  lines.push(`# 预设：${preset?.name ?? '—'}`)
  const kindText =
    preset?.kind === 'B'
      ? 'B 型：给定 v(t) 与初位置 s₀'
      : preset?.kind === 'C'
        ? 'C 型：给定 a(t)、v₀、s₀'
        : 'A 型：给定位置 s(t)'
  lines.push(`# 模型：${kindText}`)
  const paramText = (preset?.paramSchema ?? [])
    .map((s) => `${s.label}=${params[s.key]}${s.unit ? ' ' + s.unit : ''}`)
    .join('；')
  lines.push(`# 参数：${paramText || '无'}`)
  lines.push('# 单位：t 秒(s)，s 米(m)，v 米/秒(m/s)，a 米/秒²(m/s²)，累计路程与位移 米(m)')
  lines.push(
    '# 数值状态：ok=解析值；uncertain=数值模型；singular=该时刻加速度不存在；undefined=无定义'
  )
  lines.push(CSV_HEADERS.join(','))

  for (const r of records) {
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

  return '\ufeff' + lines.join('\n') + '\n'
}
