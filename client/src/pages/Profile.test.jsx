import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Profile from './Profile.jsx'
import { useAuthStore } from '../stores/authStore.js'
import * as auth from '../services/auth.service.js'

vi.mock('../services/auth.service.js', () => ({
  updateName: vi.fn(),
  changePassword: vi.fn(),
  fetchSessions: vi.fn(),
  revokeSessions: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const user = {
  name: 'Test User',
  id: 'me',
  role: 'employee',
  email: 'test@example.org',
  isActive: true,
  permissions: ['orders:read'],
}
const here = {
  id: 'here',
  device: 'Chrome on Windows',
  current: true,
  signedInAt: '2026-01-02',
  expiresAt: '2026-01-03',
}
const other = { ...here, id: 'other', device: 'Safari on iOS', current: false }

beforeEach(() => {
  vi.resetAllMocks()
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false
  }
  useAuthStore.setState({ user, permissions: user.permissions, isAuthenticated: true, isInitializing: false })
  sessionStorage.setItem('intentflow.accessToken', 'example-token')
  auth.fetchSessions.mockResolvedValue([here, other])
})
afterEach(() => sessionStorage.clear())

async function open() {
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByText('This session')
}
function click(name) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it('edits only the display name and updates the active account', async () => {
  await open()
  auth.updateName.mockResolvedValue({ ...user, name: 'Nia Shah' })
  click('Edit name')
  fill('Display name', '  Nia Shah  ')
  click('Save name')
  expect(await screen.findByRole('heading', { name: 'Nia Shah' })).toBeInTheDocument()
  expect(auth.updateName).toHaveBeenCalledWith('Nia Shah', expect.any(AbortSignal))
  expect(useAuthStore.getState().user.name).toBe('Nia Shah')
})

it('validates passwords and sends only the current and new password, then clears the local session', async () => {
  await open()
  click('Change password')
  const button = 'Change password and sign out'
  fill('Current password', 'original-password')
  fill('New password', 'new-example-password')
  fill('Confirm new password', 'different')
  click(button)
  expect(screen.getByRole('alert')).toHaveTextContent('do not match')
  expect(auth.changePassword).not.toHaveBeenCalled()
  fill('Confirm new password', 'new-example-password')
  auth.changePassword.mockRejectedValueOnce({ response: { status: 400, data: { message: 'Incorrect password' } } })
  click(button)
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password')
  expect(useAuthStore.getState().isAuthenticated).toBe(true)
  fill('Current password', 'correct-password')
  click(button)
  expect(await screen.findByText('Login page')).toBeInTheDocument()
  expect(auth.changePassword).toHaveBeenLastCalledWith(
    { currentPassword: 'correct-password', newPassword: 'new-example-password' },
    expect.any(AbortSignal),
  )
  expect(sessionStorage.getItem('intentflow.accessToken')).toBeNull()
})

it('confirms a single remote sign-out before reloading the session list', async () => {
  await open()
  click(/Sign out of Safari/)
  click('Cancel')
  expect(auth.revokeSessions).not.toHaveBeenCalled()
  click(/Sign out of Safari/)
  auth.fetchSessions.mockResolvedValue([here])
  click('End session')
  await waitFor(() => expect(auth.fetchSessions).toHaveBeenCalledTimes(2))
  expect(auth.revokeSessions).toHaveBeenCalledWith('other', expect.any(AbortSignal))
  expect(await screen.findByText('This session')).toBeInTheDocument()
  expect(screen.queryByText('Safari on iOS')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Sign out other sessions' })).not.toBeInTheDocument()
})

it('keeps the current session when signing out all others', async () => {
  await open()
  click('Sign out other sessions')
  click('Sign out others')
  await waitFor(() => expect(auth.revokeSessions).toHaveBeenCalledWith('others', expect.any(AbortSignal)))
  expect(auth.signOut).not.toHaveBeenCalled()
  expect(useAuthStore.getState().isAuthenticated).toBe(true)
})

it('still clears local credentials when the server cannot confirm sign-out', async () => {
  await open()
  auth.signOut.mockRejectedValue(new Error('offline'))
  click('Sign out of this session')
  click('Sign out')
  expect(await screen.findByText('Login page')).toBeInTheDocument()
  expect(auth.signOut).toHaveBeenCalledOnce()
  expect(sessionStorage.getItem('intentflow.accessToken')).toBeNull()
})
