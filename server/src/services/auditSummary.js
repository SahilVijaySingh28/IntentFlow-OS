import { PERMISSIONS } from '../constants/permissions.js'
import { AUDIT_STATUSES, WORKFLOW_STATUSES } from '../constants/workflowStatuses.js'

const permissions = new Set(Object.values(PERMISSIONS))
const publicKeys = new Set(`
  targetUserId role accountStatus
  objectiveLength goalCount allowed decisions missingPermissions actionId removedRedundantActions reusedFacts stepId source
  totalMatchingOrders totalMatchingProducts totalOrders totalFailed totalRevenuePaise recordCount reportNumber
  previousStock updatedStock stock orderId productId productCount highestStock completedSteps failedSteps executedActionCount
  initialCandidateStepCount optimizedPlanStepCount initialEstimatedCost optimizedEstimatedCost planningDurationMs
  interpretationDurationMs browserDurationMs executionDurationMs totalDurationMs retryCount replanCount resumeCount
  planVersion preservedCompleted from to invalidatedStepId newStepId estimatedCost waitMs risk
  category recovery code status previousStatus updatedStatus recordVersion expectedVersion operation quantity
  verified browserVerified evidence observedState summary downloadInitiated command decision customerId customerCode changedFields totalMatchingCustomers
`.trim().split(/\s+/))
const values = new Set([
  ...AUDIT_STATUSES, ...WORKFLOW_STATUSES, 'approve', 'reject', 'local', 'gemini', 'understood', 'needs_clarification', 'unsupported', 'workflow_reference', 'clarification',
  'increase', 'decrease', 'set', 'confirmed', 'processing', 'shipped', 'delivered', 'returned', 'active', 'inactive',
  'navigation', 'read_only', 'reversible_ui', 'durable_write', 'sensitive_write', 'browser_effect',
  'applyFilters', 'navigate', 'openOrder', 'openProduct', 'openReport', 'downloadReport', 'compareProducts', 'highlightDashboard',
  'client_observation', 'database_read_back', 'transient_network', 'permission', 'ambiguity', 'validation', 'dependency_unavailable',
  'concurrency_conflict', 'frontend_execution', 'verification_failure', 'uncertain_mutation', 'resource_not_found', 'business_rule',
  'internal_error', 'stop', 'retry_read', 'retry_browser', 'refresh_confirmation', 'reconcile',
])

export function auditSummary(value, key, depth = 0) {
  if (depth > 5 || value == null) return undefined
  if (typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const structured = {
      actionId: /^[a-z][a-zA-Z0-9.]{0,60}$/,
      removedRedundantActions: /^[a-z][a-zA-Z0-9.]{0,60}$/,
      stepId: /^step-[1-9]\d?$/,
      invalidatedStepId: /^step-[1-9]\d?$/,
      newStepId: /^step-[1-9]\d?$/,
      reportNumber: /^IFR-[A-Z0-9-]{3,35}$/,
      customerId: /^[a-f0-9]{24}$/,
      targetUserId: /^[a-f0-9]{24}$/,
      role: /^(admin|manager|employee)$/,
      accountStatus: /^(active|inactive|invited|expired|revoked)$/,
      productId: /^[a-f0-9]{24}$/,
      orderId: /^[a-f0-9]{24}$/,
      customerCode: /^IFC-[A-Z\d-]{3,36}$/,
      changedFields: /^(name|email|phone|city|state|country|status|sku|category|brand|description|pricePaise|costPricePaise|reorderLevel|stock)$/,
      code: /^[A-Z][A-Z0-9_]{1,80}$/,
    }[key]
    if (structured?.test(value) || (key === 'missingPermissions' ? permissions.has(value) : values.has(value))) return value
    return undefined
  }
  if (Array.isArray(value)) return value.slice(0, 40).map((item) => auditSummary(item, key, depth + 1)).filter((item) => item !== undefined)
  if (typeof value !== 'object') return undefined
  return Object.fromEntries(Object.entries(value)
    .filter(([name]) => publicKeys.has(name))
    .map(([name, item]) => [name, auditSummary(item, name, depth + 1)])
    .filter(([, item]) => item !== undefined))
}
