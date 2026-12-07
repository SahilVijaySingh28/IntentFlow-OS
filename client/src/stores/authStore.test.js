import { beforeEach, describe, expect, it, vi } from 'vitest'

const authServiceMock = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  getCurrentUser: vi.fn(),
}))

vi.mock('../services/auth.service.js', () => authServiceMock)

import { useAuthStore } from './authStore.js'
import { clearStoredSession } from '../utils/storage.js'

beforeEach(() => {
  vi.clearAllMocks()
  clearStoredSession()
  useAuthStore.setState({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, isLoading: false, sessionStatus: 'unauthenticated', error: null })
})

describe('authentication store', () => {
  it('stores a successful login session', async () => {
    authServiceMock.login.mockResolvedValue({ accessToken: 'test-token', user: { id: '1', name: 'Test User', role: 'employee', permissions: ['orders:read'] } })

    await useAuthStore.getState().login({ email: 'employee@example.com', password: 'Strong-Passphrase-2026' })

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.permissions).toContain('orders:read')
  })

  it('handles login failures', async () => {
    authServiceMock.login.mockRejectedValue({ response: { status: 401, data: { code: 'INVALID_CREDENTIALS', message: 'Invalid' } } })

    await expect(useAuthStore.getState().login({ email: 'bad@example.com', password: 'wrong' })).rejects.toBeDefined()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('restores a valid session', async () => {
    sessionStorage.setItem('intentflow.accessToken', 'test-token')
    authServiceMock.getCurrentUser.mockResolvedValue({ id: '1', name: 'Manager', role: 'manager', permissions: ['inventory:update'] })

    await useAuthStore.getState().initializeAuth()

    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().permissions).toContain('inventory:update')
  })

  it('clears an invalid expired session', async () => {
    sessionStorage.setItem('intentflow.accessToken', 'expired-token')
    authServiceMock.getCurrentUser.mockRejectedValue({ response: { status: 401 } })

    await useAuthStore.getState().initializeAuth()

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(sessionStorage.getItem('intentflow.accessToken')).toBeNull()
  })

  it('restores a session on retry after an unavailable backend and retains the token', async () => {
    await useAuthStore.getState().initializeAuth()
    sessionStorage.setItem('intentflow.accessToken', 'session-fixture')
    authServiceMock.getCurrentUser.mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ id: '1', role: 'employee', permissions: ['orders:read'] })
    await useAuthStore.getState().initializeAuth()
    expect(useAuthStore.getState().sessionStatus).toBe('network-error')
    expect(sessionStorage.getItem('intentflow.accessToken')).toBe('session-fixture')
    await useAuthStore.getState().initializeAuth()
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })

  it('logout clears user permissions and credential state', () => {
    sessionStorage.setItem('intentflow.accessToken', 'test-token')
    useAuthStore.setState({ user: { id: '1' }, permissions: ['orders:read'], isAuthenticated: true })

    useAuthStore.getState().logout()

    const state = useAuthStore.getState()
    expect(state.user).toBeNull()
    expect(state.permissions).toEqual([])
    expect(state.isAuthenticated).toBe(false)
    expect(sessionStorage.getItem('intentflow.accessToken')).toBeNull()
  })
})
