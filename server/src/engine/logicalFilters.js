import { z } from 'zod'

const allowed = {
  orders: {
    status: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'failed'],
    failureCode: ['PAYMENT_TIMEOUT', 'PAYMENT_DECLINED', 'INSUFFICIENT_STOCK', 'INVALID_ADDRESS', 'SERVICE_UNAVAILABLE', 'UNKNOWN_ERROR'],
    paymentStatus: ['pending', 'paid', 'failed', 'refunded'],
  },
  inventory: { status: ['active', 'inactive', 'discontinued'], stockClassification: ['healthy', 'low_stock', 'out_of_stock'] },
}
const operators = { eq: '$eq', neq: '$ne', lt: '$lt', lte: '$lte', gt: '$gt', gte: '$gte' }

function clauseSchema(module) {
  return z.strictObject({
    field: z.enum(module === 'orders' ? ['status', 'failureCode', 'paymentStatus'] : ['status', 'stock', 'stockClassification']),
    operator: z.enum(['eq', 'neq', 'lt', 'lte', 'gt', 'gte']),
    value: z.union([z.string().min(1).max(40), z.number().int().min(0).max(1_000_000)]),
  }).superRefine(({ field, operator, value }, context) => {
    const valid = field === 'stock'
      ? module === 'inventory' && typeof value === 'number'
      : typeof value === 'string' && ['eq', 'neq'].includes(operator) && allowed[module][field]?.includes(value)
    if (!valid) context.addIssue({ code: 'custom', message: 'Unsupported field, operator, or value.' })
  })
}

// Depth and total leaves are checked separately: recursion here only defines shape.
export function logicalFilterSchema(module) {
  if (!Object.hasOwn(allowed, module)) throw new Error('Unsupported filter module.')
  const clause = clauseSchema(module)
  const expression = z.lazy(() => z.union([
    clause,
    z.strictObject({ all: z.array(expression).min(2).max(4) }),
    z.strictObject({ any: z.array(expression).min(2).max(4) }),
    z.strictObject({ not: expression }),
  ]))
  const legacy = z.strictObject({
    all: z.array(clause).min(1).max(4).optional(),
    any: z.array(clause).min(2).max(4).optional(),
    not: clause.optional(),
  }).refine((value) => Object.keys(value).length > 0)
  const bounded = z.unknown().superRefine((raw, context) => {
    const queue = [{ node: raw, depth: 0 }]
    const seen = new Set()
    let leaves = 0
    while (queue.length) {
      const { node, depth } = queue.pop()
      if (!node || typeof node !== 'object' || Array.isArray(node) || seen.has(node) || depth > 3) {
        context.addIssue({ code: 'custom', message: 'Invalid or over-nested filter.' }); return
      }
      seen.add(node)
      if (seen.size > 32) { context.addIssue({ code: 'custom', message: 'Filter has too many nodes.' }); return }
      if (Object.hasOwn(node, 'field')) { leaves += 1; continue }
      if ((node.all !== undefined && (!Array.isArray(node.all) || node.all.length > 4)) ||
          (node.any !== undefined && (!Array.isArray(node.any) || node.any.length > 4))) {
        context.addIssue({ code: 'custom', message: 'Invalid filter group.' }); return
      }
      for (const item of node.all || []) queue.push({ node: item, depth: depth + 1 })
      for (const item of node.any || []) queue.push({ node: item, depth: depth + 1 })
      if (node.not) queue.push({ node: node.not, depth: depth + 1 })
    }
    if (leaves > 12) context.addIssue({ code: 'custom', message: 'Filter has too many predicates.' })
  })
  return bounded.pipe(z.union([legacy, expression]))
}

export function logicalMongoFilter(module, raw) {
  const logic = logicalFilterSchema(module).parse(raw)
  const compile = (node) => {
    if (Object.hasOwn(node, 'field')) {
      if (node.field === 'stockClassification') {
        const expression = {
          healthy: { $gt: ['$stock', '$reorderLevel'] },
          low_stock: { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$reorderLevel'] }] },
          out_of_stock: { $eq: ['$stock', 0] },
        }[node.value]
        return node.operator === 'neq' ? { $nor: [{ $expr: expression }] } : { $expr: expression }
      }
      return { [node.field]: { [operators[node.operator]]: node.value } }
    }
    const parts = []
    if (node.all) parts.push({ $and: node.all.map(compile) })
    if (node.any) parts.push({ $or: node.any.map(compile) })
    if (node.not) parts.push({ $nor: [compile(node.not)] })
    return parts.length === 1 ? parts[0] : { $and: parts }
  }
  return compile(logic)
}

export function logicalFilterMatches(module, raw, row) {
  const logic = logicalFilterSchema(module).parse(raw)
  const evaluate = (node) => {
    if (Object.hasOwn(node, 'field')) {
      const observed = row[node.field]
      return { eq: () => observed === node.value, neq: () => observed !== node.value,
        lt: () => observed < node.value, lte: () => observed <= node.value,
        gt: () => observed > node.value, gte: () => observed >= node.value }[node.operator]()
    }
    return (!node.all || node.all.every(evaluate)) && (!node.any || node.any.some(evaluate)) && (!node.not || !evaluate(node.not))
  }
  return evaluate(logic)
}
