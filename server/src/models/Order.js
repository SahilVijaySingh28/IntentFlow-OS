import mongoose from 'mongoose'
import { isSafePaise } from '../utils/money.js'
import { isJsonCompatible } from '../utils/structuredData.js'
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PAYMENT_METHODS,
  FAILURE_CODES,
} from '../constants/businessStatuses.js'

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true, trim: true, maxlength: 160 },
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
  quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  unitPricePaise: { type: Number, required: true, validate: isSafePaise },
  unitCostPaise: { type: Number, required: true, validate: isSafePaise },
  lineTotalPaise: { type: Number, required: true, validate: isSafePaise },
}, { _id: false })

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
  creationKey: { type: String, maxlength: 64 },
  creationHash: { type: String, maxlength: 64 },
  stockDeducted: { type: Boolean, default: false },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
  items: { type: [orderItemSchema], required: true, validate: { validator: (items) => items.length > 0 && items.length <= 25, message: 'An order must contain between 1 and 25 items' } },
  subtotalPaise: { type: Number, required: true, validate: isSafePaise },
  taxPaise: { type: Number, required: true, validate: isSafePaise },
  discountPaise: { type: Number, required: true, validate: isSafePaise },
  shippingPaise: { type: Number, required: true, validate: isSafePaise },
  totalAmountPaise: { type: Number, required: true, validate: isSafePaise },
  status: { type: String, required: true, enum: ORDER_STATUSES },
  paymentStatus: { type: String, required: true, enum: PAYMENT_STATUSES },
  paymentMethod: { type: String, required: true, enum: PAYMENT_METHODS },
  failureCode: { type: String, enum: FAILURE_CODES },
  failureReason: { type: String, trim: true, maxlength: 500 },
  orderDate: { type: Date, required: true },
  completedAt: Date,
  cancelledAt: Date,
  cancellationReason: { type: String, trim: true, maxlength: 500 },
  seedKey: { type: String, trim: true, maxlength: 120, index: true },
  lastWorkflowReceipt: { type: mongoose.Schema.Types.Mixed,
    validate: { validator: (value) => isJsonCompatible(value, 8 * 1024), message: 'Operation receipt exceeds the supported size' } },
}, { timestamps: true, collection: 'orders' })

orderSchema.pre('validate', function validateOrderConsistency() {
  if (!this.items || this.items.length === 0) return

  for (const item of this.items) {
    const expectedLineTotal = item.quantity * item.unitPricePaise
    if (!Number.isSafeInteger(expectedLineTotal) || item.lineTotalPaise !== expectedLineTotal) {
      this.invalidate('items', 'Each line total must equal quantity multiplied by unit price')
      return
    }
  }

  const subtotal = this.items.reduce((sum, item) => sum + item.lineTotalPaise, 0)
  if (!Number.isSafeInteger(subtotal) || this.subtotalPaise !== subtotal) {
    this.invalidate('subtotalPaise', 'Subtotal must equal the sum of order line totals')
    return
  }

  const total = this.subtotalPaise + this.taxPaise + this.shippingPaise - this.discountPaise
  if (!Number.isSafeInteger(total) || total < 0 || this.totalAmountPaise !== total) {
    this.invalidate('totalAmountPaise', 'Total must equal subtotal plus tax and shipping minus discount')
  }

  // Orders entered in the workspace can progress while awaiting payment, including cash on delivery.
  const beforeDelivery = this.stockDeducted ? ['pending', 'paid'] : ['paid']
  const validPaymentRelationships = {
    pending: ['pending'],
    confirmed: beforeDelivery,
    processing: beforeDelivery,
    shipped: beforeDelivery,
    delivered: ['paid'],
    cancelled: ['pending', 'paid', 'refunded'],
    failed: ['pending', 'failed'],
  }
  if (!validPaymentRelationships[this.status]?.includes(this.paymentStatus)) {
    this.invalidate('paymentStatus', 'Payment status is inconsistent with order status')
  }

  if (this.status === 'failed') {
    if (!this.failureCode || !this.failureReason) {
      this.invalidate('failureCode', 'Failed orders require a failure code and reason')
    }
  } else if (this.failureCode || this.failureReason) {
    this.invalidate('failureCode', 'Non-failed orders cannot contain failure information')
  }

  if (this.status === 'delivered' && !this.completedAt) {
    this.invalidate('completedAt', 'Delivered orders require a completion timestamp')
  }
  if (this.completedAt && this.completedAt < this.orderDate) {
    this.invalidate('completedAt', 'Completion timestamp cannot precede the order date')
  }
  if (this.status === 'cancelled' && !this.cancelledAt) {
    this.invalidate('cancelledAt', 'Cancelled orders require a cancellation timestamp')
  }
  if (this.status !== 'cancelled' && this.cancellationReason) {
    this.invalidate('cancellationReason', 'Cancellation reason is only valid for cancelled orders')
  }
  if (this.cancelledAt && this.cancelledAt < this.orderDate) {
    this.invalidate('cancelledAt', 'Cancellation timestamp cannot precede the order date')
  }
})

orderSchema.index({ orderDate: -1 })
orderSchema.index({ creationKey: 1 }, { unique: true, partialFilterExpression: { creationKey: { $type: 'string' } } })
orderSchema.index({ status: 1, orderDate: -1 })
orderSchema.index({ paymentStatus: 1, orderDate: -1 })
orderSchema.index({ customerId: 1, orderDate: -1 })
orderSchema.index({ failureCode: 1, orderDate: -1 })
orderSchema.index({ 'lastWorkflowReceipt.operationId': 1 }, { unique: true, partialFilterExpression: { 'lastWorkflowReceipt.operationId': { $type: 'string' } } })

export default mongoose.models.Order || mongoose.model('Order', orderSchema)
