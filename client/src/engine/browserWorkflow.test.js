import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { actionDestination, resolveUiAction } from './uiActions.js'
import { verifyWorkspace, waitForWorkspace } from './uiStateVerifier.js'
import { runBrowserCommand } from './workflowCommands.js'
import { captureApplicationContext, useContextStore } from '../stores/contextStore.js'
import { acknowledgeBrowserCommand, claimBrowserExport } from '../services/workflow.service.js'
import { downloadReportPdf } from '../utils/reportExport.js'

vi.mock('../services/workflow.service.js', () => ({ acknowledgeBrowserCommand: vi.fn(), claimBrowserExport: vi.fn(), fetchWorkflow: vi.fn() }))
vi.mock('../utils/reportExport.js', () => ({ downloadReportPdf: vi.fn() }))

const id = '507f1f77bcf86cd799439011'
const otherId = '507f1f77bcf86cd799439012'
const thirdId = '507f1f77bcf86cd799439013'
const userId = 'current-user'
const actor = { userId, permissions: ['orders:read','inventory:read','inventory:compare','reports:read_own','reports:download','dashboard:read'] }
const command = (actionId, kind, parameters) => ({ actionId, command: kind, parameters, stepId: 'step-2', commandId: '00bee029-52d0-4d49-b3c7-339d29f05dc5' })
const orderFilters = { range: 'last_7_days', status: 'failed' }
const filterCommand = command('ui.applyFilters', 'applyFilters', { route: '/orders', filters: orderFilters })
const route = (pathname, search = '', key = 'current') => ({ pathname, search, key })
const loaded = (destination, extra = {}) => ({
  key: 'current', userId, route: destination.pathname, data: true, filterIdentity: '', loadedFilterIdentity: '', ...extra,
})

beforeEach(() => {
  vi.resetAllMocks()
  useContextStore.setState({ workspace: null })
})
afterEach(() => vi.useRealTimers())

describe('browser action registry and readiness', () => {
  it('rejects unsupported commands, unsafe navigation, invalid filters and denied routes', () => {
    expect(() => resolveUiAction(command('ui.unknown', 'navigate', {}), actor.permissions)).toThrow(/unavailable/)
    expect(() => resolveUiAction(command('ui.navigateOrders', 'navigate', { route: 'https://example.com' }), actor.permissions)).toThrow(/parameters/)
    expect(() => resolveUiAction(command('ui.navigateOrders', 'navigate', { route: 'javascript:alert(1)' }), actor.permissions)).toThrow(/parameters/)
    expect(() => resolveUiAction(command('ui.applyFilters', 'applyFilters', { route: '/orders', filters: { status: 'unknown' } }), actor.permissions)).toThrow(/parameters/)
    expect(() => resolveUiAction(filterCommand, [])).toThrow(/cannot open/)
  })

  it('navigates with canonical filters and accepts only the matching loaded request', () => {
    const action = resolveUiAction(filterCommand, actor.permissions)
    const destination = actionDestination(action, route('/dashboard'))
    expect(destination).toEqual({ pathname: '/orders', search: 'range=last_7_days&status=failed' })
    const location = route('/orders', '?status=failed&range=last_7_days')
    const state = loaded(destination, { filters: orderFilters, filterIdentity: destination.search, loadedFilterIdentity: destination.search })
    expect(verifyWorkspace(action, destination, route('/inventory'), state, userId)).toBeNull()
    expect(verifyWorkspace(action, destination, location, { ...state, key: 'previous' }, userId)).toBeNull()
    expect(verifyWorkspace(action, destination, location, { ...state, loadedFilterIdentity: 'status=pending' }, userId)).toBeNull()
    expect(verifyWorkspace(action, destination, location, state, 'another-user')).toBeNull()
    expect(verifyWorkspace(action, destination, location, state, userId)?.evidence).toStrictEqual({ route: '/orders', dataLoaded: true, filters: orderFilters })
    expect(() => verifyWorkspace(action, destination, location, { ...state, error: { message: 'Unavailable' } }, userId)).toThrow(/Unavailable/)
  })

  it('checks displayed detail, the committed stock or newer version, and exact comparison order', () => {
    const product = resolveUiAction(command('ui.openProductDetails', 'openProductDetails', {
      productId: id, expectedVersion: 2, expectedStock: 70,
    }), actor.permissions)
    const productTarget = actionDestination(product, route('/inventory'))
    const productRoute = route('/inventory', productTarget.search)
    expect(() => verifyWorkspace(product, productTarget, productRoute, loaded(productTarget, {
      detail: { id: otherId, recordVersion: 2, stock: 70 },
    }), userId)).toThrow(/did not match/)
    expect(() => verifyWorkspace(product, productTarget, productRoute, loaded(productTarget, {
      detail: { id, recordVersion: 2, stock: 20 },
    }), userId)).toThrow(/did not match/)
    expect(verifyWorkspace(product, productTarget, productRoute, loaded(productTarget, {
      detail: { id, recordVersion: 3, stock: 22 },
    }), userId).evidence).toMatchObject({ resourceId: id, recordVersion: 3, stock: 22 })

    const order = resolveUiAction(command('ui.openOrderDetails', 'openOrderDetails', { orderId: id }), actor.permissions)
    const orderTarget = actionDestination(order, route('/dashboard'))
    expect(verifyWorkspace(order, orderTarget, route('/orders', orderTarget.search), loaded(orderTarget, {
      detail: { id, recordVersion: 0, status: 'pending' },
    }), userId).evidence.resourceId).toBe(id)

    const compare = resolveUiAction(command('ui.showComparison', 'showComparison', { productIds: [id, otherId, thirdId] }), actor.permissions)
    const compareTarget = actionDestination(compare, route('/inventory'))
    const comparisonRoute = route('/inventory', compareTarget.search)
    expect(() => verifyWorkspace(compare, compareTarget, comparisonRoute, loaded(compareTarget, {
      comparison: [otherId, id, thirdId],
    }), userId)).toThrow(/did not match/)
    expect(verifyWorkspace(compare, compareTarget, comparisonRoute, loaded(compareTarget, {
      comparison: [id, otherId, thirdId],
    }), userId).evidence.productIds).toEqual([id, otherId, thirdId])
  })

  it('times out and unsubscribes when readiness never arrives', async () => {
    vi.useFakeTimers()
    const signal = new AbortController().signal
    const waiting = waitForWorkspace(useContextStore, () => null, signal, 50).catch((error) => error)
    await vi.advanceTimersByTimeAsync(50)
    expect((await waiting).code).toBe('UI_WORKSPACE_NOT_READY')
  })
})

describe('captured application context', () => {
  it('captures only the current authenticated route, filters and visible selection or detail', () => {
    useContextStore.setState({ workspace: { route: '/inventory', key: 'current', userId,
      detail: { id }, comparison: false, report: { id: otherId }, selectedOrderIds: [otherId] } })
    const context = captureApplicationContext(route('/inventory', '?stockStatus=reorder_needed&productId=' + id + '&token=discard'), userId, new Set([id, otherId]))
    expect(context).toMatchObject({ currentPage: '/inventory', activeProductId: id, selectedProductIds: [id, otherId],
      activeFilters: { stockStatus: 'reorder_needed' }, selectedOrderIds: [], activeReportId: null, comparisonProductIds: [],
    })
    expect(context.activeFilters).not.toHaveProperty('token')
    expect(captureApplicationContext(route('/inventory', '', 'new-route'), userId, new Set()).activeProductId).toBeNull()
    expect(captureApplicationContext(route('/inventory'), 'other-user', new Set()).activeProductId).toBeNull()
  })
})

describe('report export', () => {
  const report = { id, status: 'completed', format: 'pdf', summary: {} }
  const pdf = command('ui.downloadReport', 'downloadReport', { reportId: id })
  const workflow = {
    id: otherId, planVersion: 1, canRunBrowserCommands: true,
    plan: [{ stepId: pdf.stepId, actionId: pdf.actionId, executionTarget: 'frontend', status: 'awaiting_client' }],
  }
  const current = route('/reports', '?reportId=' + id)
  const run = (descriptor = pdf) => runBrowserCommand({
    command: descriptor, workflow, actor, location: () => current, navigate: vi.fn(), progress: vi.fn(), signal: new AbortController().signal,
  })

  it('requires the authorized displayed report and a claim before initiating export', async () => {
    useContextStore.setState({ workspace: loaded(current, { report }) })
    claimBrowserExport.mockResolvedValueOnce({})
    acknowledgeBrowserCommand.mockResolvedValueOnce({ status: 'completed' })
    await expect(run()).resolves.toEqual({ status: 'completed' })
    expect(claimBrowserExport).toHaveBeenCalledTimes(1)
    expect(downloadReportPdf).toHaveBeenCalledWith(report, expect.any(AbortSignal))
    const [, , body] = acknowledgeBrowserCommand.mock.lastCall
    expect(body).toMatchObject({ status: 'completed', claimId: expect.any(String),
      observedState: { route: '/reports', resourceId: id, downloadInitiated: true } })
  })

  it('records exporter failure and never repeats a previously claimed export', async () => {
    useContextStore.setState({ workspace: loaded(current, { report }) })
    claimBrowserExport.mockResolvedValueOnce({})
    downloadReportPdf.mockImplementationOnce(() => { throw new Error('PDF generation failed') })
    await run()
    expect(acknowledgeBrowserCommand.mock.lastCall[2]).toMatchObject({ status: 'failed', errorCode: 'UI_EXPORT_FAILED' })
    await expect(run({ ...pdf, claimExpiresAt: new Date(Date.now()+1000).toISOString() })).rejects.toMatchObject({ code: 'UI_EXPORT_ALREADY_CLAIMED' })
    expect(downloadReportPdf).toHaveBeenCalledTimes(1)
  })
})

it('waits for a forced reload before checking a mutation on the already-open product', async () => {
  const descriptor = command('ui.openProductDetails', 'openProductDetails', { productId: id, expectedVersion: 1, expectedStock: 70 })
  const workflow = {
    id: otherId, planVersion: 1, canRunBrowserCommands: true,
    plan: [{ stepId: descriptor.stepId, actionId: descriptor.actionId, executionTarget: 'frontend', status: 'awaiting_client' }],
  }
  let current = route('/inventory', '?productId=' + id)
  useContextStore.setState({ workspace: loaded(current, { detail: { id, recordVersion: 0, stock: 20 } }) })
  acknowledgeBrowserCommand.mockResolvedValueOnce({ status: 'completed' })
  const navigate = vi.fn()
  const running = runBrowserCommand({
    workflow, command: descriptor, actor, location: () => current, navigate, progress: vi.fn(), signal: new AbortController().signal,
  })
  expect(navigate).toHaveBeenCalledOnce()
  expect(acknowledgeBrowserCommand).not.toHaveBeenCalled()
  current = { ...current, key: 'refreshed' }
  useContextStore.setState({ workspace: loaded(current, { key: current.key, detail: { id, recordVersion: 1, stock: 70 } }) })
  await expect(running).resolves.toEqual({ status: 'completed' })
  expect(acknowledgeBrowserCommand.mock.lastCall[2].observedState).toMatchObject({ resourceId: id, recordVersion: 1, stock: 70 })
})
