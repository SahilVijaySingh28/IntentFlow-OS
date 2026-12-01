import bcrypt from 'bcryptjs'
import { pathToFileURL } from 'node:url'
import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import User from '../src/models/User.js'

async function main() {
  try {
    const config = loadConfig({ requireMongoUri: true, requireAuthSecret: false })
    if (config.nodeEnv === 'production' && !config.allowProductionSeed) {
      throw new Error('Demo account provisioning refused in production')
    }
    if (!config.seedDemoUsers) throw new Error('Demo account provisioning is disabled')

    const accounts = [
      ['admin', 'admin@intentflow.example', config.seedAdminPassword],
      ['manager', 'manager@intentflow.example', config.seedManagerPassword],
      ['employee', 'employee@intentflow.example', config.seedEmployeePassword],
    ]
    if (accounts.some(([, , password]) => typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72)) {
      throw new Error('Three strong demo passwords must be configured')
    }

    await connectDatabase({ config })
    await User.init()

    let created = 0
    for (const [role, email, password] of accounts) {
      const existing = await User.findOne({ email })
      if (existing) {
        if (existing.role !== role) {
          throw new Error(`Demo account role conflict detected for ${role}`)
        }
        continue
      }

      const passwordHash = await bcrypt.hash(password, config.bcryptRounds)
      await User.create({ name: `Synthetic ${role[0].toUpperCase()}${role.slice(1)}`, email, passwordHash, role, isActive: true, seedKey: `intentflow-demo-${role}` })
      created += 1
    }

    console.log(JSON.stringify({ success: true, provisionedRoles: ['admin', 'manager', 'employee'], newlyCreated: created }))
  } catch (error) {
    console.error(`Demo account provisioning failed: ${error?.message || 'unknown error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

export { main }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
