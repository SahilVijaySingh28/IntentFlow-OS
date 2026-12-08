import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import app from '../app.js'
import User from '../models/User.js'
import Product from '../models/Product.js'
import Workflow from '../models/Workflow.js'
import Customer from '../models/Customer.js'
import Order from '../models/Order.js'
import { listOrders } from '../services/order.service.js'
import { listProducts } from '../services/product.service.js'
import { getPermissionsForRole } from '../constants/permissions.js'

const uri = process.env.STEP11_TEST_MONGODB_URI
const db = 'intentflow_step17_' + randomUUID().replaceAll('-', '')
const tokens = {}
const api = (path, body, role = 'manager') => request(app).post('/api/workflows' + path).set('Authorization', 'Bearer ' + tokens[role]).send(body)
const detail = (response) => response.body.data.workflow || response.body.data
let product
const start = (objective, role) => api('/start', { objective, idempotencyKey: randomUUID(), context: { currentPage: '/inventory', activeProductId: String(product._id) } }, role)
const conditional = 'If this product has fewer than 10 units, increase its stock by 50.'
const confirm = (workflow) => api('/' + workflow.id + '/confirm', { planVersion: workflow.planVersion, confirmationId: workflow.confirmation.id, decision: 'approve' })

;(uri ? describe : describe.skip)('Step 17 isolated conditions and clarification', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri)) throw new Error('Loopback fixtures only')
    await mongoose.connect(uri, { dbName: db })
    await Workflow.init()
    app.locals.geminiConfig = { ...app.locals.geminiConfig, geminiEnabled: false }
    const password = randomUUID()
    for (const role of ['manager', 'employee']) {
      const email = role + '@step17.example'
      await User.create({ name: role, role, email, passwordHash: await bcrypt.hash(password, 4) })
      const login = await request(app).post('/api/auth/login').send({ email, password })
      tokens[role] = login.body.data.accessToken
    }
    product = await Product.create({ name: 'Conditional fixture', sku: 'STEP17-001', category: 'Fixture', description: 'Disposable', stock: 4, reorderLevel: 5, pricePaise: 100, costPricePaise: 50 })
  })
  afterAll(async () => {
    if (mongoose.connection.name === db) { await mongoose.connection.dropDatabase(); await mongoose.disconnect() }
  })
  it('requires approval, performs one mutation and persists the condition', async () => {
    const initial = await start(conditional)
    expect(initial.status, JSON.stringify(initial.body)).toBe(201)
    const workflow = detail(initial)
    expect(workflow.status, JSON.stringify(workflow.error)).toBe('awaiting_confirmation')
    expect(workflow.confirmation.preview[0].condition).toMatchObject({ observed: 4, met: true })
    expect((await Product.findById(product._id)).stock).toBe(4)
    expect((await confirm(workflow)).status).toBe(200)
    const execution = await api('/' + workflow.id + '/execute', { planVersion: workflow.planVersion })
    expect(detail(execution).status, JSON.stringify(execution.body)).toBe('awaiting_client')
    expect((await Product.findById(product._id)).stock).toBe(54)
    expect((await api('/' + workflow.id + '/execute', { planVersion: workflow.planVersion })).status).toBe(409)
    expect((await Product.findById(product._id)).stock).toBe(54)
  })
  it('skips a false branch without a mutation or confirmation', async () => {
    const response = await start(conditional)
    const workflow = detail(response)
    expect(workflow.status, JSON.stringify(response.body)).toBe('completed')
    expect(workflow.confirmation).toBeNull()
    expect(workflow.plan.find((step) => step.actionId === 'inventory.updateStock')).toMatchObject({ status: 'skipped', resultSummary: { condition: { met: false, observed: 54 } } })
    expect((await Product.findById(product._id)).stock).toBe(54)
  })
  it('rejects an employee before evaluating or mutating', async () => {
    expect((await start(conditional, 'employee')).body.data.status).toBe('permission_denied')
    expect((await Product.findById(product._id)).stock).toBe(54)
  })
  it('collects stock answers over multiple rounds in one workflow', async () => {
    let workflow = detail(await start('Update the stock.'))
    const id = workflow.id
    for (const answer of ['SKU STEP17-001', 'Increase it', '20']) {
      const response = await api('/' + id + '/clarify', { planVersion: workflow.planVersion, clarificationId: workflow.clarification.id, answer })
      expect(response.status, JSON.stringify(response.body)).toBe(200)
      workflow = detail(response)
      expect(workflow.id).toBe(id)
    }
    expect(workflow.status).toBe('awaiting_confirmation')
    expect(workflow.confirmation.preview[0].parameters.quantity).toBe(20)
    expect((await Product.findById(product._id)).stock).toBe(54)
  })
  it('rejects changed stock before approval and preserves the predicate through recovery', async () => {
    await Product.updateOne({ _id: product._id }, { $set: { stock: 4 }, $inc: { __v: 1 } })
    const workflow = detail(await start(conditional))
    await Product.updateOne({ _id: product._id }, { $set: { stock: 25 }, $inc: { __v: 1 } })
    expect((await confirm(workflow)).status).toBe(409)
    const refreshed = await api('/' + workflow.id + '/resume', { planVersion: workflow.planVersion, refreshConfirmation: true })
    expect(refreshed.status, JSON.stringify(refreshed.body)).toBe(200)
    const current = detail(refreshed)
    expect(current.status, JSON.stringify(refreshed.body)).toBe('completed')
    expect((await Product.findById(product._id)).stock).toBe(25)
  })
  it('requires fresh approval when the version changes but the condition stays true', async () => {
    await Product.updateOne({ _id: product._id }, { $set: { stock: 4 }, $inc: { __v: 1 } })
    const workflow = detail(await start(conditional))
    await Product.updateOne({ _id: product._id }, { $set: { stock: 5 }, $inc: { __v: 1 } })
    expect((await confirm(workflow)).status).toBe(409)
    expect((await Product.findById(product._id)).stock).toBe(5)
  })
  it('invalidates the old approval when correcting quantity in the same workflow', async () => {
    const original = detail(await start(conditional))
    const corrected = await api('/start', { objective: 'Change the quantity to 20', idempotencyKey: randomUUID(), context: { previousWorkflowId: original.id } })
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(201)
    const current = detail(corrected)
    expect(current.id).toBe(original.id)
    expect(current.planVersion).toBe(original.planVersion + 1)
    expect(current.confirmation.preview[0].parameters.quantity).toBe(20)
    expect((await confirm(original)).status).toBe(409)
    expect((await Product.findById(product._id)).stock).toBe(5)
  })
  it('binds the top three products from a verified ranking into comparison', async () => {
    const customer = await Customer.create({ name: 'Ranking buyer', customerCode: 'STEP17-BUYER', email: 'ranking@step17.example', city: 'Delhi', state: 'Delhi', customerSince: new Date('2026-01-01') })
    const ranked = []
    for (let index = 1; index <= 4; index++) {
      const p = await Product.create({ name: 'Rank ' + index, sku: 'STEP17-RANK-' + index, category: 'Fixture', description: 'Disposable', stock: 20, reorderLevel: 5, pricePaise: 100, costPricePaise: 50 })
      ranked.push(String(p._id))
      const price = (5 - index) * 100
      await Order.create({ orderNumber: 'ORD-STEP17-' + index, customerId: customer._id,
        items: [{ productId: p._id, productName: p.name, sku: p.sku, quantity: 1, unitPricePaise: price, unitCostPaise: 50, lineTotalPaise: price }],
        subtotalPaise: price, totalAmountPaise: price, taxPaise: 0, discountPaise: 0, shippingPaise: 0,
        status: 'delivered', paymentStatus: 'paid', paymentMethod: 'card', orderDate: new Date('2026-10-01'), completedAt: new Date('2026-10-02') })
    }
    const response = await start('Find the top three products by merchandise sales and compare them.')
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    const workflow = detail(response)
    expect(workflow.status, JSON.stringify(workflow.error)).toBe('awaiting_client')
    const selection = workflow.plan.find((step) => step.actionId === 'analytics.selectProducts')
    expect(workflow.stepResults[selection.stepId].result.productIds).toEqual(ranked.slice(0, 3))
    const comparison = workflow.plan.find((step) => step.actionId === 'inventory.compare')
    expect(workflow.stepResults[comparison.stepId].result.products.map((p) => p.id)).toEqual(ranked.slice(0, 3))
  })
  it('preserves an exclusion in the backend and browser filter command', async () => {
    await Product.updateOne({ _id: product._id }, { $set: { stock: 0, status: 'discontinued' } })
    const response = await start('Show products requiring restocking, excluding discontinued products.')
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    const workflow = detail(response)
    expect(workflow.status, JSON.stringify(workflow.error)).toBe('awaiting_client')
    expect(workflow.pendingCommands[0].parameters.filters).toMatchObject({ excludeStatus: 'discontinued', stockStatus: 'reorder_needed' })
    const list = workflow.plan.find((step) => step.actionId === 'inventory.list')
    expect(workflow.stepResults[list.stepId].result.products.some((p) => p.id === String(product._id))).toBe(false)
  })
  it('queries typed OR, AND and NOT filters against disposable records', async () => {
    const auth = { userId: String((await User.findOne({ role: 'manager' }))._id), permissions: getPermissionsForRole('manager') }
    const base = { page: 1, limit: 20, sortBy: 'orderDate', sortOrder: 'desc' }
    const either = await listOrders({ ...base, logic: { any: [{ field: 'status', operator: 'eq', value: 'delivered' }, { field: 'status', operator: 'eq', value: 'failed' }] } }, auth)
    expect(either.orders.every((order) => ['delivered','failed'].includes(order.status))).toBe(true)
    const products = await listProducts({ page: 1, limit: 20, sortBy: 'name', sortOrder: 'asc', logic: {
      all: [{ field: 'stock', operator: 'lt', value: 10 }], not: { field: 'status', operator: 'eq', value: 'discontinued' },
    } }, auth)
    expect(products.products.every((item) => item.stock < 10 && item.status !== 'discontinued')).toBe(true)
  })
})
