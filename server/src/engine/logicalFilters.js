import { z } from 'zod'

const orderClause = z.strictObject({ field: z.enum(['status', 'failureCode', 'paymentStatus']), operator: z.enum(['eq', 'neq']), value: z.string().min(1).max(40) })
const inventoryClause = z.strictObject({ field: z.enum(['status', 'stock']), operator: z.enum(['eq', 'neq', 'lt', 'lte', 'gt', 'gte']), value: z.union([z.string().min(1).max(40), z.number().int().min(0).max(1_000_000)]) })
const allowed = { orders: { status: ['pending','confirmed','processing','shipped','delivered','cancelled','failed'], failureCode: ['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR'], paymentStatus: ['pending','paid','failed','refunded'] }, inventory: { status: ['active','inactive','discontinued'] } }

export function logicalFilterSchema(module) {
  const clause = module === 'orders' ? orderClause : inventoryClause
  return z.strictObject({
    all: z.array(clause).min(1).max(4).optional(),
    any: z.array(clause).min(2).max(4).optional(),
    not: clause.optional(),
  }).refine((value) => Object.keys(value).length > 0).superRefine((value, context) => {
    for (const item of [...(value.all || []), ...(value.any || []), ...(value.not ? [value.not] : [])]) {
      const valid = item.field === 'stock' ? typeof item.value === 'number' && !['eq', 'neq'].includes(item.operator) && module === 'inventory' :
        typeof item.value === 'string' && ['eq', 'neq'].includes(item.operator) && allowed[module][item.field]?.includes(item.value)
      if (!valid) context.addIssue({ code: 'custom', message: 'Unsupported field, operator, or value.' })
    }
  })
}

export function logicalMongoFilter(module, raw) {
  const logic = logicalFilterSchema(module).parse(raw)
  const clause = ({ field, operator, value }) => ({ [field]: { [({ eq: '$eq', neq: '$ne', lt: '$lt', lte: '$lte', gt: '$gt', gte: '$gte' })[operator]]: value } })
  return { ...(logic.all ? { $and: logic.all.map(clause) } : {}), ...(logic.any ? { $or: logic.any.map(clause) } : {}),
    ...(logic.not ? { $nor: [clause(logic.not)] } : {}) }
}
