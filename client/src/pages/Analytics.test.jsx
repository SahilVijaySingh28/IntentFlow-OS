import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Analytics from './Analytics.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { useContextStore, captureApplicationContext } from '../stores/contextStore.js'
import * as analytics from '../services/investigation.service.js'
import * as reports from '../services/report.service.js'
import * as exporter from '../utils/reportExport.js'

vi.mock('../services/investigation.service.js', () => ({ fetchInvestigation: vi.fn(), fetchInvestigationResult: vi.fn() }))
vi.mock('../services/report.service.js', () => ({ generateReport: vi.fn() }))
vi.mock('../utils/reportExport.js', () => ({ downloadReportCsv: vi.fn() }))
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => children,
  BarChart: ({ data, children }) => <div data-testid="chart" data-points={JSON.stringify(data)}>{children}</div>,
  Bar: () => null, CartesianGrid: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}))

const id = '507f1f77bcf86cd799439011'
const reference = id + ':step-1'
const employee = ['analytics:read', 'orders:read', 'inventory:read', 'customers:read']
const manager = [...employee, 'customers:orders:read', 'customers:activity:read', 'reports:generate', 'reports:read_own', 'reports:download', 'intents:execute']
const query = { investigationType: 'order_failure_impact', filters: { range: 'last_30_days' }, limit: 10 }
const empty = {
  query, scope: { label: 'Last 30 days', timezone: 'Asia/Kolkata' }, generatedAt: '2026-12-07T08:00:00.000Z',
  summary: { totalOrders: 0, failedOrders: 0, failureRatePercent: null }, limitations: ['Recorded failure categories describe order history.'],
  tables: [{ key: 'failedOrders', total: 0, rows: [] }],
}
const fixture = {
  ...empty, summary: { totalOrders: 9, failedOrders: 3, attemptedValuePaise: 1000 },
  tables: [{ key: 'failedOrders', total: 3, rows: [{ orderId: id, orderNumber: 'ORDER-001', failureCode: 'PAYMENT_TIMEOUT' }] },
    { key: 'failureTrend', total: 2, rows: [{ bucket: '2026-12-03', count: 2 }, { bucket: '2026-12-02', count: 1 }] }],
}

function view(path = '/analytics') {
  return render(<MemoryRouter initialEntries={[path]}><Analytics /></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  useAuthStore.setState({ user: { id: 'manager-fixture' }, permissions: manager })
  useContextStore.setState({ workspace: null })
  analytics.fetchInvestigation.mockImplementation(async (request) => ({ ...empty, query: { ...query, ...request } }))
})

afterEach(() => {
  useContextStore.setState({ workspace: null })
})

describe('Business Analytics', () => {
  it('renders real table counts, related record links and chronological chart buckets', async () => {
    analytics.fetchInvestigation.mockResolvedValue(fixture)
    view()
    expect(await screen.findByRole('heading', { name: 'Business Analytics' })).toBeInTheDocument()
    const orders = await screen.findByRole('region', { name: 'Matching failed orders' })
    expect(within(orders).getByText('Showing 1 of 3')).toBeInTheDocument()
    expect(within(orders).getByRole('link', { name: 'ORDER-001' })).toHaveAttribute('href', '/orders?orderId=' + id)
    expect(JSON.parse(screen.getByTestId('chart').dataset.points)).toEqual([{ name: '2026-12-02', value: 1 }, { name: '2026-12-03', value: 2 }])
  })

  it('validates filters and starts the selected investigation after submission', async () => {
    view()
    expect(await screen.findByText('No matching results.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Investigation', { exact: true }), { target: { value: 'product_performance' } })
    fireEvent.change(screen.getByLabelText('Product ID'), { target: { value: 'bad id' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run investigation' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid customer or product ID.')
    fireEvent.change(screen.getByLabelText('Product ID'), { target: { value: id } })
    fireEvent.change(screen.getByLabelText('Rank products by'), { target: { value: 'unitsSold' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run investigation' }))
    await waitFor(() => expect(analytics.fetchInvestigation).toHaveBeenLastCalledWith(expect.objectContaining({
      investigationType: 'product_performance', filters: { productId: id, rankBy: 'unitsSold', range: 'last_30_days' },
    }), expect.any(AbortSignal)))
  })

  it('hides customer investigations and prevents unauthorized deep-link requests', () => {
    useAuthStore.setState({ user: { id: 'employee-fixture' }, permissions: employee })
    view('/analytics?type=customer_segments')
    expect(screen.getByRole('alert')).toHaveTextContent('additional business-data permissions')
    expect(screen.queryByRole('option', { name: 'Customer segmentation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate .*report/i })).not.toBeInTheDocument()
    expect(analytics.fetchInvestigation).not.toHaveBeenCalled()
  })

  it('ignores late requests after a new URL-backed investigation', async () => {
    let completeStale
    analytics.fetchInvestigation.mockReturnValueOnce(new Promise((resolve) => { completeStale = resolve }))
    view()
    expect(screen.getByRole('status')).toHaveTextContent('Loading investigation')
    fireEvent.change(screen.getByLabelText('Investigation', { exact: true }), { target: { value: 'product_performance' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run investigation' }))
    expect(await screen.findByRole('heading', { name: 'Product performance' })).toBeInTheDocument()
    await act(async () => completeStale(fixture))
    expect(screen.queryByText('ORDER-001')).not.toBeInTheDocument()
  })

  it('captures only the loaded verified reference, exports it, and clears it on logout', async () => {
    analytics.fetchInvestigationResult.mockResolvedValue({ ...fixture, reference })
    reports.generateReport.mockResolvedValue({ id, reportNumber: 'IFR-STEP16', format: 'csv' })
    const mounted = view('/analytics?result=' + reference)
    fireEvent.click(await screen.findByRole('button', { name: 'Export CSV', exact: true }))
    expect(await screen.findByRole('link', { name: 'Open IFR-STEP16' })).toBeInTheDocument()
    expect(reports.generateReport).toHaveBeenCalledWith({
      reportType: 'order_failure_analysis', format: 'csv', filters: { investigation: query, snapshotRef: reference },
    })
    expect(exporter.downloadReportCsv).toHaveBeenCalled()
    const observed = useContextStore.getState().workspace
    const context = captureApplicationContext({ pathname: '/analytics', search: '', key: observed.key }, 'manager-fixture', [], null)
    expect(context).toMatchObject({ activeInvestigationRef: reference, currentInvestigation: query })
    expect(captureApplicationContext({ pathname: '/analytics', search: '', key: observed.key }, 'other', [], null).activeInvestigationRef).toBeNull()
    mounted.unmount()
    useAuthStore.getState().logout()
    expect(useContextStore.getState().workspace).toBeNull()
  })
})
