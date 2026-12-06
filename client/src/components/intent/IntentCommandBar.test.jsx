import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IntentCommandBar from './IntentCommandBar.jsx'
import { useAuthStore } from '../../stores/authStore.js'
import { useUiStore } from '../../stores/uiStore.js'
import { MemoryRouter } from 'react-router-dom'
import { useIntentStore } from '../../stores/intentStore.js'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import * as api from '../../services/workflow.service.js'

vi.mock('../../services/workflow.service.js', () => ({
  planWorkflow: vi.fn(), executeWorkflow: vi.fn(), confirmWorkflow: vi.fn(),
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
  it('opens and closes with Escape', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps interpretation available before a workflow has been planned', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('button', { name:'Interpret intent' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Plan workflow' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Execute workflow' })).not.toBeInTheDocument()
  })

  it('plans on submit and displays actual verified results and pending browser state', async () => {
    api.planWorkflow.mockResolvedValue({ status: 'planned', workflow: planned })
    api.executeWorkflow.mockResolvedValue({
      ...planned, canExecute: false, status: 'awaiting_client', completedSteps: 1,
      plan: [{ ...planned.plan[0], status: 'completed', resultSummary: { verified: true, summary: { totalMatchingOrders: 2 } } }],
    })
    openPalette()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Show failed orders' } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan workflow' }))
    expect(await screen.findByText('orders:read')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Execute workflow' }))
    expect(await screen.findByText('2 matching orders')).toBeInTheDocument()
    expect(screen.getByText(/Waiting for the browser to verify/)).toBeInTheDocument()
    expect(api.executeWorkflow).toHaveBeenCalledWith('workflow-1', 1, expect.any(AbortSignal))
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
    api.planWorkflow.mockImplementation(() => new Promise((resolve) => { resolvePlan = resolve }))
    const request = useWorkflowStore.getState().plan('Show failed orders', {})
    const signal = api.planWorkflow.mock.calls[0][1]
    useAuthStore.getState().logout()
    expect(signal.aborted).toBe(true)
    resolvePlan({ status: 'planned', workflow: planned })
    await request
    await waitFor(() => expect(useWorkflowStore.getState().workflow).toBeNull())
  })
})
