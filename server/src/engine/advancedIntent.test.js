import { describe, it, expect } from 'vitest'
import { parseLocalIntent } from './localIntentParser.js'
import { evaluateCondition, productConditionSchema } from './conditions.js'
import { resolveTemporalExpression, normalizeIntentLanguage } from './intentLanguage.js'
import { interpretedIntentSchema } from './intentSchemas.js'
import { orderSemanticGoals } from './goalOrdering.js'
import { selectRankedProducts } from './resultSelection.js'
import { logicalFilterSchema, logicalMongoFilter, logicalFilterMatches } from './logicalFilters.js'
import { parseWorkflowCorrection, applyWorkflowCorrection } from './workflowCorrections.js'

describe('Step 17 typed interpretation', () => {
  it('keeps bounded AND, OR and NOT clauses typed', () => {
    const or = parseLocalIntent('Show orders that are pending or failed')
    expect(or.goals[0].parameters.logic.any).toHaveLength(2)
    const and = parseLocalIntent('Show products with stock below 10 and active')
    expect(and.goals[0].parameters.logic.all).toHaveLength(2)
    expect(logicalMongoFilter('inventory', { not: { field: 'status', operator: 'eq', value: 'discontinued' } })).toEqual({ $nor: [{ status: { $eq: 'discontinued' } }] })
    expect(logicalFilterSchema('inventory').safeParse({ any: [{ field: 'stock', operator: 'eval', value: 10 }] }).success).toBe(false)
  })
  it('compiles and verifies bounded nested Boolean expressions without accepting query operators', () => {
    const expression = { all: [
      { any: [{ field: 'stock', operator: 'lt', value: 5 }, { field: 'stock', operator: 'eq', value: 0 }] },
      { not: { field: 'status', operator: 'eq', value: 'discontinued' } },
    ] }
    expect(logicalMongoFilter('inventory', expression)).toEqual({ $and: [
      { $or: [{ stock: { $lt: 5 } }, { stock: { $eq: 0 } }] },
      { $nor: [{ status: { $eq: 'discontinued' } }] },
    ] })
    expect(logicalFilterMatches('inventory', expression, { stock: 0, status: 'active' })).toBe(true)
    expect(logicalFilterMatches('inventory', expression, { stock: 0, status: 'discontinued' })).toBe(false)
    expect(logicalFilterSchema('inventory').safeParse({ not: { not: { not: { not: { field: 'stock', operator: 'eq', value: 0 } } } } }).success).toBe(false)
    expect(logicalFilterSchema('orders').safeParse({ all: [{ field: '$where', operator: 'eq', value: 'failed' }, { field: 'status', operator: 'eq', value: 'failed' }] }).success).toBe(false)
    const stock = parseLocalIntent('Show products that are low stock or out of stock, but exclude discontinued products.')
    expect(stock.status).toBe('understood')
    expect(logicalFilterMatches('inventory', stock.goals[0].parameters.logic, { stockClassification: 'low_stock', status: 'active' })).toBe(true)
    expect(logicalFilterMatches('inventory', stock.goals[0].parameters.logic, { stockClassification: 'out_of_stock', status: 'discontinued' })).toBe(false)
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
    const bottom = { ...snapshot, query: { investigationType: 'product_performance', filters: { rankBy: 'merchandiseSalesPaise', rankDirection: 'asc' } },
      tables: [{ key: 'productPerformance', rows: [
        { productId: 'c', merchandiseSalesPaise: 100 }, { productId: 'b', merchandiseSalesPaise: 200 }, { productId: 'a', merchandiseSalesPaise: 300 },
      ] }] }
    expect(selectRankedProducts(bottom, 2, 'bottom_products')).toEqual({ productIds: ['c', 'b'] })
    expect(parseLocalIntent('Find the bottom three products by merchandise sales and compare them.').goals[1].selection.type).toBe('bottom_products')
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
  it('revises one field while preserving unrelated goal parameters and conditions', () => {
    const goal = { type: 'inspect_orders', parameters: { status: 'failed', range: 'last_7_days', paymentStatus: 'failed' } }
    const period = applyWorkflowCorrection(goal, parseWorkflowCorrection('Actually, use last month.'))
    expect(period.parameters).toEqual({ status: 'failed', range: 'last_month', paymentStatus: 'failed' })
    expect(goal.parameters.range).toBe('last_7_days')
    const excluded = applyWorkflowCorrection(goal, parseWorkflowCorrection('Exclude payment timeouts.'))
    expect(excluded.parameters).toMatchObject({ status: 'failed', range: 'last_7_days', excludeFailureCode: 'PAYMENT_TIMEOUT' })
    const conditional = { type: 'update_stock', parameters: { sku: 'STEP17-001', operation: 'increase', quantity: 50 },
      condition: { field: 'stock', operator: 'lt', value: 10 } }
    expect(applyWorkflowCorrection(conditional, parseWorkflowCorrection('Change threshold to 5 units')).condition.value).toBe(5)
    expect(conditional.condition.value).toBe(10)
    expect(applyWorkflowCorrection(conditional, parseWorkflowCorrection('Generate CSV instead of PDF'))).toBeNull()
  })
})
