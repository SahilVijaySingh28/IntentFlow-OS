import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import app from '../app.js'
import User from '../models/User.js'
import Product from '../models/Product.js'
import Workflow from '../models/Workflow.js'
import Report from '../models/Report.js'
import Customer from '../models/Customer.js'
import Order from '../models/Order.js'
import { listOrders, cancelOrder, updateOrderStatus } from '../services/order.service.js'
import { listProducts, updateProductStock } from '../services/product.service.js'
import { getReportByNumber } from '../services/report.service.js'
import { generateReport } from '../services/report.service.js'
import { createCustomer, updateCustomer, updateCustomerStatus } from '../services/customer.service.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { executeWorkflow, reconcileExpiredClaim } from './executionEngine.js'
import { buildDateRange, businessDateLabel } from '../utils/dateRange.js'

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
    const bottom = detail(await start('Find the bottom three products by merchandise sales and compare them.'))
    const bottomSelection = bottom.plan.find((step) => step.actionId === 'analytics.selectProducts')
    expect(bottom.stepResults[bottomSelection.stepId].result.productIds).toEqual(ranked.slice().reverse().slice(0, 3))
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
    const nested = await listProducts({ page: 1, limit: 20, sortBy: 'name', sortOrder: 'asc', logic: { all: [
      { any: [
        { field: 'stockClassification', operator: 'eq', value: 'low_stock' },
        { field: 'stockClassification', operator: 'eq', value: 'out_of_stock' },
      ] },
      { not: { field: 'status', operator: 'eq', value: 'discontinued' } },
    ] } }, auth)
    expect(nested.products.every((item) => ['low_stock', 'out_of_stock'].includes(item.stockClassification) && item.status !== 'discontinued')).toBe(true)
  })
  it('streams only the owner’s persisted workflow status without a URL token', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const record = await Workflow.create({ userId: manager._id, originalIntent: 'Disposable progress fixture',
      status: 'completed', plan: [], totalSteps: 0, completedSteps: 0, failedSteps: 0,
      plannerVersion: 'step11-v2', planVersion: 1, referenceTime: new Date(), completedAt: new Date() })
    const path = `/api/workflows/${record._id}/events`
    const own = await request(app).get(path).set('Authorization', 'Bearer ' + tokens.manager)
    expect(own.status).toBe(200)
    expect(own.headers['content-type']).toContain('text/event-stream')
    expect(own.text).toContain('event: changed')
    expect(own.text).toContain('"status":"completed"')
    expect((await request(app).get(path).set('Authorization', 'Bearer ' + tokens.employee)).status).toBe(404)
    expect((await request(app).get(path)).status).toBe(401)
  })
  it('stores a stock receipt atomically and returns it for a duplicate workflow operation', async () => {
    await Product.updateOne({ _id: product._id }, { $set: { status: 'active', stock: 4 }, $inc: { __v: 1 } })
    const before = await Product.findById(product._id).lean()
    const auth = { userId: String((await User.findOne({ role: 'manager' }))._id), permissions: getPermissionsForRole('manager'),
      source: 'intent', workflowId: String(new mongoose.Types.ObjectId()), stepId: 'step-2' }
    const input = { operation: 'increase', quantity: 7, expectedVersion: before.__v, reason: 'fixture stock change' }
    const first = await updateProductStock(String(product._id), input, auth)
    const repeated = await updateProductStock(String(product._id), input, auth)
    expect(repeated.updatedStock).toBe(first.updatedStock)
    expect(repeated.updatedRecordVersion).toBe(first.updatedRecordVersion)
    const stored = await Product.findById(product._id).lean()
    expect(stored.stock).toBe(11)
    expect(stored.__v).toBe(before.__v + 1)
    expect(stored.lastWorkflowStockReceipt.result.updatedStock).toBe(11)
    await expect(updateProductStock(String(product._id), { ...input, quantity: 8 }, auth)).rejects.toMatchObject({ code: 'OPERATION_IDENTITY_CONFLICT' })
  })
  it('recovers a committed stock change after an expired execution claim', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const before = await Product.findById(product._id).lean()
    const input = { operation: 'increase', quantity: 3, expectedVersion: before.__v, reason: 'recovery fixture' }
    const record = await Workflow.create({ userId: manager._id, originalIntent: 'Recovery fixture', status: 'running',
      plan: [{ stepId: 'step-1', actionId: 'inventory.updateStock', description: 'Update product stock',
        parameters: { ...input, productId: String(product._id) }, dependsOn: [], status: 'running', attempts: 1,
        maxAttempts: 1, estimatedCost: 5, requiresConfirmation: true, mutatesState: true, executionTarget: 'backend',
        writeAttempt: { ...input, productId: String(product._id) } }], totalSteps: 1, completedSteps: 0, failedSteps: 0,
      plannerVersion: 'step11-v2', planVersion: 1, referenceTime: new Date(), leaseUntil: new Date(Date.now() - 1000),
      executionId: randomUUID() })
    const auth = { userId: String(manager._id), permissions: getPermissionsForRole('manager'), source: 'intent',
      workflowId: String(record._id), stepId: 'step-1' }
    await updateProductStock(String(product._id), input, auth)
    const recovered = await reconcileExpiredClaim(await Workflow.findById(record._id))
    expect(recovered.status).toBe('completed')
    expect(recovered.plan[0].status).toBe('completed')
    expect(recovered.stepResults['step-1'].verification).toMatchObject({ verified: true, source: 'atomic_product_receipt' })
    expect((await Product.findById(product._id)).stock).toBe(before.stock + 3)
  })
  it('recovers committed order, customer and report receipts without repeating their effects', async () => {
    const admin = await User.create({ name: 'Recovery admin', role: 'admin', email: 'recovery-admin@step18.example',
      passwordHash: await bcrypt.hash(randomUUID(), 4) })
    const makeWorkflow = (actionId, parameters, estimatedCost, requiresConfirmation) => Workflow.create({
      userId: admin._id, originalIntent: 'Recovery receipt fixture', status: 'running',
      plan: [{ stepId: 'step-1', actionId, description: 'Recover committed effect', parameters,
        dependsOn: [], status: 'running', attempts: 1, maxAttempts: 1, estimatedCost,
        requiresConfirmation, mutatesState: true, executionTarget: 'backend', writeAttempt: parameters }],
      totalSteps: 1, completedSteps: 0, failedSteps: 0, plannerVersion: 'step11-v2', planVersion: 1,
      referenceTime: new Date('2026-10-10T12:00:00.000Z'), leaseUntil: new Date(Date.now() - 1000), executionId: randomUUID(),
    })
    const authFor = (record) => ({ userId: String(admin._id), permissions: getPermissionsForRole('admin'),
      source: 'intent', workflowId: String(record._id), stepId: 'step-1', workflowReferenceTime: record.referenceTime })
    const buyer = await Customer.create({ name: 'Recovery buyer', customerCode: 'IFC-RECOVERY-BUYER',
      email: 'recovery-buyer@step18.example', city: 'Pune', state: 'Maharashtra', customerSince: new Date() })
    const order = await Order.create({ orderNumber: 'ORD-STEP18-RECOVERY', customerId: buyer._id,
      items: [{ productId: product._id, productName: product.name, sku: product.sku, quantity: 1,
        unitPricePaise: 100, unitCostPaise: 50, lineTotalPaise: 100 }], subtotalPaise: 100,
      totalAmountPaise: 100, taxPaise: 0, discountPaise: 0, shippingPaise: 0, status: 'pending', paymentStatus: 'pending',
      paymentMethod: 'card', orderDate: new Date('2026-10-01') })
    const orderInput = { orderId: String(order._id), expectedVersion: order.__v, reason: 'recovery fixture' }
    const orderWorkflow = await makeWorkflow('orders.cancel', orderInput, 5, true)
    await cancelOrder(orderInput.orderId, { expectedVersion: orderInput.expectedVersion, reason: orderInput.reason }, authFor(orderWorkflow))
    const recoveredOrder = await reconcileExpiredClaim(await Workflow.findById(orderWorkflow._id))
    expect(recoveredOrder.status).toBe('completed')
    expect(recoveredOrder.stepResults['step-1'].verification.source).toBe('atomic_record_receipt')
    expect((await Order.findById(order._id)).__v).toBe(order.__v + 1)

    const customerInput = { customerCode: 'IFC-STEP18-RECOVERY', name: 'Recovered customer',
      email: 'recovered-customer@step18.example', city: 'Pune', state: 'Maharashtra', country: 'India' }
    const customerWorkflow = await makeWorkflow('customers.create', customerInput, 5, true)
    await createCustomer(Object.fromEntries(Object.entries(customerInput).filter(([key]) => key !== 'customerCode')),
      authFor(customerWorkflow), customerInput.customerCode)
    const recoveredCustomer = await reconcileExpiredClaim(await Workflow.findById(customerWorkflow._id))
    expect(recoveredCustomer.status).toBe('completed')
    expect(recoveredCustomer.stepResults['step-1'].verification.source).toBe('atomic_record_receipt')
    expect(await Customer.countDocuments({ customerCode: customerInput.customerCode })).toBe(1)

    const created = await Customer.findOne({ customerCode: customerInput.customerCode })
    const updateInput = { customerId: String(created._id), expectedVersion: created.__v, city: 'Mumbai' }
    const updateWorkflow = await makeWorkflow('customers.update', updateInput, 5, true)
    await updateCustomer(updateInput.customerId, { expectedVersion: updateInput.expectedVersion, city: updateInput.city }, authFor(updateWorkflow))
    const recoveredUpdate = await reconcileExpiredClaim(await Workflow.findById(updateWorkflow._id))
    expect(recoveredUpdate.status).toBe('completed')
    const statusInput = { customerId: String(created._id), expectedVersion: created.__v + 1,
      status: 'inactive', reason: 'recovery fixture' }
    const statusWorkflow = await makeWorkflow('customers.updateStatus', statusInput, 5, true)
    await updateCustomerStatus(statusInput.customerId, { expectedVersion: statusInput.expectedVersion,
      status: statusInput.status, reason: statusInput.reason }, authFor(statusWorkflow))
    const recoveredStatus = await reconcileExpiredClaim(await Workflow.findById(statusWorkflow._id))
    expect(recoveredStatus.status).toBe('completed')

    const reportInput = { reportType: 'inventory', format: 'pdf', filters: {} }
    const reportWorkflow = await makeWorkflow('reports.generate', reportInput, 4, false)
    await generateReport(reportInput, authFor(reportWorkflow), reportWorkflow.referenceTime)
    const recoveredReport = await reconcileExpiredClaim(await Workflow.findById(reportWorkflow._id))
    expect(recoveredReport.status).toBe('completed')
    expect(recoveredReport.stepResults['step-1'].verification.source).toBe('atomic_record_receipt')
    expect(await Report.countDocuments({ workflowId: reportWorkflow._id })).toBe(1)
  })
  it('clarifies an ambiguous product name before planning a stock mutation', async () => {
    const fixtures = await Product.insertMany([1, 2].map((index) => ({ name: 'Ambiguous fixture',
      sku: `STEP18-AMB-${index}`, category: 'Fixture', description: 'Disposable', stock: 8, reorderLevel: 5,
      pricePaise: 100, costPricePaise: 50 })))
    const initial = await start('Increase stock of product named Ambiguous fixture by 5 units.')
    expect(initial.status, JSON.stringify(initial.body)).toBe(201)
    const workflow = detail(initial)
    expect(workflow.status).toBe('awaiting_clarification')
    expect(workflow.clarification.kind).toBe('product')
    expect(workflow.clarification.choices.map((choice) => choice.sku)).toEqual(['STEP18-AMB-1', 'STEP18-AMB-2'])
    const answer = await api(`/${workflow.id}/clarify`, { planVersion: workflow.planVersion,
      clarificationId: workflow.clarification.id, answer: fixtures[1].sku })
    expect(answer.status, JSON.stringify(answer.body)).toBe(200)
    expect(detail(answer).status).toBe('awaiting_confirmation')
    expect((await Product.findById(fixtures[1]._id)).stock).toBe(8)
  })
  it('creates a separate plan for a correction to a completed mutation', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const context = { currentPage: '/inventory', activeProductId: String(product._id) }
    const original = await Workflow.create({ userId: manager._id, originalIntent: 'Increase stock by 50 units',
      interpretedIntent: { schemaVersion: 1, status: 'understood', goals: [{ type: 'update_stock',
        parameters: { productId: String(product._id), operation: 'increase', quantity: 50, requiresConfirmation: true } }] },
      contextSnapshot: context, status: 'completed', completedAt: new Date(),
      plan: [{ stepId: 'step-1', actionId: 'inventory.updateStock', description: 'Historical stock change',
        parameters: {}, dependsOn: [], status: 'completed', attempts: 1, maxAttempts: 1,
        estimatedCost: 5, requiresConfirmation: true, mutatesState: true, executionTarget: 'backend' }],
      totalSteps: 1, completedSteps: 1, failedSteps: 0, plannerVersion: 'step11-v2', planVersion: 1,
      referenceTime: new Date() })
    const before = (await Product.findById(product._id)).stock
    const response = await api('/start', { objective: 'Change the stock increase to 20 units',
      idempotencyKey: randomUUID(), context: { ...context, previousWorkflowId: String(original._id) } })
    expect(response.status, JSON.stringify(response.body)).toBe(201)
    const revised = detail(response)
    expect(revised.id).not.toBe(String(original._id))
    expect(revised.interpretedIntent.goals[0].parameters.quantity).toBe(20)
    expect(revised.plan.some((step) => step.mutatesState && step.requiresConfirmation)).toBe(true)
    expect((await Workflow.findById(original._id)).status).toBe('completed')
    expect((await Product.findById(product._id)).stock).toBe(before)
  })
  it('replans a pending reporting-period correction and invalidates a conditional approval', async () => {
    const initial = await api('/start', { objective: 'Show failed orders from the last seven days', preview: true,
      idempotencyKey: randomUUID(), context: { currentPage: '/orders' } })
    const first = detail(initial)
    expect(first.status).toBe('pending')
    const corrected = await api('/start', { objective: 'Actually, use last month.', idempotencyKey: randomUUID(),
      context: { previousWorkflowId: first.id } })
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(201)
    const next = detail(corrected)
    expect(next.id).toBe(first.id)
    expect(next.planVersion).toBe(first.planVersion + 1)
    expect(next.interpretedIntent.goals[0].parameters).toMatchObject({ status: 'failed', range: 'last_month' })
    await Product.updateOne({ _id: product._id }, { $set: { stock: 4, status: 'active' }, $inc: { __v: 1 } })
    const pending = detail(await start(conditional))
    expect(pending.status).toBe('awaiting_confirmation')
    const threshold = await api('/start', { objective: 'Change threshold to 3 units', idempotencyKey: randomUUID(),
      context: { previousWorkflowId: pending.id } })
    expect(threshold.status, JSON.stringify(threshold.body)).toBe(201)
    expect(detail(threshold).planVersion).toBe(pending.planVersion + 1)
    expect((await confirm(pending)).status).toBe(409)
    expect((await Product.findById(product._id)).stock).toBe(4)
  })
  it('resolves a report number only within authorized report access', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const report = await Report.create({ reportNumber: 'IFR-STEP18-ABCDEF', userId: manager._id,
      title: 'Disposable inventory report', reportType: 'inventory', format: 'pdf', status: 'completed',
      recordCount: 0, filters: {}, summary: {} })
    const owned = await start('Open report IFR-STEP18-ABCDEF')
    expect(owned.status, JSON.stringify(owned.body)).toBe(201)
    expect(detail(owned).interpretedIntent.goals[0].parameters.reportId).toBe(String(report._id))
    const other = await start('Open report IFR-STEP18-ABCDEF', 'employee')
    expect(other.status).toBe(201)
    expect(other.body.data.status).toBe('permission_denied')
    await expect(getReportByNumber(report.reportNumber, { userId: String(new mongoose.Types.ObjectId()),
      permissions: getPermissionsForRole('manager') })).rejects.toMatchObject({ code: 'REPORT_NOT_FOUND' })
  })
  it('clarifies an ambiguous authorized report title by report number', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const reports = await Report.insertMany(['ABCDEF', '123ABC'].map((suffix) => ({
      reportNumber: `IFR-TITLE-${suffix}`, userId: manager._id, title: 'Quarterly fixture report',
      reportType: 'inventory', format: 'pdf', status: 'completed', recordCount: 0, filters: {}, summary: {},
    })))
    const initial = await start('Open report titled Quarterly fixture report')
    expect(initial.status, JSON.stringify(initial.body)).toBe(201)
    const workflow = detail(initial)
    expect(workflow.status).toBe('awaiting_clarification')
    expect(workflow.clarification.kind).toBe('report_title')
    expect(workflow.clarification.choices).toHaveLength(2)
    const answer = await api(`/${workflow.id}/clarify`, { planVersion: workflow.planVersion,
      clarificationId: workflow.clarification.id, answer: reports[1].reportNumber })
    expect(answer.status, JSON.stringify(answer.body)).toBe(200)
    expect(detail(answer).interpretedIntent.goals[0].parameters.reportId).toBe(String(reports[1]._id))
  })
  it('runs independent backend reads concurrently and persists their results once', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const steps = [
      { stepId: 'step-1', actionId: 'analytics.orderSummary', description: 'Summarize orders',
        parameters: { range: 'all_time' }, dependsOn: [], status: 'pending', attempts: 0, maxAttempts: 3,
        estimatedCost: 3, requiresConfirmation: false, mutatesState: false, executionTarget: 'backend' },
      { stepId: 'step-2', actionId: 'analytics.inventorySummary', description: 'Summarize inventory',
        parameters: {}, dependsOn: [], status: 'pending', attempts: 0, maxAttempts: 3,
        estimatedCost: 3, requiresConfirmation: false, mutatesState: false, executionTarget: 'backend' },
    ]
    const record = await Workflow.create({ userId: manager._id, originalIntent: 'Independent fixture reads',
      status: 'pending', plan: steps, totalSteps: 2, completedSteps: 0, failedSteps: 0,
      plannerVersion: 'step11-v2', planVersion: 1, referenceTime: new Date(), metrics: {} })
    const actor = { userId: String(manager._id), permissions: getPermissionsForRole('manager'), source: 'intent' }
    const result = await executeWorkflow(record._id, actor, 1)
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toBe(2)
    expect(result.metrics.maxObservedReadConcurrency).toBe(2)
    expect(result.stepResults['step-1'].verification.verified).toBe(true)
    expect(result.stepResults['step-2'].verification.verified).toBe(true)
    expect(result.plan.every((step) => step.attempts === 1)).toBe(true)
  })
  it('starts a later read batch only after its shared dependency is verified', async () => {
    const manager = await User.findOne({ role: 'manager' })
    const base = { status: 'pending', attempts: 0, maxAttempts: 3, estimatedCost: 3,
      requiresConfirmation: false, mutatesState: false, executionTarget: 'backend' }
    const steps = [
      { ...base, stepId: 'step-1', actionId: 'analytics.orderSummary', description: 'Summarize orders',
        parameters: { range: 'all_time' }, dependsOn: [] },
      { ...base, stepId: 'step-2', actionId: 'analytics.inventorySummary', description: 'Summarize inventory',
        parameters: {}, dependsOn: ['step-1'] },
      { ...base, stepId: 'step-3', actionId: 'analytics.salesSummary', description: 'Summarize sales',
        parameters: { range: 'all_time' }, dependsOn: ['step-1'] },
    ]
    const record = await Workflow.create({ userId: manager._id, originalIntent: 'Dependent fixture reads',
      status: 'pending', plan: steps, totalSteps: 3, completedSteps: 0, failedSteps: 0,
      plannerVersion: 'step11-v2', planVersion: 1, referenceTime: new Date(), metrics: {} })
    const actor = { userId: String(manager._id), permissions: getPermissionsForRole('manager'), source: 'intent' }
    const result = await executeWorkflow(record._id, actor, 1)
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toBe(3)
    expect(result.metrics.maxObservedReadConcurrency).toBe(2)
    expect(result.plan.every((step) => step.attempts === 1)).toBe(true)
    expect(result.stepResults['step-1'].completedAt <= result.plan.find((step) => step.stepId === 'step-2').startedAt.toISOString()).toBe(true)
  })
  it('pins the preceding reporting period to a verified prior order scope', async () => {
    const previous = detail(await start('Show failed orders from the last seven days'))
    const source = previous.plan.find((step) => step.actionId === 'orders.list')
    const original = buildDateRange(source.parameters, new Date(previous.referenceTime)).range
    const startMs = new Date(original.start).getTime(), endMs = new Date(original.end).getTime()
    const followup = await api('/start', { objective: 'Show same results for the preceding reporting period',
      idempotencyKey: randomUUID(), context: { previousWorkflowId: previous.id } })
    expect(followup.status, JSON.stringify(followup.body)).toBe(201)
    expect(detail(followup).interpretedIntent.goals[0].parameters).toMatchObject({ status: 'failed', range: 'custom',
      startDate: businessDateLabel(new Date(startMs - (endMs - startMs))), endDate: businessDateLabel(new Date(startMs - 1)) })
  })
  it('keeps order cancellation and status receipts atomic with their record changes', async () => {
    const customer = await Customer.create({ name: 'Order receipt buyer', customerCode: 'STEP18-RECEIPT',
      email: 'receipt@step18.example', city: 'Delhi', state: 'Delhi', customerSince: new Date('2026-01-01') })
    const makeOrder = (suffix, status, paymentStatus) => Order.create({ orderNumber: `ORD-STEP18-R-${suffix}`,
      customerId: customer._id, items: [{ productId: product._id, productName: product.name, sku: product.sku,
        quantity: 1, unitPricePaise: 100, unitCostPaise: 50, lineTotalPaise: 100 }], subtotalPaise: 100,
      totalAmountPaise: 100, taxPaise: 0, discountPaise: 0, shippingPaise: 0, status, paymentStatus,
      paymentMethod: 'card', orderDate: new Date('2026-10-01') })
    const pending = await makeOrder('C', 'pending', 'pending')
    const admin = await User.create({ name: 'Receipt admin', role: 'admin', email: 'admin-receipt@step18.example',
      passwordHash: await bcrypt.hash(randomUUID(), 4) })
    const actor = { userId: String(admin._id), permissions: getPermissionsForRole('admin'),
      source: 'intent', workflowId: String(new mongoose.Types.ObjectId()), stepId: 'step-2' }
    const cancellation = { expectedVersion: pending.__v, reason: 'fixture cancellation' }
    const first = await cancelOrder(String(pending._id), cancellation, actor)
    const repeat = await cancelOrder(String(pending._id), cancellation, actor)
    expect(repeat.expectedVersion).toBe(first.expectedVersion)
    expect((await Order.findById(pending._id)).__v).toBe(pending.__v + 1)
    await expect(cancelOrder(String(pending._id), { ...cancellation, reason: 'changed reason' }, actor)).rejects.toMatchObject({ code: 'OPERATION_IDENTITY_CONFLICT' })
    const confirmed = await makeOrder('S', 'confirmed', 'paid')
    const statusAuth = { ...actor, workflowId: String(new mongoose.Types.ObjectId()) }
    const change = { expectedVersion: confirmed.__v, status: 'processing' }
    expect((await updateOrderStatus(String(confirmed._id), change, statusAuth)).status).toBe('processing')
    expect((await updateOrderStatus(String(confirmed._id), change, statusAuth)).expectedVersion).toBe(confirmed.__v + 1)
  })
  it('replays customer creation and updates from atomic record receipts', async () => {
    const admin = await User.create({ name: 'Customer receipt admin', role: 'admin', email: 'admin-customer-receipt@step18.example',
      passwordHash: await bcrypt.hash(randomUUID(), 4) })
    const actor = { userId: String(admin._id), permissions: getPermissionsForRole('admin'), source: 'intent',
      workflowId: String(new mongoose.Types.ObjectId()), stepId: 'step-1' }
    const input = { name: 'Receipt customer', email: 'customer-receipt@step18.example', city: 'Pune', state: 'Maharashtra' }
    const first = await createCustomer(input, actor, 'IFC-STEP18-RECEIPT')
    const repeat = await createCustomer(input, actor, 'IFC-STEP18-RECEIPT')
    expect(repeat.id).toBe(first.id)
    expect(await Customer.countDocuments({ customerCode: 'IFC-STEP18-RECEIPT' })).toBe(1)
    await expect(createCustomer({ ...input, city: 'Delhi' }, actor, 'IFC-STEP18-RECEIPT')).rejects.toMatchObject({ code: 'OPERATION_IDENTITY_CONFLICT' })
    const updateAuth = { ...actor, stepId: 'step-2' }
    const change = { expectedVersion: first.expectedVersion, city: 'Mumbai' }
    expect((await updateCustomer(first.id, change, updateAuth)).city).toBe('Mumbai')
    expect((await updateCustomer(first.id, change, updateAuth)).expectedVersion).toBe(first.expectedVersion + 1)
    const statusAuth = { ...actor, stepId: 'step-3' }
    const status = { expectedVersion: first.expectedVersion + 1, status: 'inactive' }
    expect((await updateCustomerStatus(first.id, status, statusAuth)).status).toBe('inactive')
    expect((await updateCustomerStatus(first.id, status, statusAuth)).expectedVersion).toBe(first.expectedVersion + 2)
  })
  it('replays report generation after an acknowledgment loss', async () => {
    const admin = await User.create({ name: 'Report receipt admin', role: 'admin', email: 'admin-report-receipt@step18.example',
      passwordHash: await bcrypt.hash(randomUUID(), 4) })
    const actor = { userId: String(admin._id), permissions: getPermissionsForRole('admin'), source: 'intent',
      workflowId: String(new mongoose.Types.ObjectId()), stepId: 'step-1' }
    const input = { reportType: 'inventory', format: 'pdf', filters: {} }
    const time = new Date('2026-10-10T12:00:00.000Z')
    const first = await generateReport(input, actor, time)
    const repeat = await generateReport(input, actor, time)
    expect(repeat.id).toBe(first.id)
    expect(await Report.countDocuments({ _id: first.id })).toBe(1)
    await expect(generateReport({ ...input, format: 'csv' }, actor, time)).rejects.toMatchObject({ code: 'OPERATION_IDENTITY_CONFLICT' })
  })
})
