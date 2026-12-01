import { api } from './api.js'

export async function login(credentials, signal) {
  const response = await api.post('/auth/login', credentials, { signal })
  return response.data.data
}

export async function register(userData, signal) {
  const response = await api.post('/auth/register', userData, { signal })
  return response.data.data.user
}

export async function getCurrentUser(signal) {
  const response = await api.get('/auth/me', { signal })
  return response.data.data.user
}
