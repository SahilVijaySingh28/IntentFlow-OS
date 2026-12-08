import { hasAllPermissions, hasPermission } from '../constants/permissions.js'
import AppError from '../utils/AppError.js'

export const customerRead = ['customers:read']
export const customerOrdersRead = [...customerRead, 'customers:orders:read', 'orders:read']
export const customerActivityRead = [...customerOrdersRead, 'analytics:read', 'customers:activity:read']
export const customerCompare = [...customerActivityRead, 'customers:compare']
export const customerCreate = [...customerRead, 'customers:create', 'customers:read_sensitive']
export const customerUpdate = [...customerRead, 'customers:update', 'customers:read_sensitive']
export const customerStatus = [...customerRead, 'customers:status:update']

export function requireCustomerPermissions(auth, permissions) {
  if (!hasAllPermissions(auth, permissions)) throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this customer operation.')
}

export function canReadCustomerContacts(auth) {
  return hasPermission(auth, 'customers:read_sensitive')
}
