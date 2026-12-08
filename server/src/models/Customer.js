import mongoose from 'mongoose'
import { CUSTOMER_STATUSES } from '../constants/businessStatuses.js'
import { isJsonCompatible } from '../utils/structuredData.js'

const receiptValidator = { validator: (value) => isJsonCompatible(value, 2048), message: 'Customer workflow receipt exceeds the supported size' }

const customerSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: {
    type: String,
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
  },
  phone: { type: String, trim: true, maxlength: 30, match: [/^\+?[0-9\s-]{8,30}$/, 'Invalid phone format'] },
  customerCode: { type: String, required: true, unique: true, index: true, trim: true, uppercase: true, maxlength: 40 },
  city: { type: String, required: true, trim: true, maxlength: 80 },
  state: { type: String, required: true, trim: true, maxlength: 80 },
  country: { type: String, required: true, trim: true, maxlength: 80, default: 'India' },
  status: { type: String, enum: CUSTOMER_STATUSES, default: 'active' },
  customerSince: { type: Date, required: true },
  seedKey: { type: String, trim: true, maxlength: 120, index: true },
  workflowCreation: { type: mongoose.Schema.Types.Mixed, validate: receiptValidator },
  lastWorkflowReceipt: { type: mongoose.Schema.Types.Mixed, validate: receiptValidator },
}, { timestamps: true, collection: 'customers' })

customerSchema.index({ city: 1, state: 1 })
customerSchema.index({ status: 1 })
customerSchema.index({ 'workflowCreation.operationId': 1 }, { unique: true, partialFilterExpression: { 'workflowCreation.operationId': { $type: 'string' } } })
customerSchema.index({ 'lastWorkflowReceipt.operationId': 1 }, { unique: true, partialFilterExpression: { 'lastWorkflowReceipt.operationId': { $type: 'string' } } })

export default mongoose.models.Customer || mongoose.model('Customer', customerSchema)
