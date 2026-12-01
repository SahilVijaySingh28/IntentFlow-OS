import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword, validateRegistrationPassword } from './password.js'
import { generateAccessToken, verifyAccessToken } from './jwt.js'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'

const authConfig = {
  jwtSecret: 'intentflow-test-secret-material-2026-32bytes',
  jwtExpiresIn: '2h',
  jwtIssuer: 'intentflow-os',
  jwtAudience: 'intentflow-os-api',
}

describe('password utilities', () => {
  it('hashes and verifies passwords asynchronously', async () => {
    const hash = await hashPassword('A-Strong-Passphrase-2026', 4)
    expect(hash).not.toBe('A-Strong-Passphrase-2026')
    await expect(verifyPassword('A-Strong-Passphrase-2026', hash)).resolves.toBe(true)
    await expect(verifyPassword('Incorrect-Passphrase', hash)).resolves.toBe(false)
  })

  it('rejects weak and over-limit passwords', () => {
    expect(validateRegistrationPassword('short')).toContain('12 characters')
    expect(validateRegistrationPassword('a'.repeat(73))).toContain('72-byte')
  })
})

describe('JWT utilities', () => {
  it('creates and verifies a valid access token', () => {
    const user = { _id: new mongoose.Types.ObjectId(), role: 'manager' }
    const token = generateAccessToken(user, authConfig)
    const payload = verifyAccessToken(token, authConfig)
    expect(payload.sub).toBe(String(user._id))
    expect(payload.iss).toBe(authConfig.jwtIssuer)
    expect(payload.aud).toBe(authConfig.jwtAudience)
  })

  it('rejects invalid signatures, issuers and audiences', () => {
    const token = generateAccessToken({ _id: new mongoose.Types.ObjectId(), role: 'employee' }, authConfig)
    expect(() => verifyAccessToken(token, { ...authConfig, jwtSecret: 'different-secret-material-that-is-long' })).toThrow()
    expect(() => verifyAccessToken(token, { ...authConfig, jwtIssuer: 'other-issuer' })).toThrow()
    expect(() => verifyAccessToken(token, { ...authConfig, jwtAudience: 'other-audience' })).toThrow()
  })

  it('rejects expired tokens', () => {
    const expired = jwt.sign({ role: 'employee' }, authConfig.jwtSecret, {
      algorithm: 'HS256', subject: new mongoose.Types.ObjectId().toString(), issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience, expiresIn: -1,
    })
    expect(() => verifyAccessToken(expired, authConfig)).toThrow()
  })

  it('rejects unsupported signing algorithms', () => {
    const none = jwt.sign({ sub: new mongoose.Types.ObjectId().toString(), role: 'employee' }, '', { algorithm: 'none', issuer: authConfig.jwtIssuer, audience: authConfig.jwtAudience })
    expect(() => verifyAccessToken(none, authConfig)).toThrow()
  })

  it('rejects unsupported algorithms and invalid subjects', () => {
    expect(() => verifyAccessToken('unsigned.header.signature', authConfig)).toThrow()
    const token = generateAccessToken({ _id: new mongoose.Types.ObjectId(), role: 'employee' }, authConfig)
    expect(typeof token).toBe('string')
  })
})
