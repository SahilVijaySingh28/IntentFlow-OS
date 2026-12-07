import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import app from '../app.js'
import Customer from '../models/Customer.js'
import User from '../models/User.js'
import Product from '../models/Product.js'
import Order from '../models/Order.js'
import Workflow from '../models/Workflow.js'
import ActionLog from '../models/ActionLog.js'

const uri = process.env.STEP11_TEST_MONGODB_URI
const run = uri ? describe : describe.skip
const db = 'intentflow_step15_' + randomUUID().replaceAll('-', '')
const tokens = {}
const profiles = {}
const contact = 'fixture-buyer@step15.example'
const phone = '+91 8822345678'
const stamp = new Date(Date.now() - 2 * 86400000)
const base = { name: 'Disposable Buyer', city: 'Delhi', state: 'Delhi', country: 'India' }
const data = (response) => response.body.data
const id = (key) => String(profiles[key]._id)
const api = (method, path, role = 'manager') => request(app)[method]('/api' + path).set('Authorization', 'Bearer ' + tokens[role])
const control = (method, path, role) => api(method, '/customers' + path, role)
const wf = (response) => data(response)?.workflow
const start = (objective, context = {}, role = 'manager') => api('post', '/workflows/start', role)
  .send({ objective, context, idempotencyKey: randomUUID() })
const ack = (workflow, observed, role = 'manager') => {
  const [{ stepId, commandId }] = workflow.pendingCommands
  return api('post', '/workflows/' + workflow.id + '/steps/' + stepId + '/acknowledge', role)
    .send({ commandId, planVersion: workflow.planVersion, status: 'completed', observedState: { route: '/customers', dataLoaded: true, ...observed } })
}

run('Customer APIs and workflows using disposable MongoDB records', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri)) throw new Error('Customer fixtures require loopback MongoDB')
    await mongoose.connect(uri, { dbName: db, serverSelectionTimeoutMS: 4000 })
    app.locals.geminiConfig = { ...app.locals.geminiConfig, geminiEnabled: false }
    await Promise.all([Customer.init(), Workflow.init()])
    const password = randomUUID()
    const passwordHash = await bcrypt.hash(password, 4)
    for (const role of ['admin', 'manager', 'employee']) {
      const email = role + '@step15.example'
      await User.create({ name: role, email, passwordHash, role })
      const login = await request(app).post('/api/auth/login').send({ email, password })
      expect(login.status).toBe(200)
      tokens[role] = data(login).accessToken
    }
    const customerSince = new Date(Date.now() - 40 * 86400000)
    for (const [key, customerCode, email, fields] of [
      ['buyer', 'IFC-TEST-BUYER', contact, { phone }],
      ['duplicate', 'IFC-TEST-SAME', 'different@step15.example', { city: 'Pune', state: 'Maharashtra' }],
      ['empty', 'IFC-TEST-EMPTY', 'empty@step15.example', { name: 'Empty Buyer' }],
    ]) {
      profiles[key] = await Customer.create({ ...base, ...fields, customerCode, email, customerSince })
    }
    const product = await Product.create({ name: 'Test widget', sku: 'SKU-STEP15', category: 'Fixtures', description: 'Disposable customer activity fixture', stock: 20, reorderLevel: 5, pricePaise: 600000, costPricePaise: 250 })
    const items = [{ productId: product._id, productName: product.name, sku: product.sku, quantity: 1, unitPricePaise: 600000, unitCostPaise: 250, lineTotalPaise: 600000 }]
    for (const [index, status, paymentStatus] of [[1, 'delivered', 'paid'], [2, 'delivered', 'paid'], [3, 'failed', 'failed'], [4, 'cancelled', 'refunded']]) {
      await Order.create({
        orderNumber: 'ORD-STEP15-' + index, customerId: profiles.buyer._id, items, subtotalPaise: 600000, taxPaise: 0, discountPaise: 0,
        shippingPaise: 0, totalAmountPaise: 600000, status, paymentStatus, paymentMethod: 'card', orderDate: stamp,
        ...(status === 'delivered' ? { completedAt: stamp } : {}), ...(status === 'cancelled' ? { cancelledAt: stamp } : {}),
        ...(status === 'failed' ? { failureCode: 'PAYMENT_DECLINED', failureReason: 'Disposable simulated failure.' } : {}),
      })
    }
  }, 15_000)

  afterAll(async () => {
    if (mongoose.connection.name !== db) return
    await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('paginates and filters profiles with stable ordering and strict query bounds', async () => {
    const first = await control('get', '?city=Delhi&status=active&limit=1&sortBy=customerCode')
    expect(first.status).toBe(200)
    expect(data(first)).toMatchObject({ pagination: { totalRecords: 2, totalPages: 2 }, summary: { activeCustomers: 2, inactiveCustomers: 0 } })
    const last = await control('get', '?city=Delhi&status=active&limit=1&sortBy=customerCode&page=2')
    expect(data(first).customers[0].id).not.toEqual(data(last).customers[0].id)
    expect(data(await control('get', '?search=.*&limit=20')).customers).toHaveLength(0)
    for (const query of ['?limit=101', '?city[$ne]=Delhi', '?sortBy=email', '?customerSinceFrom=2026-02-30', '?unexpected=1']) {
      expect((await control('get', query)).status, query).toBe(400)
    }
  })

  it('protects contact projections, counts and text search from an employee', async () => {
    const path = '/' + id('buyer')
    const basic = data(await control('get', path, 'employee')).customer
    expect(basic).toMatchObject({ name: base.name, expectedVersion: 0 })
    expect(basic).not.toHaveProperty('phone')
    expect(basic).not.toHaveProperty('email')
    expect(data(await control('get', path)).customer).toMatchObject({ email: contact, phone })
    for (const search of [contact, phone]) {
      const query = '?search=' + encodeURIComponent(search)
      expect(data(await control('get', query, 'employee')).summary.totalMatchingCustomers).toBe(0)
      expect(data(await control('get', query)).summary.totalMatchingCustomers).toBe(1)
    }
    expect((await control('get', '/bad', 'employee')).status).toBe(400)
    expect((await control('get', '/' + new mongoose.Types.ObjectId(), 'employee')).status).toBe(404)
    expect((await request(app).get('/api/customers')).status).toBe(401)
  })

  it('reuses scoped order history and keeps activity amounts and segments distinct', async () => {
    const ordersPath = '/' + id('buyer') + '/orders'
    const activityPath = '/' + id('buyer') + '/activity'
    expect((await control('get', ordersPath, 'employee')).status).toBe(403)
    expect((await control('get', activityPath, 'employee')).status).toBe(403)
    const orders = await control('get', ordersPath + '?status=failed&paymentStatus=failed&range=last_7_days')
    expect(data(orders).orders).toEqual([expect.objectContaining({ orderNumber: 'ORD-STEP15-3' })])
    expect((await control('get', ordersPath + '?customerId=' + id('empty'))).status).toBe(400)
    const metrics = await control('get', activityPath)
    expect(metrics.status, JSON.stringify(metrics.body)).toBe(200)
    expect(data(metrics)).toMatchObject({
      totalOrders: 4, deliveredOrders: 2, failedOrders: 1, cancelledOrders: 1, attemptedValuePaise: 2400000, realizedSalesPaise: 1200000,
      averageRealizedOrderValuePaise: 600000, topProducts: [{ name: 'Test widget', quantity: 2 }],
      segments: { returningCustomer: true, highValueCustomer: true, failedOrderHistory: true, noRecordedOrders: false },
    })
    expect(data(await control('get', activityPath + '?range=custom&startDate=2024-01-01&endDate=2024-01-20'))).toMatchObject({
      totalOrders: 0, realizedSalesPaise: 0, averageRealizedOrderValuePaise: null, segments: { returningCustomer: true },
    })
  })

  it('preserves comparison order, reports ties and omits contacts', async () => {
    const customerIds = [id('empty'), id('duplicate'), id('buyer')]
    const result = await control('post', '/compare').send({ customerIds })
    expect(result.status, JSON.stringify(result.body)).toBe(200)
    expect(data(result)).toMatchObject({ customerIds, leaders: { realizedSalesPaise: [id('buyer')] } })
    expect(data(result).customers.map((row) => row.customer.id)).toEqual(customerIds)
    expect(JSON.stringify(result.body)).not.toContain(contact)
    const ties = await control('post', '/compare').send({ customerIds: customerIds.slice(0, 2) })
    expect(data(ties).leaders).toMatchObject({ totalOrders: customerIds.slice(0, 2), averageRealizedOrderValuePaise: [] })
    expect((await control('post', '/compare').send({ customerIds: [id('buyer'), id('buyer').toUpperCase()] })).status).toBe(400)
    expect((await control('post', '/compare', 'employee').send({ customerIds })).status).toBe(403)
  })

  it('creates normalized profiles, rejects duplicates and atomically edits approved fields', async () => {
    const draft = { ...base, name: 'Disposable Mutation', email: '  MUTATION@STEP15.EXAMPLE  ', phone }
    expect((await control('post', '/', 'employee').send(draft)).status).toBe(403)
    expect((await control('post', '/').send({ ...draft, role: 'admin' })).status).toBe(400)
    const created = await control('post', '/').send(draft)
    expect(created.status).toBe(201)
    const { customer } = data(created)
    expect(customer).toMatchObject({ status: 'active', email: 'mutation@step15.example', expectedVersion: 0 })
    expect(customer.customerCode).toMatch(/^IFC-[A-F0-9]{32}$/)
    expect((await control('post', '/').send(draft)).body.code).toBe('CUSTOMER_DUPLICATE')
    const path = '/' + customer.id
    expect((await control('patch', path, 'employee').send({ name: 'Edited', expectedVersion: 0 })).status).toBe(403)
    expect((await control('patch', path).send({ status: 'inactive', expectedVersion: 0 })).status).toBe(400)
    const results = await Promise.all(['Pune', 'Mumbai'].map((city) => control('patch', path).send({ city, expectedVersion: 0 })))
    expect(results.map((item) => item.status).sort()).toEqual([200, 409])
    expect(results.find((item) => item.status === 409).body.code).toBe('CUSTOMER_STATE_CONFLICT')
    const audit = await ActionLog.find({ actionId: /^customers\.(create|update)$/, 'inputSummary.customerId': customer.id }).lean()
    expect(audit).toHaveLength(2)
    expect(audit[0]).toMatchObject({ source: 'manual', permissionDecision: { allowed: true }, verificationResult: { verified: true } })
    expect(JSON.stringify(audit)).not.toMatch(/mutation@|8822345678/)
  })

  it('gates status to admin and preserves linked orders and login accounts', async () => {
    const path = '/' + id('buyer') + '/status'
    const orders = await Order.find({ customerId: id('buyer') }).lean()
    const change = { status: 'inactive', reason: 'Disposable review', expectedVersion: 0 }
    expect((await control('patch', path).send(change)).status).toBe(403)
    expect((await control('patch', path, 'admin').send({ ...change, reason: '' })).status).toBe(400)
    expect(data(await control('patch', path, 'admin').send(change)).customer).toMatchObject({ status: 'inactive', expectedVersion: 1 })
    expect((await control('patch', path, 'admin').send(change)).body.code).toBe('CUSTOMER_STATE_CONFLICT')
    expect(await Order.find({ customerId: id('buyer') }).lean()).toEqual(orders)
    expect(await User.countDocuments({ isActive: true })).toBe(3)
  })

  it('plans verified customer workflows and rejects mismatched browser acknowledgment', async () => {
    const all = wf(await start('Show all customers'))
    expect(all?.status).toBe('awaiting_client')
    expect(wf(await ack(all, { filters: {} })).status).toBe('completed')
    const list = wf(await start('Show active customers'))
    expect(list).toMatchObject({ status: 'awaiting_client', completedSteps: 1 })
    expect(list.pendingCommands[0]).toMatchObject({ actionId: 'ui.applyFilters', parameters: { route: '/customers', filters: { status: 'active' } } })
    expect(wf(await ack(list, { filters: { status: 'active' } })).status).toBe('completed')
    const context = { currentPage: '/customers', activeCustomerId: id('buyer') }
    const read = wf(await start("Show this customer's failed orders", context))
    expect(read?.plan.map((step) => step.actionId)).toEqual(['customers.get', 'customers.getOrders', 'ui.openCustomerOrders'])
    expect(read.status).toBe('awaiting_client')
    const wrong = await ack(read, { resourceId: id('empty'), section: 'orders', filters: { status: 'failed' } })
    expect(wf(wrong)?.status).not.toBe('completed')
    const denied = await start("Show this customer's failed orders", context, 'employee')
    expect(data(denied).status).toBe('permission_denied')
    const contacts = await start("Show this customer's email", {}, 'employee')
    expect(data(contacts)).toMatchObject({ status: 'permission_denied', workflow: null,
      permissionIssues: [{ missingPermissions: ['customers:read_sensitive'] }] })
  })

  it('requires a typed customer code to resolve an ambiguous name', async () => {
    const record = wf(await start('Open customer Disposable Buyer'))
    expect(record?.status).toBe('awaiting_clarification')
    expect(record.clarification.choices.map((item) => item.customerCode)).toEqual(['IFC-TEST-BUYER', 'IFC-TEST-SAME'])
    expect(JSON.stringify(record.clarification)).not.toContain(contact)
    const result = wf(await api('post', '/workflows/' + record.id + '/clarify').send({
      clarificationId: record.clarification.id, planVersion: record.planVersion, answer: 'IFC-TEST-BUYER',
    }))
    expect(result?.pendingCommands[0]?.parameters.customerId).toBe(id('buyer'))
  })

  it('requires confirmation before customer creation and verifies the committed record', async () => {
    const objective = 'Create customer: name=Intent Fixture; email=intent-buyer@step15.example; city=Pune; state=Maharashtra'
    const before = wf(await start(objective))
    expect(before?.status).toBe('awaiting_confirmation')
    expect(before.originalIntent).not.toContain('@')
    expect(await Customer.exists({ email: 'intent-buyer@step15.example' })).toBeNull()
    const result = await api('post', '/workflows/' + before.id + '/confirm').send({
      confirmationId: before.confirmation.id, planVersion: before.planVersion, decision: 'approve',
    })
    expect(wf(result)?.status).toBe('pending')
    const after = wf(await api('post', '/workflows/' + before.id + '/execute').send({ planVersion: before.planVersion }))
    expect(after?.status, JSON.stringify(after?.error)).toBe('awaiting_client')
    const record = await Customer.findOne({ email: 'intent-buyer@step15.example' })
    const audit = await ActionLog.findOne({ workflowId: before.id, actionId: 'customers.create', eventType: 'action_completed' }).lean()
    expect(audit).toMatchObject({ source: 'intent', outputSummary: { customerId: String(record._id), changedFields: expect.arrayContaining(['email', 'name']) } })
    expect(JSON.stringify(audit)).not.toContain('@')
    expect(wf(await ack(after, { resourceId: String(record._id), recordVersion: 0, status: 'active' })).status).toBe('completed')
  })

  it('stores activity reports through confirmed identity and respects data visibility', async () => {
    const manual = await api('post', '/reports/generate').send({ reportType: 'customer_activity', format: 'pdf', filters: { customerId: id('buyer'), range: 'all_time' } })
    expect(manual.status).toBe(201)
    expect(JSON.stringify(manual.body)).not.toContain(contact)
    const report = data(manual).report
    expect(report.summary).toMatchObject({ realizedSalesPaise: 1200000, totalOrders: 4 })
    expect((await api('get', '/reports/' + report.id, 'employee')).status).toBe(403)
    expect((await api('get', '/reports/' + report.id, 'admin')).status).toBe(200)
    expect((await api('post', '/reports/generate').send({ reportType: 'customer_activity', format: 'pdf', filters: {} })).status).toBe(400)
    const run = wf(await start('Generate a customer activity report', { currentPage: '/customers', activeCustomerId: id('buyer') }))
    expect(run?.plan.map((step) => step.actionId)).toEqual(['customers.get', 'customers.analyzeActivity', 'reports.generate', 'ui.openReport'])
    expect(run.status, JSON.stringify(run.error)).toBe('awaiting_client')
  })

  it('requires a fresh version and approval after a conflicting customer update', async () => {
    const before = wf(await start('Update this customer: city=Pune', { currentPage: '/customers', activeCustomerId: id('empty') }))
    expect(before.status).toBe('awaiting_confirmation')
    const change = await control('patch', '/' + id('empty')).send({ city: 'Mumbai', expectedVersion: 0 })
    expect(change.status).toBe(200)
    const rejected = await api('post', '/workflows/' + before.id + '/confirm').send({
      confirmationId: before.confirmation.id, planVersion: before.planVersion, decision: 'approve',
    })
    expect(rejected.status).toBe(409)
    expect(rejected.body.code).toBe('CONFIRMATION_STATE_CHANGED')
    const refreshed = wf(await api('post', '/workflows/' + before.id + '/resume').send({ planVersion: before.planVersion, refreshConfirmation: true }))
    expect(refreshed).toMatchObject({ status: 'awaiting_confirmation', planVersion: before.planVersion + 1 })
    expect(refreshed.confirmation.preview[0].preview).toMatchObject({
      resource: { version: 1 }, before: { city: 'Mumbai' }, proposed: { city: 'Pune' },
    })
    expect((await Customer.findById(id('empty')).lean()).city).toBe('Mumbai')
  })
})
