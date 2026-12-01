import jwt from 'jsonwebtoken'
import { config } from '../config/env.js'
import { getDatabaseStatus } from '../config/database.js'
import User from '../models/User.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { verifyAccessToken } from '../utils/jwt.js'
import AppError from '../utils/AppError.js'

export async function authenticate(request, _response, next) {
  try {
    const header = request.headers.authorization
    if (typeof header !== 'string') {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.')
    }

    const match = /^Bearer ([^\s]+)$/.exec(header)
    if (!match) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authorization must use the Bearer scheme.')

    let payload
    try {
      payload = verifyAccessToken(match[1], config)
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError(401, 'TOKEN_EXPIRED', 'The access token has expired.')
      }
      throw new AppError(401, 'INVALID_TOKEN', 'The access token is invalid.')
    }

    if (getDatabaseStatus() !== 'connected') {
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database availability is required for authentication.')
    }

    const user = await User.findById(payload.sub)
    if (!user) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.')
    if (!user.isActive) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'This account is inactive.')

    request.auth = {
      userId: String(user._id),
      role: user.role,
      permissions: getPermissionsForRole(user.role),
    }
    next()
  } catch (error) {
    if (error?.name === 'MongoServerSelectionError' || error?.name === 'MongoNetworkError') {
      next(new AppError(503, 'DATABASE_UNAVAILABLE', 'Database availability is required for authentication.'))
      return
    }
    next(error)
  }
}
