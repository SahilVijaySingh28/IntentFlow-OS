import crypto from 'node:crypto'
import { getAction } from './actionRegistry.js'
import { stableSerialize } from './factStore.js'
import { businessDateLabel } from '../utils/dateRange.js'

export const browserFailureMessages = {
  UI_ACTION_UNSUPPORTED: 'This browser action is unavailable.',
  UI_ACTION_INVALID_PARAMETERS: 'The browser action parameters are invalid.',
  UI_PERMISSION_DENIED: 'The current session cannot open this workspace.',
  UI_NAVIGATION_FAILED: 'The requested workspace could not be opened.',
  UI_WORKSPACE_NOT_READY: 'The workspace did not finish loading.',
  UI_DATA_LOAD_FAILED: 'The requested workspace data could not be loaded.',
  UI_STATE_VERIFICATION_FAILED: 'The displayed data did not match the workflow.',
  UI_EXPORT_FAILED: 'The automatic export failed. Use Download PDF in Reports.',
  UI_EXPORT_UNCERTAIN: 'An automatic download may already have started. Use Download PDF in Reports if needed.',
}

export function issueBrowserCommand(step, parameters, referenceTime) {
  const metadata = getAction(step.actionId).frontendCommand
  const route = parameters.route ?? metadata.route
  const filters = parameters.filters ?? {}
  if (route && ['/orders', '/dashboard'].includes(route) && filters.range && referenceTime && !filters.asOf) {
    parameters = { ...parameters, filters: { ...filters, asOf: businessDateLabel(referenceTime) } }
  }
  if (step.actionId === 'ui.highlightSection' && parameters.filters?.range && referenceTime) {
    parameters = { ...parameters, filters: { ...parameters.filters, asOf: businessDateLabel(referenceTime) } }
  }
  if (step.actionId === 'ui.showCustomerComparison' && referenceTime && !parameters.asOf) {
    parameters = { ...parameters, asOf: businessDateLabel(referenceTime) }
  }
  if (['ui.openCustomerOrders', 'ui.openCustomerActivity'].includes(step.actionId) && referenceTime && !filters.asOf) {
    parameters = { ...parameters, filters: { ...filters, ...(step.actionId === 'ui.openCustomerActivity' || filters.range
      ? { asOf: businessDateLabel(referenceTime) } : {}) } }
  }
  return {
    ...metadata, commandId: crypto.randomUUID(), stepId: step.stepId, actionId: step.actionId, parameters,
  }
}

export function browserEvidenceMatches(command, seen) {
  const p = command.parameters
  if (!seen?.dataLoaded) return false
  const allowed = {
    navigate: ['filters'], applyFilters: ['filters'],
    openOrderDetails: ['resourceId', 'recordVersion', 'status'],
    openProductDetails: ['resourceId', 'recordVersion', 'stock'],
    showComparison: ['productIds'], openReport: ['resourceId'],
    openCustomerDetails: ['resourceId', 'recordVersion', 'status'],
    openCustomerOrders: ['resourceId', 'section', 'filters'],
    openCustomerActivity: ['resourceId', 'section', 'filters'],
    showCustomerComparison: ['customerIds', 'filters'],
    openInvestigation: ['investigationReference'],
    downloadReport: ['resourceId', 'downloadInitiated'], highlightSection: ['filters', 'section'],
  }
  if (!Object.hasOwn(allowed, command.command) || Object.keys(seen).some((field) =>
    !['route', 'dataLoaded', ...allowed[command.command]].includes(field))) return false
  const matchesFilters = () => stableSerialize(seen.filters || {}) === stableSerialize(p.filters || {})
  switch (command.command) {
    case 'navigate':
    case 'applyFilters':
      return seen.route === p.route && matchesFilters()
    case 'openOrderDetails':
    case 'openProductDetails': {
      const product = command.command === 'openProductDetails'
      if (seen.route !== (product ? '/inventory' : '/orders') || seen.resourceId !== (p.productId || p.orderId)) return false
      if (p.expectedVersion === undefined) return true
      if (!Number.isSafeInteger(seen.recordVersion) || seen.recordVersion < p.expectedVersion) return false
      if (seen.recordVersion > p.expectedVersion) return true
      return product ? seen.stock === p.expectedStock : seen.status === p.expectedStatus
    }
    case 'showComparison':
      return seen.route === '/inventory' && stableSerialize(seen.productIds) === stableSerialize(p.productIds)
    case 'openCustomerDetails':
      return seen.route === '/customers' && seen.resourceId === p.customerId && Number.isSafeInteger(seen.recordVersion) &&
        (p.expectedVersion === undefined || (seen.recordVersion === p.expectedVersion && seen.status === p.expectedStatus))
    case 'openCustomerOrders':
    case 'openCustomerActivity':
      return seen.route === '/customers' && seen.resourceId === p.customerId &&
        seen.section === (command.command === 'openCustomerOrders' ? 'orders' : 'activity') && matchesFilters()
    case 'showCustomerComparison': {
      const { customerIds, ...filters } = p
      return seen.route === '/customers' && stableSerialize(seen.customerIds) === stableSerialize(customerIds) &&
        stableSerialize(seen.filters || {}) === stableSerialize(filters)
    }
    case 'openReport':
      return seen.route === '/reports' && seen.resourceId === p.reportId
    case 'openInvestigation':
      return seen.route === '/analytics' && seen.investigationReference === p.reference
    case 'downloadReport':
      return seen.route === '/reports' && seen.resourceId === p.reportId && seen.downloadInitiated === true
    case 'highlightSection':
      return seen.route === '/dashboard' && seen.section === p.section && matchesFilters()
    default:
      return false
  }
}
