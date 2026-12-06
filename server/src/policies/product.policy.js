import { hasPermission } from '../constants/permissions.js'
import AppError from '../utils/AppError.js'

export function requireProductPermission(authContext, permission) {
  if (!hasPermission(authContext, permission)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this inventory operation.')
  }
}

export function requireProductRead(authContext) {
  requireProductPermission(authContext, 'inventory:read')
}

export function requireProductUpdate(authContext) {
  requireProductPermission(authContext, 'inventory:update')
}
