import { api } from './api.js'

export async function fetchDashboardOverview(params, signal) {
  const response = await api.get('/dashboard/overview', { params, signal })
  return response.data.data
}
