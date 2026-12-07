import { api } from './api.js'

export async function fetchAuditEvents(params, signal) {
  const response = await api.get('/audit', { params, signal })
  return response.data.data
}
