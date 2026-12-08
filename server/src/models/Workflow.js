import mongoose from 'mongoose'
import { WORKFLOW_STATUSES, WORKFLOW_STEP_STATUSES } from '../constants/workflowStatuses.js'
import { isJsonCompatible } from '../utils/structuredData.js'

const structuredPayloadValidator = {
  validator: (value) => isJsonCompatible(value, 32 * 1024),
  message: 'Structured payload must be JSON-compatible and at most 32 KB',
}

const workflowStepSchema = new mongoose.Schema({
  stepId: { type: String, required: true, trim: true, maxlength: 80 },
  actionId: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  parameters: { type: mongoose.Schema.Types.Mixed, default: {}, validate: structuredPayloadValidator },
  condition: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  dependsOn: { type: [String], default: [], validate: { validator: (values) => values.length <= 50, message: 'A step cannot have more than 50 dependencies' } },
  status: { type: String, required: true, enum: WORKFLOW_STEP_STATUSES, default: 'pending' },
  attempts: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  maxAttempts: { type: Number, required: true, default: 3, min: 1, validate: Number.isInteger },
  estimatedCost: { type: Number, required: true, default: 0, min: 0 },
  requiresConfirmation: { type: Boolean, required: true, default: false },
  mutatesState: { type: Boolean, required: true, default: false },
  executionTarget: { type: String, required: true, enum: ['backend', 'frontend'], default: 'backend' },
  resultSummary: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  writeAttempt: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  browserClaim: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  error: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  nextRetryAt: Date,
  startedAt: Date,
  completedAt: Date,
}, { _id: false })

const workflowSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalIntent: { type: String, required: true, trim: true, maxlength: 2000 },
  interpretedIntent: { type: mongoose.Schema.Types.Mixed, default: {}, validate: structuredPayloadValidator },
  contextSnapshot: { type: mongoose.Schema.Types.Mixed, default: {}, validate: structuredPayloadValidator },
  status: { type: String, required: true, enum: WORKFLOW_STATUSES, default: 'pending' },
  plan: { type: [workflowStepSchema], default: [], validate: { validator: (steps) => steps.length <= 100, message: 'A workflow cannot contain more than 100 steps' } },
  currentStepId: { type: String, trim: true, maxlength: 80 },
  stepResults: { type: mongoose.Schema.Types.Mixed, default: {}, validate: structuredPayloadValidator },
  totalSteps: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  completedSteps: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  failedSteps: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  plannerVersion: { type: String, required: true, trim: true, maxlength: 40 },
  planVersion: { type: Number, required: true, min: 1, validate: Number.isInteger },
  idempotencyKey: { type: String, trim: true, maxlength: 160 },
  error: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  clarification: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  previewRequested: { type: Boolean, default: false },
  executionMode: { type: String, enum: ['automatic','confirmation_required','clarification_required','restricted','recovery_required'] },
  revisions: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  cancellationRequestedAt: Date,
  cancellationReason: { type: String, maxlength: 60 },
  confirmation: { type: mongoose.Schema.Types.Mixed, validate: structuredPayloadValidator },
  referenceTime: Date,
  executionId: String,
  continuationPending: Boolean,
  leaseUntil: Date,
  auditIncomplete: { type: Boolean, default: false },
  metrics: {
    initialCandidateStepCount: { type: Number, min: 0 },
    optimizedPlanStepCount: { type: Number, min: 0 },
    initialEstimatedCost: { type: Number, min: 0 },
    optimizedEstimatedCost: { type: Number, min: 0 },
    removedRedundantActions: { type: [String], default: undefined },
    reusedFacts: { type: Number, min: 0 },
    candidateActionCount: { type: Number, min: 0 },
    expandedStates: { type: Number, min: 0 },
    searchDurationMs: { type: Number, min: 0 },
    optimalityEstablished: Boolean,
    fallbackUsed: Boolean,
    searchTerminationReason: { type: String, maxlength: 50 },
    maxObservedReadConcurrency: { type: Number, min: 0, max: 3 },
    interpretationDurationMs: { type: Number, min: 0 },
    planningDurationMs: { type: Number, min: 0 },
    executionDurationMs: { type: Number, min: 0 },
    browserDurationMs: { type: Number, min: 0 },
    totalDurationMs: { type: Number, min: 0 },
    manualInteractionCount: { type: Number, min: 0, validate: Number.isInteger },
    actualUserInteractionCount: { type: Number, min: 0, validate: Number.isInteger },
    executedActionCount: { type: Number, min: 0, validate: Number.isInteger },
    retryCount: { type: Number, min: 0, validate: Number.isInteger },
    replanCount: { type: Number, min: 0, validate: Number.isInteger },
    resumeCount: { type: Number, min: 0, validate: Number.isInteger },
  },
  startedAt: Date,
  completedAt: Date,
}, { timestamps: true, collection: 'workflows', optimisticConcurrency: true })

workflowSchema.pre('validate', function validateWorkflowGraph() {
  const stepIds = this.plan.map((step) => step.stepId)
  if (new Set(stepIds).size !== stepIds.length) {
    this.invalidate('plan', 'Workflow step identifiers must be unique')
  }

  const idSet = new Set(stepIds)
  const graph = new Map(this.plan.map((step) => [step.stepId, step.dependsOn || []]))

  for (const step of this.plan) {
    if ((step.dependsOn || []).includes(step.stepId)) {
      this.invalidate('plan', 'A workflow step cannot depend on itself')
    }
    for (const dependency of step.dependsOn || []) {
      if (!idSet.has(dependency)) {
        this.invalidate('plan', 'Step dependencies must refer to valid workflow steps')
      }
    }
  }

  const visiting = new Set()
  const visited = new Set()
  const hasCycle = (stepId) => {
    if (visiting.has(stepId)) return true
    if (visited.has(stepId)) return false
    visiting.add(stepId)
    for (const dependency of graph.get(stepId) || []) {
      if (hasCycle(dependency)) return true
    }
    visiting.delete(stepId)
    visited.add(stepId)
    return false
  }

  if (Array.from(idSet).some(hasCycle)) {
    this.invalidate('plan', 'Workflow dependencies cannot contain cycles')
  }

  const total = this.plan.length || this.totalSteps
  if (this.completedSteps + this.failedSteps > total) {
    this.invalidate('completedSteps', 'Completed and failed step counts cannot exceed total steps')
  }
  if (this.completedSteps > this.totalSteps || this.failedSteps > this.totalSteps) {
    this.invalidate('totalSteps', 'Step counters cannot exceed totalSteps')
  }
})

workflowSchema.index({ userId: 1, createdAt: -1 })
workflowSchema.index({ userId: 1, status: 1 })
workflowSchema.index({ status: 1, updatedAt: -1 })
workflowSchema.index({ idempotencyKey: 1 }, {
  unique: true,
  partialFilterExpression: { idempotencyKey: { $type: 'string' } },
})

export default mongoose.models.Workflow || mongoose.model('Workflow', workflowSchema)
