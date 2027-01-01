import mongoose from 'mongoose'
import { z } from 'zod'
import { logicalFilterSchema } from '../engine/logicalFilters.js'
import { isAvailableBusinessDate } from '../utils/dateRange.js'
import { ORDER_STATUSES, PAYMENT_STATUSES, PAYMENT_METHODS, FAILURE_CODES } from '../constants/businessStatuses.js'

const objectIdSchema = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

const adjustment = z.number().int().nonnegative().default(0)
export const orderCreateSchema = z.strictObject({
  idempotencyKey: z.uuid().toLowerCase(),
  customerId: objectIdSchema.toLowerCase(),
  paymentMethod: z.enum(PAYMENT_METHODS),
  taxPaise: adjustment,
  shippingPaise: adjustment,
  discountPaise: adjustment,
  items: z.array(z.strictObject({
    productId: objectIdSchema.toLowerCase(),
    expectedVersion: z.number().int().nonnegative(),
    quantity: z.number().int().min(1).max(1000000),
  })).min(1).max(25).refine((items) => new Set(items.map((item) => item.productId)).size === items.length,
    'Use one line per product.'),
})

export const orderListQuerySchema = z.object({
  logic: z.union([z.string().max(600).transform((value) => { try { return JSON.parse(value) } catch { return null } }), logicalFilterSchema('orders')]).pipe(logicalFilterSchema('orders')).optional(),
  excludeStatus: z.enum(ORDER_STATUSES).optional(),
  excludeFailureCode: z.enum(FAILURE_CODES).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).max(120).optional()),
  status: z.preprocess((value) => value === '' ? undefined : value, z.enum(ORDER_STATUSES).optional()),
  paymentStatus: z.preprocess((value) => value === '' ? undefined : value, z.enum(PAYMENT_STATUSES).optional()),
  paymentMethod: z.preprocess((value) => value === '' ? undefined : value, z.enum(PAYMENT_METHODS).optional()),
  failureCode: z.preprocess((value) => value === '' ? undefined : value, z.enum(FAILURE_CODES).optional()),
  customerId: z.preprocess((value) => value === '' ? undefined : value, objectIdSchema.optional()),
  productId: z.preprocess((value) => value === '' ? undefined : value, objectIdSchema.optional()),
  range: z.preprocess((value) => value === '' ? undefined : value, z.enum(['today','yesterday','last_7_days','last_30_days','last_90_days','this_month','last_month','all_time','custom']).optional()),
  startDate: z.preprocess((value) => value === '' ? undefined : value, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  endDate: z.preprocess((value) => value === '' ? undefined : value, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  asOf: z.string().refine(isAvailableBusinessDate).optional(),
  minAmountPaise: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  maxAmountPaise: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  sortBy: z.enum(['orderDate','totalAmountPaise','orderNumber','status']).default('orderDate'),
  sortOrder: z.enum(['asc','desc']).default('desc'),
}).superRefine((value, context) => {
  if (value.range === 'custom' && (!value.startDate || !value.endDate)) context.addIssue({ code: 'custom', message: 'Custom ranges require startDate and endDate' })
  if (value.range === 'custom' && value.startDate && value.endDate && value.endDate < value.startDate) context.addIssue({ code: 'custom', message: 'End date cannot precede start date' })
  if (value.minAmountPaise !== undefined && value.maxAmountPaise !== undefined && value.maxAmountPaise < value.minAmountPaise) context.addIssue({ code: 'custom', message: 'Maximum amount cannot be below minimum amount' })
}).strict()

export const orderIdSchema = z.object({ id: objectIdSchema }).strict()

export const orderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  expectedVersion: z.number().int().min(0),
}).strict()

export const orderCancelSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  expectedVersion: z.number().int().min(0),
}).strict()
