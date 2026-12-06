import mongoose from 'mongoose'
import { z } from 'zod'

export const SUPPORTED_GOAL_TYPES = Object.freeze([
  'inspect_orders', 'inspect_order', 'analyze_order_failures', 'update_order_status', 'cancel_order',
  'inspect_inventory', 'inspect_product', 'compare_products', 'update_stock', 'analyze_sales',
  'compare_sales', 'generate_report', 'navigate_workspace',
])

const objectId = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

const rangeSchema = z.enum(['today','yesterday','last_7_days','last_30_days','last_90_days','this_month','last_month','all_time','custom'])

const goalSchemas = {
  inspect_orders: z.object({ status: z.enum(['pending','confirmed','processing','shipped','delivered','cancelled','failed']).optional(), failureCode: z.enum(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']).optional(), range: rangeSchema.optional(), search: z.string().trim().min(1).max(120).optional(), outputPreference: z.enum(['workspace','table','summary']).optional() }).strict(),
  inspect_order: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), outputPreference: z.enum(['workspace','drawer','summary']).optional() }).strict(),
  analyze_order_failures: z.object({ range: rangeSchema.optional(), failureCode: z.enum(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']).optional(), outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  update_order_status: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), status: z.enum(['confirmed','processing','shipped','delivered','cancelled','failed']), requiresConfirmation: z.literal(true).default(true) }).strict(),
  cancel_order: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), reason: z.string().trim().min(3).max(500).optional(), requiresConfirmation: z.literal(true).default(true) }).strict(),
  inspect_inventory: z.object({ stockStatus: z.enum(['healthy','low_stock','out_of_stock','reorder_needed']).optional(), category: z.string().trim().min(1).max(80).optional(), search: z.string().trim().min(1).max(120).optional(), outputPreference: z.enum(['workspace','table','summary']).optional() }).strict(),
  inspect_product: z.object({ productId: objectId.optional(), sku: z.string().trim().min(1).max(80).optional(), reference: z.enum(['selected_product','this_product','current_product']).optional(), outputPreference: z.enum(['workspace','drawer','summary']).optional() }).strict(),
  compare_products: z.object({ productIds: z.array(objectId).min(2).max(5).optional(), reference: z.enum(['selected_products','these_products']).optional(), outputPreference: z.enum(['workspace','panel','summary']).optional() }).strict(),
  update_stock: z.object({ productId: objectId.optional(), sku: z.string().trim().min(1).max(80).optional(), reference: z.enum(['selected_product','this_product','current_product']).optional(), operation: z.enum(['increase','decrease','set']), quantity: z.number().int().min(0).max(1000000), requiresConfirmation: z.literal(true).default(true) }).strict(),
  analyze_sales: z.object({ range: rangeSchema.optional(), outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  compare_sales: z.object({ currentRange: rangeSchema, previousRange: rangeSchema.optional(), outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  generate_report: z.object({ reportType: z.enum(['sales','failed_orders','inventory','low_stock','product_comparison']), format: z.enum(['pdf','csv']), range: rangeSchema.optional(), productIds: z.array(objectId).min(2).max(5).optional(), category: z.string().trim().min(1).max(80).optional() }).strict(),
  navigate_workspace: z.object({ route: z.enum(['/dashboard','/orders','/inventory','/reports','/workflows','/action-history','/profile']), filters: z.record(z.string(), z.string().max(120)).optional() }).strict(),
}

const goalSchema = z.object({
  type: z.enum(SUPPORTED_GOAL_TYPES),
  parameters: z.record(z.string(), z.unknown()),
  outputPreference: z.enum(['workspace','table','summary','drawer','panel','report']).optional(),
}).superRefine((value, context) => {
  const schema = goalSchemas[value.type]
  if (!schema) return
  const merged = { ...value.parameters, ...(value.outputPreference ? { outputPreference: value.outputPreference } : {}) }
  const parsed = schema.safeParse(merged)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) context.addIssue({ code: 'custom', path: ['parameters', ...issue.path], message: issue.message })
  }
}).strict()

export const interpretedIntentSchema = z.object({
  schemaVersion: z.literal(1),
  status: z.enum(['understood','needs_clarification','unsupported']),
  goals: z.array(goalSchema).max(8).default([]),
  clarification: z.object({ question: z.string().trim().min(1).max(500), missingFields: z.array(z.string().trim().min(1).max(80)).min(1).max(12) }).nullable().default(null),
  message: z.string().trim().min(1).max(500).optional(),
}).strict()

export function validateGoalParameters(type, parameters) {
  const schema = goalSchemas[type]
  if (!schema) throw new Error(`Unsupported intent goal: ${type}`)
  return schema.parse(parameters)
}
