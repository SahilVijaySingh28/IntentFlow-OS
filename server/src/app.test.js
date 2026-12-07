import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const databaseMock = vi.hoisted(() => ({
  status: 'disconnected',
  ping: false,
}))

vi.mock('./config/database.js', () => ({
  getDatabaseStatus: () => databaseMock.status,
  checkDatabaseConnection: vi.fn(async () => databaseMock.ping),
}))

import app from './app.js'
import { config } from './config/env.js'

beforeEach(() => {
  databaseMock.status = 'disconnected'
  databaseMock.ping = false
})

describe('IntentFlow OS API', () => {
  it('GET / returns HTTP 200', async () => {
    const response = await request(app).get('/')

    expect(response.status).toBe(200)
  })

  it('GET /api/health returns HTTP 200', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
  })

  it('health response contains the required fields', async () => {
    const response = await request(app).get('/api/health')

    expect(response.body).toEqual(expect.objectContaining({
      success: true,
      service: 'IntentFlow OS',
      status: 'operational',
      timestamp: expect.any(String),
    }))
  })

  it('health response contains a valid ISO timestamp', async () => {
    const response = await request(app).get('/api/health')

    expect(new Date(response.body.timestamp).toISOString()).toBe(response.body.timestamp)
  })

  it('readiness returns HTTP 503 when MongoDB is unavailable', async () => {
    const response = await request(app).get('/api/ready')

    expect(response.status).toBe(503)
    expect(response.headers['cache-control']).toContain('no-store')
    expect(response.body.database.status).toBe('unavailable')
  })

  it('readiness returns HTTP 200 when MongoDB is available', async () => {
    databaseMock.status = 'connected'
    databaseMock.ping = true

    const response = await request(app).get('/api/ready')

    expect(response.status).toBe(200)
    expect(response.body.database.status).toBe('connected')
  })

  it('readiness returns HTTP 503 when the database ping fails', async () => {
    databaseMock.status = 'connected'
    databaseMock.ping = false

    const response = await request(app).get('/api/ready')

    expect(response.status).toBe(503)
  })

  it('readiness response does not expose sensitive information', async () => {
    const response = await request(app).get('/api/ready')

    expect(JSON.stringify(response.body)).not.toContain('mongodb')
  })

  it('liveness remains independent of database readiness', async () => {
    databaseMock.status = 'disconnected'

    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
  })

  it('registration is disabled by default', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Demo Employee',
      email: 'employee@example.com',
      password: 'Strong-Passphrase-2026',
    })

    expect(response.status).toBe(403)
    expect(response.body.code).toBe('REGISTRATION_DISABLED')
  })

  it('registration rejects privilege escalation fields', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Attacker',
      email: 'attacker@example.com',
      password: 'Strong-Passphrase-2026',
      role: 'admin',
    })

    expect(response.status).toBe(400)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('login request validation rejects malformed input', async () => {
    const response = await request(app).post('/api/auth/login').send({
      email: 'invalid-email',
      password: 'x',
    })

    expect(response.status).toBe(400)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('authenticated profile endpoint rejects missing tokens', async () => {
    const response = await request(app).get('/api/auth/me')

    expect(response.status).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('order listing rejects missing authentication', async () => {
    const response = await request(app).get('/api/orders')

    expect(response.status).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('allows authorized API headers only for the configured frontend origin', async () => {
    const approved = config.clientUrl
    const preflight = (origin) => request(app).options('/api/workflows/start').set({
      Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type',
    })
    const accepted = await preflight(approved)
    expect(accepted.status).toBe(204)
    expect(accepted.headers['access-control-allow-origin']).toBe(approved)
    expect(accepted.headers['access-control-allow-headers']).toMatch(/authorization/i)
    expect((await preflight('https://other.example')).headers['access-control-allow-origin']).toBeUndefined()
  })

  it('order detail rejects missing authentication', async () => {
    const response = await request(app).get('/api/orders/507f1f77bcf86cd799439011')

    expect(response.status).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('dashboard overview rejects missing authentication', async () => {
    const response = await request(app).get('/api/dashboard/overview?range=last_30_days')

    expect(response.status).toBe(401)
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
  })

  it('unknown endpoints return HTTP 404', async () => {
    const response = await request(app).get('/api/does-not-exist')

    expect(response.status).toBe(404)
    expect(response.body).toEqual({
      success: false,
      error: 'Endpoint not found',
    })
  })
})
