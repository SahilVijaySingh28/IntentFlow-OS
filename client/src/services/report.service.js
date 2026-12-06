import { api } from './api.js'

export async function generateReport(input) {
  const response = await api.post('/reports/generate', input)
  return response.data.data.report
}

export async function fetchReports(params, signal) {
  const cleanParams = Object.fromEntries(Object.entries(params || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined))
  const response = await api.get('/reports', { params: cleanParams, signal })
  return response.data.data
}

export async function fetchReport(reportId, signal) {
  const response = await api.get(`/reports/${reportId}`, { signal })
  return response.data.data.report
}
