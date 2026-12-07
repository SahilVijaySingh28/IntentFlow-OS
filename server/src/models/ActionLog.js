import mongoose from 'mongoose'
import { AUDIT_EVENT_TYPES, AUDIT_SOURCES, AUDIT_STATUSES } from '../constants/workflowStatuses.js'
import { isJsonCompatible } from '../utils/structuredData.js'

const summaryValidator = {
  validator: (value) => isJsonCompatible(value, 16 * 1024),
  message: 'Audit summary must be JSON-compatible and at most 16 KB',
}

const actionLogSchema = new mongoose.Schema({
  workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  stepId: { type: String, trim: true, maxlength: 80 },
  actionId: { type: String, required: true, trim: true, maxlength: 120, index: true },
  eventType: { type: String, required: true, enum: AUDIT_EVENT_TYPES, index: true },
  source: { type: String, required: true, enum: AUDIT_SOURCES },
  status: { type: String, required: true, enum: AUDIT_STATUSES },
  attempt: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  requestId: { type: String, trim: true, maxlength: 160 },
  executionId: { type: String, trim: true, maxlength: 160, index: true },
  planVersion: { type: Number, min: 1, validate: Number.isInteger },
  inputSummary: { type: mongoose.Schema.Types.Mixed, default: {}, validate: summaryValidator },
  outputSummary: { type: mongoose.Schema.Types.Mixed, default: {}, validate: summaryValidator },
  permissionDecision: { type: mongoose.Schema.Types.Mixed, validate: summaryValidator },
  verificationResult: { type: mongoose.Schema.Types.Mixed, validate: summaryValidator },
  errorCode: { type: String, trim: true, maxlength: 100 },
  errorMessage: { type: String, trim: true, maxlength: 500 },
  durationMs: { type: Number, min: 0, validate: Number.isFinite },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'action_logs' })

actionLogSchema.pre('save', function rejectMutations() {
  if (!this.isNew) {
    throw new Error('Action logs are append-only')
  }
})

actionLogSchema.index({ workflowId: 1, createdAt: -1, _id: -1 })

actionLogSchema.index({ userId: 1, createdAt: -1, _id: -1 })

actionLogSchema.index({ actionId: 1, createdAt: -1 })

actionLogSchema.index({ eventType: 1, createdAt: -1 })

export default mongoose.models.ActionLog || mongoose.model('ActionLog', actionLogSchema)
