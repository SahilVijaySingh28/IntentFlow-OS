import rateLimit from 'express-rate-limit'
import { config } from '../config/env.js'

export function createAuthRateLimiter({ limit, windowMs = config.authRateLimitWindowMs }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        success: false,
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts. Try again later.',
      })
    },
  })
}

export const loginRateLimiter = createAuthRateLimiter({ limit: config.authLoginRateLimitMax })
export const registerRateLimiter = createAuthRateLimiter({ limit: config.authRegisterRateLimitMax })
