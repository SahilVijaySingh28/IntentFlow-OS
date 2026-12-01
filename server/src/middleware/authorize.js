import AppError from '../utils/AppError.js'
import { hasAllPermissions, hasAnyPermission } from '../constants/permissions.js'

export function requirePermissions(...permissions) {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.'))
      return
    }
    if (!hasAllPermissions(request.auth, permissions)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'))
      return
    }
    next()
  }
}

export function requireAnyPermission(...permissions) {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.'))
      return
    }
    if (!hasAnyPermission(request.auth, permissions)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'))
      return
    }
    next()
  }
}

export function requireRole(...roles) {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.'))
      return
    }
    if (!roles.includes(request.auth.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'))
      return
    }
    next()
  }
}
