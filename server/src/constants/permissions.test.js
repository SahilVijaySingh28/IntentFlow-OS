import { describe, expect, it } from 'vitest'
import { PERMISSIONS as P, getPermissionsForRole, hasAllPermissions, hasAnyPermission } from './permissions.js'
import { requirePermissions, requireRole } from '../middleware/authorize.js'
import { canAccessResource } from '../policies/resourcePolicy.js'

describe('role permissions', () => {
  it('grants admin expected administrative permissions', () => {
    expect(getPermissionsForRole('admin')).toContain(P.USERS_MANAGE)
  })

  it('allows manager inventory updates but denies order cancellation', () => {
    const permissions = getPermissionsForRole('manager')
    expect(permissions).toContain(P.INVENTORY_UPDATE)
    expect(permissions).not.toContain(P.ORDERS_CANCEL)
  })

  it('allows employee read operations and denies modifications and reports', () => {
    const permissions = getPermissionsForRole('employee')
    expect(permissions).toContain(P.ORDERS_READ)
    expect(permissions).not.toContain(P.INVENTORY_UPDATE)
    expect(permissions).not.toContain(P.REPORTS_GENERATE)
  })

  it('denies unknown roles and permissions', () => {
    expect(getPermissionsForRole('owner')).toEqual([])
    expect(hasAllPermissions({ permissions: [P.ORDERS_READ] }, ['unknown'])).toBe(false)
  })

  it('denies inherited property names and malformed roles without throwing', () => {
    const invalidRoles = ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', null, undefined,
      0, {}, ['admin'], { toString: () => 'admin' }]
    for (const role of invalidRoles) {
      expect(getPermissionsForRole(role)).toEqual([])
    }
  })

  it('checks multiple permissions correctly', () => {
    const auth = { permissions: [P.ORDERS_READ, P.INVENTORY_READ] }
    expect(hasAllPermissions(auth, [P.ORDERS_READ, P.INVENTORY_READ])).toBe(true)
    expect(hasAnyPermission(auth, [P.REPORTS_GENERATE, P.ORDERS_READ])).toBe(true)
  })

  it('returns 401 or 403 from authorization middleware', () => {
    const missing = requirePermissions(P.ORDERS_READ)
    const deniedRequest = { auth: { permissions: [] } }
    missing(deniedRequest, {}, (error) => expect(error.statusCode).toBe(403))

    const unauthenticated = requireRole('admin')
    unauthenticated({}, {}, (error) => expect(error.statusCode).toBe(401))
  })
})

describe('resource ownership policy', () => {
  it('allows owners and explicit cross-user administrators', () => {
    expect(canAccessResource({ userId: '507f1f77bcf86cd799439011', permissions: [P.WORKFLOWS_READ_OWN] }, '507f1f77bcf86cd799439011', P.WORKFLOWS_READ_OWN, P.WORKFLOWS_READ_ALL)).toBe(true)
    expect(canAccessResource({ userId: '507f1f77bcf86cd799439011', permissions: [P.WORKFLOWS_READ_ALL] }, '507f1f77bcf86cd799439012', P.WORKFLOWS_READ_OWN, P.WORKFLOWS_READ_ALL)).toBe(true)
  })

  it('denies another owner without cross-user permission', () => {
    expect(canAccessResource({ userId: '507f1f77bcf86cd799439011', permissions: [P.WORKFLOWS_READ_OWN] }, '507f1f77bcf86cd799439012', P.WORKFLOWS_READ_OWN, P.WORKFLOWS_READ_ALL)).toBe(false)
  })

  it('denies missing ownership or invalid identifiers', () => {
    expect(canAccessResource({ userId: '507f1f77bcf86cd799439011', permissions: [P.WORKFLOWS_READ_OWN] }, null, P.WORKFLOWS_READ_OWN, P.WORKFLOWS_READ_ALL)).toBe(false)
    expect(canAccessResource({ userId: 'invalid', permissions: [P.WORKFLOWS_READ_OWN] }, '507f1f77bcf86cd799439011', P.WORKFLOWS_READ_OWN, P.WORKFLOWS_READ_ALL)).toBe(false)
  })
})
