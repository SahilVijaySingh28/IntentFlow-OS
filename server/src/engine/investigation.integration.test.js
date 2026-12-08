import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { describe, beforeAll, afterAll, expect, it } from 'vitest'
import app from '../app.js'
import User from '../models/User.js'
import Customer from '../models/Customer.js'
import Product from '../models/Product.js'
import Order from '../models/Order.js'
import Workflow from '../models/Workflow.js'
import Report from '../models/Report.js'
import ActionLog from '../models/ActionLog.js'
import { getReportById } from '../services/report.service.js'
import { getPermissionsForRole } from '../constants/permissions.js'

const uri = process.env.STEP11_TEST_MONGODB_URI
const db = 'intentflow_step16_' + randomUUID().replaceAll('-', '')
const isolated = uri ? describe : describe.skip
const tokens = {}
const keys = {}
const period = { range: 'custom', startDate: '2026-10-01', endDate: '2026-10-31' }
const oct = (day) => new Date('2026-10-' + String(day).padStart(2, '0') + 'T12:00:00.000Z')
const previous = { range: 'custom', startDate: '2026-09-01', endDate: '2026-09-30' }
const auth = (method, path, role = 'manager') => request(app)[method]('/api' + path).set('Authorization', 'Bearer ' + tokens[role])
const analyze = (investigationType, filters = {}, role = 'manager', limit = 10) =>
  auth('post', '/analytics/investigate', role).send({ investigationType, filters: { ...period, ...filters }, limit })
const result = (response) => response.body.data
const table = (output, key) => output.tables.find((entry) => entry.key === key)
const investigation = { investigationType: 'cross_module_investigation', filters: { ...period, failureCode: 'INSUFFICIENT_STOCK' }, limit: 10 }

isolated('Step 16 analytical integration', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri)) throw new Error('Step 16 fixtures require loopback MongoDB')
    await mongoose.connect(uri, { dbName: db, serverSelectionTimeoutMS: 4000 })
    app.locals.geminiConfig = { ...app.locals.geminiConfig, geminiEnabled: false }
    await Promise.all([Workflow.init(), Report.init()])
    const password = randomUUID()
    const passwordHash = await bcrypt.hash(password, 4)
    for (const role of ['admin', 'manager', 'employee']) {
      const email = role + '@step16.example'
      await User.create({ name: role, email, passwordHash, role })
      const login = await request(app).post('/api/auth/login').send({ email, password })
      expect(login.status).toBe(200)
      tokens[role] = result(login).accessToken
    }
    const customers = await Customer.insertMany([
      { name: 'Fixture Buyer', email: 'protected@step16.example', phone: '+919123456789', customerCode: 'IFC-STEP16-A', city: 'Delhi', state: 'Delhi', customerSince: oct(2) },
      { name: 'Inactive Buyer', email: 'inactive@step16.example', customerCode: 'IFC-STEP16-B', city: 'Pune', state: 'Maharashtra', customerSince: new Date('2026-07-01'), status: 'inactive' },
      { name: 'Buyer With No Orders', email: 'empty@step16.example', customerCode: 'IFC-STEP16-C', city: 'Pune', state: 'Maharashtra', customerSince: new Date('2026-07-01') },
    ])
    const products = await Product.insertMany([
      { name: 'Fixture Adapter', description: 'Disposable fixture', sku: 'STEP16-ADAPTER', category: 'Electronics', stock: 0, reorderLevel: 5, pricePaise: 90000, costPricePaise: 800 },
      { name: 'Fixture Case', description: 'Disposable fixture', sku: 'STEP16-CASE', category: 'Storage', stock: 10, reorderLevel: 3, pricePaise: 80000, costPricePaise: 700 },
    ])
    keys.adapter = String(products[0]._id)
    keys.buyer = String(customers[0]._id)
    const item = (product, quantity, unitPricePaise) => ({
      productId: products[product]._id, productName: products[product].name, sku: products[product].sku,
      quantity, unitPricePaise, unitCostPaise: 100, lineTotalPaise: quantity * unitPricePaise,
    })
    const create = (index, customer, items, status, orderDate, failureCode) => {
      const totalAmountPaise = items.reduce((sum, row) => sum + row.lineTotalPaise, 0)
      return Order.create({
        orderNumber: 'ORD-STEP16-' + index, customerId: customers[customer]._id, items, subtotalPaise: totalAmountPaise,
        totalAmountPaise, taxPaise: 0, discountPaise: 0, shippingPaise: 0,
        status, orderDate, paymentStatus: status === 'delivered' ? 'paid' : status === 'failed' ? 'failed' : 'pending', paymentMethod: 'card',
        ...(status === 'delivered' ? { completedAt: orderDate } : {}),
        ...(failureCode ? { failureCode, failureReason: 'Synthetic recorded failure.' } : {}),
      })
    }
    await Promise.all([
      create(1, 0, [item(0, 2, 500), item(0, 1, 600), item(1, 1, 700)], 'failed', oct(10), 'INSUFFICIENT_STOCK'),
      create(2, 0, [item(1, 2, 700)], 'failed', oct(12), 'PAYMENT_TIMEOUT'),
      create(3, 1, [item(0, 1, 700)], 'failed', oct(19), 'INSUFFICIENT_STOCK'),
      create(4, 0, [item(0, 2, 500), item(1, 1, 700)], 'delivered', oct(25)),
      create(5, 0, [item(0, 1, 800)], 'delivered', oct(30)),
      create(6, 1, [item(1, 1, 700)], 'pending', oct(31)),
      create(7, 1, [item(1, 1, 700)], 'delivered', new Date('2026-09-14T12:00:00.000Z')),
    ])
  }, 15_000)

  afterAll(async () => {
    if (mongoose.connection.name !== db) return
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('uses distinct order and product scopes for multi-item failures', async () => {
    const response = await analyze('cross_module_investigation', { failureCode: 'INSUFFICIENT_STOCK' })
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const output = result(response)
    expect(output.summary).toMatchObject({ totalOrders: 6, failedOrders: 2, attemptedValuePaise: 3000, affectedCustomers: 2, associatedProducts: 2, realizedSalesPaise: 2500 })
    expect(output.summary.failureRatePercent).toBeCloseTo(100 / 3)
    expect(table(output, 'associatedProducts').rows).toEqual([
      expect.objectContaining({ productId: keys.adapter, failedOrders: 2, failedItemQuantity: 4, stock: 0, stockStatus: 'out_of_stock', unitsToThreshold: 5, unitsAboveThreshold: 6 }),
      expect.objectContaining({ failedOrders: 1, failedItemQuantity: 1, stockStatus: 'healthy' }),
    ])
    expect(table(output, 'failureDistribution').rows).toEqual([{ failureCode: 'INSUFFICIENT_STOCK', count: 2 }])
    expect(JSON.stringify(output)).not.toMatch(/protected@|phone|unitCost|costPrice/)
  })

  it('applies joined city and category filters and separates current restocking eligibility', async () => {
    const city = result(await analyze('customer_failures', { city: 'Delhi', failureCode: 'INSUFFICIENT_STOCK' }))
    expect(city.summary).toMatchObject({ totalOrders: 4, failedOrders: 1, failureRatePercent: 25, affectedCustomers: 1 })
    expect(table(city, 'affectedCustomers').rows[0].customerId).toBe(keys.buyer)
    const stock = result(await analyze('inventory_related_failures', { category: 'Electronics', stockStatus: 'reorder_needed' }))
    expect(stock.summary).toMatchObject({ totalOrders: 4, failedOrders: 2, associatedProducts: 1, productsRequiringRestocking: 1, attemptedValuePaise: 3000 })
    expect(table(stock, 'associatedProducts').rows[0].productId).toBe(keys.adapter)
  })

  it('ranks historical realized merchandise independently of current product prices', async () => {
    const response = await analyze('product_performance', { rankBy: 'merchandiseSalesPaise' }, 'manager', 1)
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const output = result(response)
    expect(output.summary).toMatchObject({ matchingProducts: 2, unitsSold: 4, merchandiseSalesPaise: 2500 })
    expect(table(output, 'productPerformance')).toMatchObject({ total: 2, rows: [{
      productId: keys.adapter, realizedOrders: 2, failedOrders: 2, unitsSold: 3, merchandiseSalesPaise: 1800, averageHistoricalUnitPricePaise: 600,
    }] })
  })

  it('counts overlapping customer segments and permits no-order customers', async () => {
    const response = await analyze('customer_segments', { inactivityDays: 7, highValuePaise: 2000, segment: 'returningCustomers' })
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const output = result(response)
    expect(output.summary).toMatchObject({ matchingCustomers: 3, newCustomers: 1, returningCustomers: 1, highValueCustomers: 1, failedOrderHistory: 2, noRecordedOrders: 1, inactivePurchasers: 2 })
    expect(table(output, 'customerPerformance')).toMatchObject({ total: 1, rows: [{ customerId: keys.buyer, realizedSalesPaise: 2500, averageRealizedOrderValuePaise: 1250 }] })
  })

  it('compares actual periods using percentage points and represents empty denominators', async () => {
    const response = await analyze('business_period_comparison', { previous })
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const comparison = table(result(response), 'periodComparison').rows
    expect(comparison).toContainEqual(expect.objectContaining({ metric: 'failureRatePercent', current: 50, previous: 0, change: 50, changeUnit: 'percentagePoints', percentageChange: null }))
    expect(comparison).toContainEqual(expect.objectContaining({ metric: 'realizedSalesPaise', current: 2500, previous: 700, change: 1800 }))
    const empty = await analyze('order_failure_impact', { startDate: '2026-08-01', endDate: '2026-08-31' })
    expect(result(empty).summary).toMatchObject({ totalOrders: 0, failedOrders: 0, failureRatePercent: null })
  })

  it('rejects unsupported filters and authorizes all data domains', async () => {
    expect((await analyze('product_performance', { city: 'Delhi' })).status).toBe(400)
    expect((await analyze('order_failure_impact', { customerId: { $ne: null } })).status).toBe(400)
    expect((await analyze('inventory_related_failures', { failureCode: 'PAYMENT_TIMEOUT' })).status).toBe(400)
    expect((await analyze('order_failure_impact', {}, 'manager', 21)).status).toBe(400)
    expect((await analyze('cross_module_investigation', {}, 'employee')).status).toBe(403)
    expect((await analyze('order_failure_impact', { city: 'Delhi' }, 'employee')).status).toBe(403)
    expect((await analyze('inventory_related_failures', {}, 'employee')).status).toBe(200)
    expect((await auth('get', '/analytics/product-performance?rankBy=unitsSold&limit=1')).status).toBe(200)
  })

  it('uses verified compatible facts for reports and authorizes historical snapshot exports', async () => {
    const start = await auth('post', '/workflows/start').send({
      objective: 'Find customers whose orders failed because of insufficient stock, identify associated products and current inventory, and generate a PDF report',
      context: {}, idempotencyKey: randomUUID(),
    })
    expect(start.status, JSON.stringify(start.body)).toBe(201)
    const workflow = result(start).workflow
    expect(workflow?.status, JSON.stringify(workflow?.error)).toBe('awaiting_client')
    expect(workflow.metrics.reusedFacts).toBeGreaterThanOrEqual(1)
    const analysisStep = workflow.plan.find((step) => step.actionId === 'analytics.crossModuleInvestigation')
    const snapshot = workflow.stepResults[analysisStep.stepId].result
    const report = await Report.findOne({ workflowId: workflow.id }).lean()
    expect(report.summary.provenance).toMatchObject({ mode: 'verified_workflow_result', sourceReference: snapshot.reference })
    expect(report.summary.analyticalSnapshotAt).toBe(snapshot.generatedAt)
    const manager = await User.findOne({ role: 'manager' }).lean()
    await expect(getReportById(String(report._id), { userId: String(manager._id),
      permissions: getPermissionsForRole('manager').filter((permission) => permission !== 'customers:activity:read') }))
      .rejects.toMatchObject({ statusCode: 403 })
    const acknowledgement = workflow.pendingCommands.find((command) => command.actionId === 'ui.openInvestigation')
    expect(acknowledgement).toBeTruthy()
    const observed = await auth('post', '/workflows/' + workflow.id + '/steps/' + acknowledgement.stepId + '/acknowledge').send({
      planVersion: workflow.planVersion, commandId: acknowledgement.commandId, status: 'completed',
      observedState: { route: '/analytics', dataLoaded: true, investigationReference: snapshot.reference },
    })
    expect(observed.status).toBe(200)
    expect(await ActionLog.exists({ workflowId: workflow.id, eventType: 'frontend_command_acknowledged' })).toBeTruthy()
    expect((await auth('get', '/analytics/results/' + snapshot.reference, 'employee')).status).toBe(404)
    expect((await auth('get', '/analytics/results/' + snapshot.reference)).status).toBe(200)
    const past = await auth('post', '/reports/generate').send({ reportType: 'cross_module_investigation', format: 'csv', filters: { snapshotRef: snapshot.reference } })
    expect(past.status).toBe(201)
    expect(result(past).report.summary.analyticalSnapshotAt).toBe(snapshot.generatedAt)
    const mixed = await auth('post', '/reports/generate').send({
      reportType: 'cross_module_investigation', format: 'pdf', filters: { investigation, snapshotRef: snapshot.reference },
    })
    expect(mixed.body.code).toBe('INVESTIGATION_SCOPE_MISMATCH')
    const csv = await auth('get', '/reports/' + result(past).report.id + '/csv?table=associatedProducts')
    expect(csv.status).toBe(200)
    expect(csv.headers['content-type']).toMatch(/text\/csv/)
    expect(csv.text).toMatch(/total_matching.*exported_records/)
    expect(csv.text).not.toContain('protected@')
    expect((await auth('get', '/reports/' + result(past).report.id + '/csv', 'employee')).status).toBe(403)
  })

  it('preserves stored inventory when a later report refresh reads changed stock', async () => {
    const create = () => auth('post', '/reports/generate').send({
      reportType: 'inventory_failure_impact', format: 'pdf',
      filters: { investigation: { investigationType: 'inventory_related_failures', filters: period } },
    })
    const first = await create()
    expect(first.status).toBe(201)
    const historical = result(first).report
    expect(historical.summary.provenance.mode).toBe('fresh_analysis')
    await Product.updateOne({ _id: keys.adapter }, { $set: { stock: 15 } })
    const next = result(await create()).report
    const selected = (report) => table(report.summary, 'associatedProducts').rows.find((row) => row.productId === keys.adapter)
    expect(selected(next)).toMatchObject({ stock: 15, stockStatus: 'healthy', failedOrders: 2 })
    const previous = result(await auth('get', '/reports/' + historical.id)).report
    expect(selected(previous)).toMatchObject({ stock: 0, stockStatus: 'out_of_stock', failedOrders: 2 })
  })
})
