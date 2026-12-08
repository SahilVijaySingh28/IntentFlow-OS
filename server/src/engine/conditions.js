import { z } from 'zod'
import AppError from '../utils/AppError.js'

// One-time predicates over a verified product lookup, never executable expressions.
export const productConditionSchema = z.strictObject({
  field: z.literal('stock'),
  operator: z.enum(['lt', 'lte', 'gt', 'gte', 'eq', 'neq']),
  value: z.number().int().min(0).max(1_000_000),
})
export const conditionGateSchema = z.strictObject({
  fromStep: z.string().regex(/^step-[1-9][0-9]*$/),
  predicate: productConditionSchema,
})

export function evaluateCondition(predicate, fact) {
  const condition = productConditionSchema.parse(predicate)
  if (!fact || !Number.isSafeInteger(fact.stock) || fact.stock < 0) {
    throw new AppError(409, 'CONDITION_UNAVAILABLE', 'A verified stock value is required to evaluate this condition.')
  }
  const observed = fact.stock
  const expected = condition.value
  const met = { lt: observed < expected, lte: observed <= expected, gt: observed > expected,
    gte: observed >= expected, eq: observed === expected, neq: observed !== expected }[condition.operator]
  return { predicate: condition, observed, met, recordVersion: fact.expectedVersion, productId: fact.id }
}
