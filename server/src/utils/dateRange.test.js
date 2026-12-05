import { describe, expect, it } from 'vitest'
import { buildDateRange, parseBusinessDate, percentageChange } from './dateRange.js'

const reference = new Date('2026-12-05T12:00:00Z')

describe('Asia/Kolkata date ranges', () => {
  it('creates today as the business-day UTC interval', () => {
    const { range } = buildDateRange({ range: 'today' }, reference)
    expect(range.start).toBe('2026-12-04T18:30:00.000Z')
    expect(range.end).toBe('2026-12-05T18:30:00.000Z')
  })

  it('defines last 7 days as today plus the previous six days', () => {
    const { range } = buildDateRange({ range: 'last_7_days' }, reference)
    expect(range.start).toBe('2026-11-28T18:30:00.000Z')
  })

  it('handles custom inclusive dates and month boundaries', () => {
    const { range } = buildDateRange({ range: 'custom', startDate: '2026-11-01', endDate: '2026-11-30' }, reference)
    expect(range.start).toBe('2026-10-31T18:30:00.000Z')
    expect(range.end).toBe('2026-11-30T18:30:00.000Z')
  })

  it('rejects invalid, reversed and future custom dates', () => {
    expect(() => parseBusinessDate('2026-02-30')).toThrow()
    expect(() => buildDateRange({ range: 'custom', startDate: '2026-12-02', endDate: '2026-12-01' }, reference)).toThrow()
    expect(() => buildDateRange({ range: 'custom', startDate: '2026-12-06', endDate: '2026-12-06' }, reference)).toThrow()
  })

  it('returns null percentage change for a zero baseline', () => {
    expect(percentageChange(10, 0)).toBeNull()
  })

  it('uses an unbounded historical start for all time', () => {
    const { range, comparisonRange } = buildDateRange({ range: 'all_time' }, reference)
    expect(range.start).toBe('1970-01-01T00:00:00.000Z')
    expect(comparisonRange).toBeNull()
  })
})
