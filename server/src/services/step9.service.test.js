import { describe, expect, it } from 'vitest'
import { getStockClassification, updateProductStock } from './product.service.js'
import { generateReport } from './report.service.js'

const employee = { userId: '507f1f77bcf86cd799439011', role: 'employee', permissions: ['inventory:read', 'inventory:compare'] }

describe('Step 9 reusable inventory and report services', () => {
  it('classifies healthy, low-stock and out-of-stock boundaries', () => {
    expect(getStockClassification({ stock: 11, reorderLevel: 10 })).toBe('healthy')
    expect(getStockClassification({ stock: 10, reorderLevel: 10 })).toBe('low_stock')
    expect(getStockClassification({ stock: 1, reorderLevel: 10 })).toBe('low_stock')
    expect(getStockClassification({ stock: 0, reorderLevel: 10 })).toBe('out_of_stock')
  })

  it('rejects employee stock updates before database access', async () => {
    await expect(updateProductStock('507f1f77bcf86cd799439012', {
      operation: 'increase', quantity: 1, expectedVersion: 0, reason: 'Test replenishment',
    }, employee)).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' })
  })

  it('rejects employee report generation before database access', async () => {
    await expect(generateReport({ reportType: 'inventory', format: 'pdf', filters: {} }, employee))
      .rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' })
  })
})
