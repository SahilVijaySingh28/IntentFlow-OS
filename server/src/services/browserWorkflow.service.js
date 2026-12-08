import { classifyExecutionError } from '../engine/executionErrors.js'
import { getAction } from '../engine/actionRegistry.js'
import AppError from '../utils/AppError.js'
import Workflow from '../models/Workflow.js'
import { browserEvidenceMatches, browserFailureMessages, issueBrowserCommand } from '../engine/browserCommands.js'
import { executeWorkflow, PLANNER_VERSION } from '../engine/executionEngine.js'
import { evaluateWorkflowPermissions, reloadWorkflowUser } from '../engine/permissionEngine.js'
import { getReportById } from './report.service.js'
import { getInvestigationSnapshot } from './investigation.service.js'
import { recordWorkflowAudit } from './audit.service.js'

const conflict = (code, message) => new AppError(409, code, message)
const notFound = () => new AppError(404, 'WORKFLOW_NOT_FOUND', 'The requested workflow does not exist.')
const exportDuration = 60_000

async function commandContext(id, stepId, input, authContext) {
  const auth = await reloadWorkflowUser(authContext)
  const workflow = await Workflow.findOne({ _id: id, userId: auth.userId })
  if (!workflow) throw notFound()
  if (workflow.planVersion !== input.planVersion || workflow.plannerVersion !== PLANNER_VERSION) {
    throw conflict('PLAN_VERSION_CHANGED', 'The workflow plan version changed.')
  }
  const step = workflow.plan.find((item) => item.stepId === stepId)
  if (step?.executionTarget !== 'frontend') throw conflict('UI_COMMAND_INVALID', 'The selected step is not a browser command.')
  if (!evaluateWorkflowPermissions([step], auth).allowed) {
    throw new AppError(403, 'UI_PERMISSION_DENIED', browserFailureMessages.UI_PERMISSION_DENIED)
  }
  const command = step.resultSummary?.pendingCommand
  if ((command?.commandId ?? step.resultSummary?.commandId) !== input.commandId) {
    throw conflict('UI_COMMAND_INVALID', 'The specified browser command is unavailable.')
  }
  return { workflow, step, command, auth }
}

function pendingQuery(workflow, step, command) {
  return {
    _id: workflow._id, userId: workflow.userId, __v: workflow.__v, status: 'awaiting_client', cancellationRequestedAt: null,
    currentStepId: step.stepId, planVersion: workflow.planVersion,
    plan: { $elemMatch: { stepId: step.stepId, status: 'awaiting_client', 'resultSummary.pendingCommand.commandId': command.commandId } },
  }
}

export async function upgradeBrowserHandoff(workflow, auth) {
  if (workflow.status !== 'awaiting_client' || workflow.plannerVersion !== PLANNER_VERSION || String(workflow.userId) !== String(auth.userId)) return workflow
  const step = workflow.plan.find((item) => item.status === 'awaiting_client' && item.resultSummary?.pendingCommand)
  const previous = step?.resultSummary?.pendingCommand
  if (!previous || previous.commandId || !evaluateWorkflowPermissions([step], auth).allowed) return workflow
  const plan = workflow.plan.map((item) => {
    if (item.stepId === step.stepId) {
      return { ...item.toObject(), startedAt: new Date(), resultSummary: { pendingCommand: issueBrowserCommand(item, previous.parameters, workflow.referenceTime), verified: false } }
    }
    if (item.status === 'awaiting_client') return { ...item.toObject(), status: 'pending', resultSummary: undefined }
    return item.toObject()
  })
  const updated = await Workflow.findOneAndUpdate({
    _id: workflow._id, __v: workflow.__v, status: 'awaiting_client',
  }, {
    $set: { plan, currentStepId: step.stepId }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  return updated ?? await Workflow.findById(workflow._id)
}

export async function claimBrowserExport(id, stepId, input, session) {
  const { workflow, step, command, auth } = await commandContext(id, stepId, input, session)
  if (workflow.status !== 'awaiting_client' || step.status !== 'awaiting_client' || command?.command !== 'downloadReport') {
    throw conflict('UI_COMMAND_INVALID', 'The selected command is unavailable for export.')
  }
  if (step.browserClaim) throw conflict('UI_EXPORT_ALREADY_CLAIMED', browserFailureMessages.UI_EXPORT_UNCERTAIN)
  await getReportById(command.parameters.reportId, auth)
  const claimedAt = new Date()
  const claim = { id: input.claimId, expiresAt: new Date(claimedAt.getTime() + exportDuration) }
  const updated = await Workflow.findOneAndUpdate(pendingQuery(workflow, step, command), {
    $set: { 'plan.$.browserClaim': claim }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (!updated) throw conflict('UI_EXPORT_ALREADY_CLAIMED', browserFailureMessages.UI_EXPORT_UNCERTAIN)
  return claim
}

export async function acknowledgeBrowserCommand(id, stepId, input, session) {
  const { workflow, step, command, auth } = await commandContext(id, stepId, input, session)
  if (!command && step.resultSummary?.acknowledgmentStatus === input.status) return workflow
  if (workflow.status !== 'awaiting_client' || step.status !== 'awaiting_client' || !command) {
    throw conflict('UI_COMMAND_INVALID', 'The selected browser command is no longer pending.')
  }
  const passed = input.status === 'completed'
  if (passed && !browserEvidenceMatches(command, input.observedState)) {
    throw conflict('UI_STATE_MISMATCH', 'The browser observation did not match the requested state.')
  }
  if (command.command === 'downloadReport') {
    const claim = step.browserClaim
    const held = claim?.id === input.claimId && Boolean(input.claimId)
    const expired = claim && new Date(claim.expiresAt) <= new Date()
    const uncertain = !passed && input.errorCode === 'UI_EXPORT_UNCERTAIN' && expired
    if ((passed && !held) || (claim && !held && !uncertain) || (passed && expired)) {
      throw conflict('UI_EXPORT_CLAIM_REQUIRED', browserFailureMessages.UI_EXPORT_UNCERTAIN)
    }
  }
  if (passed && ['openReport', 'downloadReport'].includes(command.command)) await getReportById(command.parameters.reportId, auth)
  if (passed && command.command === 'openInvestigation') await getInvestigationSnapshot(command.parameters.reference, auth)
  const completedAt = new Date()
  const durationMs = Math.max(0, completedAt - (step.startedAt || completedAt))
  const error = passed ? null : classifyExecutionError(new AppError(409, input.errorCode, browserFailureMessages[input.errorCode]), { action: getAction(step.actionId), workflowId: id, stepId })
  const summary = {
    commandId: input.commandId, acknowledgmentStatus: input.status, browserVerified: passed, verified: false,
    ...(passed ? { observedState: input.observedState } : {}), durationMs,
  }
  // Compare and set the whole workflow version so a second tab cannot increment counters or advance execution.
  step.status = passed ? 'completed' : error.mayHaveCommitted ? 'uncertain' : 'failed'
  step.completedAt = completedAt
  step.resultSummary = summary
  if (error) step.error = error
  if (!passed) {
    for (const remaining of workflow.plan) {
      if (['pending', 'awaiting_client', 'awaiting_confirmation'].includes(remaining.status)) remaining.status = 'skipped'
    }
  }
  const completedSteps = workflow.completedSteps + Number(passed)
  const hasRemaining = passed && workflow.plan.some((item) => item.status !== 'completed')
  const status = hasRemaining ? 'pending' : passed ? 'completed' : error.mayHaveCommitted ? 'uncertain' : completedSteps ? 'partially_completed' : 'failed'
  const updated = await Workflow.findOneAndUpdate(pendingQuery(workflow, step, command), {
    $set: {
      plan: workflow.plan.map((item) => item.toObject()), status, completedSteps,
      failedSteps: workflow.failedSteps + Number(!passed), continuationPending: hasRemaining,
      'metrics.executedActionCount': completedSteps,
      ...(hasRemaining ? {} : { completedAt, 'metrics.totalDurationMs': Math.max(0, completedAt - (workflow.createdAt || completedAt)) }),
      ...(error ? { error } : {}),
      ...(error?.recoverable || error?.mayHaveCommitted ? { executionMode: 'recovery_required' } : {}),
    },
    $unset: { currentStepId: 1 }, $inc: { __v: 1, 'metrics.browserDurationMs': durationMs },
  }, { returnDocument: 'after', runValidators: true })

  if (!updated) {
    const latest = await Workflow.findOne({ _id: id, userId: auth.userId })
    const stored = latest?.plan.find((item) => item.stepId === stepId)?.resultSummary
    if (stored?.commandId === input.commandId && stored.acknowledgmentStatus === input.status) return latest
    throw conflict('UI_COMMAND_CONFLICT', 'The browser command changed while processing this acknowledgment.')
  }
  const auditData = { authContext: auth, workflowId: id, planVersion: workflow.planVersion, stepId, actionId: step.actionId, durationMs, attempt: step.attempts }
  const events = [
    { ...auditData, eventType: 'frontend_command_acknowledged', status: passed ? 'completed' : 'failed', errorCode: error?.code },
    { ...auditData, eventType: passed ? 'action_completed' : 'action_failed', status: passed ? 'completed' : 'failed', errorCode: error?.code, errorMessage: error?.message },
    { ...auditData, eventType: passed ? 'state_verified' : 'verification_failed', status: passed ? 'completed' : 'failed',
      verificationResult: { verified: false, browserVerified: passed, evidence: 'client_observation', ...(passed ? { observedState: input.observedState } : {}) } },
  ]
  if (error?.mayHaveCommitted) events.push({ ...auditData, eventType: 'uncertain_mutation_detected', status: 'failed', errorCode: error.code })
  if (!hasRemaining) events.push({
    authContext: auth, workflowId: id, actionId: 'workflow', status: passed ? 'completed' : 'failed',
    eventType: passed ? 'workflow_completed' : completedSteps ? 'workflow_partially_completed' : 'workflow_failed',
  })
  let auditIncomplete = false
  for (const event of events) {
    const { persisted } = await recordWorkflowAudit(event)
    auditIncomplete ||= !persisted
  }
  if (auditIncomplete) {
    updated.auditIncomplete = true
    await Workflow.updateOne({ _id: id }, { $set: { auditIncomplete: true } })
  }

  if (!hasRemaining) return updated
  try {
    return await executeWorkflow(id, auth, input.planVersion)
  } catch (failure) {
    if (['WORKFLOW_EXECUTION_IN_PROGRESS', 'WORKFLOW_EXECUTION_ALREADY_CLOSED', 'WORKFLOW_CONFIRMATION_REQUIRED'].includes(failure.code)) {
      return await Workflow.findOne({ _id: id, userId: auth.userId })
    }
    throw failure
  }
}
