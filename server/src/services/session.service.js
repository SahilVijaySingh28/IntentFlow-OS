import User from '../models/User.js'
import AppError from '../utils/AppError.js'
import { generateAccessToken, verifyAccessToken } from '../utils/jwt.js'
import {
  hashPassword,
  validateLoginPassword,
  validateRegistrationPassword,
  verifyPassword,
} from '../utils/password.js'
import { recordWorkflowAudit } from './audit.service.js'

const MAX_SESSIONS = 20

// Store only a coarse, untrusted device label. Never retain the raw User-Agent or bearer token.
const browsers = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
]
const platforms = [
  [/Android/, 'Android'],
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Windows/, 'Windows'],
  [/Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
]

function deviceLabel(agent = '') {
  const browser = browsers.find(([pattern]) => pattern.test(agent))?.[1] ?? 'Unknown browser'
  const platform = platforms.find(([pattern]) => pattern.test(agent))?.[1]
  return platform ? browser + ' on ' + platform : browser
}

export function liveSession(userId, sessionId) {
  return { _id: userId, isActive: true, sessions: { $elemMatch: { sessionId, expiresAt: { $gt: new Date() } } } }
}

const current = (auth) => liveSession(auth.userId, auth.sessionId)
const ended = () => new AppError(401, 'SESSION_REVOKED', 'This session has ended. Sign in again.')

export async function createSession(user, config, agent) {
  const accessToken = generateAccessToken(user, config)
  const { jti, exp, authVersion } = verifyAccessToken(accessToken, config)
  const signedInAt = new Date()
  const session = { sessionId: jti, device: deviceLabel(agent), signedInAt, expiresAt: new Date(exp * 1000) }
  // Check the same credentials/version that were verified before the asynchronous bcrypt call.
  // Existing accounts may predate authVersion. Concurrent logins append without overwriting each other.
  const result = await User.updateOne(
    {
      _id: user._id,
      isActive: true,
      passwordHash: user.passwordHash,
      authVersion: authVersion === 0 ? { $in: [0, null] } : authVersion,
    },
    {
      $set: { lastLoginAt: signedInAt },
      $push: { sessions: { $each: [session], $slice: -MAX_SESSIONS } },
    },
    { runValidators: true },
  )
  if (!result.matchedCount) throw ended()
  return { accessToken, signedInAt }
}

export async function listSessions(auth) {
  const user = await User.findOne(current(auth)).select('+sessions').lean()
  if (!user) throw ended()
  return user.sessions
    .filter((entry) => entry.expiresAt > new Date())
    .map(({ sessionId, device, signedInAt, expiresAt }) => ({
      id: sessionId,
      device,
      signedInAt,
      expiresAt,
      current: sessionId === auth.sessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.signedInAt - a.signedInAt)
}

export function accountEvent(auth, actionId) {
  return recordWorkflowAudit({
    authContext: auth,
    actionId,
    eventType: 'action_completed',
    status: 'completed',
    source: 'manual',
    attempt: 1,
    permissionDecision: { allowed: true },
  })
}

export async function endSession(auth, sessionId) {
  const filter = current(auth)
  const other = sessionId !== auth.sessionId
  if (other) filter['sessions.sessionId'] = sessionId
  const result = await User.updateOne(filter, { $pull: { sessions: { sessionId } } })
  if (!result.matchedCount) {
    if (other) throw new AppError(404, 'SESSION_NOT_FOUND', 'This session is no longer available.')
    throw ended()
  }
  await accountEvent(auth, other ? 'account.session.end' : 'account.logout')
}

export async function endOtherSessions(auth) {
  const result = await User.updateOne(current(auth), {
    $pull: { sessions: { sessionId: { $ne: auth.sessionId } } },
  })
  if (!result.matchedCount) throw ended()
  await accountEvent(auth, 'account.sessions.endOthers')
}

export async function changePassword(auth, { currentPassword, newPassword }, config) {
  const problem = validateRegistrationPassword(newPassword)
  if (problem) throw new AppError(400, 'INVALID_PASSWORD', problem)
  const user = await User.findOne(current(auth)).select('+passwordHash')
  if (!user) throw ended()
  if (validateLoginPassword(currentPassword) || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'INCORRECT_PASSWORD', 'Your current password is incorrect.')
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'PASSWORD_UNCHANGED', 'Choose a password different from your current password.')
  }
  const passwordHash = await hashPassword(newPassword, config.bcryptRounds)
  // A revoked session or concurrent password change must not win a stale write.
  const result = await User.updateOne(
    { ...current(auth), passwordHash: user.passwordHash },
    passwordUpdate(passwordHash),
    { runValidators: true },
  )
  if (!result.matchedCount) throw ended()
  await accountEvent(auth, 'account.password.change')
}

export function passwordUpdate(passwordHash) {
  return {
    $set: { passwordHash, passwordChangedAt: new Date(), sessions: [] },
    $unset: { resetHash: 1, resetExpiresAt: 1, resetRequestedAt: 1 },
    $inc: { authVersion: 1 },
  }
}

export async function updateDisplayName(auth, name) {
  const result = await User.updateOne(current(auth), { $set: { name } }, { runValidators: true })
  if (!result.matchedCount) throw ended()
  if (result.modifiedCount) await accountEvent(auth, 'account.name.change')
}
