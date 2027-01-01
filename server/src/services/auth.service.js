import mongoose from 'mongoose'
import User from '../models/User.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { hashPassword, verifyPassword, dummyPasswordHash, validateLoginPassword, validateRegistrationPassword } from '../utils/password.js'
import { createSession } from './session.service.js'
import AppError from '../utils/AppError.js'

export function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt || null,
  }
}

export async function registerUser(input, config) {
  if (!config.allowPublicRegistration) {
    throw new AppError(403, 'REGISTRATION_DISABLED', 'Public registration is disabled.')
  }

  const existing = await User.findOne({ email: input.email }).lean()
  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.')
  }

  const problem = validateRegistrationPassword(input.password)
  if (problem) throw new AppError(400, 'INVALID_PASSWORD', problem)
  const passwordHash = await hashPassword(input.password, config.bcryptRounds)
  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'employee',
      isActive: true,
    })
    return serializeUser(user)
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.')
    }
    throw error
  }
}

export async function loginUser(input, config, userAgent) {
  const genericFailure = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is invalid.')
  if (validateLoginPassword(input.password)) throw genericFailure()
  const user = await User.findOne({ email: input.email }).select('+passwordHash')

  if (!user) {
    const dummyHash = await dummyPasswordHash(config.bcryptRounds)
    await verifyPassword(input.password, dummyHash)
    throw genericFailure()
  }

  if (!user.isActive) throw genericFailure()

  const valid = await verifyPassword(input.password, user.passwordHash)
  if (!valid) throw genericFailure()

  const { accessToken, signedInAt } = await createSession(user, config, userAgent)
  const permissions = getPermissionsForRole(user.role)

  return {
    accessToken,
    tokenType: 'Bearer',
    user: {
      ...serializeUser(user),
      lastLoginAt: signedInAt,
      passwordChangedAt: user.passwordChangedAt ?? null,
      permissions,
    },
  }
}

export async function getCurrentUser(userId) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError(401, 'INVALID_TOKEN', 'The access token subject is invalid.')
  }
  const user = await User.findById(userId)
  if (!user) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.')
  if (!user.isActive) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'This account is inactive.')

  return {
    ...serializeUser(user),
    passwordChangedAt: user.passwordChangedAt ?? null,
    permissions: getPermissionsForRole(user.role),
  }
}
