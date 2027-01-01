import express from 'express'
import request from 'supertest'
import { beforeEach, expect, it, vi } from 'vitest'
import savedRequests from './savedRequest.routes.js'
import User from '../models/User.js'

const auth = vi.hoisted(() => ({ userId: 'owner', permissions: [] }))
vi.mock('../middleware/authenticate.js', () => ({
  authenticate(req, _res, next) {
    req.auth = auth
    next()
  },
}))
vi.mock('../models/User.js', () => ({
  default: { findOne: vi.fn(), updateOne: vi.fn(), findOneAndUpdate: vi.fn() },
}))

const app = express()
app.use(express.json())
app.use('/saved', savedRequests)
app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ code: error.code }))

beforeEach(() => {
  vi.resetAllMocks()
  auth.permissions = ['intents:execute']
})

it('requires intent access for reading and changing the list', async () => {
  auth.permissions = []
  await request(app).get('/saved').expect(403)
  await request(app).post('/saved').send({ objective: 'Test' }).expect(403)
  await request(app)
    .delete('/saved/' + '1'.repeat(24))
    .expect(403)
})

it('rejects blank, oversized, sensitive and context-bearing requests before saving', async () => {
  for (const body of [
    { objective: '  ' },
    { objective: 'x'.repeat(1001) },
    { objective: 'Find test@example.org' },
    { objective: 'Call +1 212 555 0123' },
    { objective: 'Show orders', context: {} },
    { objective: 'Show orders', userId: 'other' },
  ])
    await request(app).post('/saved').send(body).expect(400)
  expect(User.updateOne).not.toHaveBeenCalled()
})

it('scopes reads, duplicate saves and removals to the active account', async () => {
  const id = '1'.repeat(24)
  const objective = 'Show orders'
  const query = (savedRequests) => ({ select: () => ({ lean: async () => ({ savedRequests }) }) })
  User.findOne.mockReturnValue(query([{ _id: id, objective }]))
  User.updateOne.mockResolvedValue({ matchedCount: 0 })
  User.findOneAndUpdate.mockReturnValue(query([]))
  const response = await request(app).post('/saved').send({ objective: ' Show orders ' }).expect(200)
  expect(response.body.data.requests).toEqual([{ id, objective }])
  expect(User.findOne).toHaveBeenCalledWith({ _id: auth.userId, isActive: true })
  expect(User.updateOne.mock.calls[0][0]).toMatchObject({
    _id: auth.userId,
    'savedRequests.objective': { $ne: objective },
  })
  await request(app).delete('/saved/bad-id').expect(400)
  await request(app)
    .delete('/saved/' + id)
    .expect('Cache-Control', 'no-store')
    .expect(200)
  expect(User.findOneAndUpdate.mock.calls[0].slice(0, 2)).toEqual([
    { _id: auth.userId, isActive: true },
    { $pull: { savedRequests: { _id: id } } },
  ])
})
