import crypto from 'node:crypto'
import mongoose from 'mongoose'
import Workflow from '../models/Workflow.js'
import { interpretIntent } from '../engine/intentInterpreter.js'
import { semanticValidateIntent } from '../engine/intentValidator.js'
import { validateContextSnapshot } from '../engine/contextResolver.js'
import { planWorkflow } from '../engine/workflowPlanner.js'
import { validateWorkflowPlan } from '../engine/workflowValidator.js'
import { actionPermissions, evaluateWorkflowPermissions, reloadWorkflowUser } from '../engine/permissionEngine.js'
import { getAction } from '../engine/actionRegistry.js'
import { checkConfirmation } from '../engine/confirmationEngine.js'
import { executeWorkflow, PLANNER_VERSION, reconcileExpiredClaim } from '../engine/executionEngine.js'
import { chooseExecutionMode, MAX_REPLANS, MAX_RESUMES } from '../engine/executionPolicy.js'
import { classifyExecutionError } from '../engine/executionErrors.js'
import { applyClarification, clarificationRecord } from '../engine/clarification.js'
import { upgradeBrowserHandoff } from './browserWorkflow.service.js'
import { resolveWorkflowReference } from './workflowReferences.js'
import { stableSerialize } from '../engine/factStore.js'
import { recordWorkflowAudit } from './audit.service.js'
import AppError from '../utils/AppError.js'
import { isAvailableBusinessDate, parseBusinessDate } from '../utils/dateRange.js'
import { getProductById, getProductBySku } from './product.service.js'
import { getOrderById } from './order.service.js'
import Report from '../models/Report.js'
import { buildRecoveryPlan } from '../engine/workflowRecovery.js'
import { displayObjective, publicCustomerIntent, resolveNamedCustomers } from '../engine/customerIntent.js'
import { getCustomerById, getCustomerByCode } from './customer.service.js'
import { resolveNamedProducts } from '../engine/productIntent.js'
import { resolveNumberedReports } from '../engine/reportIntent.js'
import { applyWorkflowCorrection, parseWorkflowCorrection } from '../engine/workflowCorrections.js'

export function workflowIdentifier(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workflow identifier.')
  return id
}

const has = (auth, permission) => auth.permissions.includes(permission)
const notFound = () => new AppError(404, 'WORKFLOW_NOT_FOUND', 'The requested workflow does not exist.')

function preparePlan(interpreted, context, auth, referenceTime, objective) {
  let planned
  let policy
  try {
    planned = planWorkflow(interpreted, context, auth, referenceTime)
    policy = chooseExecutionMode(planned.plan, objective)
  } catch (error) {
    throw new AppError(400, 'WORKFLOW_PLAN_REJECTED', error.message)
  }
  return { ...planned, policy, permission: evaluateWorkflowPermissions(planned.plan, auth) }
}

async function auditWorkflow(workflow, authContext, events) {
  let incomplete = false
  for (const event of events) {
    const { persisted } = await recordWorkflowAudit({ authContext, workflowId: workflow._id, planVersion: workflow.planVersion, actionId: 'workflow', ...event })
    incomplete ||= !persisted
  }
  if (incomplete) {
    workflow.auditIncomplete = true
    await Workflow.updateOne({ _id: workflow._id }, { $set: { auditIncomplete: true } })
  }
}

async function executeAdaptive(workflow, auth) {
  if (!workflow || workflow.status !== 'pending' || workflow.previewRequested || workflow.startedAt ||
      !['automatic','confirmation_required'].includes(workflow.executionMode)) return workflow
  try {
    return await executeWorkflow(workflow._id, auth, workflow.planVersion)
  } catch (error) {
    if (!['WORKFLOW_EXECUTION_IN_PROGRESS','WORKFLOW_EXECUTION_ALREADY_CLOSED','WORKFLOW_CONFIRMATION_REQUIRED'].includes(error.code)) throw error
    return Workflow.findOne({ _id: workflow._id, userId: auth.userId })
  }
}

export async function planWorkflowRequest(input, authContext, config, { auto = false, preview = false } = {}) {
  const auth = await reloadWorkflowUser(authContext)
  const context = validateContextSnapshot(input.context)
  const pinned = context.activeFilters?.asOf
  let referenceTime = /\bcurrent (date range|period|filters)\b/i.test(input.objective) && isAvailableBusinessDate(pinned)
    ? parseBusinessDate(pinned).start : new Date()
  const inputHash = stableSerialize({ objective: input.objective, context })
  const idempotencyKey = input.idempotencyKey
    ? `${auth.userId}:${crypto.createHash('sha256').update(input.idempotencyKey).digest('hex')}`
    : undefined

  async function responseFor(workflow, status, permission) {
    const current = auto && !preview ? await executeAdaptive(workflow, auth) : workflow
    const detail = serializeWorkflow(current, auth)
    return {
      status, interpretation: detail.interpretedIntent, workflow: detail,
      executionMode: current.executionMode, metrics: current.metrics, permissionDecision: permission,
      clarification: detail.clarification, permissionIssues: [],
    }
  }

  async function findExisting() {
    if (!idempotencyKey) return null
    const existing = await Workflow.findOne({ idempotencyKey, userId: auth.userId })
    if (!existing) return null
    const existingHash = stableSerialize({ objective: existing.originalIntent, context: validateContextSnapshot(existing.contextSnapshot) })
    if (existingHash !== inputHash) throw new AppError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'This idempotency key already identifies a different workflow input.')
    return responseFor(existing, 'existing')
  }

  const previous = await findExisting()
  if (previous) return previous
  const correction = parseWorkflowCorrection(input.objective)
  let completedCorrection = null
  let correctionContext = context
  if (correction) {
    const target = context.previousWorkflowId && await Workflow.findOne({ _id: context.previousWorkflowId, userId: auth.userId,
      updatedAt: { $gte: new Date(Date.now() - 60 * 60_000) }, status: { $in: ['pending', 'awaiting_confirmation', 'completed'] } })
    if (!target || target.interpretedIntent.goals?.length !== 1) {
      throw new AppError(409, 'CORRECTION_UNAVAILABLE', 'Choose an unexecuted single-objective workflow. Completed changes require a new objective and approval.')
    }
    const goal = target.interpretedIntent.goals[0]
    const revisedGoal = applyWorkflowCorrection(goal, correction)
    if (!revisedGoal) throw new AppError(409, 'CORRECTION_UNAVAILABLE', 'This correction does not apply to the pending objective.')
    if (target.status === 'completed') {
      completedCorrection = { ...semanticValidateIntent({ schemaVersion: 1, status: 'understood', goals: [revisedGoal] }, target.contextSnapshot, auth), source: 'correction_new_objective' }
      correctionContext = target.contextSnapshot
    } else {
      if (target.cancellationRequestedAt || target.plan.some((step) => step.mutatesState && ['completed', 'running', 'uncertain'].includes(step.status))) {
        throw new AppError(409, 'CORRECTION_UNAVAILABLE', 'This operation already started. Create a new objective and review its approval.')
      }
      if ((target.revisions || []).length >= 6) throw new AppError(409, 'CORRECTION_LIMIT', 'Start a new objective after six revisions.')
      const intent = { ...semanticValidateIntent({ schemaVersion: 1, status: 'understood', goals: [revisedGoal] }, target.contextSnapshot, auth), source: 'correction' }
      const revised = preparePlan(intent, target.contextSnapshot, auth, target.referenceTime, target.originalIntent)
      if (!revised.permission.allowed) throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The corrected objective requires current inventory permissions.')
      const revision = { from: target.planVersion, to: target.planVersion + 1, reason: 'objective_corrected',
        field: correction.kind, previousValue: correction.kind === 'threshold' ? goal.condition?.value : goal.parameters[correction.kind],
        value: correction.value, approvalInvalidated: Boolean(target.confirmation) }
      const updated = await Workflow.findOneAndUpdate({ _id: target._id, userId: auth.userId, __v: target.__v, status: target.status, cancellationRequestedAt: null }, {
        $set: { interpretedIntent: intent, plan: revised.plan, totalSteps: revised.plan.length, completedSteps: 0, failedSteps: 0, stepResults: {},
          status: 'pending', executionMode: revised.policy.mode, currentStepId: revised.plan[0].stepId,
          revisions: [...(target.revisions || []), revision], metrics: revised.metrics },
        $unset: { confirmation: 1, startedAt: 1, completedAt: 1, error: 1, executionId: 1, leaseUntil: 1, continuationPending: 1 },
        $inc: { __v: 1, planVersion: 1 },
      }, { returnDocument: 'after', runValidators: true })
      if (!updated) throw new AppError(409, 'WORKFLOW_STATE_CHANGED', 'The objective changed while applying the correction.')
      await auditWorkflow(updated, auth, [{ eventType: 'workflow_replanned', status: 'completed', outputSummary: revision }])
      return responseFor(updated, 'revised', revised.permission)
    }
  }
  const interpretationStart = performance.now()
  const reference = completedCorrection ? null : await resolveWorkflowReference(input.objective, context, auth)
  if (reference?.scopeReference) referenceTime = reference.scopeReference
  const interpreted = completedCorrection || (reference ? Object.fromEntries(Object.entries(reference).filter(([key]) => key !== 'scopeReference'))
    : await interpretIntent(input.objective, context, auth, config, referenceTime))
  const interpretationDurationMs = Math.max(1, Math.round(performance.now() - interpretationStart))
  const intentEvents = [
    { eventType: 'intent_received', status: 'started', inputSummary: { objectiveLength: input.objective.length } },
    { eventType: 'intent_interpreted', status: 'completed', durationMs: interpretationDurationMs,
      outputSummary: { source: interpreted.source, status: interpreted.status, goalCount: interpreted.goals?.length || 0 } },
  ]

  if (interpreted.status === 'unsupported') {
    await Promise.all(intentEvents.map((event) => recordWorkflowAudit({ authContext: auth, actionId: 'workflow', ...event })))
    return { status: 'unsupported', executionMode: 'restricted', interpretation: interpreted, workflow: null, message: interpreted.message }
  }
  const earlyPermissions = interpreted.permissionIssues?.filter(({ goalType, missingPermissions }) =>
    goalType.includes('customer') || missingPermissions.some((permission) => permission.startsWith('customers:')) ||
    (goalType === 'open_report' && interpreted.goals?.some((goal) => goal.type === 'open_report' && goal.parameters.reportNumber))) || []
  if (earlyPermissions.length) {
    const decisions = earlyPermissions.map(({ goalType, missingPermissions }) => ({ actionId: goalType, missingPermissions, allowed: false }))
    await Promise.all([...intentEvents, { eventType: 'permission_denied', status: 'denied', permissionDecision: { allowed: false, decisions } }]
      .map((entry) => recordWorkflowAudit({ authContext: auth, actionId: 'workflow', ...entry })))
    return { status: 'permission_denied', executionMode: 'restricted', interpretation: publicCustomerIntent(interpreted, auth), workflow: null,
      message: 'The current account cannot perform that operation.', permissionIssues: earlyPermissions, permissionDecision: { allowed: false, decisions } }
  }

  const planned = interpreted.status === 'understood'
    ? preparePlan(interpreted, correctionContext, auth, referenceTime, input.objective) : null
  const permission = planned?.permission
  if (planned && (!permission.allowed || planned.policy.mode === 'restricted')) {
    const event = {
      eventType: 'permission_denied', status: 'denied', permissionDecision: permission.allowed ? { allowed: false, reason: 'execution_policy' } : permission,
    }
    await Promise.all([...intentEvents, event].map((entry) => recordWorkflowAudit({ authContext: auth, actionId: 'workflow', ...entry })))
    return {
      status: permission.allowed ? 'restricted' : 'permission_denied', executionMode: 'restricted', interpretation: publicCustomerIntent(interpreted, auth), workflow: null,
      message: planned.policy.message, permissionDecision: permission,
      permissionIssues: permission.decisions.filter((decision) => !decision.allowed)
        .map((decision) => ({ goalType: decision.actionId, missingPermissions: decision.missingPermissions })),
    }
  }
  const clarification = planned ? undefined : clarificationRecord(interpreted.clarification, input.objective, 1)
  const status = clarification ? 'needs_clarification' : 'planned'
  let workflow
  try {
    workflow = await Workflow.create({
      userId: auth.userId, originalIntent: input.objective, interpretedIntent: interpreted, contextSnapshot: correctionContext,
      status: clarification ? 'awaiting_clarification' : 'pending',
      previewRequested: Boolean(completedCorrection) || !auto || preview,
      executionMode: clarification ? 'clarification_required' : planned.policy.mode, clarification,
      plan: planned?.plan ?? [], totalSteps: planned?.plan.length ?? 0, currentStepId: planned?.plan[0]?.stepId,
      plannerVersion: PLANNER_VERSION, planVersion: 1, referenceTime, idempotencyKey,
      metrics: { ...planned?.metrics, interpretationDurationMs, executedActionCount: 0, retryCount: 0 },
    })
  } catch (error) {
    if (error.code === 11000 && idempotencyKey) {
      const existing = await findExisting()
      if (existing) return existing
    }
    throw error
  }
  const events = clarification ? [{ eventType: 'clarification_requested', status: 'started' }] : [
    { eventType: 'workflow_planned', status: 'completed', durationMs: planned.metrics.planningDurationMs, outputSummary: planned.metrics },
    { eventType: 'permission_allowed', status: 'completed', permissionDecision: permission },
    ...(planned.metrics.reusedFacts ? [{ eventType: 'workflow_optimized', status: 'completed', outputSummary: { reusedFacts: planned.metrics.reusedFacts } }] : []),
  ]
  await auditWorkflow(workflow, auth, [...intentEvents, ...events])
  return responseFor(workflow, status, permission)
}

export async function clarifyWorkflow(workflowId, input, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  const query = { _id: workflowIdentifier(workflowId), userId: auth.userId }
  const workflow = await Workflow.findOne(query)
  if (!workflow) throw notFound()
  const active = workflow.clarification
  const answerHash = crypto.createHash('sha256').update(input.answer).digest('hex')
  if (active?.id === input.clarificationId && active.status === 'answered' && active.planVersion === input.planVersion && active.answerHash === answerHash) {
    return serializeWorkflow(workflow, auth)
  }
  if (workflow.status !== 'awaiting_clarification' || workflow.planVersion !== input.planVersion ||
      active?.id !== input.clarificationId || active.status !== 'pending') {
    throw new AppError(409, 'CLARIFICATION_INVALID', 'That clarification is no longer active.')
  }
  if (new Date(active.expiresAt) <= new Date()) throw new AppError(409, 'CLARIFICATION_EXPIRED', 'That clarification has expired. Submit the objective again.')
  const interpreted = await resolveNumberedReports(await resolveNamedProducts(await resolveNamedCustomers(applyClarification(workflow, input.answer, auth), auth), auth), auth)
  if (interpreted.status === 'needs_clarification' && active.kind === 'stock') {
    if ((active.round || 1) >= 6) throw new AppError(409, 'CLARIFICATION_LIMIT', 'Start a new objective after six clarification rounds.')
    if (interpreted.clarification.resolved?.sku) await getProductBySku(interpreted.clarification.resolved.sku, auth)
    const next = { ...active, ...interpreted.clarification, id: crypto.randomUUID(), round: (active.round || 1) + 1, planVersion: workflow.planVersion + 1 }
    const updated = await Workflow.findOneAndUpdate({ ...query, __v: workflow.__v, status: 'awaiting_clarification',
      'clarification.id': active.id, 'clarification.expiresAt': { $gt: new Date().toISOString() } }, {
      $set: { clarification: next, interpretedIntent: interpreted }, $inc: { __v: 1, planVersion: 1 },
    }, { returnDocument: 'after', runValidators: true })
    if (!updated) throw new AppError(409, 'CLARIFICATION_INVALID', 'That clarification changed while processing the answer.')
    await auditWorkflow(updated, auth, [{ eventType: 'clarification_received', status: 'completed' },
      { eventType: 'clarification_requested', status: 'started', outputSummary: { round: next.round, missingFields: next.missingFields } }])
    return serializeWorkflow(updated, auth)
  }
  if (active.kind === 'customer' && !interpreted.permissionIssues?.length) await getCustomerByCode(input.answer.trim().toUpperCase(), auth, { publicOnly: true })
  if (active.kind === 'product' && !interpreted.permissionIssues?.length) await getProductBySku(input.answer.trim().replace(/^SKU\s+/i, '').toUpperCase(), auth)
  const planned = preparePlan(interpreted, workflow.contextSnapshot, auth, workflow.referenceTime, workflow.originalIntent)
  if (!planned.permission.allowed || planned.policy.mode === 'restricted') {
    await auditWorkflow(workflow, auth, [{ eventType: 'permission_denied', status: 'denied', permissionDecision: planned.permission }])
    throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot perform the clarified workflow.')
  }
  const stock = interpreted.goals.find((goal) => goal.type === 'update_stock')
  if (stock?.parameters.sku) await getProductBySku(stock.parameters.sku, auth)
  const { plan, metrics } = planned
  const updated = await Workflow.findOneAndUpdate({
    ...query, __v: workflow.__v, planVersion: input.planVersion, status: 'awaiting_clarification',
    'clarification.id': input.clarificationId, 'clarification.expiresAt': { $gt: new Date().toISOString() },
  }, {
    $set: { plan, interpretedIntent: interpreted, status: 'pending', executionMode: planned.policy.mode, currentStepId: plan[0].stepId,
      totalSteps: plan.length, clarification: { ...active, status: 'answered', answerHash },
      metrics: { ...workflow.toObject().metrics, ...metrics }, continuationPending: !workflow.previewRequested },
    $inc: { __v: 1, planVersion: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (!updated) {
    const latest = await Workflow.findOne(query)
    if (latest?.clarification?.answerHash === answerHash && latest.clarification.id === input.clarificationId) return serializeWorkflow(latest, auth)
    throw new AppError(409, 'CLARIFICATION_INVALID', 'That clarification changed while processing the answer.')
  }
  await auditWorkflow(updated, auth, [
    { eventType: 'clarification_received', status: 'completed' },
    { eventType: 'workflow_planned', status: 'completed', outputSummary: metrics },
    { eventType: 'permission_allowed', status: 'completed', permissionDecision: planned.permission },
  ])
  return serializeWorkflow(await executeAdaptive(updated, auth), auth)
}

export function serializeWorkflow(workflow, auth, summaryOnly = false) {
  const response = {
    id: String(workflow._id), status: workflow.status, originalIntent: displayObjective(workflow.originalIntent),
    totalSteps: workflow.totalSteps, completedSteps: workflow.completedSteps, failedSteps: workflow.failedSteps,
    createdAt: workflow.createdAt, updatedAt: workflow.updatedAt, startedAt: workflow.startedAt || null, completedAt: workflow.completedAt || null,
    metrics: workflow.metrics || {}, canCancel: canCancel(workflow, auth),
  }
  if (summaryOnly) return response
  const own = String(workflow.userId) === String(auth.userId)
  const current = workflow.plannerVersion === PLANNER_VERSION
  const permission = current && evaluateWorkflowPermissions(workflow.plan, auth).allowed
  const visible = current && permission
  const refreshConfirmation = needsFreshConfirmation(workflow)
  const clarification = workflow.clarification
  const { answerHash: _answerHash, draftGoals: _draftGoals, customerGoalIndex: _index, productGoalIndex: _productIndex,
    reportGoalIndex: _reportIndex, ordered: _ordered, ...publicClarification } = clarification || {}
  const recoveryAvailable = refreshConfirmation || ['retry_read', 'retry_browser'].includes(workflow.error?.recovery)
  const confirmationCurrent = !workflow.confirmation || Date.parse(workflow.confirmation.expiresAt) > Date.now()
  const canExecute = visible && own && !workflow.cancellationRequestedAt && workflow.status === 'pending' && confirmationCurrent
  return {
    ...response, planVersion: workflow.planVersion, referenceTime: workflow.referenceTime, error: workflow.error || null,
    interpretedIntent: visible ? publicCustomerIntent(workflow.interpretedIntent, auth) : null, currentStepId: workflow.currentStepId, auditIncomplete: Boolean(workflow.auditIncomplete),
    canExecute, executionMode: workflow.executionMode, cancellationRequestedAt: workflow.cancellationRequestedAt,
    clarification: own && clarification ? publicClarification : null,
    canClarify: own && visible && workflow.status === 'awaiting_clarification' && clarification?.status === 'pending' && Date.parse(clarification.expiresAt) > Date.now(),
    canResume: own && visible && !workflow.cancellationRequestedAt && recoveryAvailable && (workflow.metrics?.resumeCount || 0) < MAX_RESUMES && (!refreshConfirmation || (workflow.metrics?.replanCount || 0) < MAX_REPLANS),
    refreshConfirmation, revisions: visible ? workflow.revisions || [] : [],
    canReconcile: own && visible && workflow.status === 'uncertain' && workflow.plan.some((step) => step.status === 'uncertain' && step.writeAttempt),
    canRunBrowserCommands: visible && own && !workflow.cancellationRequestedAt && workflow.status === 'awaiting_client',
    continuationPending: visible && own && !workflow.cancellationRequestedAt && Boolean(workflow.continuationPending),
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
      risk: getAction(step.actionId)?.risk, nextRetryAt: step.nextRetryAt || null, durationMs: workflow.stepResults?.[step.stepId]?.durationMs,
      requiredPermissions: actionPermissions(step), mutatesState: step.mutatesState, executionTarget: step.executionTarget,
      parameters: visible ? step.parameters : undefined, resultSummary: visible ? step.resultSummary : undefined,
      condition: visible ? step.condition : undefined,
      writeAttempt: visible ? step.writeAttempt : undefined,
      error: visible ? step.error || null : null, startedAt: step.startedAt || null, completedAt: step.completedAt || null,
    })),
  }
}

function canCancel(workflow, auth) {
  return (has(auth, 'workflows:cancel_all') || (has(auth, 'workflows:cancel_own') && String(workflow.userId) === String(auth.userId))) &&
    !workflow.cancellationRequestedAt && ['pending', 'awaiting_clarification', 'awaiting_confirmation', 'awaiting_client', 'running'].includes(workflow.status)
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
  try {
    await checkConfirmation(workflow, auth, { checkTarget: approved })
  } catch (error) {
    if (['CONFIRMATION_STATE_CHANGED', 'CONFIRMATION_EXPIRED'].includes(error.code)) {
      const details = classifyExecutionError(error, { workflowId })
      await Workflow.updateOne({ ...query, __v: workflow.__v, status: 'awaiting_confirmation', 'confirmation.id': input.confirmationId }, {
        $set: { error: details, executionMode: 'recovery_required' }, $inc: { __v: 1 },
      })
      await auditWorkflow(workflow, auth, [{ eventType: 'confirmation_expired', status: 'failed', errorCode: error.code }])
    }
    throw error
  }
  const set = approved
    ? { status: 'pending', 'confirmation.status': 'approved', 'confirmation.approvedAt': new Date().toISOString() }
    : { status: 'cancelled', 'confirmation.status': 'rejected', completedAt: new Date(), 'plan.$[unfinished].status': 'skipped' }
  const updated = await Workflow.findOneAndUpdate({
    ...query, __v: workflow.__v, status: 'awaiting_confirmation', planVersion: input.planVersion,
    'confirmation.id': input.confirmationId, 'confirmation.status': 'pending', 'confirmation.expiresAt': { $gt: new Date().toISOString() },
  }, { $set: set, $inc: { __v: 1 } }, {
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
  const requestedAt = new Date()
  if (current.status === 'running') {
    const workflow = await Workflow.findOneAndUpdate({ ...query, status: 'running', cancellationRequestedAt: null }, {
      $set: { cancellationRequestedAt: requestedAt, cancellationReason: 'user_requested' },
    }, { returnDocument: 'after' })
    if (!workflow) throw new AppError(409, 'WORKFLOW_CANNOT_CANCEL', 'Execution changed while cancellation was requested.')
    await auditWorkflow(workflow, auth, [{ eventType: 'cancellation_requested', status: 'started' }])
    return serializeWorkflow(workflow, auth)
  }
  const exporting = current.plan.some((step) => step.status === 'awaiting_client' && step.browserClaim)
  const cancellationError = exporting ? classifyExecutionError(new AppError(409, 'UI_EXPORT_UNCERTAIN', 'The browser may have already started the export.'), { workflowId }) : undefined
  const workflow = await Workflow.findOneAndUpdate({
    ...query, __v: current.__v, status: current.status,
  }, {
    $set: {
      status: exporting ? 'uncertain' : 'cancelled', completedAt: requestedAt, cancellationRequestedAt: requestedAt,
      cancellationReason: 'user_requested', 'plan.$[unfinished].status': exporting ? 'uncertain' : 'skipped',
      ...(exporting ? { error: cancellationError, executionMode: 'recovery_required' } : {}),
      ...(current.confirmation && current.confirmation.status !== 'consumed' ? { 'confirmation.status': 'cancelled' } : {}),
      ...(current.clarification?.status === 'pending' ? { 'clarification.status': 'cancelled' } : {}),
    },
    $unset: { currentStepId: 1, continuationPending: 1 }, $inc: { __v: 1 },
  }, { returnDocument: 'after', arrayFilters: [{ 'unfinished.status': { $in: ['pending', 'awaiting_confirmation', 'awaiting_client'] } }] })
  if (!workflow) throw new AppError(409, 'WORKFLOW_CANNOT_CANCEL', 'Execution changed while cancellation was requested.')
  await auditWorkflow(workflow, auth, [{ eventType: exporting ? 'uncertain_mutation_detected' : 'workflow_cancelled', status: exporting ? 'failed' : 'cancelled' }])
  return serializeWorkflow(workflow, auth)
}

function needsFreshConfirmation(workflow) {
  if (workflow.error?.recovery === 'refresh_confirmation') return true
  return ['pending', 'awaiting_confirmation'].includes(workflow.status) &&
    ['approved', 'pending'].includes(workflow.confirmation?.status) &&
    Date.parse(workflow.confirmation.expiresAt) <= Date.now()
}

export async function resumeWorkflow(workflowId, input, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  const owner = { _id: workflowIdentifier(workflowId), userId: auth.userId }
  const stored = await Workflow.findOne(owner)
  if (!stored) throw notFound()
  const workflow = await reconcileExpiredClaim(stored)
  if (input.planVersion !== workflow.planVersion) throw new AppError(409, 'PLAN_VERSION_CHANGED', 'The requested plan version has changed.')
  const permission = evaluateWorkflowPermissions(workflow.plan, auth)
  if (!permission.allowed || !has(auth, 'intents:execute')) {
    await auditWorkflow(workflow, auth, [{ eventType: 'permission_denied', status: 'denied', permissionDecision: permission }])
    throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot continue this workflow.')
  }
  const refresh = needsFreshConfirmation(workflow) ||
    (input.refreshConfirmation === true && workflow.status === 'awaiting_confirmation' && workflow.confirmation?.status === 'pending')
  if (!['awaiting_confirmation', 'pending', 'failed', 'partially_completed'].includes(workflow.status) ||
      workflow.plannerVersion !== PLANNER_VERSION || workflow.cancellationRequestedAt || workflow.error?.mayHaveCommitted ||
      (!refresh && !['retry_read', 'retry_browser'].includes(workflow.error?.recovery)) ||
      (workflow.metrics?.resumeCount || 0) >= MAX_RESUMES || (refresh && (workflow.metrics?.replanCount || 0) >= MAX_REPLANS)) {
    throw new AppError(409, 'RECOVERY_NOT_AVAILABLE', 'Recovery is unavailable for this workflow state.')
  }
  const { steps, revision } = buildRecoveryPlan(workflow, auth, refresh)
  if (!evaluateWorkflowPermissions(steps, auth).allowed) throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot run the refreshed plan.')
  const unset = { error: 1, completedAt: 1, currentStepId: 1, leaseUntil: 1 }
  if (revision) unset.confirmation = 1
  const updated = await Workflow.findOneAndUpdate({
    ...owner, __v: workflow.__v, status: workflow.status, planVersion: input.planVersion, cancellationRequestedAt: null,
  }, {
    $set: {
      plan: steps, status: 'pending', continuationPending: true, failedSteps: 0, totalSteps: steps.length,
      executionMode: revision || steps.some((step) => step.status !== 'completed' && step.requiresConfirmation) ? 'confirmation_required' : 'automatic',
      ...(revision ? { revisions: [...(workflow.revisions || []), revision] } : {}),
    },
    $unset: unset,
    $inc: { __v: 1, 'metrics.resumeCount': 1, ...(revision ? { planVersion: 1, 'metrics.replanCount': 1 } : {}) },
  }, { returnDocument: 'after', runValidators: true })
  if (!updated) throw new AppError(409, 'WORKFLOW_STATE_CHANGED', 'This workflow was already updated. Reload its current status.')
  await auditWorkflow(updated, auth, [
    { eventType: 'recovery_started', status: 'started', errorCode: workflow.error?.code },
    ...(revision ? [{ eventType: 'workflow_replanned', status: 'completed', outputSummary: revision }] : []),
    { eventType: 'workflow_resumed', status: 'started', outputSummary: { preservedCompleted: workflow.completedSteps } },
  ])
  try {
    return serializeWorkflow(await executeWorkflow(updated._id, auth, updated.planVersion), auth)
  } catch (error) {
    if (!['WORKFLOW_EXECUTION_IN_PROGRESS', 'WORKFLOW_EXECUTION_ALREADY_CLOSED'].includes(error.code)) throw error
    return serializeWorkflow(await Workflow.findOne(owner), auth)
  }
}

export async function reconcileWorkflowOutcome(workflowId, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  const workflow = await Workflow.findOne({ _id: workflowIdentifier(workflowId), userId: auth.userId })
  if (!workflow) throw notFound()
  if (!evaluateWorkflowPermissions(workflow.plan, auth).allowed) throw new AppError(403, 'FORBIDDEN', 'The current account cannot inspect this workflow outcome.')
  const step = workflow.plan.find((entry) => entry.status === 'uncertain' && entry.writeAttempt)
  if (workflow.status !== 'uncertain' || !step) throw new AppError(409, 'RECOVERY_NOT_AVAILABLE', 'There is no recorded write attempt to inspect.')
  const attempted = step.writeAttempt
  const preview = workflow.confirmation?.preview.find((entry) => entry.stepId === step.stepId)?.preview
  let observed
  try {
    if (attempted.productId) {
      const product = await getProductById(attempted.productId, auth)
      observed = { sku: product.sku, name: product.name, stock: product.stock, version: product.expectedVersion }
    } else if (attempted.orderId) {
      const order = await getOrderById(attempted.orderId, auth)
      observed = { orderNumber: order.orderNumber, status: order.status, version: order.expectedVersion }
    } else if (attempted.customerId || attempted.customerCode) {
      const customer = attempted.customerId ? await getCustomerById(attempted.customerId, auth, { publicOnly: true })
        : await getCustomerByCode(attempted.customerCode, auth, { publicOnly: true })
      observed = { customerCode: customer.customerCode, status: customer.status, version: customer.expectedVersion }
    } else if (step.actionId === 'reports.generate') {
      const reports = await Report.find({ workflowId: workflow._id, userId: auth.userId }).select('reportNumber createdAt').limit(5).lean()
      observed = { reports: reports.map(({ reportNumber, createdAt }) => ({ reportNumber, createdAt })) }
    }
  } catch (error) {
    if (!['PRODUCT_NOT_FOUND', 'ORDER_NOT_FOUND', 'CUSTOMER_NOT_FOUND'].includes(error.code)) throw error
    observed = { recordAvailable: false }
  }
  return {
    actionId: step.actionId, attemptedAt: step.startedAt, attempted,
    previous: preview ? { stock: preview.currentStock, status: preview.currentStatus || preview.before?.status, version: preview.recordVersion ?? preview.resource?.version } : undefined,
    expected: preview ? { stock: preview.proposedStock, status: preview.proposedStatus || preview.proposed?.status, changedFields: preview.proposed?.changedFields } : undefined,
    observed, observedAt: new Date(), outcome: 'unknown',
  }
}
