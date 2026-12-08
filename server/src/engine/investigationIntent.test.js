import { describe, expect, it } from 'vitest'
import { registerApplicationActions } from '../actions/all.actions.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { interpretIntent } from './intentInterpreter.js'
import { planWorkflow } from './workflowPlanner.js'
import { getAction } from './actionRegistry.js'
import { browserEvidenceMatches } from './browserCommands.js'
import { verifyActionResult } from './stateVerifier.js'
import { buildDateRange } from '../utils/dateRange.js'

registerApplicationActions()
const userId = '507f1f77bcf86cd799439011'
const ref = userId + ':step-1'
const actor = { userId, permissions: getPermissionsForRole('manager') }
const interpret = (objective, context = {}) => interpretIntent(objective, context, actor, { geminiEnabled: false })
describe('Step 16 planning contracts', () => {
  it.each([
    ['Analyze failed orders from last month.', 'investigate_order_failures', { range: 'last_month' }],
    ['Identify products appearing in insufficient-stock failed orders.', 'analyze_inventory_impact', { failureCode: 'INSUFFICIENT_STOCK' }],
    ['Find customers affected by failed orders from last month.', 'investigate_customer_failures', { range: 'last_month' }],
    ['Show the top five products by realized merchandise sales.', 'analyze_product_performance', { rankBy: 'merchandiseSalesPaise' }],
    ['Find high-selling products with low stock.', 'analyze_product_performance', { stockStatus: 'low_stock' }],
    ["Compare this month's sales and order failures with last month.", 'compare_business_periods', { range: 'this_month', previous: { range: 'last_month' } }],
    ['Show returning customers.', 'inspect_customer_segments', { segment: 'returningCustomers' }],
    ["Analyze this customer's failed orders and generate a PDF report.", 'investigate_customer_failures', { customerId: userId }],
  ])('interprets %s', async (objective, type, filters) => {
    expect(await interpret(objective, { activeCustomerId: userId })).toMatchObject({ status: 'understood', goals: [expect.objectContaining({
      type, parameters: { query: expect.objectContaining({ filters: expect.objectContaining(filters) }) },
    }), ...(/generate/.test(objective) ? [expect.objectContaining({ type: 'generate_report' })] : [])] })
  })

  it('binds a report to the same investigation fact and records actual reuse', async () => {
    const intent = await interpret('Identify insufficient-stock failures, associated products and their current inventory, then generate a report.')
    expect(intent.status).toBe('understood')
    const output = planWorkflow(intent, {}, actor)
    expect(output.plan.map((step) => step.actionId)).toEqual(['analytics.analyzeInventoryImpact', 'ui.openInvestigation', 'reports.generate', 'ui.openReport'])
    expect(output.plan[2].parameters.filters.snapshotRef).toEqual({ fromStep: 'step-1', field: 'reference' })
    expect(output.metrics.reusedFacts).toBe(1)
  })

  it('rejects an incorrect analytical scope and browser result reference', async () => {
    const action = getAction('analytics.investigateFailures')
    const parameters = action.parameterSchema.parse({ investigationType: 'order_failure_impact', filters: { range: 'last_7_days' }, limit: 10 })
    const scope = buildDateRange({ range: 'last_30_days' }).range
    await expect(verifyActionResult(action.id, parameters, { query: parameters, reference: ref, scope, generatedAt: new Date().toISOString(),
      definitionVersion: 1, summary: { totalOrders: 0 }, tables: [], limitations: [] }, { ...actor, workflowId: userId, workflowReferenceTime: new Date() }))
      .rejects.toThrow(/match/)
    expect(browserEvidenceMatches({ command: 'openInvestigation', parameters: { reference: ref } }, {
      route: '/analytics', dataLoaded: true, investigationReference: ref.replace('-1', '-2'),
    })).toBe(false)
  })
})
