const TOKEN_KEY = 'intentflow.accessToken'

export function getStoredToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) } catch { return null }
}

export function setStoredToken(token) {
  try { if (token) sessionStorage.setItem(TOKEN_KEY, token); else sessionStorage.removeItem(TOKEN_KEY) } catch {}
}

export function clearStoredSession() {
  try { sessionStorage.removeItem(TOKEN_KEY) } catch {}
}
