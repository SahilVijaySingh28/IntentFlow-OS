import { describe, expect, it } from 'vitest'
import { formatPaise, formatPercent, formatDate } from './formatters.js'

describe('dashboard formatters', () => {
  it('formats paise in Indian INR currency', () => {
    expect(formatPaise(125000)).toBe('₹1,250')
    expect(formatPaise(123456789)).toBe('₹12,34,567.89')
  })

  it('formats chart date ticks without mixing dateStyle and component options', () => {
    expect(formatDate('2026-12-01T18:30:00.000Z', { month: 'short', day: 'numeric' })).toBeTruthy()
  })

  it('keeps compact currency chart ticks distinct across fractional lakh values', () => {
    expect(formatPaise(18_000_000, { compact: true })).toBe('₹1.8L')
    expect(formatPaise(24_000_000, { compact: true })).toBe('₹2.4L')
  })

  it('returns a safe fallback for invalid dates', () => {
    expect(formatDate('invalid')).toBe('—')
  })

  it('renders unavailable percentage comparisons explicitly', () => {
    expect(formatPercent(null)).toBe('Unavailable')
    expect(formatPercent(Number.NaN)).toBe('Unavailable')
  })
})
