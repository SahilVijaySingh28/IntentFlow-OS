import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { api as http } from '../../services/api.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IntentCommandBar from './IntentCommandBar.jsx'
import { useAuthStore } from '../../stores/authStore.js'
import { useUiStore } from '../../stores/uiStore.js'
import { MemoryRouter } from 'react-router-dom'
import { useIntentStore } from '../../stores/intentStore.js'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import * as api from '../../services/workflow.service.js'

vi.mock('../../services/workflow.service.js', () => ({
  startWorkflow: vi.fn(), executeWorkflow: vi.fn(), confirmWorkflow: vi.fn(),
}))

const planned = {
  id: 'workflow-1', planVersion: 1, originalIntent: 'Show failed orders', status: 'pending',
  canExecute: true, totalSteps: 1, completedSteps: 0, metrics: { optimizedEstimatedCost: 2 },
  plan: [{ stepId: 'step-1', description: 'Retrieve filtered orders', status: 'pending', requiredPermissions: ['orders:read'] }],
}

function openPalette() {
  useUiStore.getState().setIntentPaletteOpen(true)
  return render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
}

beforeEach(() => {
  useAuthStore.setState({ permissions: ['intents:execute'] })
  useUiStore.setState({ intentPaletteOpen: false })
  useIntentStore.getState().clear()
  useWorkflowStore.getState().clear()
  vi.resetAllMocks()
})

describe('intent command palette', () => {
  it('saves text only, reuses it without execution, and previews with fresh context', async () => {
    const entry = { id: 'item', objective: 'Show failed orders' }
    const requests = vi.spyOn(http, 'request').mockResolvedValue({ data: { data: { requests: [entry], limit: 25 } } })
    try {
      useWorkflowStore.setState({ workflow: {
        ...planned, status: 'completed', plan: [{ ...planned.plan[0], status: 'completed', resultSummary: { verified: true } }],
      } })
      openPalette()
      const input = screen.getByRole('textbox')
      fireEvent.change(input, { target: { value: '  Show failed orders  ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save request' }))
      const list = await screen.findByRole('list', { name: 'Your saved requests' })
      expect(requests).toHaveBeenCalledWith(expect.objectContaining({
        method: 'post', url: '/saved-requests', data: { objective: entry.objective },
      }))
      fireEvent.click(within(list).getByRole('button', { name: entry.objective }))
      expect(input).toHaveValue(entry.objective)
      expect(api.startWorkflow).not.toHaveBeenCalled()
      expect(api.confirmWorkflow).not.toHaveBeenCalled()
      api.startWorkflow.mockResolvedValue({ workflow: planned })
      fireEvent.click(screen.getByRole('button', { name: 'Preview plan' }))
      await waitFor(() => expect(api.startWorkflow).toHaveBeenCalledWith(expect.objectContaining({
        objective: entry.objective, preview: true, context: expect.objectContaining({ previousWorkflowId: null }),
      }), expect.any(AbortSignal)))
    } finally {
      requests.mockRestore()
    }
  })

  it('asks before removing a saved request and keeps drafts editable if saving fails', async () => {
    const entry = { id: 'item', objective: 'Show failed orders' }
    const requests = vi.spyOn(http, 'request')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ data: { data: { requests: [entry], limit: 25 } } })
      .mockResolvedValueOnce({ data: { data: { requests: [], limit: 25 } } })
    try {
      openPalette()
      const input = screen.getByRole('textbox')
      fireEvent.change(input, { target: { value: entry.objective } })
      fireEvent.click(screen.getByRole('button', { name: 'Save request' }))
      await screen.findByRole('alert')
      expect(input).toHaveValue(entry.objective)
      fireEvent.click(screen.getByRole('button', { name: 'Refresh list' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Remove ' + entry.objective }))
      expect(requests).toHaveBeenCalledTimes(2)
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
      await screen.findByText(/keep it in your account/)
      expect(requests).toHaveBeenLastCalledWith(expect.objectContaining({ method: 'delete', url: '/saved-requests/item' }))
    } finally {
      requests.mockRestore()
    }
  })

  it('opens and closes with Escape', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('offers run and preview once an objective is entered', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Run objective' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Preview plan' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Execute workflow' })).not.toBeInTheDocument()
  })

  it('previews on request and displays actual verified results and pending browser state', async () => {
    api.startWorkflow.mockResolvedValue({ status: 'planned', workflow: planned })
    api.executeWorkflow.mockResolvedValue({
      ...planned, canExecute: false, status: 'awaiting_client', completedSteps: 1,
      plan: [{ ...planned.plan[0], status: 'completed', resultSummary: { verified: true, summary: { totalMatchingOrders: 2 } } }],
    })
    openPalette()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Show failed orders' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview plan' }))
    expect(await screen.findByText('orders:read')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Execute workflow' }))
    expect(await screen.findByText('2 matching orders')).toBeInTheDocument()
    expect(screen.getByText(/Waiting for the browser to verify/)).toBeInTheDocument()
    expect(api.executeWorkflow).toHaveBeenCalledWith('workflow-1', 1, expect.any(AbortSignal))
  })

  it('submits a safe objective directly and closes the palette for browser navigation', async () => {
    api.startWorkflow.mockResolvedValue({ workflow: { ...planned, status: 'awaiting_client', canExecute: false } })
    openPalette()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Show failed orders' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run objective' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.startWorkflow).toHaveBeenCalledWith(expect.objectContaining({ objective: 'Show failed orders', preview: false }), expect.any(AbortSignal))
    expect(api.executeWorkflow).not.toHaveBeenCalled()
  })

  it('requires separate approval and execution for a confirmed stock change', async () => {
    const preview = {
      id: 'confirmation-1', status: 'pending', expiresAt: '2026-12-06T19:00:00Z', preview: [{
        stepId: 'step-1', preview: { productId: 'fixture', sku: 'SKU-001', productName: 'Fixture', currentStock: 20, proposedStock: 70, operation: 'increase', quantity: 50, recordVersion: 3 },
      }],
    }
    const waiting = { ...planned, status: 'awaiting_confirmation', canExecute: false, canConfirm: true, confirmation: preview }
    useWorkflowStore.setState({ workflow: waiting })
    api.confirmWorkflow.mockResolvedValue({ ...waiting, status: 'pending', canExecute: true, canConfirm: false, confirmation: { ...preview, status: 'approved' } })
    openPalette()
    expect(screen.getByText('Stock changes from 20 to 70 units.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /execute/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approve change' }))
    await screen.findByRole('button', { name: 'Execute approved change' })
    expect(api.executeWorkflow).not.toHaveBeenCalled()
    expect(api.confirmWorkflow).toHaveBeenCalledWith(waiting.id, { confirmationId: preview.id, planVersion: 1, decision: 'approve' }, expect.any(AbortSignal))
  })

  it('discards a previous account’s in-flight plan when the session is cleared', async () => {
    let resolvePlan
    api.startWorkflow.mockImplementation(() => new Promise((resolve) => { resolvePlan = resolve }))
    const request = useWorkflowStore.getState().start('Show failed orders', {})
    const signal = api.startWorkflow.mock.calls[0][1]
    useAuthStore.getState().logout()
    expect(signal.aborted).toBe(true)
    resolvePlan({ status: 'planned', workflow: planned })
    await request
    await waitFor(() => expect(useWorkflowStore.getState().workflow).toBeNull())
  })
})
