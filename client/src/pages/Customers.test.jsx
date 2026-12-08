import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Customers from './Customers.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { useCustomerSelectionStore } from '../stores/customerSelectionStore.js'
import { captureApplicationContext } from '../stores/contextStore.js'
import * as service from '../services/customer.service.js'

vi.mock('../services/customer.service.js', () => ({
  fetchCustomers: vi.fn(), fetchCustomer: vi.fn(), fetchCustomerOrders: vi.fn(),
  fetchCustomerActivity: vi.fn(), compareCustomers: vi.fn(), saveCustomer: vi.fn(),
}))

const admin = [
  'customers:read', 'customers:read_sensitive', 'customers:orders:read', 'customers:activity:read', 'customers:compare',
  'orders:read', 'analytics:read', 'customers:create', 'customers:update', 'customers:status:update', 'intents:execute',
]
const first = { id: '507f1f77bcf86cd799439011', customerCode: 'IFC-0001', name: 'Test Customer', city: 'Delhi', state: 'Delhi', country: 'India',
  status: 'active', customerSince: '2026-01-01T00:00:00.000Z', expectedVersion: 2 }
const second = { ...first, id: '507f1f77bcf86cd799439012', customerCode: 'IFC-0002', name: 'Other Customer' }

function Capture() {
  const location = useLocation()
  return <output aria-label="Context">{JSON.stringify(captureApplicationContext(location, 'actor', [], null))}</output>
}

function view(path = '/customers') {
  return render(<MemoryRouter initialEntries={[path]}><Customers /><Capture /></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  useAuthStore.setState({ user: { id: 'actor' }, permissions: admin })
  useCustomerSelectionStore.getState().clearSelection()
  service.fetchCustomers.mockImplementation(async (query) => ({
    customers: [first, second], summary: { totalMatchingCustomers: 30, activeCustomers: 30, inactiveCustomers: 0 },
    pagination: { page: query.page, limit: 20, totalRecords: 30, totalPages: 2 },
  }))
  service.fetchCustomer.mockResolvedValue({ ...first, email: 'customer@fixture.example', phone: '+91234567890' })
})

describe('Customer workspace', () => {
  it('renders paged profiles and restores and resets URL filters', async () => {
    view('/customers?status=active&page=2')
    expect(await screen.findByText('IFC-0001')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
    expect(screen.getByLabelText('Customer status')).toHaveValue('active')
    fireEvent.change(screen.getByRole('textbox', { name: 'City' }), { target: { value: 'Delhi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument()
    expect(service.fetchCustomers).toHaveBeenLastCalledWith(expect.objectContaining({ city: 'Delhi', page: 1 }), expect.any(AbortSignal))
  })

  it('hides employee restricted data and operations even if a service leaks a contact field', async () => {
    useAuthStore.setState({ permissions: ['customers:read', 'orders:read'] })
    view('/customers?customerId=' + first.id)
    const drawer = screen.getByRole('dialog', { name: 'Customer details' })
    expect(await within(drawer).findByRole('heading', { name: first.name })).toBeInTheDocument()
    for (const button of ['Order history', 'Purchasing activity', 'Edit customer', 'Deactivate customer']) {
      expect(within(drawer).queryByRole('button', { name: button })).not.toBeInTheDocument()
    }
    expect(within(drawer).queryByText('customer@fixture.example')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add customer' })).not.toBeInTheDocument()
  })

  it('uses authoritative conflict responses and refreshes the profile', async () => {
    service.saveCustomer.mockRejectedValue({ response: { status: 409, data: { code: 'CUSTOMER_STATE_CONFLICT', message: 'This customer changed.' } } })
    view('/customers?customerId=' + first.id)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit customer' }))
    const editor = screen.getByRole('dialog', { name: 'Edit customer' })
    fireEvent.change(within(editor).getByLabelText('city'), { target: { value: 'Pune' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Review changes' }))
    fireEvent.click(within(editor).getByRole('button', { name: 'Confirm and save' }))
    expect(await within(editor).findByRole('alert')).toHaveTextContent('This customer changed.')
    expect(service.saveCustomer).toHaveBeenCalledWith({ id: first.id, operation: 'edit', input: { city: 'Pune', expectedVersion: 2 } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Reload customer' }))
    await waitFor(() => expect(service.fetchCustomer).toHaveBeenCalledTimes(2))
  })

  it('compares in selection order and clears selection on logout', async () => {
    service.compareCustomers.mockResolvedValue({
      customerIds: [second.id, first.id], customers: [
        { customer: second, totalOrders: 2, realizedSalesPaise: 300, topProducts: [] },
        { customer: first, totalOrders: 0, realizedSalesPaise: 0, topProducts: [] },
      ], leaders: { totalOrders: [second.id] },
    })
    const rendered = view()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select Other Customer' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Test Customer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare selected' }))
    const region = screen.getByRole('region', { name: 'Customer comparison' })
    const headers = await within(region).findAllByRole('columnheader')
    expect(headers.map((header) => header.textContent)).toEqual(['Metric', expect.stringMatching(/^Other Customer/), expect.stringMatching(/^Test Customer/)])
    expect(JSON.parse(screen.getByLabelText('Context').textContent).selectedCustomerIds).toEqual([second.id, first.id])
    rendered.unmount()
    useAuthStore.getState().logout()
    expect(useCustomerSelectionStore.getState().selectedIds).toEqual([])
  })
})
