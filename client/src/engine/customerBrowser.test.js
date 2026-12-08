import { describe, expect, it } from 'vitest'
import { actionDestination, resolveUiAction } from './uiActions.js'
import { verifyWorkspace } from './uiStateVerifier.js'
import { queryKey } from './workspaceRoutes.js'

const id = '507f1f77bcf86cd799439011'
const secondId = '507f1f77bcf86cd799439012'
const actor = ['customers:read', 'customers:orders:read', 'customers:activity:read', 'orders:read', 'analytics:read', 'customers:compare']
const command = (actionId, name, parameters) => ({ actionId, command: name, route: '/customers', parameters })
const initial = { pathname: '/customers', search: '?city=Delhi', key: 'old' }
const workspace = (location, extra) => ({ route: location.pathname, key: location.key, userId: 'actor', filters: { city: 'Delhi' },
  filterIdentity: queryKey({ city: 'Delhi' }), loadedFilterIdentity: queryKey({ city: 'Delhi' }), data: true, ...extra })

describe('Trusted Customers browser commands', () => {
  it('waits for the related orders API, then emits exact route, record and filter evidence', () => {
    const filters = { status: 'failed', range: 'last_month', asOf: '2026-12-07' }
    const action = resolveUiAction(command('ui.openCustomerOrders', 'openCustomerOrders', { customerId: id, filters }), actor)
    const destination = actionDestination(action, initial)
    const live = { ...destination, key: 'new' }
    expect(new URLSearchParams(destination.search).get('orderStatus')).toBe('failed')
    expect(verifyWorkspace(action, destination, live, workspace(live, { detail: { id } }), 'actor')).toBeNull()
    expect(verifyWorkspace(action, destination, live, workspace(live, { detail: { id }, customerOrders: { id, filters } }), 'actor')).toEqual({
      evidence: { route: '/customers', dataLoaded: true, resourceId: id, section: 'orders', filters },
    })
    expect(() => resolveUiAction(command('ui.openCustomerOrders', 'openCustomerOrders', { customerId: id, filters }), ['customers:read'])).toThrow(/cannot open/)
  })

  it('verifies exact customer profile version and status from the active account', () => {
    const action = resolveUiAction(command('ui.openCustomerDetails', 'openCustomerDetails', { customerId: id, expectedVersion: 3, expectedStatus: 'inactive' }), actor)
    const destination = actionDestination(action, initial)
    const live = { ...destination, key: 'new' }
    expect(verifyWorkspace(action, destination, live, workspace(live, {}), 'actor')).toBeNull()
    expect(() => verifyWorkspace(action, destination, live, workspace(live, { detail: { id, recordVersion: 2, status: 'inactive' } }), 'actor')).toThrow(/match/)
    expect(verifyWorkspace(action, destination, live, workspace(live, { detail: { id, recordVersion: 3, status: 'inactive' } }), 'actor')).toMatchObject({
      evidence: { recordVersion: 3, status: 'inactive' },
    })
  })

  it('compares observed customer identities in the commanded order', () => {
    const ids = [secondId, id]
    const action = resolveUiAction(command('ui.showCustomerComparison', 'showCustomerComparison', { customerIds: ids }), actor)
    const destination = actionDestination(action, initial)
    const live = { ...destination, key: 'new' }
    expect(() => verifyWorkspace(action, destination, live, workspace(live, { customerComparison: { ids: [id, secondId], filters: {} } }), 'actor')).toThrow(/match/)
    expect(verifyWorkspace(action, destination, live, workspace(live, { customerComparison: { ids, filters: {} } }), 'actor')).toMatchObject({
      evidence: { customerIds: ids },
    })
  })
})
