import { BrowserActionError } from './uiActions.js'
import { queryKey, routeFiltersFromSearch } from './workspaceRoutes.js'

function mismatch() {
  throw new BrowserActionError('UI_STATE_VERIFICATION_FAILED', 'The displayed data did not match the workflow.')
}

export function verifyWorkspace(action, destination, location, workspace, userId) {
  if (location.pathname === '/403') throw new BrowserActionError('UI_PERMISSION_DENIED', 'The requested workspace is restricted.')
  if (location.pathname !== destination.pathname || queryKey(Object.fromEntries(new URLSearchParams(location.search))) !== destination.search) return null
  if (workspace?.key !== location.key || workspace.route !== location.pathname || workspace.userId !== userId) return null
  const { kind, parameters: p } = action
  const base = { route: workspace.route, dataLoaded: true }
  const errors = {
    openOrderDetails: workspace.detailError, openProductDetails: workspace.detailError,
    showComparison: workspace.comparisonError, openReport: workspace.reportError, downloadReport: workspace.reportError,
    openCustomerDetails: workspace.detailError, openCustomerOrders: workspace.customerOrdersError || workspace.detailError,
    openCustomerActivity: workspace.customerActivityError || workspace.detailError, showCustomerComparison: workspace.comparisonError,
  }
  const requestError = errors[kind] || workspace.error
  if (requestError) {
    throw new BrowserActionError(requestError.status === 403 || requestError.code === 'FORBIDDEN' ? 'UI_PERMISSION_DENIED' : 'UI_DATA_LOAD_FAILED', requestError.message)
  }
  if (!workspace.data || workspace.filterIdentity !== workspace.loadedFilterIdentity ||
      workspace.filterIdentity !== queryKey(routeFiltersFromSearch(workspace.route, location.search))) return null
  if (kind === 'openOrderDetails' || kind === 'openProductDetails') {
    const detail = workspace.detail
    if (!detail) return null
    if (detail.id !== (p.orderId || p.productId)) mismatch()
    if (p.expectedVersion !== undefined && (detail.recordVersion < p.expectedVersion ||
        (detail.recordVersion === p.expectedVersion && (p.orderId ? detail.status !== p.expectedStatus : detail.stock !== p.expectedStock)))) mismatch()
    return { evidence: { ...base, resourceId: detail.id, recordVersion: detail.recordVersion,
      ...(p.orderId ? { status: detail.status } : { stock: detail.stock }) } }
  }
  if (kind === 'showComparison') {
    if (!workspace.comparison) return null
    if (workspace.comparison.join(',') !== p.productIds.join(',')) mismatch()
    return { evidence: { ...base, productIds: workspace.comparison } }
  }
  if (kind === 'openCustomerDetails') {
    const detail = workspace.detail
    if (!detail) return null
    if (detail.id !== p.customerId || (p.expectedVersion !== undefined &&
      (detail.recordVersion !== p.expectedVersion || detail.status !== p.expectedStatus))) mismatch()
    return { evidence: { ...base, resourceId: detail.id, recordVersion: detail.recordVersion, status: detail.status } }
  }
  if (kind === 'openCustomerOrders' || kind === 'openCustomerActivity') {
    const orders = kind === 'openCustomerOrders'
    const loaded = orders ? workspace.customerOrders : workspace.customerActivity
    if (!loaded || !workspace.detail) return null
    if (loaded.id !== p.customerId || workspace.detail.id !== p.customerId || queryKey(loaded.filters) !== queryKey(p.filters)) mismatch()
    return { evidence: { ...base, resourceId: loaded.id, section: orders ? 'orders' : 'activity', filters: loaded.filters } }
  }
  if (kind === 'showCustomerComparison') {
    const loaded = workspace.customerComparison
    if (!loaded) return null
    const { customerIds, ...filters } = p
    if (loaded.ids.join(',') !== customerIds.join(',') || queryKey(loaded.filters) !== queryKey(filters)) mismatch()
    return { evidence: { ...base, customerIds: loaded.ids, filters: loaded.filters } }
  }
  if (kind === 'openReport' || kind === 'downloadReport') {
    if (!workspace.report) return null
    if (workspace.report.id !== p.reportId || !workspace.report.summary || workspace.report.status !== 'completed') mismatch()
    return { evidence: { ...base, resourceId: workspace.report.id }, report: workspace.report }
  }
  if (kind === 'openInvestigation') {
    if (!workspace.investigationReference || workspace.investigationReference !== p.reference) mismatch()
    return { evidence: { ...base, investigationReference: workspace.investigationReference } }
  }
  if (queryKey(workspace.filters ?? {}) !== queryKey(p.filters ?? {})) mismatch()
  if (kind === 'highlightSection' && workspace.section !== p.section) return null
  return { evidence: { ...base, filters: workspace.filters ?? {}, ...(kind === 'highlightSection' ? { section: p.section } : {}) } }
}

export function waitForWorkspace(store, verify, signal, timeoutMs = 14_000) {
  return new Promise((resolve, reject) => {
    let timer
    let unsubscribe
    const finish = (callback, value) => {
      clearTimeout(timer)
      unsubscribe?.()
      signal.removeEventListener('abort', abort)
      callback(value)
    }
    const abort = () => finish(reject, signal.reason)
    const check = () => {
      try {
        const result = verify(store.getState().workspace)
        if (result) finish(resolve, result)
      } catch (error) {
        finish(reject, error)
      }
    }
    if (signal.aborted) { abort(); return }
    timer = setTimeout(() => finish(reject, new BrowserActionError('UI_WORKSPACE_NOT_READY', 'The workspace did not finish verifying its data.')), timeoutMs)
    unsubscribe = store.subscribe(check)
    signal.addEventListener('abort', abort, { once: true })
    check()
  })
}
