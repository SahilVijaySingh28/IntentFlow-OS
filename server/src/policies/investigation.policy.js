import { hasAllPermissions } from '../constants/permissions.js'
import { customerActivityRead } from './customer.policy.js'
import AppError from '../utils/AppError.js'

export function investigationPermissions(type, filters = {}) {
  const inventory = ['inventory_related_failures', 'product_performance', 'customer_failures', 'business_period_comparison', 'cross_module_investigation'].includes(type) ||
    ['productId', 'category', 'productStatus', 'stockStatus'].some((key) => filters[key] !== undefined)
  const customers = ['customer_failures', 'customer_segments', 'cross_module_investigation'].includes(type) ||
    ['customerId', 'city', 'state', 'customerStatus'].some((key) => filters[key] !== undefined)
  return [...new Set(['analytics:read', 'orders:read', ...(inventory ? ['inventory:read'] : []), ...(customers ? customerActivityRead : [])])]
}

export function requireInvestigationPermissions(auth, { investigationType, filters }) {
  if (!hasAllPermissions(auth, investigationPermissions(investigationType, filters))) {
    throw new AppError(403, 'FORBIDDEN', 'This investigation requires access to its underlying business data.')
  }
}
