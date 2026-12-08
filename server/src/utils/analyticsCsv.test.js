import { describe, expect, it } from 'vitest'
import { analyticsCsv } from './analyticsCsv.js'

const report = {
  status: 'completed',
  summary: { tables: [{ key: 'products', total: 30, rows: [{ sku: '0012', productName: 'Test, "quoted"\nname', city: '  =SUM(1)', amountPaise: 499 }] }], metrics: { amountPaise: 499 } },
}
describe('analytical CSV', () => {
  it('preserves quoted fields, line breaks, formula safety, identifiers and result bounds', () => {
    const csv = analyticsCsv(report, 'products')
    expect(csv).toContain('"Test, ""quoted""\nname"')
    expect(csv).toContain('"\'  =SUM(1)"')
    expect(csv).toContain('"0012"')
    expect(csv).toContain('"products",30,1,')
    expect(csv.charCodeAt(0)).toBe(0xfeff)
  })
  it('uses provenance-aware sections and explicit INR paise in the combined export', () => {
    expect(analyticsCsv(report)).toContain('"amountPaise",499,"INR paise"')
    expect(() => analyticsCsv(report, 'unknown')).toThrow('Choose a table')
  })
})
