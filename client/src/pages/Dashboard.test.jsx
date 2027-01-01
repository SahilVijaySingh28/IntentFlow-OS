import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Dashboard from './Dashboard.jsx'

vi.mock('../hooks/useWorkspaceState.js', () => ({ useWorkspaceObservation: () => {} }))
vi.mock('../hooks/useDashboard.js', () => ({
  useDashboard: () => ({
    filters: { range: 'last_7_days' },
    data: {
      range: { label: 'Last 7 days' },
      summary: {
        orders: {
          total: 100,
          statuses: { failed: 4 },
          failedOrderRatePercent: 4,
          comparison: { availability: 'available', percentageChange: 20 },
        },
      },
    },
  }),
}))

it('keeps the order volume change separate from the failed-order rate', () => {
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  )
  const cards = within(screen.getByRole('region', { name: 'Key performance indicators' }))
  const volume = cards.getByText('Total orders').closest('article')
  const rate = cards.getByText('Failed-order rate').closest('article')
  expect(volume).toHaveTextContent('+20.0% vs prior period')
  expect(rate).toHaveTextContent('4.0%')
  expect(rate).toHaveTextContent('4 failed orders')
  expect(rate).not.toHaveTextContent('vs prior period')
})
