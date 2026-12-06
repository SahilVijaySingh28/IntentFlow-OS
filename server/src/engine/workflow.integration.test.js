import crypto from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import bcrypt from 'bcryptjs'
import app from '../app.js'
import User from '../models/User.js'
import Workflow from '../models/Workflow.js'
import Product from '../models/Product.js'
import Order from '../models/Order.js'
import Customer from '../models/Customer.js'
import ActionLog from '../models/ActionLog.js'
import * as inventory from '../services/product.service.js'

const uri = process.env.STEP11_TEST_MONGODB_URI
const describeMongo = uri ? describe : describe.skip
const fixtures = {}
const tokens = {}
let connected = false
let database
let password

describeMongo('Step 11 with isolated MongoDB', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri)) throw new Error('The Step 11 fixture suite requires a loopback MongoDB URI.')
    database = `intentflow_step11_${crypto.randomBytes(6).toString('hex')}`
    await mongoose.connect(uri, { dbName: database, serverSelectionTimeoutMS: 4000 })
    connected = true
    app.locals.geminiConfig = { ...app.locals.geminiConfig, geminiEnabled: false }
    await Workflow.init()
    password = crypto.randomBytes(20).toString('hex')
    const passwordHash = await bcrypt.hash(password, 4)
    for (const role of ['admin', 'manager', 'employee']) {
      const email = `${role}@step11.example`
      await User.create({ name: role, email, passwordHash, role })
      const response = await request(app).post('/api/auth/login').send({ email, password })
      expect(response.status).toBe(200)
      tokens[role] = response.body.data.accessToken
    }
    password = undefined
    fixtures.product = await Product.create({
      name: 'Disposable Workflow Fixture', sku: 'SKU-STEP11', category: 'Fixture', stock: 20, reorderLevel: 5,
      description: 'Isolated test fixture', pricePaise: 500, costPricePaise: 250,
    })
    const customer = await Customer.create({
      customerCode: 'TEST-001', name: 'Test Buyer', email: 'buyer@step11.example',
      city: 'Pune', state: 'Maharashtra', customerSince: new Date(), status: 'active',
    })
    const items = [{ productId: fixtures.product._id, productName: fixtures.product.name, sku: fixtures.product.sku, quantity: 1, unitPricePaise: 500, unitCostPaise: 250, lineTotalPaise: 500 }]
    for (const [key, suffix] of [['order', '001'], ['statusOrder', '002']]) {
      fixtures[key] = await Order.create({
        orderNumber: `ORD-STEP11-${suffix}`, customerId: customer._id, items, subtotalPaise: 500, taxPaise: 0, discountPaise: 0,
        shippingPaise: 0, totalAmountPaise: 500, status: 'pending', paymentStatus: 'pending', paymentMethod: 'card', orderDate: new Date(),
      })
    }
  }, 12_000)

  afterAll(async () => {
    if (connected && mongoose.connection.name === database) {
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    }
  })

  function api(method, path, role = 'manager', body) {
    const call = request(app)[method]('/api' + path).set('Authorization', 'Bearer ' + tokens[role])
    return body ? call.send(body) : call
  }
  const get = (id, role) => api('get', '/workflows/' + id, role)
  const execute = (id, role) => api('post', `/workflows/${id}/execute`, role, { planVersion: 1 })
  const stock = () => Product.findById(fixtures.product._id).lean()
  const confirm = (workflow, role, decision = 'approve') => api('post', `/workflows/${workflow.id}/confirm`, role, {
    confirmationId: workflow.confirmation.id, planVersion: workflow.planVersion, decision,
  })
  const plan = (objective, context = {}, role = 'manager', idempotencyKey) =>
    api('post', '/workflows/plan', role, { objective, context, idempotencyKey })
  const acknowledge = (workflow, observedState, role = 'manager', patch = {}) => {
    const command = workflow.pendingCommands[0]
    return api('post', `/workflows/${workflow.id}/steps/${command.stepId}/acknowledge`, role, {
      planVersion: workflow.planVersion, commandId: command.commandId, status: 'completed', observedState, ...patch,
    })
  }
  const observe = (route, fields = {}) => ({ route, dataLoaded: true, ...fields })

  async function prepareStock(quantity = 50) {
    const initial = await plan(`Increase the stock of SKU-STEP11 by ${quantity} units`)
    expect(initial.status).toBe(201)
    const prepared = await execute(initial.body.data.workflow.id)
    expect(prepared.body.data.workflow?.status, JSON.stringify(prepared.body.data.workflow?.error)).toBe('awaiting_confirmation')
    return prepared.body.data.workflow
  }

  it('returns one plan for simultaneous matching keys and protects ownership', async () => {
    const key = crypto.randomUUID()
    const results = await Promise.all([plan('Show pending orders', {}, 'manager', key), plan('Show pending orders', {}, 'manager', key)])
    expect(results.map((result) => result.status)).toEqual([201, 201])
    const id = results[0].body.data.workflow.id
    expect(results[1].body.data.workflow.id).toBe(id)
    expect((await plan('Show failed orders', {}, 'manager', key)).status).toBe(409)
    expect((await get(id, 'employee')).status).toBe(404)
    expect((await execute(id, 'admin')).status).toBe(404)
    expect((await get(id, 'admin')).status).toBe(200)
  })

  it('prepares exact stock confirmation, claims execution atomically and writes once', async () => {
    const before = await stock()
    const prepared = await prepareStock()
    expect(prepared.confirmation.preview[0].preview).toMatchObject({ currentStock: before.stock, proposedStock: before.stock + 50, recordVersion: before.__v, sku: 'SKU-STEP11' })
    expect((await execute(prepared.id)).body.code).toBe('WORKFLOW_CONFIRMATION_REQUIRED')
    expect((await stock()).stock).toBe(before.stock)
    const approvals = await Promise.all([confirm(prepared), confirm(prepared)])
    expect(approvals.map((response) => response.status).sort()).toEqual([200, 409])
    const results = await Promise.all([execute(prepared.id), execute(prepared.id)])
    expect(results.map((response) => response.status).sort()).toEqual([200, 409])
    const winner = results.find((response) => response.status === 200).body.data.workflow
    expect(winner).toMatchObject({ status: 'awaiting_client', completedSteps: 2, failedSteps: 0 })
    expect(await stock()).toMatchObject({ stock: before.stock + 50, __v: before.__v + 1 })
    const finished = await acknowledge(winner, observe('/inventory', { resourceId: String(fixtures.product._id), recordVersion: before.__v + 1, stock: before.stock + 50 }))
    expect(finished.body.data.workflow).toMatchObject({ status: 'completed', completedSteps: 3 })
    expect((await execute(prepared.id)).status).toBe(409)
    expect(await ActionLog.countDocuments({ workflowId: prepared.id, actionId: 'inventory.updateStock', eventType: 'state_verified' })).toBe(1)
  })

  it('rejects stale confirmation at approval and immediately before execution', async () => {
    const first = await prepareStock()
    const changed = await Product.findByIdAndUpdate(fixtures.product._id, { $inc: { stock: 1, __v: 1 } }, { new: true })
    expect((await confirm(first)).body.code).toBe('CONFIRMATION_STATE_CHANGED')
    expect((await stock()).stock).toBe(changed.stock)
    const second = await prepareStock()
    expect((await confirm(second)).status).toBe(200)
    const latest = await Product.findByIdAndUpdate(fixtures.product._id, { $inc: { stock: 1, __v: 1 } }, { new: true })
    expect((await execute(second.id)).body.data.workflow).toMatchObject({ status: 'partially_completed', error: { code: 'CONFIRMATION_STATE_CHANGED' } })
    expect((await stock()).stock).toBe(latest.stock)
  })

  it('fails safely when a write commits before its result becomes unavailable', async () => {
    const prepared = await prepareStock(7)
    expect((await confirm(prepared)).status).toBe(200)
    const before = await stock()
    const original = inventory.updateProductStock
    const spy = vi.spyOn(inventory, 'updateProductStock').mockImplementationOnce(async (...args) => {
      await original(...args)
      throw new Error('Induced post-write failure')
    })
    try {
      const response = await execute(prepared.id)
      const workflow = response.body.data.workflow
      expect(workflow).toMatchObject({ status: 'uncertain', completedSteps: 1, failedSteps: 1, error: { code: 'MUTATION_OUTCOME_UNCERTAIN' } })
      expect(workflow.plan[1].writeAttempt).toMatchObject({ productId: String(fixtures.product._id), quantity: 7 })
      expect(workflow.stepResults['step-1'].verification.verified).toBe(true)
      expect((await execute(prepared.id)).status).toBe(409)
      expect(await stock()).toMatchObject({ stock: before.stock + 7, __v: before.__v + 1 })
    } finally {
      spy.mockRestore()
    }
  })

  it('fences an expired write claim and reconciles it only once', async () => {
    const prepared = await prepareStock()
    const before = await stock()
    const staleWorker = await Workflow.findOneAndUpdate({ _id: prepared.id }, {
      $set: {
        status: 'running', leaseUntil: new Date(Date.now() - 1000), executionId: crypto.randomUUID(),
        'plan.1.status': 'running', 'plan.1.writeAttempt': { productId: String(fixtures.product._id), expectedVersion: before.__v, quantity: 50 },
      },
    }, { returnDocument: 'after' })
    const results = await Promise.all([get(prepared.id), get(prepared.id)])
    expect(results.map(({ body }) => body.data.workflow.status)).toEqual(['uncertain', 'uncertain'])
    expect(await ActionLog.countDocuments({ workflowId: prepared.id, errorCode: 'MUTATION_OUTCOME_UNCERTAIN' })).toBe(1)
    staleWorker.error = { code: 'STALE_WORKER' }
    await expect(staleWorker.save()).rejects.toMatchObject({ name: 'VersionError' })
    expect((await execute(prepared.id)).status).toBe(409)
    expect((await stock()).stock).toBe(before.stock)
  })

  it('rechecks role permissions between verified actions', async () => {
    const initial = await plan('Increase the stock of SKU-STEP11 by 50 units')
    const before = await stock()
    const original = inventory.getProductBySku
    const spy = vi.spyOn(inventory, 'getProductBySku').mockImplementationOnce(async (...args) => {
      const product = await original(...args)
      await User.updateOne({ email: 'manager@step11.example' }, { role: 'employee' })
      return product
    })
    try {
      const result = await execute(initial.body.data.workflow.id)
      expect(result.body.data.workflow).toMatchObject({ status: 'partially_completed', completedSteps: 1, error: { code: 'WORKFLOW_PERMISSION_DENIED' } })
      expect((await stock()).stock).toBe(before.stock)
    } finally {
      spy.mockRestore()
      await User.updateOne({ email: 'manager@step11.example' }, { role: 'manager' })
    }
  })

  it('denies unauthorized goals and rechecks role changes before execution', async () => {
    const employee = await plan('Increase the stock of SKU-STEP11 by 50 units', {}, 'employee')
    expect(employee.body.data.status).toBe('permission_denied')
    const manager = await plan('Cancel this order', { activeOrderId: String(fixtures.order._id) })
    expect(manager.body.data.permissionIssues).toEqual([{ goalType: 'orders.cancel', missingPermissions: ['orders:cancel'] }])
    const prepared = await prepareStock()
    const before = await stock()
    await User.updateOne({ email: 'manager@step11.example' }, { role: 'employee' })
    try {
      expect((await confirm(prepared)).status).toBe(403)
    } finally {
      await User.updateOne({ email: 'manager@step11.example' }, { role: 'manager' })
    }
    expect((await confirm(prepared)).status).toBe(200)
    await User.updateOne({ email: 'manager@step11.example' }, { role: 'employee' })
    try {
      expect((await execute(prepared.id)).body.data.workflow).toMatchObject({ status: 'partially_completed', error: { code: 'WORKFLOW_PERMISSION_DENIED' } })
      expect((await stock()).stock).toBe(before.stock)
    } finally {
      await User.updateOne({ email: 'manager@step11.example' }, { role: 'manager' })
    }
  })

  it('updates an eligible order and supports confirmed administrator cancellation', async () => {
    const change = await plan('Mark order ORD-STEP11-002 as confirmed')
    const pendingChange = (await execute(change.body.data.workflow.id)).body.data.workflow
    expect(pendingChange.confirmation.preview[0].preview).toMatchObject({ currentStatus: 'pending', proposedStatus: 'confirmed', paymentStatus: 'pending', recordVersion: 0 })
    expect((await confirm(pendingChange)).status).toBe(200)
    const updated = (await execute(pendingChange.id)).body.data.workflow
    expect(updated.status).toBe('awaiting_client')
    expect((await acknowledge(updated, observe('/orders', {
      resourceId: String(fixtures.statusOrder._id), recordVersion: 1, status: 'confirmed',
    }))).body.data.workflow.status).toBe('completed')
    expect(await Order.findById(fixtures.statusOrder._id).lean()).toMatchObject({ status: 'confirmed', __v: 1 })

    const cancellation = await plan('Cancel order ORD-STEP11-001 because the customer changed plans', {}, 'admin')
    const pendingCancel = (await execute(cancellation.body.data.workflow.id, 'admin')).body.data.workflow
    expect(pendingCancel.confirmation.preview[0].preview).toMatchObject({ currentStatus: 'pending', proposedStatus: 'cancelled', reason: 'the customer changed plans' })
    expect((await confirm(pendingCancel, 'admin')).status).toBe(200)
    const cancelled = (await execute(pendingCancel.id, 'admin')).body.data.workflow
    expect(cancelled.status).toBe('awaiting_client')
    expect((await acknowledge(cancelled, observe('/orders', {
      resourceId: String(fixtures.order._id), recordVersion: 1, status: 'cancelled',
    }), 'admin')).body.data.workflow.status).toBe('completed')
    expect(await Order.findById(fixtures.order._id).lean()).toMatchObject({ status: 'cancelled', __v: 1, cancelledAt: expect.any(Date) })
  })

  it('persists an earlier read, skips dependent work and supports explicit rejection and cancellation', async () => {
    const invalid = await plan('Show pending orders then increase the stock of SKU-MISSING by 1 unit')
    const result = await execute(invalid.body.data.workflow.id)
    const waiting = result.body.data.workflow
    expect(waiting.status).toBe('awaiting_client')
    const afterDisplay = await acknowledge(waiting, observe('/orders', { filters: waiting.pendingCommands[0].parameters.filters }))
    expect(afterDisplay.body.data.workflow).toMatchObject({ status: 'partially_completed', completedSteps: 2, failedSteps: 1 })
    expect(afterDisplay.body.data.workflow.plan.slice(0, 3).map((step) => step.status)).toEqual(['completed', 'completed', 'failed'])
    expect(afterDisplay.body.data.workflow.plan.slice(3).every((step) => step.status === 'skipped')).toBe(true)
    const prepared = await prepareStock()
    expect((await confirm(prepared, 'manager', 'reject')).body.data.workflow.status).toBe('cancelled')
    const another = await prepareStock()
    expect((await api('post', `/workflows/${another.id}/cancel`, 'manager', {})).body.data.workflow.status).toBe('cancelled')
    expect((await execute(another.id)).status).toBe(409)
  })

  it('checks acknowledgment identity and resumes a backend action behind an acknowledged browser step', async () => {
    const initial = await plan('Open dashboard then show pending orders')
    expect(initial.status).toBe(201)
    const { id } = initial.body.data.workflow
    const waiting = (await execute(id)).body.data.workflow
    expect(waiting.plan.map((step) => step.status)).toEqual(['awaiting_client', 'pending', 'pending'])
    const first = waiting.pendingCommands[0]
    const proof = observe('/dashboard')
    const endpoint = `/api/workflows/${id}/steps/${first.stepId}/acknowledge`
    expect((await request(app).post(endpoint).send({})).status).toBe(401)
    expect((await acknowledge(waiting, proof, 'admin')).status).toBe(404)
    expect((await acknowledge(waiting, proof, 'manager', { commandId: crypto.randomUUID() })).body.code).toBe('UI_COMMAND_INVALID')
    expect((await acknowledge(waiting, proof, 'manager', { planVersion: 2 })).body.code).toBe('PLAN_VERSION_CHANGED')
    expect((await acknowledge(waiting, observe('/orders'))).body.code).toBe('UI_STATE_MISMATCH')
    const backend = await api('post', `/workflows/${id}/steps/step-2/acknowledge`, 'manager', {
      commandId: first.commandId, planVersion: 1, status: 'completed', observedState: proof,
    })
    expect(backend.body.code).toBe('UI_COMMAND_INVALID')

    const replies = await Promise.all([acknowledge(waiting, proof), acknowledge(waiting, proof)])
    expect(replies.map((reply) => reply.status)).toEqual([200, 200])
    const resumed = (await get(id)).body.data.workflow
    expect(resumed).toMatchObject({ status: 'awaiting_client', completedSteps: 2 })
    expect(resumed.plan[0].resultSummary).toMatchObject({ browserVerified: true, verified: false })
    expect(resumed.stepResults['step-1']).toBeUndefined()
    expect(resumed.stepResults['step-2'].verification.verified).toBe(true)
    expect(await ActionLog.countDocuments({ workflowId: id, stepId: first.stepId, eventType: 'action_completed' })).toBe(1)
    const filters = resumed.pendingCommands[0].parameters.filters
    expect(filters).toMatchObject({ range: 'all_time', status: 'pending', asOf: expect.any(String) })
    expect((await acknowledge(resumed, observe('/orders', { filters }))).body.data.workflow.status).toBe('completed')
  })

  it('persists frontend failure and prevents duplicate PDF download claims', async () => {
    const initial = await plan('Analyze failed orders and generate a PDF report')
    expect(initial.status).toBe(201)
    const waiting = (await execute(initial.body.data.workflow.id)).body.data.workflow
    const { reportId } = waiting.pendingCommands[0].parameters
    const opened = (await acknowledge(waiting, observe('/reports', { resourceId: reportId }))).body.data.workflow
    const download = opened.pendingCommands[0]
    expect(download.actionId).toBe('ui.downloadReport')
    const path = `/workflows/${opened.id}/steps/${download.stepId}/claim`
    const claims = [crypto.randomUUID(), crypto.randomUUID()]
    const replies = await Promise.all(claims.map((claimId) => api('post', path, 'manager', {
      planVersion: 1, commandId: download.commandId, claimId,
    })))
    expect(replies.map((item) => item.status).sort()).toEqual([200, 409])
    const claimId = replies.find((item) => item.status === 200).body.data.claim.id
    const proof = observe('/reports', { resourceId: reportId, downloadInitiated: true })
    expect((await acknowledge(opened, proof)).body.code).toBe('UI_EXPORT_CLAIM_REQUIRED')
    const failed = await api('post', `/workflows/${opened.id}/steps/${download.stepId}/acknowledge`, 'manager', {
      commandId: download.commandId, planVersion: 1, claimId, status: 'failed', errorCode: 'UI_EXPORT_FAILED',
    })
    expect(failed.body.data.workflow).toMatchObject({ status: 'partially_completed', completedSteps: 3, failedSteps: 1, error: { code: 'UI_EXPORT_FAILED' } })
    expect((await api('post', path, 'manager', { planVersion: 1, commandId: download.commandId, claimId })).status).toBe(409)
  })
})
