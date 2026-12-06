import crypto from 'node:crypto'
import Workflow from '../models/Workflow.js'
import { getAction } from './actionRegistry.js'
import { evaluateWorkflowPermissions, reloadWorkflowUser } from './permissionEngine.js'
import { resolveStepParameters, validateWorkflowPlan } from './workflowValidator.js'
import { verifyActionResult } from './stateVerifier.js'
import { checkConfirmation, createConfirmation, previewMutation } from './confirmationEngine.js'
import { recordWorkflowAudit } from '../services/audit.service.js'
import { isJsonCompatible } from '../utils/structuredData.js'
import AppError from '../utils/AppError.js'
import { issueBrowserCommand } from './browserCommands.js'

export const PLANNER_VERSION = 'step11-v2'
const leaseDeadline = () => new Date(Date.now() + 120_000)
const safeWriteRejections = new Set([
  'FORBIDDEN', 'VALIDATION_ERROR', 'PRODUCT_NOT_FOUND', 'ORDER_NOT_FOUND', 'PRODUCT_STATE_CONFLICT',
  'ORDER_STATE_CONFLICT', 'INVALID_STOCK_RESULT', 'PRODUCT_STOCK_UPDATE_NOT_ALLOWED', 'INVALID_ORDER_TRANSITION',
  'ORDER_CANCELLATION_NOT_ALLOWED', 'REPORT_SNAPSHOT_TOO_LARGE',
])

function safeError(error, code, message) {
  return error instanceof AppError ? { code: error.code, message: error.message } : { code, message }
}

function terminalize(workflow, status) {
  workflow.status = status
  workflow.completedAt = new Date()
  workflow.currentStepId = undefined
  for (const step of workflow.plan) {
    if (['pending', 'awaiting_confirmation', 'awaiting_client'].includes(step.status)) step.status = 'skipped'
  }
}

function writeReceipt(parameters) {
  return Object.fromEntries(Object.entries(parameters).filter(([key]) =>
    ['productId', 'orderId', 'expectedVersion', 'operation', 'quantity', 'status', 'reportType', 'format', 'filters'].includes(key)))
}

export async function executeWorkflow(workflowId, auth, planVersion) {
  const owner = { _id: workflowId, userId: auth.userId }
  const executionId = crypto.randomUUID()
  const workflow = await Workflow.findOneAndUpdate({
    ...owner, ...(planVersion ? { planVersion } : {}), plannerVersion: PLANNER_VERSION,
    status: 'pending', completedAt: null,
    $or: [
      { confirmation: { $exists: false } },
      { 'confirmation.status': 'consumed' },
      { 'confirmation.status': 'approved', 'confirmation.expiresAt': { $gt: new Date().toISOString() } },
    ],
  }, { $set: { status: 'running', executionId, leaseUntil: leaseDeadline() }, $unset: { error: 1, continuationPending: 1 } }, { returnDocument: 'after' })

  if (!workflow) {
    const current = await Workflow.findOne(owner)
    if (!current) throw new AppError(404, 'WORKFLOW_NOT_FOUND', 'The requested workflow does not exist.')
    if (planVersion && current.planVersion !== planVersion) throw new AppError(409, 'PLAN_VERSION_CHANGED', 'The requested plan version has changed.')
    if (current.status === 'awaiting_confirmation') throw new AppError(409, 'WORKFLOW_CONFIRMATION_REQUIRED', 'Approve the pending action before execution.')
    if (current.status === 'pending' && current.plannerVersion !== PLANNER_VERSION) throw new AppError(409, 'WORKFLOW_REPLAN_REQUIRED', 'Plan this objective again using the current action contracts.')
    if (current.status === 'pending' && current.confirmation?.status === 'approved') throw new AppError(409, 'CONFIRMATION_EXPIRED', 'The confirmation has expired. Plan a new workflow.')
    if (current.status === 'running') throw new AppError(409, 'WORKFLOW_EXECUTION_IN_PROGRESS', 'This workflow already has an execution claim.')
    throw new AppError(409, 'WORKFLOW_EXECUTION_ALREADY_CLOSED', 'This workflow is closed or awaiting browser execution.')
  }

  workflow.startedAt ??= new Date()
  const start = performance.now()
  const audit = async (attributes, actor = auth) => {
    const logged = await recordWorkflowAudit({ authContext: actor, workflowId, executionId, ...attributes })
    if (!logged.persisted) workflow.auditIncomplete = true
  }
  const actionOrder = new Map(workflow.plan.map((step) => [step.stepId, step]))
  const verified = new Map(workflow.plan.filter((step) => step.status === 'completed' &&
    (step.executionTarget === 'frontend' ? step.resultSummary?.browserVerified : workflow.stepResults[step.stepId]?.verification?.verified))
    .map((step) => [step.stepId, step.executionTarget === 'backend' ? workflow.stepResults[step.stepId].result : null]))
  const freshAuth = async () => ({
    ...await reloadWorkflowUser(auth), workflowId: String(workflow._id), workflowReferenceTime: workflow.referenceTime,
  })

  async function fail(step, error, uncertain = false, durationMs = 0) {
    if (step) {
      step.status = uncertain ? 'uncertain' : 'failed'
      step.error = error
      step.completedAt = new Date()
      workflow.failedSteps += 1
    }
    workflow.error = error
    terminalize(workflow, uncertain ? 'uncertain' : workflow.completedSteps ? 'partially_completed' : 'failed')
    await workflow.save()
    if (step) {
      await audit({
        stepId: step.stepId, actionId: step.actionId,
        eventType: error.code === 'WORKFLOW_PERMISSION_DENIED' ? 'permission_denied' : 'action_failed',
        status: error.code === 'WORKFLOW_PERMISSION_DENIED' ? 'denied' : 'failed',
        attempt: step.attempts, durationMs, errorCode: error.code, errorMessage: error.message,
        permissionDecision: { allowed: error.code !== 'WORKFLOW_PERMISSION_DENIED' },
      })
    }
  }

  try {
    let validation
    try {
      validation = validateWorkflowPlan(workflow.plan)
    } catch {
      throw new AppError(409, 'INVALID_WORKFLOW_PLAN', 'The stored workflow plan is invalid.')
    }
    const current = await freshAuth()
    const permissions = evaluateWorkflowPermissions(workflow.plan, current)
    if (!permissions.allowed) {
      await audit({ actionId: 'workflow', eventType: 'permission_denied', status: 'denied', permissionDecision: permissions }, current)
      throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'The current account cannot perform every action in this workflow.')
    }
    for (const id of validation.orderedStepIds) {
      const step = actionOrder.get(id)
      if (step.status === 'completed') continue
      workflow.currentStepId = id
      const stepStart = performance.now()
      let dispatched = false
      let verifying = false
      let persisted = false
      try {
        if (!step.dependsOn.every((dependency) => verified.has(dependency))) throw new AppError(409, 'MISSING_DEPENDENCY_RESULT', 'A required dependency has no verified result.')
        const action = getAction(step.actionId)
        const current = await freshAuth()
        if (!evaluateWorkflowPermissions([step], current).allowed) throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'Permission changed before this action ran.')
        let parameters
        try {
          parameters = resolveStepParameters(step, verified)
        } catch {
          throw new AppError(409, 'INVALID_RUNTIME_PARAMETERS', 'The resolved action parameters failed validation.')
        }
        if (step.executionTarget === 'frontend') {
          step.status = 'awaiting_client'
          step.startedAt = new Date()
          step.attempts += 1
          step.resultSummary = { pendingCommand: issueBrowserCommand(step, parameters, workflow.referenceTime), verified: false }
          workflow.status = 'awaiting_client'
          await audit({ stepId: id, actionId: action.id, eventType: 'action_started', status: 'started', attempt: step.attempts }, current)
          break
        }
        let preview
        if (action.requiresConfirmation) {
          if (step.status !== 'awaiting_confirmation') {
            preview = await previewMutation(action.id, parameters, current)
            workflow.confirmation = createConfirmation(workflow, step, parameters, preview)
            step.status = 'awaiting_confirmation'
            workflow.status = 'awaiting_confirmation'
            await audit({ stepId: id, actionId: action.id, eventType: 'confirmation_requested', status: 'started', inputSummary: writeReceipt(parameters) }, current)
            break
          }
          if (workflow.confirmation?.status !== 'approved') throw new AppError(409, 'WORKFLOW_CONFIRMATION_REQUIRED', 'This action requires approval.')
          const confirmation = await checkConfirmation(workflow, current, { step, parameters })
          preview = confirmation.preview[0].preview
        }
        step.status = 'running'
        step.attempts += 1
        step.startedAt = new Date()
        if (action.mutatesState) step.writeAttempt = writeReceipt(parameters)
        workflow.leaseUntil = leaseDeadline()
        await workflow.save()
        const stepAudit = (attributes) => audit({ stepId: id, actionId: action.id, attempt: step.attempts, ...attributes }, current)
        await stepAudit({ eventType: 'action_started', status: 'started', inputSummary: action.mutatesState ? step.writeAttempt : {} })
        dispatched = true
        const output = await action.handler(parameters, current)
        verifying = true
        const { result, verification } = await verifyActionResult(action.id, parameters, output, current, preview)
        const completedAt = new Date()
        const durationMs = Math.round(performance.now() - stepStart)
        const results = { ...workflow.stepResults, [id]: { result, verification, completedAt: completedAt.toISOString(), durationMs } }
        if (!isJsonCompatible(results)) throw new Error('Workflow results exceed their storage limit.')

        step.status = 'completed'
        step.completedAt = completedAt
        step.resultSummary = verification
        workflow.stepResults = results
        workflow.completedSteps += 1
        if (action.requiresConfirmation) workflow.confirmation = { ...workflow.confirmation, status: 'consumed' }
        try {
          await workflow.save()
          persisted = true
        } catch (error) {
          // Reconcile against persisted state before reporting any write outcome.
          const durable = await Workflow.findOne(owner)
          if (!durable || durable.executionId !== executionId || durable.status !== 'running') throw error
          if (!durable.plan.some((entry) => entry.stepId === id && entry.status === 'completed')) {
            workflow.stepResults = durable.stepResults
            workflow.completedSteps = durable.completedSteps
            workflow.confirmation = durable.confirmation
            step.resultSummary = undefined
            throw error
          }
          persisted = true
        }
        verified.set(id, result)
        await stepAudit({ eventType: 'action_completed', status: 'completed', durationMs, outputSummary: verification.summary })
        await stepAudit({ eventType: 'state_verified', status: 'completed', durationMs, verificationResult: verification })
      } catch (error) {
        if (persisted) throw error
        const uncertain = step.mutatesState && dispatched && (verifying || !(error instanceof AppError && safeWriteRejections.has(error.code)))
        if (verifying) await audit({ stepId: id, actionId: step.actionId, eventType: 'verification_failed', status: 'failed', attempt: step.attempts, errorCode: 'STATE_VERIFICATION_FAILED' })
        const details = uncertain
          ? { code: 'MUTATION_OUTCOME_UNCERTAIN', message: 'The write may have committed. Review the recorded attempt before repeating this objective.' }
          : safeError(error, verifying ? 'STATE_VERIFICATION_FAILED' : 'ACTION_EXECUTION_FAILED', verifying ? 'The action result failed verification.' : 'The business action could not be completed.')
        await fail(step, details, uncertain, Math.round(performance.now() - stepStart))
        break
      }
    }

    if (workflow.status === 'running') terminalize(workflow, 'completed')
  } catch (error) {
    if (workflow.status !== 'running') throw error
    await fail(null, safeError(error, 'WORKFLOW_EXECUTION_FAILED', 'Execution stopped before the remaining actions could run.'))
  }

  workflow.metrics.executionDurationMs = (workflow.metrics.executionDurationMs || 0) + Math.max(1, Math.round(performance.now() - start))
  workflow.metrics.executedActionCount = workflow.completedSteps
  workflow.leaseUntil = undefined
  await workflow.save()
  const eventType = { completed: 'workflow_completed', partially_completed: 'workflow_partially_completed', failed: 'workflow_failed', uncertain: 'workflow_failed' }[workflow.status]
  if (eventType) {
    await audit({ actionId: 'workflow', eventType, status: workflow.status === 'completed' ? 'completed' : 'failed', durationMs: workflow.metrics.executionDurationMs,
      outputSummary: { completedSteps: workflow.completedSteps, failedSteps: workflow.failedSteps }, errorCode: workflow.error?.code })
    if (workflow.isModified('auditIncomplete')) await workflow.save()
  }
  return workflow
}

export async function reconcileExpiredClaim(workflow) {
  if (workflow.status !== 'running' || !(workflow.leaseUntil <= new Date())) return workflow
  const nextPlan = workflow.plan.map((step) => step.toObject())
  const active = nextPlan.find((step) => step.status === 'running')
  const uncertain = Boolean(active?.mutatesState && active.writeAttempt)
  const error = uncertain
    ? { code: 'MUTATION_OUTCOME_UNCERTAIN', message: 'Execution was interrupted after the write attempt was recorded. Review the target before repeating the objective.' }
    : { code: 'WORKFLOW_INTERRUPTED', message: 'Execution was interrupted before the remaining actions could run.' }
  const completedAt = new Date()
  if (active) Object.assign(active, { status: uncertain ? 'uncertain' : 'failed', error, completedAt })
  for (const step of nextPlan) {
    if (['pending', 'awaiting_confirmation', 'awaiting_client'].includes(step.status)) step.status = 'skipped'
  }
  const reconciled = await Workflow.findOneAndUpdate({
    _id: workflow._id, __v: workflow.__v, status: 'running', leaseUntil: { $lte: completedAt },
  }, {
    $set: {
      plan: nextPlan, error, completedAt,
      status: uncertain ? 'uncertain' : workflow.completedSteps ? 'partially_completed' : 'failed',
      failedSteps: workflow.failedSteps + (active ? 1 : 0),
    },
    $unset: { leaseUntil: 1, currentStepId: 1 },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (!reconciled) return Workflow.findById(workflow._id)
  const logged = await recordWorkflowAudit({
    authContext: { userId: String(workflow.userId) }, workflowId: workflow._id, executionId: workflow.executionId,
    stepId: active?.stepId, actionId: active?.actionId || 'workflow', eventType: 'workflow_failed', status: 'failed',
    errorCode: error.code, errorMessage: error.message, attempt: active?.attempts,
  })
  if (!logged.persisted) {
    reconciled.auditIncomplete = true
    await reconciled.save()
  }
  return reconciled
}
