export function isBoundedJson(value, maximumBytes = 32 * 1024) {
  if (value === undefined || value === null) return true
  if (typeof value !== 'object') return false
  if (Array.isArray(value)) return false
  try {
    const serialized = JSON.stringify(value)
    return typeof serialized === 'string' && Buffer.byteLength(serialized, 'utf8') <= maximumBytes
  } catch {
    return false
  }
}

export function isJsonCompatible(value, maximumBytes = 32 * 1024) {
  if (value === undefined) return true
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return false
  try {
    const serialized = JSON.stringify(value)
    return typeof serialized === 'string' && Buffer.byteLength(serialized, 'utf8') <= maximumBytes
  } catch {
    return false
  }
}
