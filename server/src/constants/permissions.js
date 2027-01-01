export const PERMISSIONS = Object.freeze({
  DASHBOARD_READ: 'dashboard:read',
  ORDERS_READ: 'orders:read',
  ORDERS_CREATE: 'orders:create',
  ORDERS_UPDATE: 'orders:update',
  ORDERS_CANCEL: 'orders:cancel',
  INVENTORY_READ: 'inventory:read',
  INVENTORY_UPDATE: 'inventory:update',
  INVENTORY_MANAGE_CATALOG: 'inventory:manage_catalog',
  INVENTORY_COMPARE: 'inventory:compare',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_READ_SENSITIVE: 'customers:read_sensitive',
  CUSTOMERS_ORDERS_READ: 'customers:orders:read',
  CUSTOMERS_ACTIVITY_READ: 'customers:activity:read',
  CUSTOMERS_COMPARE: 'customers:compare',
  CUSTOMERS_CREATE: 'customers:create',
  CUSTOMERS_UPDATE: 'customers:update',
  CUSTOMERS_STATUS_UPDATE: 'customers:status:update',
  ANALYTICS_READ: 'analytics:read',
  REPORTS_READ_OWN: 'reports:read_own',
  REPORTS_READ_ALL: 'reports:read_all',
  REPORTS_GENERATE: 'reports:generate',
  REPORTS_DOWNLOAD: 'reports:download',
  INTENTS_EXECUTE: 'intents:execute',
  WORKFLOWS_READ_OWN: 'workflows:read_own',
  WORKFLOWS_READ_ALL: 'workflows:read_all',
  WORKFLOWS_CANCEL_OWN: 'workflows:cancel_own',
  WORKFLOWS_CANCEL_ALL: 'workflows:cancel_all',
  AUDIT_READ_OWN: 'audit:read_own',
  AUDIT_READ_ALL: 'audit:read_all',
  USERS_MANAGE: 'users:manage',
})

const P = PERMISSIONS

export const ROLE_PERMISSIONS = Object.freeze({
  admin: Object.freeze(Object.values(P)),
  manager: Object.freeze([
    P.DASHBOARD_READ, P.ORDERS_READ, P.ORDERS_CREATE, P.ORDERS_UPDATE,
    P.INVENTORY_READ, P.INVENTORY_UPDATE, P.INVENTORY_MANAGE_CATALOG, P.INVENTORY_COMPARE,
    P.CUSTOMERS_READ, P.CUSTOMERS_READ_SENSITIVE, P.CUSTOMERS_ORDERS_READ,
    P.CUSTOMERS_ACTIVITY_READ, P.CUSTOMERS_COMPARE, P.CUSTOMERS_CREATE, P.CUSTOMERS_UPDATE,
    P.ANALYTICS_READ, P.REPORTS_READ_OWN, P.REPORTS_GENERATE, P.REPORTS_DOWNLOAD,
    P.INTENTS_EXECUTE, P.WORKFLOWS_READ_OWN, P.WORKFLOWS_CANCEL_OWN,
    P.AUDIT_READ_OWN,
  ]),
  employee: Object.freeze([
    P.DASHBOARD_READ, P.ORDERS_READ,
    P.INVENTORY_READ, P.INVENTORY_COMPARE,
    P.CUSTOMERS_READ, P.ANALYTICS_READ,
    P.INTENTS_EXECUTE, P.WORKFLOWS_READ_OWN,
    P.AUDIT_READ_OWN,
  ]),
})

export function getPermissionsForRole(role) {
  return typeof role === 'string' && Object.hasOwn(ROLE_PERMISSIONS, role)
    ? [...ROLE_PERMISSIONS[role]] : []
}

export function hasPermission(authContext, permission) {
  return Boolean(authContext?.permissions?.includes(permission))
}

export function hasAllPermissions(authContext, permissions) {
  return Array.isArray(permissions) && permissions.every((permission) => hasPermission(authContext, permission))
}

export function hasAnyPermission(authContext, permissions) {
  return Array.isArray(permissions) && permissions.some((permission) => hasPermission(authContext, permission))
}
