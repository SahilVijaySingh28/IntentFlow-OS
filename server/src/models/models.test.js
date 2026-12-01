import mongoose from 'mongoose'
import { describe, expect, it } from 'vitest'
import User from './User.js'
import Product from './Product.js'
import Customer from './Customer.js'
import Order from './Order.js'
import Workflow from './Workflow.js'
import ActionLog from './ActionLog.js'
import Report from './Report.js'
import { rupeesToPaise, paiseToRupees } from '../utils/money.js'

function validUser() {
  return new User({ name: 'Synthetic User', email: 'user@example.com', passwordHash: 'synthetic-hash', role: 'employee' })
}

function validProduct() {
  return new Product({ name: 'Synthetic Keyboard', sku: 'IF-KEY-0001', description: 'Synthetic product', category: 'Computer Accessories', pricePaise: 49999, costPricePaise: 29999, stock: 10, reorderLevel: 10, status: 'active' })
}

function validOrder() {
  const productId = new mongoose.Types.ObjectId()
  const customerId = new mongoose.Types.ObjectId()
  const item = { productId, productName: 'Synthetic Keyboard', sku: 'IF-KEY-0001', quantity: 2, unitPricePaise: 49999, unitCostPaise: 29999, lineTotalPaise: 99998 }
  return new Order({ orderNumber: 'IFO-000001', customerId, items: [item], subtotalPaise: 99998, taxPaise: 17999, discountPaise: 0, shippingPaise: 9900, totalAmountPaise: 127897, status: 'processing', paymentStatus: 'paid', paymentMethod: 'upi', orderDate: new Date('2026-11-01T00:00:00.000Z') })
}

describe('database models', () => {
  it('creates a valid employee user by default', async () => {
    const user = validUser()
    await expect(user.validate()).resolves.toBeUndefined()
    expect(user.role).toBe('employee')
  })

  it('rejects invalid user email and role', async () => {
    const user = new User({ name: 'Synthetic', email: 'invalid', passwordHash: 'hash', role: 'owner' })
    await expect(user.validate()).rejects.toBeDefined()
  })

  it('excludes passwordHash from JSON serialization', () => {
    const user = validUser()
    expect(user.toJSON().passwordHash).toBeUndefined()
  })

  it('creates a valid product and exposes inventory calculations', async () => {
    const product = validProduct()
    await expect(product.validate()).resolves.toBeUndefined()
    expect(product.isLowStock).toBe(true)
    expect(product.isOutOfStock).toBe(false)
    expect(product.inventoryValuePaise).toBe(299990)
  })

  it('rejects invalid product stock and money', async () => {
    const product = new Product({ ...validProduct().toObject(), stock: -1, pricePaise: -1 })
    await expect(product.validate()).rejects.toBeDefined()
  })

  it('rejects fractional stock', async () => {
    const product = validProduct()
    product.stock = 1.5
    await expect(product.validate()).rejects.toBeDefined()
  })

  it('converts rupees and paise safely', () => {
    expect(rupeesToPaise(499.99)).toBe(49999)
    expect(paiseToRupees(49999)).toBe(499.99)
  })

  it('creates a valid customer', async () => {
    const customer = new Customer({ name: 'Synthetic Customer', email: 'customer@example.com', phone: '+91-90000-00001', customerCode: 'IFC-0001', city: 'Pune', state: 'Maharashtra', customerSince: new Date('2025-01-01') })
    await expect(customer.validate()).resolves.toBeUndefined()
  })

  it('rejects an invalid customer email', async () => {
    const customer = new Customer({ name: 'Synthetic', email: 'invalid', customerCode: 'IFC-0002', city: 'Pune', state: 'Maharashtra', customerSince: new Date() })
    await expect(customer.validate()).rejects.toBeDefined()
  })

  it('creates a valid order', async () => {
    await expect(validOrder().validate()).resolves.toBeUndefined()
  })

  it('rejects empty and incorrectly priced orders', async () => {
    const empty = validOrder()
    empty.items = []
    await expect(empty.validate()).rejects.toBeDefined()

    const incorrect = validOrder()
    incorrect.items[0].lineTotalPaise = 1
    await expect(incorrect.validate()).rejects.toBeDefined()
  })

  it('rejects failed orders without failure information', async () => {
    const order = validOrder()
    order.status = 'failed'
    order.paymentStatus = 'failed'
    await expect(order.validate()).rejects.toBeDefined()
  })

  it('validates workflow step uniqueness and dependencies', async () => {
    const workflow = new Workflow({
      userId: new mongoose.Types.ObjectId(), originalIntent: 'Create a sales report', interpretedIntent: {}, contextSnapshot: {}, status: 'pending',
      plan: [{ stepId: 'step-1', actionId: 'report.create', description: 'Create report', parameters: {}, dependsOn: ['missing'], status: 'pending', attempts: 0, maxAttempts: 3, estimatedCost: 1, requiresConfirmation: false }],
      totalSteps: 1, completedSteps: 0, failedSteps: 0, plannerVersion: 'step4', planVersion: 1,
    })
    await expect(workflow.validate()).rejects.toBeDefined()
  })

  it('rejects workflow self-dependencies and duplicate steps', async () => {
    const base = { userId: new mongoose.Types.ObjectId(), originalIntent: 'Test', interpretedIntent: {}, contextSnapshot: {}, status: 'pending', totalSteps: 2, completedSteps: 0, failedSteps: 0, plannerVersion: 'step4', planVersion: 1 }
    const workflow = new Workflow({ ...base, plan: [
      { stepId: 'step-1', actionId: 'test.one', description: 'One', dependsOn: ['step-1'], status: 'pending', attempts: 0, maxAttempts: 3, estimatedCost: 0, requiresConfirmation: false },
      { stepId: 'step-1', actionId: 'test.two', description: 'Two', dependsOn: [], status: 'pending', attempts: 0, maxAttempts: 3, estimatedCost: 0, requiresConfirmation: false },
    ] })
    await expect(workflow.validate()).rejects.toBeDefined()
  })

  it('creates valid action log and report models', async () => {
    const log = new ActionLog({ workflowId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), actionId: 'order.list', eventType: 'action_completed', source: 'intent', status: 'completed', attempt: 1, inputSummary: { page: 'orders' }, outputSummary: { count: 10 } })
    const report = new Report({ reportNumber: 'IFR-000001', userId: new mongoose.Types.ObjectId(), title: 'Sales report', reportType: 'sales', filters: { period: '30d' }, summary: { total: 100 }, recordCount: 10, status: 'pending', format: 'pdf' })
    await expect(log.validate()).resolves.toBeUndefined()
    await expect(report.validate()).resolves.toBeUndefined()
  })

  it('rejects invalid action event, report type and negative report count', async () => {
    const log = new ActionLog({ userId: new mongoose.Types.ObjectId(), actionId: 'test', eventType: 'unknown', source: 'manual', status: 'completed', attempt: 0 })
    const report = new Report({ reportNumber: 'IFR-000002', userId: new mongoose.Types.ObjectId(), title: 'Invalid', reportType: 'unknown', recordCount: -1, status: 'pending', format: 'xml' })
    await expect(log.validate()).rejects.toBeDefined()
    await expect(report.validate()).rejects.toBeDefined()
  })
})
