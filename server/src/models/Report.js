import mongoose from 'mongoose'
import { REPORT_TYPES, REPORT_STATUSES, REPORT_FORMATS } from '../constants/businessStatuses.js'
import { isJsonCompatible } from '../utils/structuredData.js'

const boundedDataValidator = {
  validator: (value) => isJsonCompatible(value, 32 * 1024),
  message: 'Report data must be JSON-compatible and at most 32 KB',
}

const reportSchema = new mongoose.Schema({
  reportNumber: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow' },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  reportType: { type: String, required: true, enum: REPORT_TYPES },
  filters: { type: mongoose.Schema.Types.Mixed, default: {}, validate: boundedDataValidator },
  summary: { type: mongoose.Schema.Types.Mixed, default: {}, validate: boundedDataValidator },
  recordCount: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
  status: { type: String, required: true, enum: REPORT_STATUSES, default: 'pending' },
  format: { type: String, required: true, enum: REPORT_FORMATS },
  generatedAt: Date,
  error: { type: mongoose.Schema.Types.Mixed, validate: boundedDataValidator },
  workflowReceipt: { type: mongoose.Schema.Types.Mixed,
    validate: { validator: (value) => isJsonCompatible(value, 2048), message: 'Report workflow receipt exceeds the supported size' } },
}, { timestamps: true, collection: 'reports' })

reportSchema.index({ userId: 1, createdAt: -1 })
reportSchema.index({ workflowId: 1 })
reportSchema.index({ reportType: 1, createdAt: -1 })
reportSchema.index({ 'workflowReceipt.operationId': 1 }, { unique: true, partialFilterExpression: { 'workflowReceipt.operationId': { $type: 'string' } } })

export default mongoose.models.Report || mongoose.model('Report', reportSchema)
