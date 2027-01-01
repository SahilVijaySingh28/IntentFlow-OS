import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import app from '../app.js'
import { config } from '../config/env.js'
import { createSession } from '../services/session.service.js'
import User from '../models/User.js'
import ActionLog from '../models/ActionLog.js'
import { activateInvitation } from '../services/user.service.js'

const uri = process.env.USER_TEST_MONGODB_URI
const dbName = 'team_' + randomUUID()
const token = async (user) => 'Bearer ' + (await createSession(user, config)).accessToken
const team = '/api/users'
const password = 'Member-' + randomUUID()
const tokens = {}
let adminId

function create(body, auth = tokens.admin) {
  return request(app).post(team).set('Authorization', auth).send(body)
}
function update(id, body, auth = tokens.admin) {
  return request(app)
    .patch(team + '/' + id)
    .set('Authorization', auth)
    .send(body)
}
const login = (email) => request(app).post('/api/auth/login').send({ email, password })
const me = (auth) => request(app).get('/api/auth/me').set('Authorization', auth)
const accept = (email, token) => request(app).post('/api/auth/accept-invite').send({ email, password, token })
const details = { name: 'New Member', role: 'manager', email: 'new@example.org', method: 'invite' }
const disable = { operation: 'update', expectedVersion: 0, role: 'employee', isActive: false }

describe.skipIf(!uri)('Team access with transactional audit', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri))
      throw new Error('Use an isolated local MongoDB replica set')
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 })
    await Promise.all([User.init(), ActionLog.init()])
    for (const role of ['admin', 'manager', 'employee']) {
      const user = await User.create({ name: role, email: role + '@example.org', role, passwordHash: 'fixture' })
      tokens[role] = await token(user)
      if (role === 'admin') adminId = user.id
    }
  }, 15000)
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('requires admin access, denies self-edits and rejects unexpected fields', async () => {
    await request(app).get(team).expect(401)
    for (const auth of [tokens.employee, tokens.manager]) {
      await request(app).get(team).set('Authorization', auth).expect(403)
      await create(details, auth).expect(403)
      await update(adminId, disable, auth).expect(403)
    }
    await update(adminId.toUpperCase(), disable).expect(403)
    await create({ ...details, isActive: true }).expect(400)
    await create({ ...details, method: 'password', password: 'short' }).expect(400)
    await create({ ...details, method: 'password', password: 'ह'.repeat(26) }).expect(400)
    await create({ ...details, role: 'owner' }).expect(400)
  })

  it('creates, filters and manages a member, invalidates tokens and audits only access data', async () => {
    const email = 'case@example.org'
    const input = { ...details, email: ' CASE@example.org ', method: 'password', password }
    const created = await create(input).expect(201)
    const { user } = created.body.data
    expect(user).toMatchObject({ email, isActive: true, version: 0, role: 'manager' })
    expect(created.text).not.toContain('password')
    await create(input).expect(409)
    const auth = 'Bearer ' + (await login(email).expect(200)).body.data.accessToken
    const query = { search: 'CASE@', role: 'manager', status: 'active', limit: 1 }
    const result = await request(app).get(team).set('Authorization', tokens.admin).query(query).expect(200)
    expect(result.body.data.pagination.totalRecords).toBe(1)
    expect(result.body.data.users[0].id).toBe(user.id)
    expect(result.text).not.toMatch(/password|inviteHash|savedRequests|authVersion/)
    await update(user.id, { ...disable, isActive: true }).expect(200)
    await me(auth).expect(401)
    await update(user.id, disable).expect(409)
    const fresh = await login(email).expect(200)
    expect(fresh.body.data.user.role).toBe('employee')
    const session = 'Bearer ' + fresh.body.data.accessToken
    await update(user.id, { ...disable, expectedVersion: 1 }).expect(200)
    await login(email).expect(401)
    await me(session).expect(401)
    await update(user.id, { ...disable, expectedVersion: 2, isActive: true }).expect(200)
    await me(session).expect(401)
    await login(email).expect(200)
    const history = await request(app)
      .get('/api/audit')
      .query({ actionId: 'user.access.update' })
      .set('Authorization', tokens.admin)
      .expect(200)
    expect(history.body.data.events[0].output).toEqual({
      targetUserId: user.id,
      role: 'employee',
      accountStatus: 'active',
    })
    expect(history.text).not.toContain(email)
    expect(history.text).not.toContain(password)
  }, 20000)

  it('binds a single-use link to the invited email and invalidates replaced links', async () => {
    const { user, inviteToken } = (await create(details).expect(201)).body.data
    expect(user.status).toBe('invited')
    expect((await User.findById(user.id).select('+inviteHash')).inviteHash).not.toBe(inviteToken)
    await update(user.id, { ...disable, isActive: true }).expect(409)
    await login(details.email).expect(401)
    const next = await update(user.id, { operation: 'reissue', expectedVersion: 0, role: 'employee' }).expect(200)
    const replacement = next.body.data.inviteToken
    await accept(details.email, inviteToken).expect(400)
    await accept('different@example.org', replacement).expect(400)
    const attempts = await Promise.all([accept(details.email, replacement), accept(details.email, replacement)])
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 400])
    const signedIn = await login(details.email).expect(200)
    expect(signedIn.body.data.user.role).toBe('employee')
    const logs = JSON.stringify(await ActionLog.find({ actionId: /^user\.invite/ }).lean())
    for (const secret of [inviteToken, replacement, password, details.email]) expect(logs).not.toContain(secret)
    await update(user.id, { operation: 'revoke', expectedVersion: 1 }).expect(409)
  }, 15000)

  it('rejects expired and revoked links and keeps pending accounts disabled', async () => {
    const email = 'expire@example.org'
    const { user, inviteToken } = (await create({ ...details, email }).expect(201)).body.data
    await User.updateOne({ _id: user.id }, { $set: { inviteExpiresAt: new Date(0) } })
    await expect(activateInvitation({ email, token: inviteToken, password })).rejects.toMatchObject({
      code: 'INVALID_INVITATION',
    })
    const next = await update(user.id, { operation: 'reissue', expectedVersion: 0, role: 'employee' }).expect(200)
    await update(user.id, { operation: 'revoke', expectedVersion: 1 }).expect(200)
    await expect(activateInvitation({ email, token: next.body.data.inviteToken, password })).rejects.toMatchObject(
      { code: 'INVALID_INVITATION' },
    )
    const found = await request(app)
      .get(team)
      .set('Authorization', tokens.admin)
      .query({ status: 'pending' })
      .expect(200)
    expect(found.body.data.users[0]).toMatchObject({ status: 'revoked', isActive: false })
  })

  it('rolls back access changes if the audit cannot be persisted', async () => {
    const member = await User.findOne({ role: 'manager' })
    const write = vi.spyOn(ActionLog, 'create').mockRejectedValueOnce(new Error('write failed'))
    try {
      await update(member.id, disable).expect(500)
      expect((await User.findById(member.id)).isActive).toBe(true)
    } finally {
      write.mockRestore()
    }
  })

  it('preserves an active admin when two admins remove one another concurrently', async () => {
    const peer = await User.create({
      name: 'Peer',
      email: 'peer@example.org',
      role: 'admin',
      passwordHash: 'fixture',
    })
    const results = await Promise.all([update(adminId, disable, await token(peer)), update(peer.id, disable)])
    expect(results.filter((result) => result.status === 200)).toHaveLength(1)
    expect(await User.countDocuments({ role: 'admin', isActive: true })).toBe(1)
  })
})
