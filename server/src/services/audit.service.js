import mongoose from 'mongoose'
import ActionLog from '../models/ActionLog.js'

export async function recordWorkflowAudit({ authContext, workflowId, stepId, actionId, eventType, status, inputSummary, outputSummary, permissionDecision, verificationResult, errorCode, errorMessage }) {
  try {
    await ActionLog.create({
      workflowId: workflowId && mongoose.Types.ObjectId.isValid(workflowId) ? workflowId : undefined,
      userId: new mongoose.Types.ObjectId(authContext.userId),
      stepId,
      actionId,
      eventType,
      source:'intent',
      status,
      attempt:1,
      inputSummary:inputSummary || {},
      outputSummary:outputSummary || {},
      permissionDecision:permissionDecision || { allowed:true },
      verificationResult:verificationResult || { verified:false },
      errorCode: errorCode || undefined,
      errorMessage: errorMessage || undefined,
    })
  } catch (error) {
    return { persisted:false, errorCode:error?.code || 'AUDIT_WRITE_FAILED' }
  }
  return { persisted:true }
}
