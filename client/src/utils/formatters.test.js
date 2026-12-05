import { describe, expect, it } from 'vitest'
import { formatPaise, formatPercent } from './formatters.js'

describe('dashboard formatters', () => {
  it('formats paise in Indian INR currency', () => {
    expect(formatPaise(125000)).toBe('₹1,250')
    expect(formatPaise(123456789)).toBe('₹12,34,567.89')
  })

  it('renders unavailable percentage comparisons explicitly', () => {
    expect(formatPercent(null)).toBe('Unavailable')
    expect(formatPercent(Number.NaN)).toBe('Unavailable')
  })
})
