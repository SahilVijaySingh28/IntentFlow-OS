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

  it('unknown endpoints return HTTP 404', async () => {
    const response = await request(app).get('/api/does-not-exist')

    expect(response.status).toBe(404)
    expect(response.body).toEqual({
      success: false,
      error: 'Endpoint not found',
    })
  })
})
