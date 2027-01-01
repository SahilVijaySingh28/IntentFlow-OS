import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import Team from './Team.jsx'
import AcceptInvite from './AcceptInvite.jsx'
import { fetchMembers, createMember, changeMember, acceptInvite, emailInvite } from '../services/user.service.js'
import { useAuthStore } from '../stores/authStore.js'

vi.mock('../services/user.service.js', () => ({
  fetchMembers: vi.fn(),
  createMember: vi.fn(),
  changeMember: vi.fn(),
  acceptInvite: vi.fn(),
  emailInvite: vi.fn(),
}))
vi.mock('../components/common/SystemStatus.jsx', () => ({ default: () => null }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn() } }))

const member = {
  id: 'member',
  name: 'Test Member',
  email: 'member@example.org',
  role: 'manager',
  status: 'active',
  isActive: true,
  pendingInvite: false,
  version: 3,
}
const admin = { ...member, id: 'admin', name: 'Admin User', email: 'admin@example.org', role: 'admin' }
const token = 'a'.repeat(64)
const password = 'Account-test-1234'

beforeEach(() => {
  vi.resetAllMocks()
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false
  }
  useAuthStore.setState({ user: admin, isAuthenticated: true, isInitializing: false })
  fetchMembers.mockResolvedValue({
    users: [admin, member],
    counts: { active: 2, pending: 0, inactive: 0 },
    pagination: { totalPages: 1, totalRecords: 2 },
  })
})

function click(name) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function select(name, value) {
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } })
}
function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
async function directory() {
  render(
    <MemoryRouter>
      <Team />
    </MemoryRouter>,
  )
  await screen.findByText(member.name)
}

it('keeps self-access read only and confirms the exact version, role and sign-in status', async () => {
  await directory()
  expect(screen.queryByRole('button', { name: 'Manage Admin User' })).not.toBeInTheDocument()
  click('Manage Test Member')
  expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled()
  select('Role', 'employee')
  select('Sign-in access', 'inactive')
  click('Review changes')
  expect(changeMember).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('Manager → Employee')
  changeMember.mockResolvedValue({ user: { ...member, role: 'employee', isActive: false, status: 'inactive' } })
  click('Confirm changes')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(changeMember).toHaveBeenCalledWith(
    member.id,
    { operation: 'update', expectedVersion: 3, role: 'employee', isActive: false },
    expect.any(AbortSignal),
  )
  expect(fetchMembers).toHaveBeenCalledTimes(2)
})

it('defaults to employee invitations and removes the one-time link after closing', async () => {
  await directory()
  click('Add member')
  fill('Full name', 'New user')
  fill('Email address', 'new@example.org')
  createMember.mockResolvedValue({
    user: { ...member, email: 'new@example.org', inviteExpiresAt: '2027-02-01' },
    inviteToken: token,
  })
  click('Create link')
  expect(await screen.findByLabelText('One-time invitation link')).toHaveValue(
    window.location.origin + '/accept-invite#' + token,
  )
  expect(createMember).toHaveBeenCalledWith(
    { method: 'invite', name: 'New user', email: 'new@example.org', role: 'employee' },
    expect.any(AbortSignal),
  )
  click('Done')
  expect(screen.queryByLabelText('One-time invitation link')).not.toBeInTheDocument()
})

it('allows direct account setup and keeps duplicate-email errors inside the dialog', async () => {
  await directory()
  click('Add member')
  fill('Full name', member.name)
  fill('Email address', member.email)
  select('Account setup', 'password')
  fill(/^Password/, password)
  createMember.mockRejectedValue({ response: { status: 409, data: { message: 'Email already taken.' } } })
  click('Create account')
  expect(await screen.findByRole('alert')).toHaveTextContent('Email already taken.')
  expect(createMember.mock.calls[0][0]).toMatchObject({ method: 'password', password })
  expect(screen.getByLabelText('Full name')).toHaveValue(member.name)
})

it('requires confirmation before revoking a link and never offers direct activation for pending accounts', async () => {
  fetchMembers.mockResolvedValue({
    users: [{ ...member, status: 'invited', pendingInvite: true, isActive: false }],
  })
  await directory()
  click('Manage Test Member')
  expect(screen.queryByRole('combobox', { name: 'Sign-in access' })).not.toBeInTheDocument()
  click('Revoke link')
  expect(changeMember).not.toHaveBeenCalled()
  changeMember.mockResolvedValue({ user: { ...member, status: 'revoked', pendingInvite: true } })
  click('Confirm revocation')
  await waitFor(() =>
    expect(changeMember).toHaveBeenCalledWith(
      member.id,
      { operation: 'revoke', expectedVersion: 3 },
      expect.any(AbortSignal),
    ),
  )
})

it('requires matching passwords before accepting the link and returns to sign-in', async () => {
  useAuthStore.setState({ user: null, isAuthenticated: false })
  render(
    <MemoryRouter initialEntries={['/accept-invite#' + token]}>
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvite />} />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>,
  )
  fill('Email address', member.email)
  fill('New password', password)
  fill('Confirm password', password + 'x')
  click('Activate account')
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match')
  expect(acceptInvite).not.toHaveBeenCalled()
  fill('Confirm password', password)
  click('Activate account')
  expect(await screen.findByText('Login page')).toBeInTheDocument()
  expect(acceptInvite).toHaveBeenCalledWith({ email: member.email, password, token })
})

it('requires an explicit email action and keeps the copy option when delivery fails', async () => {
  await directory()
  click('Add member')
  fill('Full name', member.name)
  fill('Email address', member.email)
  createMember.mockResolvedValue({ user: member, inviteToken: token, emailEnabled: true })
  emailInvite.mockRejectedValueOnce({ response: { status: 502 } })
  click('Create link')
  await screen.findByRole('button', { name: 'Email invitation' })
  expect(emailInvite).not.toHaveBeenCalled()
  click('Email invitation')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm delivery')
  expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled()
  click('Email invitation')
  expect(await screen.findByRole('button', { name: 'Email accepted for delivery' })).toBeDisabled()
  expect(emailInvite).toHaveBeenLastCalledWith(member.id, token)
})
