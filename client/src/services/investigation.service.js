import { api } from './api.js'

export async function fetchInvestigation(query, signal) {
  return (await api.post('/analytics/investigate', query, { signal })).data.data
}

export async function fetchInvestigationResult(reference, signal) {
  return (await api.get('/analytics/results/' + encodeURIComponent(reference), { signal })).data.data
}
