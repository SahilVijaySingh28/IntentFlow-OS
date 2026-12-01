import mongoose from 'mongoose'

export function normalizeIdentifier(identifier) {
  if (identifier instanceof mongoose.Types.ObjectId) return String(identifier)
  if (typeof identifier !== 'string') return null
  const trimmed = identifier.trim()
  return mongoose.Types.ObjectId.isValid(trimmed) ? trimmed : null
}

export function canAccessResource(authContext, ownerIdentifier, ownPermission, crossUserPermission) {
  if (!authContext?.userId || !authContext.permissions) return false
  const normalizedOwner = normalizeIdentifier(ownerIdentifier)
  const normalizedUser = normalizeIdentifier(authContext.userId)
  if (!normalizedOwner || !normalizedUser) return false

  if (authContext.permissions.includes(crossUserPermission)) return true
  if (!authContext.permissions.includes(ownPermission)) return false
  return normalizedOwner === normalizedUser
}
