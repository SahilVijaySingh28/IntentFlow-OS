import { afterEach, describe, expect, it } from 'vitest'
import { api } from './api.js'
import { clearStoredSession, setStoredToken } from '../utils/storage.js'

afterEach(clearStoredSession)

describe('API bearer token scope', () => {
  it('attaches the token only to requests inside the configured API origin and path', async () => {
    setStoredToken('local-test-token')
    const adapter = async (config) => ({ status: 200, statusText: 'OK', data: null, headers: {}, config })
    const approved = new URL(api.defaults.baseURL, window.location.origin)
    const authorized = await api.get('/orders', { adapter })
    expect(authorized.config.headers.get('Authorization')).toBe('Bearer local-test-token')

    for (const url of ['//other.example/api/orders', 'https://other.example/api/orders', `${approved.href}-other/orders`]) {
      const request = await api.get(url, { adapter })
      expect(request.config.headers.get('Authorization')).toBeUndefined()
    }
  })
})
