export function toPaise(value) {
  const [whole, fraction = ''] = value.split('.')
  const amount = Number(whole + fraction.padEnd(2, '0'))
  return /^\d+(?:\.\d{1,2})?$/.test(value) && Number.isSafeInteger(amount) ? amount : null
}

export function formatPaise(paise, { compact = false } = {}) {
  const value = Number.isSafeInteger(paise) ? paise / 100 : 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: compact ? 1 : value % 1 === 0 ? 0 : 2,
    notation: compact ? 'compact' : 'standard',
  }).format(value)
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value || 0)
}

export function formatPercent(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

export function formatDate(value, options = {}) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const formatOptions = Object.keys(options).length
    ? { timeZone: 'Asia/Kolkata', ...options }
    : { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }
  return new Intl.DateTimeFormat('en-IN', formatOptions).format(date)
}

export function formatDateTime(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function statusLabel(status) {
  return String(status || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
