import { StrictMode } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useWorkflowCommands } from './useWorkflowCommands.js'
import { useAuthStore } from '../stores/authStore.js'
import { useWorkflowStore, loadTrackedWorkflow } from '../stores/workflowStore.js'
import { useContextStore } from '../stores/contextStore.js'
import { runBrowserCommand } from '../engine/workflowCommands.js'

vi.mock('../engine/workflowCommands.js', () => ({ runBrowserCommand: vi.fn() }))
vi.mock('../services/workflow.service.js', () => ({ executeWorkflow: vi.fn(), fetchWorkflow: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const workflow = {
  id: 'workflow-1', planVersion: 1, status: 'awaiting_client', canRunBrowserCommands: true,
  pendingCommands: [{ stepId: 'step-2', commandId: 'command-1' }],
}
function Shell() { useWorkflowCommands(); return null }
function view() { return render(<StrictMode><MemoryRouter initialEntries={['/dashboard']}><Shell /></MemoryRouter></StrictMode>) }

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  useAuthStore.setState({ user: { id: 'manager' }, permissions: ['orders:read'], isAuthenticated: true })
  useWorkflowStore.getState().clear()
})

describe('application-shell workflow runner', () => {
  it('runs a command once across Strict Mode setup and repeated updates for the same command', async () => {
    let finish
    runBrowserCommand.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    useWorkflowStore.getState().track(workflow)
    view()
    await waitFor(() => expect(runBrowserCommand).toHaveBeenCalledTimes(1))
    act(() => useWorkflowStore.setState({ workflow: { ...workflow } }))
    await act(() => finish({ ...workflow, status: 'completed', canRunBrowserCommands: false }))
    expect(runBrowserCommand).toHaveBeenCalledTimes(1)
    expect(loadTrackedWorkflow('manager')).toBe(workflow.id)
  })

  it('aborts pending workspace work and discards it on an account switch', async () => {
    let finish
    runBrowserCommand.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    useWorkflowStore.getState().track(workflow)
    view()
    await waitFor(() => expect(runBrowserCommand).toHaveBeenCalledTimes(1))
    const { signal } = runBrowserCommand.mock.lastCall[0]
    useContextStore.setState({ workspace: { userId: 'manager', route: '/orders' } })
    act(() => {
      useAuthStore.getState().logout()
      useAuthStore.setState({ user: { id: 'employee' }, permissions: ['orders:read'], isAuthenticated: true })
    })
    expect(signal.aborted).toBe(true)
    await act(() => finish({ ...workflow, status: 'completed' }))
    expect(useWorkflowStore.getState().workflow).toBeNull()
    expect(useContextStore.getState().workspace).toBeNull()
    expect(loadTrackedWorkflow('manager')).toBeNull()
  })
})
