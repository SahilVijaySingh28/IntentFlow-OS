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

export async function updateName(name, signal) {
  const { data } = await api.patch('/auth/me', { name }, { signal })
  return data.data.user
}

export async function changePassword(passwords, signal) {
  await api.post('/auth/change-password', passwords, { signal })
}

export async function fetchSessions(_params, signal) {
  const { data } = await api.get('/auth/sessions', { signal })
  return data.data.sessions
}

export async function revokeSessions(id, signal) {
  await api.delete('/auth/sessions/' + encodeURIComponent(id), { signal })
}

export async function signOut() {
  await api.post('/auth/logout', {})
}

export async function requestReset(email) {
  await api.post('/auth/forgot-password', { email })
}

export async function resetPassword(token, newPassword) {
  await api.post('/auth/reset-password', { token, newPassword })
}
