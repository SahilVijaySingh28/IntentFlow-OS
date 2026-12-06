import { create } from 'zustand'
import { clearStoredSession, getStoredToken, setStoredToken } from '../utils/storage.js'
import * as authService from '../services/auth.service.js'
import { getApiError } from '../services/api.js'
import { useIntentStore } from './intentStore.js'
import { useWorkflowStore } from './workflowStore.js'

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
      useIntentStore.getState().clear()
      useWorkflowStore.getState().clear()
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

    initializationPromise = (async () => {
      const token = getStoredToken()
      if (!token) {
        set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, sessionStatus: 'unauthenticated', error: null })
        return
      }

      try {
        const user = await authService.getCurrentUser()
        set({
          user,
          permissions: user.permissions || [],
          isAuthenticated: true,
          isInitializing: false,
          sessionStatus: 'authenticated',
          error: null,
        })
      } catch (error) {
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
    set({ isLoading: true, error: null })
    try {
      const user = await authService.getCurrentUser()
      set({ user, permissions: user.permissions || [], isAuthenticated: true, isLoading: false, sessionStatus: 'authenticated', error: null })
      return user
    } catch (error) {
      set({ isLoading: false, error: getApiError(error) })
      throw error
    }
  },

  logout: () => {
    loginSequence += 1
    useIntentStore.getState().clear()
    useWorkflowStore.getState().clear()
    clearStoredSession()
    set({ user: null, permissions: [], isAuthenticated: false, isInitializing: false, isLoading: false, sessionStatus: 'unauthenticated', error: null })
  },

  invalidateProtectedSession: () => {
    const state = get()
    if (!state.isAuthenticated) return
    loginSequence += 1
    useIntentStore.getState().clear()
    useWorkflowStore.getState().clear()
    clearStoredSession()
    set({ user: null, permissions: [], isAuthenticated: false, isLoading: false, sessionStatus: 'expired', error: null })
  },
}))
