import { api } from './api.js'

export async function fetchDashboardOverview(params, signal) {
  const cleanParams = Object.fromEntries(
    Object.entries(params || {}).filter(([key, value]) => {
      if (key === 'startDate' || key === 'endDate') return value !== '' && value !== null && value !== undefined
      return value !== '' && value !== null && value !== undefined
    }),
  )
  if (cleanParams.range !== 'custom') {
    delete cleanParams.startDate
    delete cleanParams.endDate
  }
  const response = await api.get('/dashboard/overview', { params: cleanParams, signal })
  return response.data.data
}
