import { beforeEach, describe, expect, it, vi } from 'vitest'

const userMock = vi.hoisted(() => ({
  findOne: vi.fn(),
  findById: vi.fn(),
  updateOne: vi.fn(),
  create: vi.fn(),
}))

vi.mock('../models/User.js', () => ({
  default: {
    findOne: userMock.findOne,
    findById: userMock.findById,
    updateOne: userMock.updateOne,
    create: userMock.create,
  },
}))

import { registerUser, loginUser, getCurrentUser } from './auth.service.js'

const config = {
  allowPublicRegistration: false,
  bcryptRounds: 4,
  jwtSecret: 'intentflow-test-secret-material-2026-32bytes',
  jwtExpiresIn: '2h',
  jwtIssuer: 'intentflow-os',
  jwtAudience: 'intentflow-os-api',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('authentication service', () => {
  it('rejects registration when public registration is disabled', async () => {
    await expect(registerUser({ name: 'Demo Employee', email: 'employee@example.com', password: 'Strong-Passphrase-2026' }, config)).rejects.toMatchObject({ code: 'REGISTRATION_DISABLED' })
  })

  it('assigns employee role and excludes password hash on enabled registration', async () => {
    userMock.findOne.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) })
    userMock.create.mockImplementation(async (data) => ({ _id: '507f1f77bcf86cd799439011', ...data }))

    const user = await registerUser(
      { name: 'Demo Employee', email: 'employee@example.com', password: 'Strong-Passphrase-2026' },
      { ...config, allowPublicRegistration: true },
    )

    expect(user.role).toBe('employee')
    expect(user.passwordHash).toBeUndefined()
  })

  it('returns generic credentials failure for unknown and inactive users', async () => {
    userMock.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(null) })
    await expect(loginUser({ email: 'unknown@example.com', password: 'Strong-Passphrase-2026' }, config)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })

    userMock.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439011', isActive: false, role: 'employee', passwordHash: 'hash' }) })
    await expect(loginUser({ email: 'inactive@example.com', password: 'Strong-Passphrase-2026' }, config)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
  })

  it('logs in an active user and produces a bearer token', async () => {
    const bcrypt = await import('bcryptjs')
    const passwordHash = await bcrypt.default.hash('Strong-Passphrase-2026', 4)
    const user = {
      _id: '507f1f77bcf86cd799439011',
      name: 'Demo Manager',
      email: 'manager@example.com',
      role: 'manager',
      isActive: true,
      passwordHash,
    }
    userMock.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(user) })

    userMock.updateOne.mockResolvedValue({ matchedCount: 1 })
    const result = await loginUser({ email: 'manager@example.com', password: 'Strong-Passphrase-2026' }, config)

    expect(result.tokenType).toBe('Bearer')
    expect(result.accessToken).toBeTypeOf('string')
    expect(result.user.permissions).toContain('inventory:update')
    expect(result.user.passwordHash).toBeUndefined()
    expect(userMock.updateOne).toHaveBeenCalledTimes(1)
    const update = userMock.updateOne.mock.calls[0][1]
    expect(update.$push.sessions.$each[0].sessionId).toBeTruthy()
    expect(JSON.stringify(update)).not.toContain(result.accessToken)
  })

  it('retrieves a sanitized current user', async () => {
    userMock.findById.mockResolvedValue({ _id: '507f1f77bcf86cd799439011', name: 'Demo Manager', email: 'manager@example.com', role: 'manager', isActive: true, lastLoginAt: null })

    const user = await getCurrentUser('507f1f77bcf86cd799439011')

    expect(user.permissions).toContain('inventory:update')
    expect(user.passwordHash).toBeUndefined()
  })
})
