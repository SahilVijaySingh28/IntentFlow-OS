import { hasPermission } from '../constants/permissions.js'
import AppError from '../utils/AppError.js'

export function requireOrderPermission(authContext, permission) {
  if (!hasPermission(authContext, permission)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this order operation.')
  }
}

export function canAccessSensitiveCustomer(authContext) {
  return hasPermission(authContext, 'customers:read_sensitive')
}
