import { api } from './api.js'

export async function interpretIntent(objective, context, signal) {
  const response = await api.post('/intents/interpret', { objective, context }, { signal })
  return response.data.data
}

export async function fetchIntentCapabilities(signal) {
  const response = await api.get('/intents/capabilities', { signal })
  return response.data.data.actions
}
