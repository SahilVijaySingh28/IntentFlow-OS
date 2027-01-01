import { create } from 'zustand'
import { clearStoredSession, getStoredToken, setStoredToken } from '../utils/storage.js'
import { useCustomerSelectionStore } from './customerSelectionStore.js'
import * as authService from '../services/auth.service.js'
import { getApiError } from '../services/api.js'
import { useIntentStore } from './intentStore.js'
import { saveTrackedWorkflow, useWorkflowStore } from './workflowStore.js'
import { useProductSelectionStore } from './productSelectionStore.js'
import { useUiStore } from './uiStore.js'
import { useContextStore } from './contextStore.js'

function clearAccountWorkspace() {
  const user = useAuthStore.getState().user
  saveTrackedWorkflow(user?.id ?? user?._id, null)
  useContextStore.setState({ workspace: null, location: null })
  useIntentStore.getState().clear()
  useWorkflowStore.getState().clear()
  useProductSelectionStore.getState().clearSelection()
  useCustomerSelectionStore.getState().clearSelection()
  useUiStore.getState().setIntentPaletteOpen(false)
}

let initializationPromise = null
let loginSequence = 0

if (typeof window !== 'undefined') {
  window.addEventListener('intentflow:auth-expired', () => {
    useAuthStore.getState().invalidateProtectedSession()
  })
}

export const useAuthStore = create((set, get) => ({
  user: null,
  permissions: [],
  isAuthenticated: false,
  isInitializing: true,
  isLoading: false,
  sessionStatus: 'checking',
  error: null,

  clearError: () => set({ error: null }),

  login: async (credentials) => {
    const sequence = ++loginSequence
    set({ isLoading: true, error: null })
    try {
      const data = await authService.login(credentials)
      if (sequence !== loginSequence) return null
      setStoredToken(data.accessToken)
      clearAccountWorkspace()
      set({
        user: data.user,
        permissions: data.user.permissions || [],
        isAuthenticated: true,
        isLoading: false,
        isInitializing: false,
        sessionStatus: 'authenticated',
        error: null,
      })
      return data.user
    } catch (error) {
      if (sequence !== loginSequence) return null
      set({ isLoading: false, error: getApiError(error), sessionStatus: 'unauthenticated' })
      throw error
    }
  },

  register: async (userData) => {
    set({ isLoading: true, error: null })
    try {
      const user = await authService.register(userData)
      set({ isLoading: false, error: null })
      return user
    } catch (error) {
      set({ isLoading: false, error: getApiError(error) })
      throw error
    }
  },

  initializeAuth: () => {
    if (initializationPromise) return initializationPromise
    const token = getStoredToken()
    if (!token) {
      set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, sessionStatus: 'unauthenticated', error: null })
      return Promise.resolve()
    }
    const sequence = loginSequence
    set({ isInitializing: true, sessionStatus: 'checking', error: null })

    initializationPromise = (async () => {
      try {
        const user = await authService.getCurrentUser()
        if (sequence !== loginSequence || token !== getStoredToken()) return
        set({
          user,
          permissions: user.permissions || [],
          isAuthenticated: true,
          isInitializing: false,
          sessionStatus: 'authenticated',
          error: null,
        })
      } catch (error) {
        if (sequence !== loginSequence || (getStoredToken() && token !== getStoredToken())) return
        const apiError = getApiError(error)
        if (error?.response?.status === 401) {
          clearStoredSession()
          set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, sessionStatus: 'unauthenticated', error: null })
        } else {
          set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, sessionStatus: 'network-error', error: apiError })
        }
      } finally {
        initializationPromise = null
      }
    })()

    return initializationPromise
  },

  refreshCurrentUser: async () => {
    const sequence = loginSequence
    set({ isLoading: true, error: null })
    try {
      const user = await authService.getCurrentUser()
      if (sequence !== loginSequence) return null
      set({ user, permissions: user.permissions || [], isAuthenticated: true, isLoading: false, sessionStatus: 'authenticated', error: null })
      return user
    } catch (error) {
      if (sequence !== loginSequence) return null
      set({ isLoading: false, error: getApiError(error) })
      throw error
    }
  },

  updateName: async (name, signal) => {
    const sequence = loginSequence
    const user = await authService.updateName(name, signal)
    if (sequence !== loginSequence || signal?.aborted) return
    set({ user, permissions: user.permissions || [] })
  },

  changePassword: async (passwords, signal) => {
    const sequence = loginSequence
    await authService.changePassword(passwords, signal)
    if (sequence === loginSequence) get().logout()
  },

  signOut: async () => {
    const sequence = loginSequence
    let localOnly = false
    try {
      await authService.signOut()
    } catch (error) {
      localOnly = error?.response?.status !== 401
    }
    if (sequence !== loginSequence) return null
    get().logout()
    return { localOnly }
  },

  logout: () => {
    loginSequence += 1
    clearAccountWorkspace()
    clearStoredSession()
    set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, isLoading: false, sessionStatus: 'unauthenticated', error: null })
  },

  invalidateProtectedSession: () => {
    const state = get()
    if (!state.isAuthenticated) return
    loginSequence += 1
    clearAccountWorkspace()
    clearStoredSession()
    set({ user: null, permissions: [], isAuthenticated: false, isLoading: false, sessionStatus: 'expired', error: null })
  },
}))
