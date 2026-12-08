import AppError from './AppError.js'

function csvCell(value) {
  if (value == null) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  let text = typeof value === 'string' ? value : JSON.stringify(value)
  if (/^[\s\ufeff]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

const line = (row) => row.map(csvCell).join(',')
const units = (field) => /Paise$/.test(field) ? 'INR paise' :
  /Percent$/.test(field) || field === 'percentageChange' ? 'percent' : ''

export function analyticsCsv(report, tableKey) {
  const tables = report.summary?.tables
  if (report.status !== 'completed' || !Array.isArray(tables)) throw new AppError(400, 'CSV_UNAVAILABLE', 'CSV is available for completed analytical reports.')
  const all = !tableKey || tableKey === 'all'
  const selected = all ? tables : tables.filter((entry) => entry.key === tableKey)
  if (!selected.length && !all) throw new AppError(400, 'CSV_UNAVAILABLE', 'Choose a table included in this report.')
  const fields = ['section', 'total_matching', 'exported_records']
  const header = all ? [...fields, 'record_number', 'field', 'value', 'unit'] :
    [...fields, ...new Set(selected[0].rows.flatMap((row) => Object.keys(row)))]
  const rows = selected.flatMap(({ key, total, rows }) => {
    const context = [key, total, rows.length]
    if (!rows.length) return [context]
    return all ? rows.flatMap((row, index) => Object.entries(row).map(([field, value]) => {
      const measure = ['current', 'previous', 'change'].includes(field) && row.metric ? row.metric : field
      return [...context, index + 1, field, value, field === 'change' && row.changeUnit === 'percentagePoints' ? 'percentage points' : units(measure)]
    })) : rows.map((row) => [...context, ...header.slice(fields.length).map((field) => row[field])])
  })
  if (all) {
    for (const [field, value] of Object.entries(report.summary.metrics || {})) rows.unshift(['summary', 1, 1, 1, field, value, units(field)])
    for (const [index, value] of (report.summary.limitations || []).entries()) rows.push(['limitations', report.summary.limitations.length,
      report.summary.limitations.length, index + 1, 'limitation', value, ''])
  }
  const csv = '\ufeff' + [header, ...rows.map((row) => [...row, ...Array(Math.max(0, header.length - row.length)).fill('')])].map(line).join('\r\n') + '\r\n'
  if (Buffer.byteLength(csv, 'utf8') > 256 * 1024) throw new AppError(400, 'CSV_TOO_LARGE', 'This export exceeds the CSV size limit.')
  return csv
}
