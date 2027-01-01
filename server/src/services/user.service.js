import { createHash, randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { config } from '../config/env.js'
import User from '../models/User.js'
import ActionLog from '../models/ActionLog.js'
import AppError from '../utils/AppError.js'
import { hashPassword, validateRegistrationPassword } from '../utils/password.js'
import { serializeUser } from './auth.service.js'
import { liveSession } from './session.service.js'

function accountStatus(user) {
  if (!user.pendingInvite) return user.isActive ? 'active' : 'inactive'
  if (!user.inviteExpiresAt) return 'revoked'
  return user.inviteExpiresAt > new Date() ? 'invited' : 'expired'
}

function member(user) {
  return {
    ...serializeUser(user),
    status: accountStatus(user),
    version: user.authVersion ?? 0,
    pendingInvite: Boolean(user.pendingInvite),
    inviteExpiresAt: user.inviteExpiresAt ?? null,
  }
}

export async function listUsers({ search, role, status, page, limit }) {
  const match = {}
  if (role) match.role = role
  if (status === 'pending') match.pendingInvite = true
  if (status === 'active') match.isActive = true
  if (status === 'inactive') Object.assign(match, { isActive: false, pendingInvite: { $ne: true } })
  if (search) {
    const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    match.$or = [{ name: pattern }, { email: pattern }]
  }
  const [users, totalRecords, counts] = await Promise.all([
    User.find(match)
      .select('name email role isActive lastLoginAt authVersion pendingInvite inviteExpiresAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(match),
    User.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: ['$isActive', 1, 0] } },
          pending: { $sum: { $cond: ['$pendingInvite', 1, 0] } },
        },
      },
    ]),
  ])
  const { active = 0, pending = 0, total = 0 } = counts[0] ?? {}
  return {
    users: users.map(member),
    counts: { active, pending, inactive: total - active - pending },
    pagination: { page, limit, totalRecords, totalPages: Math.ceil(totalRecords / limit) },
  }
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function makeInvite() {
  const token = randomBytes(32).toString('hex')
  const inviteExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000)
  return { token, fields: { inviteHash: hashToken(token), inviteExpiresAt, pendingInvite: true } }
}

async function passwordDigest(password) {
  const message = validateRegistrationPassword(password)
  if (message) throw new AppError(400, 'INVALID_PASSWORD', message)
  return hashPassword(password, config.bcryptRounds)
}

async function accessTransaction(auth, operation) {
  try {
    return await mongoose.connection.transaction(
      async (session) => {
        if (auth) {
          // Write the acting admin too. Concurrent admins removing each other's
          // access must conflict and recheck that an active administrator remains.
          const actor = await User.findOneAndUpdate(
            { ...liveSession(auth.userId, auth.sessionId), role: 'admin' },
            { $inc: { __v: 1 } },
            { session, timestamps: false },
          ).select('authVersion')
          if (!actor || actor.authVersion !== auth.authVersion) {
            throw new AppError(403, 'FORBIDDEN', 'Administrator access has changed. Sign in again.')
          }
        }
        return operation(session)
      },
      { readPreference: 'primary', writeConcern: { w: 'majority' } },
    )
  } catch (error) {
    if (error.code === 20 && /transaction numbers/i.test(error.message)) {
      throw new AppError(503, 'TRANSACTIONS_UNAVAILABLE', 'Team changes require a MongoDB replica set.')
    }
    throw error
  }
}

function accessSummary(user) {
  return { targetUserId: String(user._id), role: user.role, accountStatus: accountStatus(user) }
}

async function audit(session, userId, actionId, user, before = {}) {
  await ActionLog.create(
    [
      {
        userId,
        actionId,
        eventType: 'action_completed',
        status: 'completed',
        source: 'manual',
        attempt: 1,
        inputSummary: before,
        outputSummary: accessSummary(user),
        permissionDecision: { allowed: true },
      },
    ],
    { session },
  )
}

export async function createUser(auth, { name, email, method, password, role }) {
  const invite = method === 'invite' ? makeInvite() : null
  const passwordHash = await passwordDigest(invite ? randomBytes(32).toString('hex') : password)
  return accessTransaction(auth, async (session) => {
    const [user] = await User.create(
      [
        {
          name,
          email,
          role,
          passwordHash,
          isActive: !invite,
          ...invite?.fields,
        },
      ],
      { session },
    )
    await audit(session, auth.userId, invite ? 'user.invite' : 'user.create', user)
    return { user: member(user), inviteToken: invite?.token }
  })
}

export async function updateUserAccess(auth, id, input) {
  if (auth.userId === id) throw new AppError(403, 'SELF_ACCESS', 'Ask another admin to change your access.')
  return accessTransaction(auth, async (session) => {
    const current = await User.findById(id).session(session)
    if (!current) throw new AppError(404, 'USER_NOT_FOUND', 'This account no longer exists.')
    if (current.authVersion !== input.expectedVersion) {
      throw new AppError(
        409,
        'STALE_ACCOUNT',
        'Access changed while you were editing. Close and reopen this account.',
      )
    }
    if (current.pendingInvite !== (input.operation !== 'update')) {
      throw new AppError(
        409,
        'INVALID_ACCOUNT_STATE',
        'An invitation must be accepted before sign-in can be enabled.',
      )
    }

    let invite, actionId, changes
    if (input.operation === 'reissue') {
      invite = makeInvite()
      actionId = 'user.invite.reissue'
      changes = { $set: { ...invite.fields, role: input.role } }
    } else if (input.operation === 'revoke') {
      if (!current.inviteExpiresAt) throw new AppError(409, 'ALREADY_REVOKED', 'This invitation was revoked.')
      actionId = 'user.invite.revoke'
      changes = { $unset: { inviteHash: 1, inviteExpiresAt: 1 } }
    } else {
      if (input.role === current.role && input.isActive === current.isActive) {
        throw new AppError(400, 'NO_CHANGE', 'Choose a different role or sign-in status.')
      }
      actionId = 'user.access.update'
      changes = { $set: { role: input.role, isActive: input.isActive } }
    }
    const user = await User.findByIdAndUpdate(
      id,
      {
        $set: { ...changes.$set, sessions: [] },
        $unset: { ...changes.$unset, resetHash: 1, resetExpiresAt: 1, resetRequestedAt: 1 },
        $inc: { authVersion: 1 },
      },
      { session, returnDocument: 'after', runValidators: true },
    )
    await audit(session, auth.userId, actionId, user, accessSummary(current))
    return { user: member(user), inviteToken: invite?.token }
  })
}

export async function activateInvitation({ token, email, password }) {
  const match = { email, inviteHash: hashToken(token), pendingInvite: true, isActive: false }
  const invalid = () =>
    new AppError(400, 'INVALID_INVITATION', 'Check your invited email or ask your admin for a new link.')
  if (!(await User.exists({ ...match, inviteExpiresAt: { $gt: new Date() } }))) throw invalid()
  const passwordHash = await passwordDigest(password)
  return accessTransaction(null, async (session) => {
    const user = await User.findOneAndUpdate(
      { ...match, inviteExpiresAt: { $gt: new Date() } },
      {
        $set: { passwordHash, isActive: true, pendingInvite: false },
        $unset: { inviteHash: 1, inviteExpiresAt: 1 },
        $inc: { authVersion: 1 },
      },
      { session, returnDocument: 'after', runValidators: true },
    )
    if (!user) throw invalid()
    await audit(session, user._id, 'user.invite.accept', user, { accountStatus: 'invited' })
  })
}
