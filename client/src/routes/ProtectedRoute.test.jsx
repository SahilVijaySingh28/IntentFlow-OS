import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import ProtectedRoute from './ProtectedRoute.jsx'
import PermissionRoute from './PermissionRoute.jsx'
import { useAuthStore } from '../stores/authStore.js'

beforeEach(() => {
  useAuthStore.setState({ user: null, permissions: [], isAuthenticated: false, isInitializing: false })
})

describe('route protection', () => {
  it('redirects unauthenticated users to login', () => {
    render(<MemoryRouter initialEntries={['/dashboard']}><Routes><Route element={<ProtectedRoute />}><Route path="/dashboard" element={<div>Protected</div>} /></Route><Route path="/login" element={<div>Login page</div>} /></Routes></MemoryRouter>)
    expect(screen.getByText('Login page')).toBeInTheDocument()
  })

  it('renders permitted protected content', () => {
    useAuthStore.setState({ user: { name: 'Employee' }, permissions: ['orders:read'], isAuthenticated: true, isInitializing: false })
    render(<MemoryRouter initialEntries={['/orders']}><Routes><Route element={<ProtectedRoute />}><Route element={<PermissionRoute allOf={['orders:read']} />}><Route path="/orders" element={<div>Orders page</div>} /></Route></Route></Routes></MemoryRouter>)
    expect(screen.getByText('Orders page')).toBeInTheDocument()
  })
})
