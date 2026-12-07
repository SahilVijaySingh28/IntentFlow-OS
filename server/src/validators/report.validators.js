import mongoose from 'mongoose'
import { z } from 'zod'
import { customerId, validCustomerPeriod } from './customer.validators.js'

const objectIdSchema = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

export const reportGenerateSchema = z.object({
  reportType: z.enum(['sales', 'failed_orders', 'inventory', 'low_stock', 'product_comparison', 'customer_activity']),
  format: z.enum(['pdf', 'csv']),
  filters: z.object({
    range: z.enum(['today', 'yesterday', 'last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'all_time', 'custom']).optional().default('last_30_days'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    productIds: z.array(objectIdSchema).min(2).max(5).optional(),
    customerId: customerId.optional(),
  }).strict().optional().default({}),
}).superRefine((value, context) => {
  if (value.reportType === 'customer_activity' ? (!value.filters.customerId || value.filters.productIds || value.filters.category ||
      value.format !== 'pdf' || !validCustomerPeriod(value.filters)) : Boolean(value.filters.customerId)) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'Customer activity PDF reports require one customer and a valid activity period' })
  }
  if (value.reportType === 'product_comparison' && (!value.filters.productIds || value.filters.productIds.length < 2)) {
    context.addIssue({ code: 'custom', path: ['filters', 'productIds'], message: 'Comparison reports require two to five product identifiers' })
  }
  if (value.filters.range === 'custom' && (!value.filters.startDate || !value.filters.endDate)) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'Custom ranges require startDate and endDate' })
  }
  if (value.filters.startDate && value.filters.endDate && value.filters.endDate < value.filters.startDate) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'End date cannot precede start date' })
  }
  if (value.reportType === 'product_comparison' && value.filters.productIds && new Set(value.filters.productIds).size !== value.filters.productIds.length) {
    context.addIssue({ code: 'custom', path: ['filters', 'productIds'], message: 'Duplicate product identifiers are not allowed' })
  }
}).strict()

export const reportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  reportType: z.enum(['sales', 'failed_orders', 'inventory', 'low_stock', 'product_comparison', 'customer_activity']).optional(),
  status: z.enum(['pending', 'generating', 'completed', 'failed']).optional(),
}).strict()

export const reportIdSchema = z.object({ id: objectIdSchema }).strict()
