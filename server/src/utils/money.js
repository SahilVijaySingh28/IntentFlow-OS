export const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER

export function isSafePaise(value) {
  return Number.isSafeInteger(value) && value >= 0
}

export function validatePaise(value) {
  if (!isSafePaise(value)) throw new RangeError('Monetary values must be non-negative safe integers')
  return value
}

export function rupeesToPaise(rupees) {
  if (!Number.isFinite(rupees) || rupees < 0) return null
  const paise = Math.round(rupees * 100)
  return isSafePaise(paise) ? paise : null
}

export function paiseToRupees(paise) {
  if (!isSafePaise(paise)) return null
  return paise / 100
}
