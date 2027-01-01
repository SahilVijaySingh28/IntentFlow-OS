import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import app from '../app.js'
import { config } from '../config/env.js'
import { hashPassword } from '../utils/password.js'
import { generateAccessToken } from '../utils/jwt.js'
import { createSession } from '../services/session.service.js'
import User from '../models/User.js'
import ActionLog from '../models/ActionLog.js'

const uri = process.env.USER_TEST_MONGODB_URI
const dbName = 'sessions_' + randomUUID()
const password = randomUUID()
const auth = '/api/auth'
const login = (user, value = password) =>
  request(app)
    .post(auth + '/login')
    .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/122.0 Private-marker')
    .send({ email: user.email, password: value })
const get = (path, token) =>
  request(app)
    .get(auth + path)
    .set('Authorization', token)
const revoke = (token, id) =>
  request(app)
    .delete(auth + '/sessions/' + id)
    .set('Authorization', token)
const change = (token, currentPassword, newPassword) =>
  request(app)
    .post(auth + '/change-password')
    .set('Authorization', token)
    .send({ currentPassword, newPassword })
const start = async (user) => 'Bearer ' + (await createSession(user, config)).accessToken
const makeUser = async () =>
  User.create({
    name: 'Test employee',
    email: randomUUID() + '@example.org',
    passwordHash: await hashPassword(password, 4),
  })

describe.skipIf(!uri)('Personal profile and server-backed sessions', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri))
      throw new Error('Use an isolated local MongoDB replica set')
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 })
    await Promise.all([User.init(), ActionLog.init()])
  })
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('only edits the authenticated display name and rejects privilege fields', async () => {
    await request(app)
      .get(auth + '/sessions')
      .expect(401)
    const user = await makeUser()
    const bearer = await start(user)
    const edit = (body) =>
      request(app)
        .patch(auth + '/me')
        .set('Authorization', bearer)
        .send(body)
    await edit({ name: 'A' }).expect(400)
    await edit({ name: 'Other', role: 'admin' }).expect(400)
    await edit({ name: 'Other', email: 'test@example.org' }).expect(400)
    const result = await edit({ name: '  Sample Name  ' }).expect(200)
    expect(result.body.data.user).toMatchObject({ name: 'Sample Name', role: 'employee', email: user.email })
    expect(result.text).not.toMatch(/sessions|passwordHash|sessionId/)
    await get('/me', bearer).expect(200)
  })

  it('registers concurrent sessions, excludes old tokens and limits revocation to the owner', async () => {
    const user = await makeUser()
    await User.collection.updateOne({ _id: user._id }, { $unset: { authVersion: 1 } })
    await get('/me', 'Bearer ' + generateAccessToken(user, config)).expect(401)
    const [one, two] = await Promise.all([login(user).expect(200), login(user).expect(200)])
    const first = 'Bearer ' + one.body.data.accessToken
    const second = 'Bearer ' + two.body.data.accessToken
    const other = await start(await makeUser())
    const list = await get('/sessions', first).expect(200)
    const entries = list.body.data.sessions
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ current: true, device: 'Chrome on Windows' })
    expect(entries[1].current).toBe(false)
    expect(list.text).not.toMatch(/password|accessToken|Private-marker|email/)
    await revoke(other, entries[1].id).expect(404)
    await get('/me', second).expect(200)
    await revoke(first, entries[1].id).expect(200)
    await get('/me', second).expect(401)
    await get('/me', first).expect(200)
    await get('/me', other).expect(200)
    await request(app)
      .post(auth + '/logout')
      .set('Authorization', first)
      .expect(200)
    await get('/me', first).expect(401)
  })

  it('expires stored sessions, bounds the list and signs out every other session', async () => {
    const user = await makeUser()
    const tokens = []
    for (let i = 0; i < 21; i++) tokens.push(await start(user))
    const active = tokens.at(-1)
    await get('/me', tokens[0]).expect(401)
    const sessions = (await get('/sessions', active).expect(200)).body.data.sessions
    expect(sessions).toHaveLength(20)
    await User.updateOne({ _id: user._id }, { $set: { 'sessions.0.expiresAt': new Date(0) } })
    await get('/me', tokens[1]).expect(401)
    expect((await get('/sessions', active)).body.data.sessions).toHaveLength(19)
    await revoke(active, 'others').expect(200)
    await get('/me', tokens[2]).expect(401)
    expect((await get('/sessions', active)).body.data.sessions).toEqual([sessions[0]])
  })

  it('checks the current password and atomically replaces it and revokes every session', async () => {
    const user = await makeUser()
    const [first, second] = await Promise.all([start(user), start(user)])
    const replacement = randomUUID()
    await change(first, 'incorrect', replacement).expect(400)
    await change(first, password, 'short').expect(400)
    await change(first, password, 'ह'.repeat(25)).expect(400)
    await change(first, password, password).expect(400)
    await get('/me', second).expect(200)
    await change(first, password, replacement).expect(200)
    await get('/me', first).expect(401)
    await get('/me', second).expect(401)
    await expect(createSession(user, config)).rejects.toMatchObject({ statusCode: 401 })
    await login(user).expect(401)
    const signedIn = await login(user, replacement).expect(200)
    expect(signedIn.body.data.user.passwordChangedAt).toBeTruthy()
    const logs = await ActionLog.find({ userId: user._id }).lean()
    expect(logs.some((entry) => entry.actionId === 'account.password.change')).toBe(true)
    for (const sensitive of [password, replacement, user.email, user.passwordHash, first.slice(7)]) {
      expect(JSON.stringify(logs)).not.toContain(sensitive)
    }
  }, 15000)

  it('limits incorrect password attempts per account without signing the user out', async () => {
    const bearer = await start(await makeUser())
    for (let n = 0; n < 5; n++) await change(bearer, 'wrong', password).expect(400)
    await change(bearer, 'wrong', password).expect(429)
    await get('/sessions', bearer).expect(200)
    await change(await start(await makeUser()), 'wrong', password).expect(400)
  })
})
