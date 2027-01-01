import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import app from '../app.js'
import { config } from '../config/env.js'
import { createSession } from '../services/session.service.js'
import Product from '../models/Product.js'
import Customer from '../models/Customer.js'
import User from '../models/User.js'
import Order from '../models/Order.js'
import ActionLog from '../models/ActionLog.js'

const uri = process.env.ORDER_TEST_MONGODB_URI
const dbName = 'orders_' + randomUUID()
const tokens = {}
let customerId

function product(stock = 5, pricePaise = 1234) {
  return Product.create({
    name: 'Cable',
    sku: randomUUID(),
    category: 'Accessories',
    description: 'USB cable',
    pricePaise,
    costPricePaise: 500,
    stock,
    reorderLevel: 3,
  })
}
function draft(...products) {
  return {
    idempotencyKey: randomUUID(),
    customerId,
    paymentMethod: 'card',
    items: products.map((row) => ({ productId: row.id, quantity: 2, expectedVersion: row.__v })),
  }
}
const create = (body, role = 'manager') =>
  request(app).post('/api/orders').set('Authorization', tokens[role]).send(body)
const cancel = (id) =>
  request(app)
    .post('/api/orders/' + id + '/cancel')
    .set('Authorization', tokens.admin)
    .send({ reason: 'Test cancellation', expectedVersion: 0 })

describe.skipIf(!uri)('Manual orders with transactional stock', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri))
      throw new Error('Use an isolated local MongoDB replica set')
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 })
    await Promise.all([Order.init(), Customer.init(), Product.init(), ActionLog.init()])
    for (const role of ['admin', 'manager', 'employee']) {
      const user = await User.create({ name: role, email: role + '@example.org', role, passwordHash: 'fixture' })
      tokens[role] = 'Bearer ' + (await createSession(user, config)).accessToken
    }
    const customer = await Customer.create({
      name: 'Test Customer',
      customerCode: 'IFC-0001',
      email: 'test@example.com',
      city: 'Delhi',
      state: 'Delhi',
      customerSince: new Date(),
    })
    customerId = customer.id
  }, 15000)
  afterAll(async () => {
    if (mongoose.connection.name === dbName) {
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    }
  })

  it('denies employees, forged amounts, invalid quantities and duplicate lines', async () => {
    const item = await product()
    const order = draft(item)
    await request(app).post('/api/orders').send(order).expect(401)
    await create(order, 'employee').expect(403)
    const [line] = order.items
    for (const change of [
      { totalAmountPaise: 1 },
      { paymentStatus: 'paid' },
      { items: [] },
      { items: [{ ...line, unitPricePaise: 1 }] },
      { items: [{ ...line, quantity: 0 }] },
      { items: [{ ...line, quantity: 1.2 }] },
      { items: [line, { ...line, productId: line.productId.toUpperCase() }] },
      { discountPaise: 9999 },
      { taxPaise: -1 },
      { shippingPaise: 0.5 },
    ])
      await create({ ...order, ...change }).expect(400)
    expect((await Product.findById(item.id)).stock).toBe(5)
  })

  it('rejects invalid customers, inactive or stale products, insufficient stock, and unsafe totals', async () => {
    const first = await product()
    const second = await product(1)
    const order = draft(first, second)
    expect((await create(order).expect(409)).body.code).toBe('INSUFFICIENT_STOCK')
    await Product.updateOne({ _id: second.id }, { $set: { status: 'inactive' } })
    expect((await create(order).expect(409)).body.code).toBe('PRODUCT_UNAVAILABLE')
    await Product.updateOne({ _id: first.id }, { $inc: { __v: 1, pricePaise: 100 } })
    expect((await create(draft(first)).expect(409)).body.code).toBe('PRODUCT_STATE_CONFLICT')
    await Customer.updateOne({ _id: customerId }, { status: 'inactive' })
    expect((await create(order).expect(409)).body.code).toBe('CUSTOMER_UNAVAILABLE')
    await Customer.updateOne({ _id: customerId }, { status: 'active' })
    await create(draft(await product(5, Number.MAX_SAFE_INTEGER))).expect(400)
    expect((await Product.findById(first.id)).stock).toBe(5)
    expect(await Order.exists({ 'items.productId': first.id })).toBeNull()
  })

  it('prices from the catalog, preserves snapshots, and commits once for concurrent retries', async () => {
    const first = await product()
    const second = await product(6, 305)
    const input = { ...draft(first, second), discountPaise: 100, shippingPaise: 205, taxPaise: 46 }
    const responses = await Promise.all([create(input), create(input)])
    expect(responses.map((r) => r.status).sort()).toEqual([200, 201])
    const { order } = responses[0].body.data
    expect(responses[1].body.data.order.id).toBe(order.id)
    expect(order).toMatchObject({
      status: 'pending',
      paymentStatus: 'pending',
      stockDeducted: true,
      subtotalPaise: 3078,
      totalAmountPaise: 3229,
      customer: { id: customerId },
    })
    expect(order.items[0]).not.toHaveProperty('unitCostPaise')
    expect((await Product.findById(first.id)).stock).toBe(3)
    expect((await Product.findById(second.id)).stock).toBe(4)
    await Product.updateOne({ _id: first.id }, { $set: { pricePaise: 20, name: 'New name' } })
    const stored = await Order.findById(order.id)
    expect(stored.items[0]).toMatchObject({
      productName: 'Cable',
      quantity: 2,
      unitPricePaise: 1234,
      unitCostPaise: 500,
    })
    await create({ ...input, shippingPaise: 0 }).expect(409)
    expect(await ActionLog.countDocuments({ actionId: 'order.create', 'outputSummary.orderId': order.id })).toBe(1)
    await cancel(order.id).expect(200)
    await cancel(order.id).expect(409)
    await create(input).expect(200)
    expect((await Product.findById(first.id)).stock).toBe(5)
    expect((await Product.findById(second.id)).stock).toBe(6)
  })

  it('prevents overselling and rolls back cancellation when a stock return fails', async () => {
    const first = await product(2)
    const second = await product(2)
    const responses = await Promise.all([create(draft(first, second), 'admin'), create(draft(first, second))])
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409])
    const id = responses.find((r) => r.status === 201).body.data.order.id
    await Product.updateOne({ _id: second.id }, { $set: { stock: 1000000 } })
    await cancel(id).expect(409)
    expect((await Order.findById(id)).status).toBe('pending')
    expect((await Product.findById(first.id)).stock).toBe(0)
  })

  it('keeps payment pending through shipping and blocks unpaid delivery', async () => {
    const productRow = await product()
    const input = { ...draft(productRow), paymentMethod: 'cash_on_delivery' }
    const { body } = await create(input).expect(201)
    const id = body.data.order.id
    const transition = (status, expectedVersion) =>
      request(app)
        .patch('/api/orders/' + id + '/status')
        .set('Authorization', tokens.manager)
        .send({ status, expectedVersion })
    await transition('confirmed', 0).expect(200)
    await transition('processing', 1).expect(200)
    const shipped = await transition('shipped', 2).expect(200)
    expect(shipped.body.data.order.availableTransitions).not.toContain('delivered')
    expect(shipped.body.data.order.paymentStatus).toBe('pending')
    await transition('delivered', 3).expect(400)
    await expect((await Order.findById(id)).validate()).resolves.toBeUndefined()
    expect((await Product.findById(productRow.id)).stock).toBe(3)
  })
})
