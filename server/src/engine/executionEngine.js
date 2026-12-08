import crypto from 'node:crypto'
import { evaluateCondition } from './conditions.js'
import { setTimeout as delay } from 'node:timers/promises'
import { classifyExecutionError } from './executionErrors.js'
import { MAX_INLINE_RETRIES } from './executionPolicy.js'
import Workflow from '../models/Workflow.js'
import Product from '../models/Product.js'
import Order from '../models/Order.js'
import Customer from '../models/Customer.js'
import Report from '../models/Report.js'
import { stockOperationIdentity, workflowOperationIdentity, operationRequestHash } from './operationIdentity.js'
import { getOrderById } from '../services/order.service.js'
import { getCustomerById } from '../services/customer.service.js'
import { serializeReport } from '../services/report.service.js'
import { runBoundedRead } from './readConcurrency.js'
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
function terminalize(workflow, status) {
  workflow.status = status
  workflow.completedAt = new Date()
  workflow.currentStepId = undefined
  for (const step of workflow.plan) {
    if (['pending', 'running', 'awaiting_confirmation', 'awaiting_client'].includes(step.status)) step.status = 'skipped'
  }
}

function writeReceipt(parameters) {
  return Object.fromEntries(Object.entries(parameters).filter(([key]) =>
    ['productId', 'orderId', 'customerId', 'customerCode', 'expectedVersion', 'operation', 'quantity', 'status', 'reportType', 'format', 'filters'].includes(key)))
}

export async function executeWorkflow(workflowId, auth, planVersion) {
  const owner = { _id: workflowId, userId: auth.userId }
  const executionId = crypto.randomUUID()
  const workflow = await Workflow.findOneAndUpdate({
    ...owner, ...(planVersion ? { planVersion } : {}), plannerVersion: PLANNER_VERSION,
    status: 'pending', completedAt: null, cancellationRequestedAt: null,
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
    if (current.status === 'pending' && current.confirmation?.status === 'approved') throw new AppError(409, 'CONFIRMATION_EXPIRED', 'The confirmation has expired. Refresh the confirmation.')
    if (current.status === 'running') throw new AppError(409, 'WORKFLOW_EXECUTION_IN_PROGRESS', 'This workflow already has an execution claim.')
    throw new AppError(409, 'WORKFLOW_EXECUTION_ALREADY_CLOSED', 'This workflow is closed or awaiting browser execution.')
  }

  workflow.startedAt ??= new Date()
  const start = performance.now()
  const audit = async (attributes, actor = auth) => {
    const logged = await recordWorkflowAudit({ authContext: actor, workflowId, executionId, planVersion: workflow.planVersion, ...attributes })
    if (!logged.persisted) workflow.auditIncomplete = true
  }
  const actionOrder = new Map(workflow.plan.map((step) => [step.stepId, step]))
  const verified = new Map(workflow.plan.filter((step) => step.status === 'completed' &&
    (step.executionTarget === 'frontend' ? step.resultSummary?.browserVerified : workflow.stepResults[step.stepId]?.verification?.verified))
    .map((step) => [step.stepId, step.executionTarget === 'backend' ? workflow.stepResults[step.stepId].result : null]))
  const freshAuth = async () => ({
    ...await reloadWorkflowUser(auth), workflowId: String(workflow._id), workflowReferenceTime: workflow.referenceTime,
  })

  async function checkExecutionClaim() {
    const claim = await Workflow.findOne({ ...owner, executionId, status: 'running' }).select('cancellationRequestedAt').lean()
    if (!claim) throw new AppError(409, 'WORKFLOW_CLAIM_LOST', 'Execution is no longer current.')
    if (claim.cancellationRequestedAt) throw new AppError(409, 'WORKFLOW_CANCEL_REQUESTED', 'Cancellation was requested.')
  }

  function cancelAtBoundary() {
    if (workflow.confirmation && workflow.confirmation.status !== 'consumed') {
      workflow.confirmation = { ...workflow.confirmation, status: 'cancelled' }
    }
    for (const step of workflow.plan) step.nextRetryAt = undefined
    terminalize(workflow, 'cancelled')
  }

  async function fail(step, error, uncertain = false, durationMs = 0) {
    if (step) {
      step.status = uncertain ? 'uncertain' : 'failed'
      step.error = error
      step.completedAt = new Date()
      workflow.failedSteps += 1
    }
    workflow.error = error
    if (error.recoverable || error.mayHaveCommitted) workflow.executionMode = 'recovery_required'
    terminalize(workflow, uncertain ? 'uncertain' : workflow.completedSteps ? 'partially_completed' : 'failed')
    await workflow.save()
    if (step) {
      await audit({
        stepId: step.stepId, actionId: step.actionId,
        eventType: error.code === 'WORKFLOW_PERMISSION_DENIED' ? 'permission_denied' : 'action_failed',
        status: error.code === 'WORKFLOW_PERMISSION_DENIED' ? 'denied' : 'failed',
        attempt: step.attempts, durationMs, errorCode: error.code, errorMessage: error.message,
        permissionDecision: { allowed: error.code !== 'WORKFLOW_PERMISSION_DENIED' },
        outputSummary: { category: error.category, recovery: error.recovery },
      })
      if (uncertain) await audit({ stepId: step.stepId, actionId: step.actionId, eventType: 'uncertain_mutation_detected', status: 'failed', errorCode: error.code })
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
    const prefetched = new Map()
    async function launchReadyReadBatch(startIndex) {
      const prepared = []
      for (const candidateId of validation.orderedStepIds.slice(startIndex)) {
        const step = actionOrder.get(candidateId)
        if (prepared.length === 3 || step.status !== 'pending' || step.condition || step.executionTarget !== 'backend' ||
            step.mutatesState || step.requiresConfirmation || !step.dependsOn.every((dependency) => verified.has(dependency))) break
        const action = getAction(step.actionId)
        if (!action) break
        const actor = await freshAuth()
        if (!evaluateWorkflowPermissions([step], actor).allowed) break
        let parameters
        try { parameters = resolveStepParameters(step, verified) } catch { break }
        prepared.push({ step, action, actor, parameters })
      }
      if (prepared.length > 1) {
        for (const { step } of prepared) {
          step.status = 'running'
          step.attempts += 1
          step.startedAt = new Date()
        }
        workflow.leaseUntil = leaseDeadline()
        await workflow.save()
        await checkExecutionClaim()
        for (const { step, action, actor } of prepared) {
          await audit({ stepId: step.stepId, actionId: action.id, eventType: 'action_started',
            status: 'started', attempt: step.attempts }, actor)
        }
        let activeReads = 0
        for (const { step, action, actor, parameters } of prepared) {
          const startedMs = performance.now()
          const promise = runBoundedRead(async () => {
            activeReads += 1
            workflow.metrics.maxObservedReadConcurrency = Math.max(workflow.metrics.maxObservedReadConcurrency || 0, activeReads)
            try { return await action.handler(parameters, { ...actor, executionId, stepId: step.stepId }) }
            finally { activeReads -= 1 }
          }).then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }))
          prefetched.set(step.stepId, { promise, startedMs })
        }
      }
    }
    for (const [index, id] of validation.orderedStepIds.entries()) {
      const step = actionOrder.get(id)
      if (step.status === 'completed' || (step.status === 'skipped' && step.resultSummary?.condition?.met === false)) continue
      if (!prefetched.has(id) && step.status === 'pending') await launchReadyReadBatch(index)
      workflow.currentStepId = id
      const stepStart = prefetched.get(id)?.startedMs ?? performance.now()
      const action = getAction(step.actionId)
      let dispatched = false
      let verifying = false
      let persisted = false
      try {
        if (step.condition) {
          const evaluation = evaluateCondition(step.condition.predicate, verified.get(step.condition.fromStep))
          step.resultSummary = { ...step.resultSummary, condition: evaluation }
          await audit({ stepId: id, actionId: action.id, eventType: 'state_verified', status: 'completed',
            outputSummary: { condition: evaluation } })
          if (!evaluation.met) {
            step.status = 'skipped'
            step.completedAt = new Date()
            await workflow.save()
            continue
          }
        }
        if (!step.dependsOn.every((dependency) => verified.has(dependency))) throw new AppError(409, 'MISSING_DEPENDENCY_RESULT', 'A required dependency has no verified result.')
        await checkExecutionClaim()
        let current = await freshAuth()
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
          step.resultSummary = { ...step.resultSummary, pendingCommand: issueBrowserCommand(step, parameters, workflow.referenceTime), verified: false }
          workflow.status = 'awaiting_client'
          await audit({ stepId: id, actionId: action.id, eventType: 'action_started', status: 'started', attempt: step.attempts }, current)
          await audit({ stepId: id, actionId: action.id, eventType: 'frontend_command_issued', status: 'started', outputSummary: { command: step.resultSummary.pendingCommand.command } }, current)
          break
        }
        let preview
        if (action.requiresConfirmation) {
          if (step.status !== 'awaiting_confirmation') {
            preview = await previewMutation(action.id, parameters, current)
            await checkExecutionClaim()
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
        const stepAudit = (attributes) => audit({ stepId: id, actionId: action.id, attempt: step.attempts, ...attributes }, current)
        let output
        let retry = false
        for (;;) {
          await checkExecutionClaim()
          if (retry) {
            current = await freshAuth()
            if (!evaluateWorkflowPermissions([step], current).allowed) throw new AppError(403, 'WORKFLOW_PERMISSION_DENIED', 'Permission changed before this action ran.')
          }
          let attemptedError
          if (prefetched.has(id) && !retry) {
            dispatched = true
            const attempt = await prefetched.get(id).promise
            if (attempt.ok) { output = attempt.value; break }
            attemptedError = attempt.error
          } else {
            step.status = 'running'
            step.nextRetryAt = undefined
            step.attempts += 1
            step.startedAt ??= new Date()
            if (action.mutatesState) step.writeAttempt = writeReceipt(parameters)
            workflow.leaseUntil = leaseDeadline()
            await workflow.save()
            await stepAudit({ eventType: retry ? 'action_retried' : 'action_started', status: 'started', inputSummary: action.mutatesState ? step.writeAttempt : {} })
            await checkExecutionClaim()
            dispatched = true
            try { output = await action.handler(parameters, { ...current, executionId, stepId: id }); break }
            catch (error) { attemptedError = error }
          }
          {
            const error = attemptedError
            const failure = classifyExecutionError(error, { action, phase: 'dispatched' })
            const retryCount = workflow.metrics.retryCount || 0
            if (failure.recovery !== 'retry_read' || step.attempts >= step.maxAttempts || retryCount >= MAX_INLINE_RETRIES) throw error
            dispatched = false
            const waitMs = 400 * 2 ** Math.min(step.attempts - 1, 2) + crypto.randomInt(100)
            retry = true
            workflow.metrics.retryCount = retryCount + 1
            step.nextRetryAt = new Date(Date.now() + waitMs)
            await workflow.save()
            await stepAudit({ eventType: 'action_retry_scheduled', status: 'started', errorCode: failure.code, outputSummary: { waitMs, category: failure.category } })
            await delay(waitMs)
          }
        }
        verifying = true
        const { result, verification } = await verifyActionResult(action.id, parameters, output, current, preview)
        const completedAt = new Date()
        const durationMs = Math.round(performance.now() - stepStart)
        const results = { ...workflow.stepResults, [id]: { result, verification, completedAt: completedAt.toISOString(), durationMs } }
        if (!isJsonCompatible(results)) throw new Error('Workflow results exceed their storage limit.')

        step.status = 'completed'
        step.completedAt = completedAt
        step.resultSummary = { ...step.resultSummary, ...verification }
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
        if (error?.code === 'WORKFLOW_CANCEL_REQUESTED') {
          cancelAtBoundary()
          break
        }
        if (error?.code === 'WORKFLOW_CLAIM_LOST') throw error
        step.nextRetryAt = undefined
        const details = classifyExecutionError(error, {
          action, workflowId, stepId: id, phase: verifying ? 'verification' : dispatched ? 'dispatched' : 'preparation',
        })
        if (verifying) await audit({ stepId: id, actionId: step.actionId, eventType: 'verification_failed', status: 'failed', attempt: step.attempts, errorCode: 'STATE_VERIFICATION_FAILED' })
        await fail(step, details, details.mayHaveCommitted, Math.round(performance.now() - stepStart))
        break
      }
    }

    if (['running', 'awaiting_client', 'awaiting_confirmation'].includes(workflow.status)) await checkExecutionClaim()
    if (workflow.status === 'running') terminalize(workflow, 'completed')
  } catch (error) {
    if (error?.code === 'WORKFLOW_CANCEL_REQUESTED') cancelAtBoundary()
    else if (workflow.status !== 'running' || error?.code === 'WORKFLOW_CLAIM_LOST') throw error
    else await fail(null, classifyExecutionError(error, { workflowId }))
  }

  workflow.metrics.executionDurationMs = (workflow.metrics.executionDurationMs || 0) + Math.max(1, Math.round(performance.now() - start))
  workflow.metrics.executedActionCount = workflow.completedSteps
  if (workflow.completedAt) workflow.metrics.totalDurationMs = Math.max(0, workflow.completedAt - workflow.createdAt)
  workflow.leaseUntil = undefined
  if (['completed', 'awaiting_client', 'awaiting_confirmation'].includes(workflow.status)) {
    workflow.$where = { cancellationRequestedAt: null }
    try {
      await workflow.save()
    } catch (error) {
      const cancelled = await Workflow.exists({ ...owner, executionId, status: 'running', cancellationRequestedAt: { $ne: null } })
      if (!cancelled) throw error
      workflow.$where = undefined
      cancelAtBoundary()
      await workflow.save()
    } finally {
      workflow.$where = undefined
    }
  } else await workflow.save()
  const eventType = { completed: 'workflow_completed', partially_completed: 'workflow_partially_completed', failed: 'workflow_failed', uncertain: 'workflow_failed', cancelled: 'workflow_cancelled' }[workflow.status]
  if (eventType) {
    await audit({ actionId: 'workflow', eventType, status: ['completed', 'cancelled'].includes(workflow.status) ? workflow.status : 'failed', durationMs: workflow.metrics.executionDurationMs,
      outputSummary: { completedSteps: workflow.completedSteps, failedSteps: workflow.failedSteps }, errorCode: workflow.error?.code })
    if (workflow.isModified('auditIncomplete')) await workflow.save()
  }
  return workflow
}

async function recoverRecordReceipt(workflow, active) {
  if (!active?.writeAttempt || !['orders.cancel', 'orders.updateStatus', 'customers.create', 'customers.update',
    'customers.updateStatus', 'reports.generate'].includes(active.actionId)) return null
  try {
    const actor = { ...await reloadWorkflowUser({ userId: String(workflow.userId) }),
      workflowId: String(workflow._id), workflowReferenceTime: workflow.referenceTime, stepId: active.stepId }
    if (!evaluateWorkflowPermissions([active], actor).allowed) return null
    const verified = new Map(workflow.plan.filter((step) => step.status === 'completed' && workflow.stepResults[step.stepId]?.verification?.verified)
      .map((step) => [step.stepId, workflow.stepResults[step.stepId].result]))
    const parameters = resolveStepParameters(active, verified)
    let record, receipt, output, requestHash
    if (active.actionId.startsWith('orders.')) {
      const { orderId, ...input } = parameters
      record = await Order.findById(orderId)
      receipt = record?.lastWorkflowReceipt
      requestHash = operationRequestHash(input)
      if (record?.__v !== receipt?.recordVersion || record?.status !== receipt?.status) return null
      output = await getOrderById(orderId, actor)
    } else if (active.actionId === 'customers.create') {
      const { customerCode, ...input } = parameters
      record = await Customer.findOne({ customerCode })
      receipt = record?.workflowCreation
      requestHash = operationRequestHash({ input, code: customerCode })
      if (record?.__v !== 0) return null
      output = await getCustomerById(String(record._id), actor, { publicOnly: true })
    } else if (active.actionId.startsWith('customers.')) {
      const { customerId, ...input } = parameters
      record = await Customer.findById(customerId)
      receipt = record?.lastWorkflowReceipt
      requestHash = operationRequestHash(input)
      if (record?.__v !== receipt?.recordVersion) return null
      output = await getCustomerById(customerId, actor, { publicOnly: true })
    } else {
      const { analysis: _analysis, customerActivity: _customerActivity, ...input } = parameters
      record = await Report.findOne({ 'workflowReceipt.operationId': workflowOperationIdentity(actor, active.actionId, 'report') })
      receipt = record?.workflowReceipt
      requestHash = operationRequestHash({ input, referenceTime: new Date(workflow.referenceTime).toISOString() })
      output = record && serializeReport(record, actor)
    }
    const target = active.actionId.startsWith('orders.') ? parameters.orderId :
      active.actionId === 'customers.create' ? parameters.customerCode :
        active.actionId.startsWith('customers.') ? parameters.customerId : 'report'
    const operationId = workflowOperationIdentity(actor, active.actionId, target)
    if (!receipt || receipt.operationId !== operationId || receipt.requestHash !== requestHash || !output) return null
    const preview = active.actionId.startsWith('orders.') ? { paymentStatus: output.paymentStatus, totalAmountPaise: output.totalAmountPaise } : { before: {} }
    const verifiedResult = await verifyActionResult(active.actionId, parameters, output, actor, preview)
    return { ...verifiedResult, committedAt: receipt.committedAt, source: 'atomic_record_receipt' }
  } catch { return null }
}

async function persistRecoveredStep(workflow, nextPlan, active, recoveredResult) {
  active.status = 'completed'
  active.completedAt = new Date(recoveredResult.committedAt)
  active.resultSummary = { ...recoveredResult.verification.summary, receiptVerified: true }
  if (workflow.cancellationRequestedAt) for (const step of nextPlan) {
    if (['pending', 'awaiting_confirmation', 'awaiting_client'].includes(step.status)) step.status = 'skipped'
  }
  const next = nextPlan.find((step) => step.status === 'pending')
  const recovered = await Workflow.findOneAndUpdate({ _id: workflow._id, __v: workflow.__v,
    status: 'running', leaseUntil: { $lte: new Date() } }, {
    $set: { plan: nextPlan, stepResults: { ...workflow.stepResults, [active.stepId]: {
      result: recoveredResult.result, verification: { ...recoveredResult.verification, source: recoveredResult.source },
      completedAt: active.completedAt.toISOString(), durationMs: 0,
    } }, completedSteps: workflow.completedSteps + 1, status: workflow.cancellationRequestedAt ? 'cancelled' : next ? 'pending' : 'completed',
    ...(next ? { currentStepId: next.stepId } : { completedAt: new Date() }),
    ...(workflow.confirmation ? { confirmation: { ...workflow.confirmation, status: 'consumed' } } : {}),
    continuationPending: Boolean(next && !workflow.cancellationRequestedAt),
    }, $unset: { leaseUntil: 1, error: 1, ...(!next ? { currentStepId: 1 } : {}) }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (recovered) {
    await recordWorkflowAudit({ authContext: { userId: String(workflow.userId) }, workflowId: workflow._id,
      executionId: workflow.executionId, planVersion: workflow.planVersion, stepId: active.stepId, actionId: active.actionId,
      eventType: 'state_verified', status: 'completed', outputSummary: { source: recoveredResult.source },
      verificationResult: { verified: true } })
    return recovered
  }
  return Workflow.findById(workflow._id)
}

export async function reconcileExpiredClaim(workflow) {
  if (workflow.status !== 'running' || !(workflow.leaseUntil <= new Date())) return workflow
  const nextPlan = workflow.plan.map((step) => step.toObject())
  const active = nextPlan.find((step) => step.status === 'running')
  if (active?.actionId === 'inventory.updateStock' && active.writeAttempt?.productId) {
    const operationId = stockOperationIdentity({ source: 'intent', workflowId: String(workflow._id),
      stepId: active.stepId, userId: String(workflow.userId) }, active.writeAttempt.productId)
    const product = await Product.findOne({ _id: active.writeAttempt.productId,
      'lastWorkflowStockReceipt.operationId': operationId }).lean()
    const receipt = product?.lastWorkflowStockReceipt
    const result = receipt?.result
    if (result && result.product?.id === String(product._id) && result.operation === active.writeAttempt.operation &&
        result.quantity === active.writeAttempt.quantity && result.updatedRecordVersion === active.writeAttempt.expectedVersion + 1 &&
        product.__v === result.updatedRecordVersion && product.stock === result.updatedStock) {
      return persistRecoveredStep(workflow, nextPlan, active, {
        result: { productId: result.product.id, updatedStock: result.updatedStock, recordVersion: result.updatedRecordVersion },
        verification: { verified: true, summary: { productId: result.product.id, updatedStock: result.updatedStock,
          recordVersion: result.updatedRecordVersion } }, committedAt: receipt.committedAt, source: 'atomic_product_receipt',
      })
    }
  }
  const recordReceipt = await recoverRecordReceipt(workflow, active)
  if (recordReceipt) return persistRecoveredStep(workflow, nextPlan, active, recordReceipt)
  const uncertain = Boolean(active?.mutatesState && active.writeAttempt)
  const error = classifyExecutionError(null, {
    action: active ? getAction(active.actionId) : undefined, stepId: active?.stepId,
    workflowId: workflow._id, phase: uncertain ? 'dispatched' : 'preparation', interrupted: true,
  })
  if (!active && !workflow.cancellationRequestedAt) Object.assign(error, { recoverable: true, retryable: true, recovery: 'retry_read' })
  const cancelled = Boolean(workflow.cancellationRequestedAt && !uncertain)
  const completedAt = new Date()
  if (active) Object.assign(active, { status: uncertain ? 'uncertain' : 'failed', error, completedAt })
  for (const step of nextPlan) {
    if (step !== active && ['pending', 'running', 'awaiting_confirmation', 'awaiting_client'].includes(step.status)) step.status = 'skipped'
  }
  const reconciled = await Workflow.findOneAndUpdate({
    _id: workflow._id, __v: workflow.__v, status: 'running', leaseUntil: { $lte: completedAt },
  }, {
    $set: {
      plan: nextPlan, error, completedAt,
      ...(error.recoverable || uncertain ? { executionMode: 'recovery_required' } : {}),
      status: uncertain ? 'uncertain' : cancelled ? 'cancelled' : workflow.completedSteps ? 'partially_completed' : 'failed',
      failedSteps: workflow.failedSteps + (active ? 1 : 0),
    },
    $unset: { leaseUntil: 1, currentStepId: 1 },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (!reconciled) return Workflow.findById(workflow._id)
  const logged = await recordWorkflowAudit({
    authContext: { userId: String(workflow.userId) }, workflowId: workflow._id, executionId: workflow.executionId, planVersion: workflow.planVersion,
    stepId: active?.stepId, actionId: active?.actionId || 'workflow', eventType: uncertain ? 'uncertain_mutation_detected' : cancelled ? 'workflow_cancelled' : 'workflow_failed', status: cancelled ? 'cancelled' : 'failed',
    errorCode: error.code, errorMessage: error.message, attempt: active?.attempts,
  })
  if (!logged.persisted) {
    reconciled.auditIncomplete = true
    await reconciled.save()
  }
  return reconciled
}
