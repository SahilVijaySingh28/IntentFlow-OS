import { describe, expect, it } from 'vitest'
import { resolveUiAction, actionDestination } from './uiActions.js'
import { verifyWorkspace } from './uiStateVerifier.js'

const reference = '507f1f77bcf86cd799439011:step-2'
const auth = ['analytics:read', 'orders:read']

describe('investigation browser handoff', () => {
  it('waits for the correct account and loaded investigation result', () => {
    const action = resolveUiAction({ actionId: 'ui.openInvestigation', command: 'openInvestigation', route: '/analytics', parameters: { reference } }, auth)
    const destination = actionDestination(action, { pathname: '/dashboard', search: '' })
    expect(new URLSearchParams(destination.search).get('result')).toBe(reference)
    const location = { ...destination, key: 'ready' }
    const loaded = { route: '/analytics', key: 'ready', userId: 'actor', data: true, filterIdentity: '', loadedFilterIdentity: '', investigationReference: reference }
    expect(verifyWorkspace(action, destination, location, { ...loaded, data: false }, 'actor')).toBeNull()
    expect(verifyWorkspace(action, destination, location, { ...loaded, userId: 'old' }, 'actor')).toBeNull()
    expect(() => verifyWorkspace(action, destination, location, { ...loaded, investigationReference: reference.replace('-2', '-1') }, 'actor')).toThrow(/match/)
    expect(verifyWorkspace(action, destination, location, loaded, 'actor')).toEqual({
      evidence: { route: '/analytics', dataLoaded: true, investigationReference: reference },
    })
  })
})
