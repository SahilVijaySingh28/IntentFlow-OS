import mongoose from 'mongoose'
import { isSafePaise } from '../utils/money.js'
import { PRODUCT_STATUSES } from '../constants/businessStatuses.js'
import { isJsonCompatible } from '../utils/structuredData.js'

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  sku: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 80 },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  brand: { type: String, trim: true, maxlength: 80 },
  pricePaise: { type: Number, required: true, validate: { validator: isSafePaise, message: 'pricePaise must be a non-negative safe integer' } },
  costPricePaise: { type: Number, required: true, validate: { validator: isSafePaise, message: 'costPricePaise must be a non-negative safe integer' } },
  stock: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'stock must be an integer' } },
  reorderLevel: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'reorderLevel must be an integer' } },
  status: { type: String, enum: PRODUCT_STATUSES, default: 'active' },
  imageUrl: { type: String, trim: true, maxlength: 2048 },
  supplier: {
    name: { type: String, trim: true, maxlength: 120 },
    code: { type: String, trim: true, maxlength: 40 },
  },
  seedKey: { type: String, trim: true, maxlength: 120, index: true },
  lastWorkflowStockReceipt: { type: mongoose.Schema.Types.Mixed,
    validate: { validator: (value) => isJsonCompatible(value, 8 * 1024), message: 'Stock receipt exceeds the supported size' } },
}, { timestamps: true, collection: 'products', toJSON: { virtuals: true }, toObject: { virtuals: true } })

productSchema.virtual('isLowStock').get(function isLowStock() { return this.stock <= this.reorderLevel })
productSchema.virtual('isOutOfStock').get(function isOutOfStock() { return this.stock === 0 })
productSchema.virtual('inventoryValuePaise').get(function inventoryValuePaise() { return this.stock * this.costPricePaise })
productSchema.virtual('grossMarginPaise').get(function grossMarginPaise() { return this.pricePaise - this.costPricePaise })

productSchema.index({ category: 1 })
productSchema.index({ status: 1 })
productSchema.index({ category: 1, status: 1 })
productSchema.index({ stock: 1 })
productSchema.index({ 'lastWorkflowStockReceipt.operationId': 1 }, { unique: true, partialFilterExpression: { 'lastWorkflowStockReceipt.operationId': { $type: 'string' } } })

export default mongoose.models.Product || mongoose.model('Product', productSchema)
