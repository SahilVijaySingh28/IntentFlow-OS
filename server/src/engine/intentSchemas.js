import mongoose from 'mongoose'
import { ORDER_STATUSES, PRODUCT_STATUSES, FAILURE_CODES } from '../constants/businessStatuses.js'
import { productConditionSchema } from './conditions.js'
import { logicalFilterSchema } from './logicalFilters.js'
import { z } from 'zod'
import { customerGoals, customerScope } from './customerIntent.js'
import { investigationGoals } from './investigationIntent.js'
import { investigationSchema, snapshotReferenceSchema } from '../validators/investigation.validators.js'
import { supportedReportTypes } from '../validators/report.validators.js'

export const SUPPORTED_GOAL_TYPES = Object.freeze([
  'inspect_orders', 'inspect_order', 'analyze_order_failures', 'update_order_status', 'cancel_order',
  'inspect_inventory', 'inspect_product', 'compare_products', 'update_stock', 'analyze_sales',
  'compare_sales', 'generate_report', 'open_report', 'highlight_dashboard', 'navigate_workspace',
  ...Object.keys(customerGoals),
  ...Object.keys(investigationGoals),
])

const objectId = z.string().refine((value) => mongoose.Types.ObjectId.isValid(value), 'Invalid MongoDB identifier')

const rangeSchema = z.enum(['today','yesterday','last_7_days','last_30_days','last_90_days','this_month','last_month','all_time','custom'])
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const period = { range: rangeSchema.optional(), startDate: date.optional(), endDate: date.optional() }

export const goalSchemas = {
  ...customerGoals,
  ...investigationGoals,
  inspect_orders: z.object({ status: z.enum(['pending','confirmed','processing','shipped','delivered','cancelled','failed']).optional(), failureCode: z.enum(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']).optional(), ...period, asOf: date.optional(), search: z.string().trim().min(1).max(120).optional(), paymentStatus: z.enum(['pending','paid','failed','refunded']).optional(), customerId: objectId.optional(), productId: objectId.optional(), sortBy: z.enum(['orderDate','totalAmountPaise','orderNumber','status']).optional(), sortOrder: z.enum(['asc','desc']).optional(), outputPreference: z.enum(['workspace','table','summary']).optional() }).strict(),
  inspect_order: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), outputPreference: z.enum(['workspace','drawer','summary']).optional() }).strict(),
  analyze_order_failures: z.object({ ...period, failureCode: z.enum(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']).optional(), outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  update_order_status: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), status: z.enum(['confirmed','processing','shipped','delivered','cancelled','failed']), requiresConfirmation: z.literal(true).default(true) }).strict(),
  cancel_order: z.object({ orderId: objectId.optional(), orderNumber: z.string().trim().min(3).max(40).optional(), reference: z.enum(['selected_order','this_order','current_order']).optional(), reason: z.string().trim().min(3).max(500).optional(), requiresConfirmation: z.literal(true).default(true) }).strict(),
  inspect_inventory: z.object({ stockStatus: z.enum(['healthy','low_stock','out_of_stock','reorder_needed']).optional(), category: z.string().trim().min(1).max(80).optional(), search: z.string().trim().min(1).max(120).optional(), outputPreference: z.enum(['workspace','table','summary']).optional() }).strict(),
  inspect_product: z.object({ productId: objectId.optional(), sku: z.string().trim().min(1).max(80).optional(), productName: z.string().trim().min(1).max(160).optional(), reference: z.enum(['selected_product','this_product','current_product']).optional(), outputPreference: z.enum(['workspace','drawer','summary']).optional() }).strict(),
  compare_products: z.object({ productIds: z.array(objectId).min(2).max(5).optional(), reference: z.enum(['selected_products','these_products']).optional(), outputPreference: z.enum(['workspace','panel','summary']).optional() }).strict(),
  update_stock: z.object({ productId: objectId.optional(), sku: z.string().trim().min(1).max(80).optional(), productName: z.string().trim().min(1).max(160).optional(), reference: z.enum(['selected_product','this_product','current_product']).optional(), operation: z.enum(['increase','decrease','set']), quantity: z.number().int().min(0).max(1000000), requiresConfirmation: z.literal(true).default(true) }).strict(),
  analyze_sales: z.object({ ...period, outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  compare_sales: z.object({ currentRange: rangeSchema, previousRange: rangeSchema.optional(), outputPreference: z.enum(['workspace','summary','report']).optional() }).strict(),
  generate_report: z.object({ ...customerScope, reportType: z.enum(supportedReportTypes), format: z.enum(['pdf','csv']), ...period, productIds: z.array(objectId).min(2).max(5).optional(), category: z.string().trim().min(1).max(80).optional(), reference: z.enum(['selected_products','this_customer','selected_customer']).optional(), download: z.boolean().optional(), investigation: investigationSchema.optional(), snapshotRef: snapshotReferenceSchema.optional() }).strict(),
  open_report: z.strictObject({ reportId: objectId.optional(), reportNumber: z.string().regex(/^IFR-[A-Z0-9]+-[A-F0-9]{6}$/).max(40).optional(), reportTitle: z.string().trim().min(2).max(120).optional(), reference: z.enum(['active_report','recent_report']).optional() }).refine(({ reportId, reportNumber, reportTitle, reference }) => Boolean(reportId || reportNumber || reportTitle || reference)),
  highlight_dashboard: z.strictObject({ section: z.enum(['sales','orders','failures','inventory','top-products','recent-orders']), filters: z.record(z.string(), z.string().max(120)).optional() }),
  navigate_workspace: z.object({ route: z.enum(['/dashboard','/orders','/inventory','/customers','/reports','/workflows','/profile','/analytics']), filters: z.record(z.string(), z.string().max(120)).optional() }).strict(),
}

goalSchemas.inspect_inventory = goalSchemas.inspect_inventory.extend({ excludeStatus: z.enum(PRODUCT_STATUSES).optional() })
goalSchemas.inspect_inventory = goalSchemas.inspect_inventory.extend({ logic: logicalFilterSchema('inventory').optional() })
goalSchemas.inspect_orders = goalSchemas.inspect_orders.extend({ logic: logicalFilterSchema('orders').optional() })
goalSchemas.inspect_customers = goalSchemas.inspect_customers.safeExtend({ cityIn: z.string().max(120).refine((value) => value.split(',').length >= 2 && value.split(',').length <= 5 && value.split(',').every((city) => /^[\p{L} .-]{1,40}$/u.test(city))).optional() })
goalSchemas.inspect_orders = goalSchemas.inspect_orders.extend({ excludeStatus: z.enum(ORDER_STATUSES).optional(), excludeFailureCode: z.enum(FAILURE_CODES).optional() })

const goalSchema = z.object({
  goalId: z.string().regex(/^goal-[1-8]$/).optional(),
  selection: z.strictObject({ fromGoal: z.string().regex(/^goal-[1-8]$/), type: z.enum(['top_products', 'bottom_products']), count: z.number().int().min(2).max(5) }).optional(),
  condition: productConditionSchema.optional(),
  type: z.enum(SUPPORTED_GOAL_TYPES),
  parameters: z.record(z.string(), z.unknown()),
  outputPreference: z.enum(['workspace','table','summary','drawer','panel','report']).optional(),
}).superRefine((value, context) => {
  if (value.selection && (value.type !== 'compare_products' || value.parameters.productIds || value.parameters.reference)) context.addIssue({ code: 'custom', message: 'A ranked selection must be the sole comparison source.' })
  if (value.condition && !['inspect_product', 'update_stock'].includes(value.type)) {
    context.addIssue({ code: 'custom', path: ['condition'], message: 'Stock conditions require a product read or stock update.' })
  }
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
  ordered: z.boolean().optional(),
  relationships: z.array(z.strictObject({ type: z.literal('before'), fromGoal: z.string().regex(/^goal-[1-8]$/), toGoal: z.string().regex(/^goal-[1-8]$/) })).max(28).optional(),
  clarification: z.object({ question: z.string().trim().min(1).max(500), missingFields: z.array(z.string().trim().min(1).max(80)).min(1).max(12) }).nullable().default(null),
  message: z.string().trim().min(1).max(500).optional(),
}).strict()

export function validateGoalParameters(type, parameters) {
  const schema = goalSchemas[type]
  if (!schema) throw new Error(`Unsupported intent goal: ${type}`)
  return schema.parse(parameters)
}
