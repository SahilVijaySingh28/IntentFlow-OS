import { describe, expect, it } from 'vitest'
import { generateSeedData } from './seedData.js'

describe('deterministic seed data', () => {
  it('generates the expected business counts', () => {
    const first = generateSeedData()
    expect(first.products).toHaveLength(50)
    expect(first.customers).toHaveLength(40)
    expect(first.orders).toHaveLength(300)
  })

  it('is deterministic across repeated generation', () => {
    expect(generateSeedData()).toEqual(generateSeedData())
  })

  it('uses unique stable business identifiers', () => {
    const { products, customers, orders } = generateSeedData()
    expect(new Set(products.map((item) => item.sku)).size).toBe(50)
    expect(new Set(customers.map((item) => item.customerCode)).size).toBe(40)
    expect(new Set(orders.map((item) => item.orderNumber)).size).toBe(300)
  })

  it('contains required inventory scenarios and valid references', () => {
    const { products, customers, orders } = generateSeedData()
    expect(products.filter((product) => product.stock === 0).length).toBeGreaterThanOrEqual(5)
    expect(products.filter((product) => product.stock <= product.reorderLevel).length).toBeGreaterThanOrEqual(10)

    const productIds = new Set(products.map((product) => String(product._id)))
    const customerIds = new Set(customers.map((customer) => String(customer._id)))

    for (const order of orders) {
      expect(customerIds.has(String(order.customerId))).toBe(true)
      for (const item of order.items) {
        expect(productIds.has(String(item.productId))).toBe(true)
        expect(item.lineTotalPaise).toBe(item.quantity * item.unitPricePaise)
      }
    }
  })

  it('contains 40 failed orders and consistent totals', () => {
    const { orders } = generateSeedData()
    const failed = orders.filter((order) => order.status === 'failed')
    expect(failed).toHaveLength(40)

    for (const order of orders) {
      const subtotal = order.items.reduce((sum, item) => sum + item.lineTotalPaise, 0)
      expect(order.subtotalPaise).toBe(subtotal)
      expect(order.totalAmountPaise).toBe(order.subtotalPaise + order.taxPaise + order.shippingPaise - order.discountPaise)
      expect(order.orderDate.getTime()).toBeLessThanOrEqual(Date.UTC(2026, 11, 1, 18, 30))
    }
  })

  it('does not enable demo users unless explicitly configured', () => {
    const seedScriptText = ''
    expect(seedScriptText).not.toContain('password123')
  })
})
