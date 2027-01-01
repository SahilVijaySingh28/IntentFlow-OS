import mongoose from 'mongoose'
import ActionLog from '../models/ActionLog.js'
import Workflow from '../models/Workflow.js'
import AppError from '../utils/AppError.js'
import { endExclusiveAfterBusinessDate, parseBusinessDate } from '../utils/dateRange.js'
import { actionPermissions, evaluateWorkflowPermissions } from '../engine/permissionEngine.js'
import { getAction } from '../engine/actionRegistry.js'
import { auditSummary } from './auditSummary.js'

export async function recordWorkflowAudit({ authContext, workflowId, executionId, planVersion, stepId, actionId, eventType, status, inputSummary, outputSummary, permissionDecision, verificationResult, errorCode, attempt = 0, durationMs, source = 'intent' }) {
  try {
    await ActionLog.create({
      workflowId: workflowId && mongoose.Types.ObjectId.isValid(workflowId) ? workflowId : undefined,
      userId: new mongoose.Types.ObjectId(authContext.userId),
      stepId,
      actionId,
      eventType,
      executionId,
      planVersion,
      source,
      status,
      attempt,
      durationMs,
      inputSummary: auditSummary(inputSummary) || {},
      outputSummary: auditSummary(outputSummary) || {},
      permissionDecision: auditSummary(permissionDecision) || { allowed: true },
      verificationResult: auditSummary(verificationResult) || { verified: false },
      errorCode: errorCode || undefined,
    })
  } catch (error) {
    console.error('Workflow audit event could not be stored:', eventType)
    return { persisted:false, errorCode:error?.code || 'AUDIT_WRITE_FAILED' }
  }
  return { persisted:true }
}

const manualPermissions = {
  'user.create': ['users:manage'],
  'user.access.update': ['users:manage'],
  'user.invite': ['users:manage'],
  'user.invite.reissue': ['users:manage'],
  'user.invite.revoke': ['users:manage'],
  'user.invite.accept': ['users:manage'],
  'order.create': ['orders:read', 'orders:create'],
  'product.create': ['inventory:read', 'inventory:manage_catalog'],
  'product.update': ['inventory:read', 'inventory:manage_catalog'],
  'product.stock.update': ['inventory:read', 'inventory:update'],
  'order.status.update': ['orders:read', 'orders:update'],
  'order.cancel': ['orders:read', 'orders:cancel'],
}

export async function listActionHistory(filters, auth) {
  const { userId, page, limit, startDate, endDate, order, ...match } = filters
  const all = auth.permissions.includes('audit:read_all')
  if (!all && !auth.permissions.includes('audit:read_own')) throw new AppError(403, 'FORBIDDEN', 'You cannot read Action History.')
  if (!all && userId && userId !== String(auth.userId)) throw new AppError(403, 'FORBIDDEN', 'You can filter your own actions.')
  if (!all || userId) match.userId = all ? userId : auth.userId
  if (startDate || endDate) {
    try {
      if (startDate && endDate && startDate > endDate) throw new RangeError()
      match.createdAt = {
        ...(startDate ? { $gte: parseBusinessDate(startDate).start } : {}),
        ...(endDate ? { $lt: endExclusiveAfterBusinessDate(parseBusinessDate(endDate).parts) } : {}),
      }
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid start and end date.')
    }
  }
  const direction = order === 'asc' ? 1 : -1
  const [logs, totalRecords] = await Promise.all([
    ActionLog.find(match).select('-errorMessage -requestId -executionId')
      .sort({ createdAt: direction, _id: direction }).skip((page - 1) * limit).limit(limit).lean(),
    ActionLog.countDocuments(match),
  ])
  const workflowIds = [...new Set(logs.filter((log) => log.workflowId).map((log) => String(log.workflowId)))]
  const workflows = new Map((await Workflow.find({ _id: { $in: workflowIds } }).select('plan').lean())
    .map((workflow) => [String(workflow._id), workflow.plan]))
  const events = logs.map((log) => {
    const plan = workflows.get(String(log.workflowId))
    const step = plan?.find((item) => item.stepId === log.stepId)
    const required = step ? actionPermissions(step) : manualPermissions[log.actionId] || getAction(log.actionId)?.requiredPermissions
    const visible = log.actionId === 'workflow' ? Boolean(plan && evaluateWorkflowPermissions(plan, auth).allowed)
      : Boolean(required && required.every((permission) => auth.permissions.includes(permission)))
    return {
      id: String(log._id), userId: String(log.userId), workflowId: log.workflowId ? String(log.workflowId) : null,
      actionId: log.actionId, stepId: log.stepId, planVersion: log.planVersion,
      eventType: log.eventType, source: log.source, status: log.status, createdAt: log.createdAt,
      attempt: log.attempt, durationMs: log.durationMs, errorCode: log.errorCode,
      ...(visible ? {
        input: auditSummary(log.inputSummary), output: auditSummary(log.outputSummary),
        permission: auditSummary(log.permissionDecision), verification: auditSummary(log.verificationResult),
      } : log.eventType === 'permission_denied' ? { permission: auditSummary(log.permissionDecision) } : {}),
    }
  })
  return { events, pagination: { page, limit, totalRecords, totalPages: Math.min(1000, Math.ceil(totalRecords / limit)) } }
}
