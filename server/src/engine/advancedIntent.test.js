import { describe, it, expect } from 'vitest'
import { parseLocalIntent } from './localIntentParser.js'
import { evaluateCondition, productConditionSchema } from './conditions.js'
import { resolveTemporalExpression, normalizeIntentLanguage } from './intentLanguage.js'
import { interpretedIntentSchema } from './intentSchemas.js'
import { orderSemanticGoals } from './goalOrdering.js'
import { selectRankedProducts } from './resultSelection.js'
import { logicalFilterSchema, logicalMongoFilter } from './logicalFilters.js'

describe('Step 17 typed interpretation', () => {
  it('keeps bounded AND, OR and NOT clauses typed', () => {
    const or = parseLocalIntent('Show orders that are pending or failed')
    expect(or.goals[0].parameters.logic.any).toHaveLength(2)
    const and = parseLocalIntent('Show products with stock below 10 and active')
    expect(and.goals[0].parameters.logic.all).toHaveLength(2)
    expect(logicalMongoFilter('inventory', { not: { field: 'status', operator: 'eq', value: 'discontinued' } })).toEqual({ $nor: [{ status: { $eq: 'discontinued' } }] })
    expect(logicalFilterSchema('inventory').safeParse({ any: [{ field: 'stock', operator: 'eval', value: 10 }] }).success).toBe(false)
  })
  it('rejects cyclic ordering and preserves explicit relationships', () => {
    const goals = [{ goalId: 'goal-1' }, { goalId: 'goal-2' }]
    expect(orderSemanticGoals(goals, [{ type: 'before', fromGoal: 'goal-2', toGoal: 'goal-1' }])).toEqual([...goals].reverse())
    expect(() => orderSemanticGoals(goals, [{ type: 'before', fromGoal: 'goal-2', toGoal: 'goal-1' }, { type: 'before', fromGoal: 'goal-1', toGoal: 'goal-2' }])).toThrow(/cycle/)
  })
  it('blocks empty, oversized and tied selections instead of guessing', () => {
    const snapshot = { query: { investigationType: 'product_performance', filters: { rankBy: 'merchandiseSalesPaise' } }, tables: [{ key: 'productPerformance', rows: [] }] }
    expect(() => selectRankedProducts(snapshot, 3)).toThrow()
    expect(() => selectRankedProducts(snapshot, 6)).toThrow()
    snapshot.tables[0].rows = [{ productId: 'a', merchandiseSalesPaise: 300 }, { productId: 'b', merchandiseSalesPaise: 200 }, { productId: 'c', merchandiseSalesPaise: 200 }]
    expect(() => selectRankedProducts(snapshot, 2)).toThrow(/tie/)
  })
  it('retains the stock predicate separately from a sensitive operation', () => {
    const intent = parseLocalIntent('If this product has fewer than 10 units, increase its stock by 50.')
    expect(intent.goals).toMatchObject([{ type: 'update_stock', condition: { field: 'stock', operator: 'lt', value: 10 }, parameters: { quantity: 50 } }])
    expect(parseLocalIntent('If this product has fewer than 10 units, show its details.').goals[0].type).toBe('inspect_product')
  })
  it('distinguishes false from missing facts and rejects untyped predicates', () => {
    expect(evaluateCondition({ field: 'stock', operator: 'lt', value: 10 }, { stock: 4 }).met).toBe(true)
    expect(evaluateCondition({ field: 'stock', operator: 'lt', value: 10 }, { stock: 25 }).met).toBe(false)
    expect(() => evaluateCondition({ field: 'stock', operator: 'lt', value: 10 }, null)).toThrow()
    expect(productConditionSchema.safeParse({ field: 'price', operator: 'eval', value: 10 }).success).toBe(false)
    expect(interpretedIntentSchema.safeParse({ schemaVersion: 1, status: 'understood', goals: [{ type: 'cancel_order', parameters: {}, condition: { field: 'stock', operator: 'lt', value: 10 } }] }).success).toBe(false)
  })
  it('does not convert monitoring or negative mutations into stock writes', () => {
    for (const objective of ['Whenever stock drops below 10, increase it automatically.', 'Do not cancel this order.', 'If this product costs less than 10, increase its stock by 50.']) {
      expect(parseLocalIntent(objective).status).toBe('unsupported')
    }
  })
  it('uses Monday calendar weeks and Kolkata date rollover', () => {
    const reference = new Date('2026-12-06T20:00:00Z')
    expect(resolveTemporalExpression('previous week', reference)).toEqual({ range: 'custom', startDate: '2026-11-30', endDate: '2026-12-06' })
    expect(resolveTemporalExpression('this week', reference)).toEqual({ range: 'custom', startDate: '2026-12-07', endDate: '2026-12-07' })
    expect(resolveTemporalExpression('previous quarter', reference)).toEqual({ range: 'custom', startDate: '2026-07-01', endDate: '2026-09-30' })
    expect(() => resolveTemporalExpression('between 2026-02-30 and 2026-03-03', reference)).toThrow()
  })
  it('normalizes equivalent vocabulary without deleting restrictions', () => {
    expect(normalizeIntentLanguage('Do not increase stock by fifty units')).toBe('Do not increase stock by 50 units')
    expect(parseLocalIntent('Show failed orders from the past seven days').goals[0].parameters.range).toBe('last_7_days')
    expect(parseLocalIntent('Show failed orders from 05/06 to 08/06').status).toBe('needs_clarification')
  })
})
