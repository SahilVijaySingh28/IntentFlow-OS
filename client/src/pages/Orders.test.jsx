import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import Orders from './Orders.jsx'

const hookState = vi.hoisted(() => ({
  setFilters: vi.fn(),
  updateFilters: vi.fn(),
  refresh: vi.fn(),
  openDetail: vi.fn(),
  closeDetail: vi.fn(),
}))

vi.mock('../hooks/useOrders.js', () => ({
  useOrders: () => ({
    filters: { search:'', status:'', paymentStatus:'', failureCode:'', range:'', page:1 },
    updateFilters: hookState.updateFilters,
    data: { orders: [], pagination: { page:1, limit:20, totalRecords:0, totalPages:0 }, summary: { totalMatchingOrders:0, matchingFailedOrders:0, matchingPendingOrders:0, matchingOrderValuePaise:0 } },
    loading: false,
    error: null,
    detail: null,
    detailLoading: false,
    detailError: null,
    openDetail: hookState.openDetail,
    closeDetail: hookState.closeDetail,
    refresh: hookState.refresh,
    selectedIds: new Set(),
    toggleSelected: vi.fn(),
  }),
}))

vi.mock('../hooks/usePermissions.js', () => ({
  usePermissions: () => ({ hasPermission: () => false }),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Orders page', () => {
  it('renders an empty matching-order state', () => {
    render(<MemoryRouter><Orders /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: 'Orders' })).toBeTruthy()
    expect(screen.getByText('No matching orders.')).toBeTruthy()
  })
})
