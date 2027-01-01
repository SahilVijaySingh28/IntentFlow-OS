import mongoose from 'mongoose'
import { z } from 'zod'
import { logicalFilterSchema } from '../engine/logicalFilters.js'
import { PRODUCT_STATUSES } from '../constants/businessStatuses.js'

const objectIdSchema = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

export const productListQuerySchema = z.object({
  logic: z.union([z.string().max(600).transform((value) => { try { return JSON.parse(value) } catch { return null } }), logicalFilterSchema('inventory')]).pipe(logicalFilterSchema('inventory')).optional(),
  excludeStatus: z.enum(PRODUCT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).max(120).optional()),
  category: z.preprocess((value) => value === '' ? undefined : value, z.string().trim().min(1).max(80).optional()),
  status: z.preprocess((value) => value === '' ? undefined : value, z.enum(PRODUCT_STATUSES).optional()),
  stockStatus: z.preprocess((value) => value === '' ? undefined : value, z.enum(['healthy', 'low_stock', 'out_of_stock', 'reorder_needed']).optional()),
  minPricePaise: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()),
  maxPricePaise: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()),
  sortBy: z.enum(['name', 'sku', 'pricePaise', 'stock', 'updatedAt']).default('name'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
}).superRefine((value, context) => {
  if (value.minPricePaise !== undefined && value.maxPricePaise !== undefined && value.maxPricePaise < value.minPricePaise) {
    context.addIssue({ code: 'custom', message: 'Maximum price cannot be below minimum price' })
  }
}).strict()

export const productIdSchema = z.object({ id: objectIdSchema }).strict()

const units = z.number().int().min(0).max(1000000)
const amount = z.number().int().nonnegative()
const catalogFields = z.strictObject({
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  brand: z.string().trim().max(80).optional(),
  description: z.string().trim().min(1).max(1000),
  pricePaise: amount,
  costPricePaise: amount,
  reorderLevel: units,
})

export const productCreateSchema = catalogFields.extend({
  sku: z.string().trim().max(80).regex(/^[a-z0-9][a-z0-9._/-]*$/i).toUpperCase(),
  stock: units,
})

export const productEditSchema = catalogFields.partial().extend({
  expectedVersion: z.number().int().nonnegative(),
}).refine((input) => Object.keys(input).some((key) => key !== 'expectedVersion'), 'Choose a field to change.')

export const productCompareSchema = z.object({
  productIds: z.array(objectIdSchema).min(2).max(5),
}).superRefine((value, context) => {
  if (new Set(value.productIds).size !== value.productIds.length) {
    context.addIssue({ code: 'custom', path: ['productIds'], message: 'Duplicate product identifiers are not allowed' })
  }
}).strict()

export const productStockSchema = z.object({
  operation: z.enum(['increase', 'decrease', 'set']),
  quantity: z.number().int().min(0).max(1000000),
  expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(3).max(500),
}).superRefine((value, context) => {
  if (value.operation !== 'set' && value.quantity < 1) {
    context.addIssue({ code: 'custom', path: ['quantity'], message: 'Increase and decrease quantities must be positive integers' })
  }
}).strict()
