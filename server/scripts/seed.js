import bcrypt from 'bcryptjs'
import { pathToFileURL } from 'node:url'
import mongoose from 'mongoose'
import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'
import Product from '../src/models/Product.js'
import Customer from '../src/models/Customer.js'
import Order from '../src/models/Order.js'
import Workflow from '../src/models/Workflow.js'
import ActionLog from '../src/models/ActionLog.js'
import Report from '../src/models/Report.js'
import { generateSeedData, SEED_NAME } from './seedData.js'

const models = [User, Product, Customer, Order, Workflow, ActionLog, Report]

async function initializeIndexes() {
  await Promise.all(models.map((model) => model.init()))
}

async function seedDemoUsers(config) {
  if (!config.seedDemoUsers) return { createdOrVerified: 0, enabled: false }

  const passwords = [
    ['admin', config.seedAdminPassword],
    ['manager', config.seedManagerPassword],
    ['employee', config.seedEmployeePassword],
  ]

  if (passwords.some(([, password]) => !password || password.length < 12)) {
    throw new Error('Demo users require explicitly configured passwords of at least 12 characters')
  }

  let count = 0
  for (const [role, password] of passwords) {
    const seedKey = `${SEED_NAME}-user-${role}`
    const email = `${role}@example.com`
    const passwordHash = await bcrypt.hash(password, 12)
    const result = await User.updateOne(
      { seedKey },
      { $setOnInsert: { name: `Synthetic ${role[0].toUpperCase()}${role.slice(1)}`, email, passwordHash, role, isActive: true, seedKey } },
      { upsert: true, runValidators: true },
    )
    if (result.upsertedCount > 0) count += 1
  }

  return { createdOrVerified: passwords.length, enabled: true, newlyCreated: count }
}

async function seedCollection(model, records) {
  if (records.length === 0) return 0
  const operations = records.map((record) => ({
    updateOne: {
      filter: { seedKey: record.seedKey },
      update: { $setOnInsert: record },
      upsert: true,
    },
  }))
  const result = await model.bulkWrite(operations, { ordered: false })
  return result.upsertedCount
}

async function main() {
  try {
    const config = loadConfig({ requireMongoUri: true })

    if (config.mongodbDbName !== 'intentflow_os') {
      throw new Error('Seed refused: database name must be intentflow_os')
    }
    if (config.nodeEnv === 'production' && !config.allowProductionSeed) {
      throw new Error('Seed refused: production seeding requires explicit opt-in')
    }

    await connectDatabase({ config })
    await initializeIndexes()

    const { products, customers, orders } = generateSeedData()
    const productUpserts = await seedCollection(Product, products)
    const customerUpserts = await seedCollection(Customer, customers)

    const productCount = await Product.countDocuments({ seedKey: { $regex: `^${SEED_NAME}` } })
    const customerCount = await Customer.countDocuments({ seedKey: { $regex: `^${SEED_NAME}` } })
    if (productCount !== products.length || customerCount !== customers.length) {
      throw new Error('Seed reference verification failed')
    }

    const orderUpserts = await seedCollection(Order, orders)
    const demo = await seedDemoUsers(config)

    const counts = {
      users: await User.countDocuments(),
      products: await Product.countDocuments(),
      customers: await Customer.countDocuments(),
      orders: await Order.countDocuments(),
      workflows: await Workflow.countDocuments(),
      actionLogs: await ActionLog.countDocuments(),
      reports: await Report.countDocuments(),
    }

    console.log('Synthetic seed completed')
    console.log(JSON.stringify({
      namespace: SEED_NAME,
      newlyCreated: {
        products: productUpserts,
        customers: customerUpserts,
        orders: orderUpserts,
        users: demo.newlyCreated || 0,
      },
      demoUsersEnabled: demo.enabled,
      counts,
    }))
  } catch (error) {
    console.error(`Seed failed: ${error?.message || 'unknown seed error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

export { main }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
