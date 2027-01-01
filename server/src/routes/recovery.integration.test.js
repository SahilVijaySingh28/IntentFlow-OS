import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import app from '../app.js'
import { config } from '../config/env.js'
import { hashPassword } from '../utils/password.js'
import { createSession } from '../services/session.service.js'
import { createAccountMailer } from '../services/accountMail.service.js'
import { sendRecovery } from '../services/recovery.service.js'
import User from '../models/User.js'
import ActionLog from '../models/ActionLog.js'

const uri = process.env.USER_TEST_MONGODB_URI
const dbName = 'recovery_' + randomUUID()
const original = app.locals.accountMailer
const transport = vi.fn(async () => ({ data: { id: randomUUID() } }))
const settings = {
  gmailSender: 'test@example.org',
  gmailClientId: 'test-id',
  gmailClientSecret: 'test-secret',
  gmailRefreshToken: 'test-refresh',
  clientUrl: 'https://app.example.org',
}
const mailer = createAccountMailer(settings, { setCredentials: vi.fn(), request: transport })
const password = randomUUID()
const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email })
const reset = (token, newPassword) => request(app).post('/api/auth/reset-password').send({ token, newPassword })
const session = async (user) => 'Bearer ' + (await createSession(user, config)).accessToken
const makeUser = async (extra = {}) =>
  User.create({
    name: 'Demo user',
    email: randomUUID() + '@example.org',
    passwordHash: await hashPassword(password, 4),
    ...extra,
  })
const messages = () =>
  transport.mock.calls.map(([options]) => {
    expect(options.url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send')
    const [headers, body] = Buffer.from(options.data.raw, 'base64url').toString().split('\r\n\r\n')
    expect(headers).toContain('From: IntentFlow OS <test@example.org>')
    const to = headers.match(/^To: (.+)$/m)[1]
    const subject = headers.match(/^Subject: (.+)$/m)[1]
    return { to: [to], subject, text: Buffer.from(body, 'base64').toString('utf8') }
  })
const tokenFor = (email) =>
  messages()
    .filter((m) => m.to[0] === email)
    .at(-1)
    ?.text.match(/reset-password#([a-f0-9]{64})/)?.[1]

describe.skipIf(!uri)('Recovery and emailed invitations', () => {
  beforeAll(async () => {
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri))
      throw new Error('Use an isolated local MongoDB replica set')
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 })
    await Promise.all([User.init(), ActionLog.init()])
    app.locals.accountMailer = mailer
  })
  afterAll(async () => {
    app.locals.accountMailer = original
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('uses a generic response, sends only to active users and consumes a reset exactly once', async () => {
    const user = await makeUser()
    const inactive = await makeUser({ isActive: false })
    const pending = await makeUser({ isActive: false, pendingInvite: true })
    const oldSession = await session(user)
    const unknown = await forgot('missing@example.org').expect(202)
    for (const email of [inactive.email, pending.email, user.email.toUpperCase(), user.email]) {
      const response = await forgot(email).expect(202)
      expect(response.body).toEqual(unknown.body)
    }
    await vi.waitFor(() => expect(tokenFor(user.email)).toBeTruthy())
    const token = tokenFor(user.email)
    expect(messages()).toHaveLength(1)
    expect(messages()[0].text).toContain(settings.clientUrl + '/reset-password#' + token)
    const record = await User.findById(user.id).select('+resetHash +resetExpiresAt')
    expect(record.resetHash).not.toBe(token)
    expect(record.resetExpiresAt.getTime()).toBeGreaterThan(Date.now() + 19 * 60000)
    expect(JSON.stringify(record)).not.toContain(record.resetHash)
    await reset(token, password).expect(400)
    await reset(token, 'short').expect(400)
    const replacement = randomUUID()
    const results = await Promise.all([reset(token, replacement), reset(token, replacement)])
    expect(results.map((r) => r.status).sort()).toEqual([200, 400])
    await request(app).get('/api/auth/me').set('Authorization', oldSession).expect(401)
    await request(app).post('/api/auth/login').send({ email: user.email, password }).expect(401)
    await request(app).post('/api/auth/login').send({ email: user.email, password: replacement }).expect(200)
    const logs = await ActionLog.find({ userId: user.id }).lean()
    expect(logs.some((entry) => entry.actionId === 'account.password.reset')).toBe(true)
    expect(messages().at(-1).subject).toMatch(/was reset/)
    for (const secret of [token, record.resetHash, user.email, password, replacement])
      expect(JSON.stringify(logs)).not.toContain(secret)
    await forgot(user.email).expect(429)
  }, 15000)

  it('rejects expired, superseded and cancelled links', async () => {
    const user = await makeUser()
    await sendRecovery(user.email, mailer)
    const first = tokenFor(user.email)
    await User.updateOne({ _id: user.id }, { $set: { resetRequestedAt: new Date(0) } })
    await sendRecovery(user.email, mailer)
    const latest = tokenFor(user.email)
    expect(latest).not.toBe(first)
    await reset(first, randomUUID()).expect(400)
    await User.updateOne({ _id: user.id }, { $set: { resetExpiresAt: new Date(0) } })
    await reset(latest, randomUUID()).expect(400)
    await User.updateOne({ _id: user.id }, { $set: { resetRequestedAt: new Date(0) } })
    await sendRecovery(user.email, mailer)
    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', await session(user))
      .send({ currentPassword: password, newPassword: randomUUID() })
      .expect(200)
    await reset(tokenFor(user.email), randomUUID()).expect(400)
  })

  it('removes failed reset links and does not expose provider error contents', async () => {
    const user = await makeUser()
    transport.mockRejectedValueOnce(new Error('private api failure'))
    await expect(sendRecovery(user.email, mailer)).rejects.toMatchObject({ code: 'EMAIL_FAILED' })
    expect((await User.findById(user.id).select('+resetHash')).resetHash).toBeUndefined()
    expect(createAccountMailer({}).enabled).toBe(false)
  })

  it('restricts email delivery to admins and the pending invitation recipient', async () => {
    const admin = await session(await makeUser({ role: 'admin' }))
    const employee = await session(await makeUser())
    const email = randomUUID() + '@example.org'
    const result = await request(app)
      .post('/api/users')
      .set('Authorization', admin)
      .send({
        method: 'invite',
        name: 'Invited person',
        email,
        role: 'employee',
      })
      .expect(201)
    const { user, inviteToken: token, emailEnabled } = result.body.data
    expect(emailEnabled).toBe(true)
    const send = (auth, body) =>
      request(app)
        .post('/api/users/' + user.id + '/invite-email')
        .set('Authorization', auth)
        .send(body)
    await send(employee, { token }).expect(403)
    await send(admin, { token, email: 'extra@example.org' }).expect(400)
    await send(admin, { token: 'a'.repeat(64) }).expect(409)
    transport.mockRejectedValueOnce(new Error('sensitive content'))
    const failure = await send(admin, { token }).expect(502)
    expect(failure.text).not.toContain('sensitive content')
    const sent = await send(admin, { token }).expect(200)
    expect(sent.text).not.toContain(token)
    expect(messages().at(-1).to).toEqual([email])
    expect(messages().at(-1).text).toContain(settings.clientUrl + '/accept-invite#' + token)
    await request(app).post('/api/auth/accept-invite').send({ email, token, password }).expect(200)
    await send(admin, { token }).expect(409)
  })
})
