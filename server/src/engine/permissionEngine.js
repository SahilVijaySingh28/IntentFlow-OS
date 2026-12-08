import { getAction } from './actionRegistry.js'
import User from '../models/User.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import AppError from '../utils/AppError.js'
import { customerActivityRead } from '../policies/customer.policy.js'
import { investigationPermissions } from '../policies/investigation.policy.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'

export async function reloadWorkflowUser(authContext) {
  const user = await User.findById(authContext.userId)
  if (!user?.isActive) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'This account is inactive or unavailable.')
  const permissions = getPermissionsForRole(user.role)
  if (!permissions.includes('intents:execute')) throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot execute intents.')
  return { userId: String(user._id), role: user.role, permissions, source: 'intent' }
}

const reportPermissions = {
  sales: ['analytics:read', 'orders:read'],
  failed_orders: ['orders:read'],
  inventory: ['inventory:read'],
  low_stock: ['inventory:read'],
  product_comparison: ['inventory:read', 'inventory:compare'],
  customer_activity: customerActivityRead,
}
const routePermissions = {
  '/dashboard': 'dashboard:read',
  '/orders': 'orders:read',
  '/inventory': 'inventory:read',
  '/customers': 'customers:read',
  '/reports': 'reports:read_own',
}

export function actionPermissions(step) {
  const action = getAction(step.actionId)
  const type = action?.provides.includes('analytical_investigation') ? step.parameters?.investigationType :
    step.actionId === 'reports.generate' ? advancedReportTypes[step.parameters?.reportType] : null
  const filters = action?.provides.includes('analytical_investigation') ? step.parameters?.filters : step.parameters?.filters?.investigation?.filters
  return [...new Set([
    ...(action?.requiredPermissions || []),
    ...(step.actionId === 'customers.get' && step.parameters?.includeContacts ? ['customers:read_sensitive'] : []),
    ...(type ? investigationPermissions(type, filters) : []),
    ...(step.actionId === 'reports.generate' ? reportPermissions[step.parameters?.reportType] || [] : []),
    ...(step.actionId === 'ui.applyFilters' && routePermissions[step.parameters?.route] ? [routePermissions[step.parameters.route]] : []),
  ])]
}

export function missingActionPermissions(step, authContext) {
  return actionPermissions(step).filter((permission) => !authContext.permissions?.includes(permission))
}

export function evaluateWorkflowPermissions(plan, authContext) {
  const decisions = plan.map((step) => {
    const missingPermissions = missingActionPermissions(step, authContext)
    return { actionId: step.actionId, allowed: Boolean(getAction(step.actionId)) && !missingPermissions.length, missingPermissions }
  })
  return { allowed: decisions.every((decision) => decision.allowed), decisions }
}
