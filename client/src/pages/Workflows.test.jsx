import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Workflows from './Workflows.jsx'
import * as service from '../services/workflow.service.js'
import { useAuthStore } from '../stores/authStore.js'
import { useIntentStore } from '../stores/intentStore.js'
import { useUiStore } from '../stores/uiStore.js'

vi.mock('../services/workflow.service.js', () => ({
  fetchWorkflows: vi.fn(), fetchWorkflow: vi.fn(), confirmWorkflow: vi.fn(),
  executeWorkflow: vi.fn(), cancelWorkflow: vi.fn(), clarifyWorkflow: vi.fn(), resumeWorkflow: vi.fn(),
}))
vi.mock('../components/intent/WorkflowPanel.jsx', () => ({
  default: ({ workflow }) => <div>Plan for {workflow.id}</div>,
}))
vi.mock('../components/intent/WorkflowDetails.jsx', () => ({
  default: ({ workflow }) => <div>Details for {workflow.id}</div>,
}))

it('opens only the visible request text as a draft and skips redacted objectives', async () => {
  const originalIntent = 'Show failed orders'
  const permissions = useAuthStore.getState().permissions
  useAuthStore.setState({ permissions: ['intents:execute'] })
  service.fetchWorkflows.mockResolvedValue({
    workflows: [
      { id: 'one', originalIntent, status: 'completed' },
      { id: 'two', originalIntent: 'Customer objective', status: 'completed' },
    ],
    pagination: { totalPages: 1 },
  })
  try {
    render(<MemoryRouter initialEntries={['/workflows']}><Workflows /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Reuse' }))
    expect(useIntentStore.getState()).toMatchObject({ objective: originalIntent, reused: true })
    expect(useUiStore.getState().intentPaletteOpen).toBe(true)
    expect(service.executeWorkflow).not.toHaveBeenCalled()
    expect(service.confirmWorkflow).not.toHaveBeenCalled()
  } finally {
    useIntentStore.getState().clear()
    useUiStore.setState({ intentPaletteOpen: false })
    useAuthStore.setState({ permissions })
  }
})

it('opens and reopens both workflow panels without duplicate sibling keys', async () => {
  const id = '6b16df0705ee1d6f66839feb'
  const workflow = { id, originalIntent: 'Show failed orders', status: 'completed',
    completedSteps: 2, totalSteps: 2, createdAt: '2026-12-07T12:00:00Z' }
  service.fetchWorkflows.mockResolvedValue({ workflows: [workflow], pagination: { totalPages: 1 } })
  service.fetchWorkflow.mockResolvedValue(workflow)
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    render(<MemoryRouter initialEntries={['/workflows']}><Workflows /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'View', exact: true }))
    expect(await screen.findByText('Plan for ' + id)).toBeInTheDocument()
    expect(screen.getByText('Details for ' + id)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }))
    expect(await screen.findByText('Plan for ' + id)).toBeInTheDocument()
    expect(screen.getByText('Details for ' + id)).toBeInTheDocument()
    expect(errors.mock.calls.filter((args) => args.some((value) => String(value).includes('same key')))).toEqual([])
  } finally {
    errors.mockRestore()
  }
})
