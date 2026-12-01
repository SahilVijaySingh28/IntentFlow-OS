import { describe, expect, it } from 'vitest'
import { hasPermission, hasAllPermissions, hasAnyPermission } from './permissions.js'

describe('frontend permission utilities', () => {
  it('checks valid and missing permissions', () => {
    const auth = { permissions: ['orders:read'] }
    expect(hasPermission(auth, 'orders:read')).toBe(true)
    expect(hasPermission(auth, 'orders:update')).toBe(false)
  })

  it('supports any-of and all-of checks', () => {
    const auth = { permissions: ['orders:read', 'inventory:read'] }
    expect(hasAllPermissions(auth, ['orders:read', 'inventory:read'])).toBe(true)
    expect(hasAnyPermission(auth, ['reports:read_all', 'orders:read'])).toBe(true)
  })

  it('denies unknown and malformed permission inputs', () => {
    expect(hasPermission({ permissions: [] }, 'unknown')).toBe(false)
    expect(hasAllPermissions({ permissions: ['orders:read'] }, null)).toBe(false)
  })
})
