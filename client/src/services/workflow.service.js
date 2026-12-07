import { api } from './api.js'

export async function planWorkflow(input, signal) {
  const response = await api.post('/workflows/plan', input, { signal, timeout: 30_000 })
  return response.data.data
}

export async function confirmWorkflow(id, input, signal) {
  const response = await api.post(`/workflows/${id}/confirm`, input, { signal })
  return response.data.data.workflow
}

export async function executeWorkflow(id, planVersion, signal) {
  const response = await api.post(`/workflows/${id}/execute`, { planVersion }, { signal, timeout: 45_000 })
  return response.data.data.workflow
}

export async function fetchWorkflow(id, signal) {
  const response = await api.get(`/workflows/${id}`, { signal })
  return response.data.data.workflow
}

export async function fetchWorkflows(params, signal) {
  const filters = Object.fromEntries(Object.entries(params).filter(([, value]) => value != null && value !== ''))
  const response = await api.get('/workflows', { params: filters, signal })
  return response.data.data
}

export async function cancelWorkflow(id, signal) {
  const response = await api.post(`/workflows/${id}/cancel`, {}, { signal })
  return response.data.data.workflow
}

export async function claimBrowserExport(id, stepId, input, signal) {
  const response = await api.post(`/workflows/${id}/steps/${stepId}/claim`, input, { signal })
  return response.data.data.claim
}

export async function acknowledgeBrowserCommand(id, stepId, input, signal) {
  const response = await api.post(`/workflows/${id}/steps/${stepId}/acknowledge`, input, { signal, timeout: 45_000 })
  return response.data.data.workflow
}

export async function startWorkflow(input, signal) {
  const response = await api.post('/workflows/start', input, { signal, timeout: 45_000 })
  return response.data.data
}

export async function clarifyWorkflow(id, input, signal) {
  const response = await api.post(`/workflows/${id}/clarify`, input, { signal, timeout: 45_000 })
  return response.data.data.workflow
}

export async function resumeWorkflow(id, input, signal) {
  const response = await api.post(`/workflows/${id}/resume`, input, { signal, timeout: 45_000 })
  return response.data.data.workflow
}

export async function fetchReconciliation(id, signal) {
  const response = await api.get(`/workflows/${id}/reconciliation`, { signal })
  return response.data.data.reconciliation
}
