import jwt from 'jsonwebtoken'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'

export function generateAccessToken(user, config) {
  if (!user?._id || !config?.jwtSecret) throw new Error('A valid user and JWT configuration are required')

  return jwt.sign(
    { role: user.role, authVersion: user.authVersion ?? 0 },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      subject: String(user._id),
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      expiresIn: config.jwtExpiresIn,
      jwtid: randomUUID(),
    },
  )
}

export function verifyAccessToken(token, config) {
  if (typeof token !== 'string' || token.length === 0) throw new Error('Invalid access token')

  const payload = jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  })

  if (typeof payload.sub !== 'string' || !mongoose.Types.ObjectId.isValid(payload.sub) ||
      typeof payload.jti !== 'string' || !payload.jti || !Number.isFinite(payload.exp)) {
    throw new Error('Invalid access token subject')
  }
  return payload
}
