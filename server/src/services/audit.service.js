import mongoose from 'mongoose'
import ActionLog from '../models/ActionLog.js'

export async function recordWorkflowAudit({ authContext, workflowId, executionId, stepId, actionId, eventType, status, inputSummary, outputSummary, permissionDecision, verificationResult, errorCode, errorMessage, attempt = 0, durationMs }) {
  try {
    await ActionLog.create({
      workflowId: workflowId && mongoose.Types.ObjectId.isValid(workflowId) ? workflowId : undefined,
      userId: new mongoose.Types.ObjectId(authContext.userId),
      stepId,
      actionId,
      eventType,
      executionId,
      source:'intent',
      status,
      attempt,
      durationMs,
      inputSummary:inputSummary || {},
      outputSummary:outputSummary || {},
      permissionDecision:permissionDecision || { allowed:true },
      verificationResult:verificationResult || { verified:false },
      errorCode: errorCode || undefined,
      errorMessage: errorMessage || undefined,
    })
  } catch (error) {
    console.error('Workflow audit event could not be stored:', eventType)
    return { persisted:false, errorCode:error?.code || 'AUDIT_WRITE_FAILED' }
  }
  return { persisted:true }
}
