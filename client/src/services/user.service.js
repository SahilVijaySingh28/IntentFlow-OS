import { api } from './api.js'

export async function fetchMembers(params, signal) {
  const { data } = await api.get('/users', { params, signal })
  return data.data
}

export async function createMember(input, signal) {
  const { data } = await api.post('/users', input, { signal })
  return data.data
}

export async function changeMember(id, input, signal) {
  const { data } = await api.patch('/users/' + id, input, { signal })
  return data.data
}

export async function acceptInvite(input) {
  await api.post('/auth/accept-invite', input)
}

export async function emailInvite(id, token) {
  await api.post('/users/' + id + '/invite-email', { token })
}
