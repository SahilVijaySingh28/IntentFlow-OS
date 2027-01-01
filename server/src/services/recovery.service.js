import { randomBytes } from 'node:crypto'
import { config } from '../config/env.js'
import User from '../models/User.js'
import AppError from '../utils/AppError.js'
import { hashPassword, verifyPassword, validateRegistrationPassword } from '../utils/password.js'
import { accountEvent, passwordUpdate } from './session.service.js'
import { hashToken } from './user.service.js'

const eligible = { isActive: true, pendingInvite: { $ne: true } }

export async function sendRecovery(email, mailer) {
  const token = randomBytes(32).toString('hex')
  const resetHash = hashToken(token)
  const now = Date.now()
  const user = await User.findOneAndUpdate(
    {
      ...eligible,
      email,
      $or: [{ resetRequestedAt: { $exists: false } }, { resetRequestedAt: { $lte: new Date(now - 60_000) } }],
    },
    { $set: { resetHash, resetRequestedAt: new Date(now), resetExpiresAt: new Date(now + 20 * 60_000) } },
  ).select('_id email')
  if (!user) return
  try {
    await mailer.reset(user.email, token)
  } catch (error) {
    await User.updateOne({ _id: user._id, resetHash }, { $unset: { resetHash: 1, resetExpiresAt: 1 } })
    throw error
  }
}

export async function resetPassword({ token, newPassword }, mailer) {
  const problem = validateRegistrationPassword(newPassword)
  if (problem) throw new AppError(400, 'INVALID_PASSWORD', problem)
  const invalid = () => new AppError(400, 'INVALID_RESET', 'This link is invalid or expired. Request a new link.')
  const match = { ...eligible, resetHash: hashToken(token) }
  const user = await User.findOne({ ...match, resetExpiresAt: { $gt: new Date() } }).select('email +passwordHash')
  if (!user) throw invalid()
  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw new AppError(400, 'PASSWORD_UNCHANGED', 'Choose a password different from your current password.')
  }
  const passwordHash = await hashPassword(newPassword, config.bcryptRounds)
  // Recheck the link after hashing. Only one concurrent submission can consume it.
  const result = await User.updateOne(
    { ...match, _id: user._id, passwordHash: user.passwordHash, resetExpiresAt: { $gt: new Date() } },
    passwordUpdate(passwordHash),
    { runValidators: true },
  )
  if (!result.matchedCount) throw invalid()
  await accountEvent({ userId: user.id }, 'account.password.reset')
  void mailer.changed(user.email).catch(() => console.warn('Password reset notification was not confirmed.'))
}

export async function emailInvitation(id, token, auth, mailer) {
  const user = await User.findOne({
    _id: id,
    pendingInvite: true,
    isActive: false,
    inviteHash: hashToken(token),
    inviteExpiresAt: { $gt: new Date() },
  }).select('email inviteExpiresAt')
  if (!user)
    throw new AppError(
      409,
      'STALE_INVITATION',
      'This invitation is no longer valid. Reopen the member to check access.',
    )
  await mailer.invitation(user.email, token, user.inviteExpiresAt)
  await accountEvent(auth, 'user.invite.email')
}
