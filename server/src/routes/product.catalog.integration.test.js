import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import app from '../app.js'
import { config } from '../config/env.js'
import { createSession } from '../services/session.service.js'
import Product from '../models/Product.js'
import User from '../models/User.js'
import ActionLog from '../models/ActionLog.js'

const uri = process.env.STEP11_TEST_MONGODB_URI
const dbName = 'catalog_' + randomUUID()
const tokens = {}
const item = {
  name: 'Cable',
  sku: ' usb-c-001 ',
  category: 'Accessories',
  description: 'USB-C cable',
  pricePaise: 1005,
  costPricePaise: 701,
  stock: 6,
  reorderLevel: 4,
}
const post = (role, body) => request(app).post('/api/products').set('Authorization', tokens[role]).send(body)
const edit = (role, id, body) =>
  request(app)
    .patch('/api/products/' + id)
    .set('Authorization', tokens[role])
    .send(body)

describe.skipIf(!uri)('Product catalog', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri)) throw new Error('Use isolated loopback MongoDB')
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 4000 })
    await Product.init()
    for (const role of ['admin', 'manager', 'employee']) {
      const user = await User.create({ name: role, email: role + '@example.org', role, passwordHash: 'fixture' })
      tokens[role] = 'Bearer ' + (await createSession(user, config)).accessToken
    }
  })

  afterAll(async () => {
    if (mongoose.connection.name === dbName) {
      await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    }
  })

  it('enforces roles, strict fields, valid prices and quantities', async () => {
    await request(app).post('/api/products').send(item).expect(401)
    await post('employee', item).expect(403)
    await edit('employee', '1'.repeat(24), { expectedVersion: 0, name: 'Other' }).expect(403)
    for (const invalid of [
      { sku: 'a b' },
      { pricePaise: 1.5 },
      { costPricePaise: -1 },
      { reorderLevel: -1 },
      { stock: 1000001 },
      { stock: 2.5 },
      { seedKey: 'invalid' },
      { status: 'discontinued' },
    ]) {
      await post('manager', { ...item, ...invalid }).expect(400)
    }
    await edit('admin', '1'.repeat(24), { expectedVersion: 0, name: 'Missing' }).expect(404)
    expect(await Product.countDocuments()).toBe(0)
  })

  it('keeps SKUs unique and costs private, audits changes and prevents stale edits', async () => {
    const created = await post('manager', item).expect(201)
    const product = created.body.data.product
    expect(product).toMatchObject({ sku: 'USB-C-001', stockClassification: 'healthy', expectedVersion: 0 })
    expect(product).not.toHaveProperty('costPricePaise')
    const duplicate = await post('admin', { ...item, sku: 'USB-C-001' }).expect(409)
    expect(duplicate.body.code).toBe('SKU_ALREADY_EXISTS')
    for (const invalid of [{ stock: 0 }, { sku: 'ALT' }, { status: 'inactive' }, {}, { __v: 0 }]) {
      await edit('manager', product.id, { expectedVersion: 0, ...invalid }).expect(400)
    }
    const updated = await edit('admin', product.id, {
      pricePaise: 1475,
      reorderLevel: 6,
      expectedVersion: 0,
    }).expect(200)
    expect(updated.body.data.product).toMatchObject({
      stock: 6,
      pricePaise: 1475,
      stockClassification: 'low_stock',
      expectedVersion: 1,
    })
    await edit('manager', product.id, { pricePaise: 0, expectedVersion: 0 }).expect(409)
    expect(await Product.findById(product.id).lean()).toMatchObject({ pricePaise: 1475, costPricePaise: 701 })
    const logs = await ActionLog.find({ 'inputSummary.productId': product.id }).sort({ createdAt: 1 }).lean()
    expect(logs.map((log) => log.actionId)).toEqual(['product.create', 'product.update'])
    expect(logs[1].inputSummary.changedFields).toEqual(expect.arrayContaining(['pricePaise', 'reorderLevel']))
    expect(logs[0].outputSummary).not.toHaveProperty('costPricePaise')
  })
})
