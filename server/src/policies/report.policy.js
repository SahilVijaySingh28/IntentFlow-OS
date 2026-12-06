import AppError from '../utils/AppError.js'
import { canAccessResource } from './resourcePolicy.js'

export function requireReportPermission(authContext, permission) {
  if (!authContext?.permissions?.includes(permission)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this report operation.')
  }
}

export function requireReportGenerate(authContext) {
  requireReportPermission(authContext, 'reports:generate')
}

export function requireReportDownload(authContext) {
  if (!authContext?.permissions?.includes('reports:download') && !authContext?.permissions?.includes('reports:read_all')) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to download reports.')
  }
}

export function canRetrieveReport(authContext, report) {
  return canAccessResource(authContext, report.userId, 'reports:read_own', 'reports:read_all')
}

export function requireReportAccess(authContext, report) {
  if (!canRetrieveReport(authContext, report)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this report.')
  }
}
