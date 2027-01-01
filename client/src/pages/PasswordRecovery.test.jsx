import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import PasswordRecovery from './PasswordRecovery.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { requestReset, resetPassword } from '../services/auth.service.js'

vi.mock('../services/auth.service.js', () => ({ requestReset: vi.fn(), resetPassword: vi.fn() }))
vi.mock('../components/common/SystemStatus.jsx', () => ({ default: () => null }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn() } }))

const token = '1'.repeat(64)
const password = 'a-different-password'
function open(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/forgot-password" element={<PasswordRecovery />} />
        <Route path="/reset-password" element={<PasswordRecovery reset />} />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}
function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
function submit(name = 'Reset password') {
  fireEvent.click(screen.getByRole('button', { name }))
}
beforeEach(() => {
  vi.resetAllMocks()
  useAuthStore.setState({ isAuthenticated: false, isInitializing: false, user: null })
})

it('handles disabled email and then shows a generic recovery response', async () => {
  open('/forgot-password')
  requestReset.mockRejectedValueOnce({
    response: { status: 503, data: { code: 'EMAIL_DISABLED', message: 'Contact your admin.' } },
  })
  fill('Email address', 'person@example.org')
  submit('Send reset link')
  expect(await screen.findByRole('alert')).toHaveTextContent('Contact your admin.')
  submit('Send reset link')
  expect(await screen.findByText('Check your inbox')).toBeInTheDocument()
  expect(requestReset).toHaveBeenCalledWith('person@example.org')
  expect(screen.getByText(/If your email matches/)).toBeInTheDocument()
})

it('accepts the token only from the URL fragment and checks matching passwords', async () => {
  open('/reset-password#' + token)
  fill('New password', password)
  fill('Confirm new password', 'mismatch')
  submit()
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match')
  expect(resetPassword).not.toHaveBeenCalled()
  fill('Confirm new password', password)
  submit()
  expect(await screen.findByText('Login page')).toBeInTheDocument()
  expect(resetPassword).toHaveBeenCalledWith(token, password)
})

it('rejects missing fragments and offers another request', () => {
  open('/reset-password?token=' + token)
  expect(screen.getByText('Link unavailable')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password')
  expect(resetPassword).not.toHaveBeenCalled()
})

it('retires the form if the server rejects an expired link', async () => {
  open('/reset-password#' + token)
  resetPassword.mockRejectedValueOnce({ response: { status: 400, data: { code: 'INVALID_RESET' } } })
  fill('New password', password)
  fill('Confirm new password', password)
  submit()
  expect(await screen.findByText('Link unavailable')).toBeInTheDocument()
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
})
