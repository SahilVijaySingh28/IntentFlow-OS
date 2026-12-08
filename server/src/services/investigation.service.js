import Workflow from '../models/Workflow.js'
import AppError from '../utils/AppError.js'
import { buildDateRange } from '../utils/dateRange.js'
import { evaluateWorkflowPermissions } from '../engine/permissionEngine.js'
import { investigationSchema, investigationSnapshotSchema, snapshotReferenceSchema } from '../validators/investigation.validators.js'
import { requireInvestigationPermissions } from '../policies/investigation.policy.js'
import { analyzeOrderFailures } from './orderInvestigations.js'
import { analyzeProductPerformance, compareBusinessPeriods } from './performanceInvestigations.js'
import { getCustomerSegments } from './segmentInvestigations.js'

const calculations = {
  order_failure_impact: analyzeOrderFailures,
  inventory_related_failures: analyzeOrderFailures,
  customer_failures: analyzeOrderFailures,
  cross_module_investigation: analyzeOrderFailures,
  product_performance: analyzeProductPerformance,
  customer_segments: getCustomerSegments,
  business_period_comparison: compareBusinessPeriods,
}

export async function runInvestigation(input, auth, referenceTime = new Date()) {
  const parsed = investigationSchema.safeParse(input)
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Choose an investigation and supported filters.')
  const query = parsed.data
  requireInvestigationPermissions(auth, query)
  const { range: scope } = buildDateRange(query.filters, referenceTime)
  const analysis = await calculations[query.investigationType](query, scope, auth, referenceTime)
  return { query, scope, generatedAt: new Date().toISOString(), definitionVersion: 1,
    ...analysis, ...(auth.source === 'intent' && auth.workflowId && auth.stepId ? { reference: auth.workflowId + ':' + auth.stepId } : {}) }
}

export async function getInvestigationSnapshot(reference, auth) {
  const fail = () => new AppError(404, 'INVESTIGATION_NOT_FOUND', 'That verified investigation result is unavailable.')
  if (!snapshotReferenceSchema.safeParse(reference).success) throw fail()
  const [workflowId, stepId] = reference.split(':')
  const workflow = await Workflow.findOne({ _id: workflowId, userId: auth.userId }).select('plan stepResults').lean()
  const step = workflow?.plan.find((item) => item.stepId === stepId && item.status === 'completed')
  const source = workflow?.stepResults?.[stepId]
  const snapshot = investigationSnapshotSchema.safeParse(source?.result)
  if (!step?.actionId.startsWith('analytics.') || !source?.verification?.verified || !snapshot.success || snapshot.data.reference !== reference) throw fail()
  requireInvestigationPermissions(auth, snapshot.data.query)
  if (!evaluateWorkflowPermissions([step], auth).allowed) throw new AppError(403, 'FORBIDDEN', 'The underlying analysis is restricted.')
  return snapshot.data
}
