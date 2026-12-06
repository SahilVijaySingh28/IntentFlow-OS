import crypto from 'node:crypto'
import mongoose from 'mongoose'
import Workflow from '../models/Workflow.js'
import { interpretIntent } from '../engine/intentInterpreter.js'
import { validateContextSnapshot } from '../engine/contextResolver.js'
import { planWorkflow } from '../engine/workflowPlanner.js'
import { validateWorkflowPlan } from '../engine/workflowValidator.js'
import { actionPermissions, evaluateWorkflowPermissions, reloadWorkflowUser } from '../engine/permissionEngine.js'
import { checkConfirmation } from '../engine/confirmationEngine.js'
import { executeWorkflow, PLANNER_VERSION, reconcileExpiredClaim } from '../engine/executionEngine.js'
import { upgradeBrowserHandoff } from './browserWorkflow.service.js'
import { stableSerialize } from '../engine/factStore.js'
import { recordWorkflowAudit } from './audit.service.js'
import AppError from '../utils/AppError.js'
import { isAvailableBusinessDate, parseBusinessDate } from '../utils/dateRange.js'

function workflowIdentifier(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workflow identifier.')
  return id
}

const has = (auth, permission) => auth.permissions.includes(permission)
const notFound = () => new AppError(404, 'WORKFLOW_NOT_FOUND', 'The requested workflow does not exist.')

export async function planWorkflowRequest(input, authContext, config) {
  const auth = await reloadWorkflowUser(authContext)
  const context = validateContextSnapshot(input.context)
  const pinned = context.activeFilters?.asOf
  const referenceTime = /\bcurrent (date range|period|filters)\b/i.test(input.objective) && isAvailableBusinessDate(pinned)
    ? parseBusinessDate(pinned).start : new Date()
  const inputHash = stableSerialize({ objective: input.objective, context })
  const idempotencyKey = input.idempotencyKey
    ? `${auth.userId}:${crypto.createHash('sha256').update(input.idempotencyKey).digest('hex')}`
    : undefined

  async function findExisting() {
    const existing = await Workflow.findOne({ idempotencyKey, userId: auth.userId })
    if (!existing) return null
    const existingHash = stableSerialize({ objective: existing.originalIntent, context: validateContextSnapshot(existing.contextSnapshot) })
    if (existingHash !== inputHash) throw new AppError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'This idempotency key already identifies a different workflow input.')
    return { status: 'existing', interpretation: existing.interpretedIntent, workflow: serializeWorkflow(existing, auth), metrics: existing.metrics }
  }

  if (idempotencyKey) {
    const existing = await findExisting()
    if (existing) return existing
  }
  await recordWorkflowAudit({ authContext: auth, actionId: 'workflow', eventType: 'intent_received', status: 'started', inputSummary: { objectiveLength: input.objective.length } })
  const interpreted = await interpretIntent(input.objective, context, auth, config, referenceTime)
  await recordWorkflowAudit({
    authContext: auth, actionId: 'workflow', eventType: 'intent_interpreted', status: 'completed',
    outputSummary: { source: interpreted.source, status: interpreted.status, goalCount: interpreted.goals?.length || 0 },
  })

  if (interpreted.status !== 'understood') {
    if (interpreted.status === 'needs_clarification') await recordWorkflowAudit({ authContext: auth, actionId: 'workflow', eventType: 'clarification_requested', status: 'started' })
    return { status: interpreted.status, interpretation: interpreted, workflow: null, clarification: interpreted.clarification, message: interpreted.message }
  }

  let planned
  try {
    planned = planWorkflow(interpreted, context, auth, referenceTime)
    validateWorkflowPlan(planned.plan)
  } catch (error) {
    throw new AppError(400, 'WORKFLOW_PLAN_REJECTED', error.message)
  }
  const permission = evaluateWorkflowPermissions(planned.plan, auth)
  if (!permission.allowed) {
    await recordWorkflowAudit({ authContext: auth, actionId: 'workflow', eventType: 'permission_denied', status: 'denied', permissionDecision: permission })
    return {
      status: 'permission_denied', interpretation: interpreted, workflow: null, permissionDecision: permission,
      permissionIssues: permission.decisions.filter((decision) => !decision.allowed)
        .map((decision) => ({ goalType: decision.actionId, missingPermissions: decision.missingPermissions })),
    }
  }

  let workflow
  try {
    workflow = await Workflow.create({
      userId: auth.userId, originalIntent: input.objective, interpretedIntent: interpreted, contextSnapshot: context,
      status: 'pending', plan: planned.plan, totalSteps: planned.plan.length, currentStepId: planned.plan[0].stepId,
      plannerVersion: PLANNER_VERSION, planVersion: 1, referenceTime, idempotencyKey,
      metrics: { ...planned.metrics, executedActionCount: 0, retryCount: 0 },
    })
  } catch (error) {
    if (error.code === 11000 && idempotencyKey) {
      const existing = await findExisting()
      if (existing) return existing
    }
    throw error
  }
  const planningAudit = await recordWorkflowAudit({
    authContext: auth, workflowId: workflow._id, actionId: 'workflow', eventType: 'workflow_planned', status: 'completed',
    durationMs: planned.metrics.planningDurationMs, outputSummary: planned.metrics,
  })
  const permissionAudit = await recordWorkflowAudit({
    authContext: auth, workflowId: workflow._id, actionId: 'workflow', eventType: 'permission_allowed', status: 'completed', permissionDecision: permission,
  })
  if (!planningAudit.persisted || !permissionAudit.persisted) await Workflow.updateOne({ _id: workflow._id }, { $set: { auditIncomplete: true } })
  return { status: 'planned', interpretation: interpreted, workflow: serializeWorkflow(workflow, auth), permissionDecision: permission, metrics: planned.metrics, permissionIssues: [] }
}

export function serializeWorkflow(workflow, auth, summaryOnly = false) {
  const response = {
    id: String(workflow._id), status: workflow.status, originalIntent: workflow.originalIntent,
    totalSteps: workflow.totalSteps, completedSteps: workflow.completedSteps, failedSteps: workflow.failedSteps,
    createdAt: workflow.createdAt, startedAt: workflow.startedAt || null, completedAt: workflow.completedAt || null,
    metrics: workflow.metrics || {}, canCancel: canCancel(workflow, auth),
  }
  if (summaryOnly) return response
  const own = String(workflow.userId) === String(auth.userId)
  const current = workflow.plannerVersion === PLANNER_VERSION
  const permission = current && evaluateWorkflowPermissions(workflow.plan, auth).allowed
  const visible = current && permission
  const confirmationCurrent = !workflow.confirmation || Date.parse(workflow.confirmation.expiresAt) > Date.now()
  const canExecute = visible && own && workflow.status === 'pending' && confirmationCurrent
  return {
    ...response, planVersion: workflow.planVersion, referenceTime: workflow.referenceTime, error: workflow.error || null,
    interpretedIntent: workflow.interpretedIntent, currentStepId: workflow.currentStepId, auditIncomplete: Boolean(workflow.auditIncomplete),
    canExecute,
    canRunBrowserCommands: visible && own && workflow.status === 'awaiting_client',
    continuationPending: visible && own && Boolean(workflow.continuationPending),
    canConfirm: own && visible && confirmationCurrent && workflow.status === 'awaiting_confirmation' && workflow.confirmation?.status === 'pending',
    confirmation: visible && own && workflow.confirmation ? {
      id: workflow.confirmation.id, status: workflow.confirmation.status,
      expiresAt: workflow.confirmation.expiresAt, preview: workflow.confirmation.preview,
    } : null,
    pendingCommands: visible && workflow.status === 'awaiting_client'
      ? workflow.plan.filter((step) => step.stepId === workflow.currentStepId && step.status === 'awaiting_client' && step.resultSummary?.pendingCommand)
        .map((step) => ({ ...step.resultSummary.pendingCommand, ...(step.browserClaim ? { claimExpiresAt: step.browserClaim.expiresAt } : {}) }))
      : [],
    stepResults: visible ? workflow.stepResults : {},
    plan: (workflow.plan || []).map((step) => ({
      stepId: step.stepId, actionId: step.actionId, description: step.description, dependsOn: step.dependsOn,
      status: step.status, attempts: step.attempts, estimatedCost: step.estimatedCost, requiresConfirmation: step.requiresConfirmation,
      requiredPermissions: actionPermissions(step), mutatesState: step.mutatesState, executionTarget: step.executionTarget,
      parameters: visible ? step.parameters : undefined, resultSummary: visible ? step.resultSummary : undefined,
      writeAttempt: visible ? step.writeAttempt : undefined,
      error: step.error || null, startedAt: step.startedAt || null, completedAt: step.completedAt || null,
    })),
  }
}

function canCancel(workflow, auth) {
  return (has(auth, 'workflows:cancel_all') || (has(auth, 'workflows:cancel_own') && String(workflow.userId) === String(auth.userId))) &&
    ['pending', 'awaiting_confirmation', 'awaiting_client'].includes(workflow.status)
}

function readScope(auth) {
  if (has(auth, 'workflows:read_all')) return {}
  if (has(auth, 'workflows:read_own')) return { userId: auth.userId }
  throw new AppError(403, 'FORBIDDEN', 'You cannot read workflows.')
}

export async function getWorkflow(workflowId, auth) {
  const workflow = await Workflow.findOne({ _id: workflowIdentifier(workflowId), ...readScope(auth) })
  if (!workflow) throw notFound()
  return serializeWorkflow(await upgradeBrowserHandoff(await reconcileExpiredClaim(workflow), auth), auth)
}

export async function listWorkflows(filters, auth) {
  const query = { ...readScope(auth), ...(filters.status ? { status: filters.status } : {}) }
  const [workflows, totalRecords] = await Promise.all([
    Workflow.find(query).select('userId originalIntent status createdAt startedAt completedAt totalSteps completedSteps failedSteps metrics')
      .sort({ createdAt: -1, _id: 1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
    Workflow.countDocuments(query),
  ])
  return {
    workflows: workflows.map((item) => serializeWorkflow(item, auth, true)),
    pagination: { page: filters.page, limit: filters.limit, totalRecords, totalPages: Math.ceil(totalRecords / filters.limit) },
  }
}

export async function confirmWorkflow(workflowId, input, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  const query = { _id: workflowIdentifier(workflowId), userId: auth.userId }
  const workflow = await Workflow.findOne(query)
  if (!workflow) throw notFound()
  if (workflow.plannerVersion !== PLANNER_VERSION || workflow.status !== 'awaiting_confirmation' ||
      workflow.confirmation?.status !== 'pending' || workflow.confirmation.id !== input.confirmationId ||
      workflow.planVersion !== input.planVersion) {
    throw new AppError(409, 'CONFIRMATION_INVALID', 'The pending confirmation does not match this request.')
  }
  const permission = evaluateWorkflowPermissions(workflow.plan, auth)
  const approved = input.decision === 'approve'
  if (approved && !permission.allowed) {
    await recordWorkflowAudit({ authContext: auth, workflowId, actionId: 'workflow', eventType: 'permission_denied', status: 'denied', permissionDecision: permission })
    throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot approve this workflow.')
  }
  await checkConfirmation(workflow, auth, { checkTarget: approved })
  const set = approved
    ? { status: 'pending', 'confirmation.status': 'approved', 'confirmation.approvedAt': new Date().toISOString() }
    : { status: 'cancelled', 'confirmation.status': 'rejected', completedAt: new Date(), 'plan.$[unfinished].status': 'skipped' }
  const updated = await Workflow.findOneAndUpdate({
    ...query, status: 'awaiting_confirmation', planVersion: input.planVersion,
    'confirmation.id': input.confirmationId, 'confirmation.status': 'pending', 'confirmation.expiresAt': { $gt: new Date().toISOString() },
  }, { $set: set }, {
    returnDocument: 'after', ...(!approved ? { arrayFilters: [{ 'unfinished.status': { $in: ['pending', 'awaiting_confirmation', 'awaiting_client'] } }] } : {}),
  })
  if (!updated) throw new AppError(409, 'CONFIRMATION_INVALID', 'This confirmation is no longer pending.')
  await recordWorkflowAudit({
    authContext: auth, workflowId, stepId: workflow.confirmation.preview[0].stepId, actionId: workflow.confirmation.preview[0].actionId,
    eventType: 'confirmation_received', status: approved ? 'completed' : 'cancelled', inputSummary: { decision: input.decision },
  })
  return serializeWorkflow(updated, auth)
}

export async function executeWorkflowRequest(workflowId, authContext, planVersion) {
  const auth = await reloadWorkflowUser(authContext)
  return serializeWorkflow(await executeWorkflow(workflowIdentifier(workflowId), auth, planVersion), auth)
}

export async function cancelWorkflow(workflowId, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  if (!has(auth, 'workflows:cancel_own') && !has(auth, 'workflows:cancel_all')) {
    throw new AppError(403, 'FORBIDDEN', 'The current account cannot cancel workflows.')
  }
  const query = { _id: workflowIdentifier(workflowId), ...(has(auth, 'workflows:cancel_all') ? {} : { userId: auth.userId }) }
  const current = await Workflow.findOne(query)
  if (!current) throw notFound()
  if (!canCancel(current, auth)) throw new AppError(409, 'WORKFLOW_CANNOT_CANCEL', 'This account or workflow state does not allow cancellation.')
  const workflow = await Workflow.findOneAndUpdate({
    ...query, status: { $in: ['pending', 'awaiting_confirmation', 'awaiting_client'] },
  }, {
    $set: {
      status: 'cancelled', completedAt: new Date(), 'plan.$[unfinished].status': 'skipped',
      ...(current.confirmation ? { 'confirmation.status': 'cancelled' } : {}),
    },
    $unset: { currentStepId: 1 },
  }, { returnDocument: 'after', arrayFilters: [{ 'unfinished.status': { $in: ['pending', 'awaiting_confirmation', 'awaiting_client'] } }] })
  if (!workflow) throw new AppError(409, 'WORKFLOW_CANNOT_CANCEL', 'Execution already claimed this workflow.')
  await recordWorkflowAudit({ authContext: auth, workflowId, actionId: 'workflow', eventType: 'workflow_cancelled', status: 'cancelled' })
  return serializeWorkflow(workflow, auth)
}
