import bcrypt from 'bcryptjs'

export function validateRegistrationPassword(password) {
  if (typeof password !== 'string') return 'Password must be a string'
  if (password.length === 0) return 'Password is required'
  const byteLength = new TextEncoder().encode(password).length
  if (password.length < 12) return 'Password must be at least 12 characters'
  if (byteLength > 72) return 'Password must not exceed bcrypt\'s 72-byte limit'
  return null
}

export function validateLoginPassword(password) {
  if (typeof password !== 'string') return 'Password must be a string'
  if (password.length === 0) return 'Password is required'
  if (new TextEncoder().encode(password).length > 72) return 'Password is too long'
  return null
}

export async function hashPassword(password, rounds = 12) {
  if (validateRegistrationPassword(password)) throw new Error('Password does not meet security requirements')
  return bcrypt.hash(password, rounds)
}

export async function verifyPassword(password, passwordHash) {
  if (typeof password !== 'string' || typeof passwordHash !== 'string') return false
  return bcrypt.compare(password, passwordHash)
}

export async function dummyPasswordHash(rounds = 12) {
  return bcrypt.hash('intentflow-unused-dummy-password', rounds)
}
