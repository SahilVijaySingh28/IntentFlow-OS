import axios from 'axios'
import { clearStoredSession, getStoredToken } from '../utils/storage.js'

export const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api')).replace(/\/$/, ''),
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = getStoredToken()
  if (token) {
    const allowed = new URL(api.defaults.baseURL, window.location.origin)
    const target = new URL(api.getUri(config), window.location.origin)
    if (target.origin === allowed.origin && (target.pathname === allowed.pathname || target.pathname.startsWith(`${allowed.pathname}/`))) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = String(error?.config?.url || '')
    const sentToken = error?.config?.headers?.Authorization
    const currentToken = getStoredToken()
    if (error?.response?.status === 401 && !url.includes('/auth/login') && (!currentToken || sentToken === `Bearer ${currentToken}`)) {
      clearStoredSession()
      window.dispatchEvent(new CustomEvent('intentflow:auth-expired'))
    }
    return Promise.reject(error)
  },
)

export function getApiError(error) {
  if (error?.code === 'ERR_CANCELED') return { code: 'REQUEST_CANCELLED', message: 'The request was cancelled.' }
  if (['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)) return { code: 'REQUEST_TIMEOUT', message: 'The backend took too long to respond. Check the workflow status before resubmitting an objective.' }
  if (!error?.response) return { code: 'NETWORK_ERROR', message: 'Unable to connect to your workspace. Check your connection and try again.' }

  const status = error.response.status
  const data = error.response.data || {}
  const messages = {
    400: data.message || 'The submitted information is invalid.',
    401: data.message || 'Your session is invalid or has expired.',
    403: data.message || 'You do not have permission to perform this action.',
    404: data.message || 'The requested resource was not found.',
    409: data.message || 'The operation conflicts with existing data.',
    429: data.message || 'Too many attempts. Try again later.',
    500: 'The server could not complete the request.',
    502: 'Your workspace is temporarily unavailable. Wait a moment and try again.',
    503: data.code === 'EMAIL_DISABLED' ? data.message : 'The backend or database is temporarily unavailable.',
    504: 'The backend took too long to respond. Check the workflow status before resubmitting an objective.',
  }
  return { code: data.code || `HTTP_${status}`, message: messages[status] || data.message || 'The request could not be completed.' }
}
