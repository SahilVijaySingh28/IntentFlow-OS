const transientNames = new Set(['MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError'])
const transientCodes = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENETUNREACH', 'DATABASE_UNAVAILABLE', 6, 7, 89, 91, 11600, 11602])
const knownWriteRejections = new Set([
  'FORBIDDEN', 'VALIDATION_ERROR', 'PRODUCT_NOT_FOUND', 'ORDER_NOT_FOUND', 'PRODUCT_STATE_CONFLICT',
  'ORDER_STATE_CONFLICT', 'INVALID_STOCK_RESULT', 'PRODUCT_STOCK_UPDATE_NOT_ALLOWED', 'INVALID_ORDER_TRANSITION',
  'ORDER_CANCELLATION_NOT_ALLOWED', 'REPORT_SNAPSHOT_TOO_LARGE',
  'CUSTOMER_NOT_FOUND', 'CUSTOMER_STATE_CONFLICT', 'CUSTOMER_DUPLICATE', 'CUSTOMER_STATUS_UNCHANGED',
])
const browserRetryable = new Set(['UI_DATA_LOAD_FAILED', 'UI_NAVIGATION_FAILED', 'UI_WORKSPACE_NOT_READY'])

export function classifyExecutionError(error, { action, workflowId, stepId, phase, interrupted = false } = {}) {
  const code = error?.code
  const known = typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,80}$/.test(code)
  const safe = error?.name === 'AppError' && typeof error.message === 'string'
  const identity = { ...(action ? { actionId: action.id } : {}), ...(stepId ? { stepId } : {}), ...(workflowId ? { workflowId: String(workflowId) } : {}) }
  const make = (stableCode, category, message, recovery = 'stop', mayHaveCommitted = false) => ({
    code: stableCode, category, message, retryable: ['retry_read', 'retry_browser'].includes(recovery),
    recoverable: ['retry_read', 'retry_browser', 'refresh_confirmation'].includes(recovery),
    clarificationRequired: category === 'ambiguity', mayHaveCommitted, recovery, ...identity,
  })

  if (action?.mutatesState && ['dispatched', 'verification'].includes(phase) &&
      (phase === 'verification' || !safe || !knownWriteRejections.has(code))) {
    return make('MUTATION_OUTCOME_UNCERTAIN', 'uncertain_mutation', 'The write may have committed. Review the attempted change and current record before starting a new objective.', 'reconcile', true)
  }
  if (['AUTHENTICATION_REQUIRED', 'FORBIDDEN', 'WORKFLOW_PERMISSION_DENIED', 'UI_PERMISSION_DENIED'].includes(code)) {
    return make('WORKFLOW_PERMISSION_DENIED', 'permission', safe ? error.message : 'This account cannot continue the workflow.')
  }
  if (['CONFIRMATION_STATE_CHANGED', 'CONFIRMATION_EXPIRED', 'ORDER_STATE_CONFLICT', 'PRODUCT_STATE_CONFLICT', 'CUSTOMER_STATE_CONFLICT'].includes(code)) {
    return make(code, 'concurrency_conflict', 'The saved preview is stale. Refresh the record and review a new confirmation.', 'refresh_confirmation')
  }
  if (interrupted) {
    return make('WORKFLOW_INTERRUPTED', 'dependency_unavailable', 'Execution stopped before the remaining actions ran.', action?.risk === 'read_only' ? 'retry_read' : 'stop')
  }
  if (typeof code === 'string' && code.startsWith('UI_')) {
    const retry = action?.risk === 'reversible_ui' && browserRetryable.has(code)
    return make(code, code === 'UI_STATE_MISMATCH' ? 'verification_failure' : 'frontend_execution',
      safe ? error.message : 'The requested browser step could not be verified.', retry ? 'retry_browser' : 'stop',
      code === 'UI_EXPORT_UNCERTAIN')
  }
  if (phase === 'verification') return make('STATE_VERIFICATION_FAILED', 'verification_failure', 'The action result failed verification.')
  if (transientNames.has(error?.name) || transientCodes.has(code)) {
    return make('TRANSIENT_READ_FAILURE', 'transient_network', 'A temporary connection failure interrupted the action.',
      action?.retryPolicy.automaticRetry ? 'retry_read' : 'stop')
  }
  if (known && code.endsWith('_NOT_FOUND') && safe) return make(code, 'resource_not_found', error.message)
  if (['VALIDATION_ERROR', 'INVALID_RUNTIME_PARAMETERS', 'INVALID_WORKFLOW_PLAN'].includes(code) && safe) return make(code, 'validation', error.message)
  if (knownWriteRejections.has(code) || ['ORDER_CHANGE_NOT_ALLOWED', 'STOCK_UPDATE_NOT_ALLOWED'].includes(code)) {
    return make(code, 'business_rule', safe ? error.message : 'The requested change is unavailable for the current record.')
  }
  if (code === 'MISSING_DEPENDENCY_RESULT') return make(code, 'dependency_unavailable', error.message)
  return make(known && safe ? code : 'ACTION_EXECUTION_FAILED', 'internal_error', safe ? error.message : 'The action could not complete.')
}
