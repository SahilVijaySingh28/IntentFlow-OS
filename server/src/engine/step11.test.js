import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { registerApplicationActions } from '../actions/all.actions.js'
import { getAction, registerAction, validateActionParameters } from './actionRegistry.js'
import { planWorkflow } from './workflowPlanner.js'
import { resolveStepParameters, validateWorkflowPlan } from './workflowValidator.js'
import { evaluateWorkflowPermissions } from './permissionEngine.js'
import { verifyActionResult } from './stateVerifier.js'
import { FactStore } from './factStore.js'
import { parseLocalIntent } from './localIntentParser.js'
import { getPermissionsForRole } from '../constants/permissions.js'

const id = '507f1f77bcf86cd799439011'
const auth = { userId: id, permissions: getPermissionsForRole('admin') }
const reference = new Date('2026-12-06T12:00:00Z')
const plan = (goals, actor = auth, ordered = false) => planWorkflow({ goals, ordered }, {}, actor, reference)

beforeAll(() => registerApplicationActions())

describe('Step 11 workflow planning', () => {
  it('plans a filtered read followed by a browser handoff', () => {
    const result = plan([{ type: 'inspect_orders', parameters: { status: 'failed', range: 'last_7_days' } }])
    expect(result.plan.map((step) => step.actionId)).toEqual(['orders.list', 'ui.applyFilters'])
    expect(result.plan[1].dependsOn).toEqual(['step-1'])
    expect(validateWorkflowPlan(result.plan).orderedStepIds).toEqual(['step-1', 'step-2'])
  })

  it('uses bounded exact search for independent read goals and reports its scope', () => {
    const result = plan([
      { type: 'inspect_orders', parameters: { status: 'failed', range: 'last_7_days' } },
      { type: 'analyze_sales', parameters: { range: 'last_7_days' } },
    ])
    expect(result.metrics).toMatchObject({ optimalityEstablished: true, fallbackUsed: false,
      searchTerminationReason: 'exhausted_cheaper_states' })
    expect(result.metrics.expandedStates).toBeGreaterThan(0)
    expect(result.plan.filter((step) => step.executionTarget === 'backend').map((step) => step.actionId)).toEqual(['orders.list', 'analytics.salesSummary'])
    expect(validateWorkflowPlan(result.plan).valid).toBe(true)
  })

  it('reuses exact-window analysis for the report and preserves a distinct order-list goal', () => {
    const result = plan([
      { type: 'inspect_orders', parameters: { status: 'pending', range: 'last_30_days' } },
      { type: 'analyze_order_failures', parameters: { range: 'last_7_days' } },
      { type: 'generate_report', parameters: { reportType: 'failed_orders', format: 'pdf', range: 'last_7_days' } },
    ])
    expect(result.plan.map((step) => step.actionId)).toEqual(['orders.list', 'orders.analyzeFailures', 'reports.generate', 'ui.applyFilters', 'ui.openReport'])
    expect(result.plan[2].parameters.analysis).toEqual({ fromStep: 'step-2', field: 'analysis' })
    expect(result.metrics).toMatchObject({ initialCandidateStepCount: 6, optimizedPlanStepCount: 5, reusedFacts: 1 })
    const different = plan([
      { type: 'analyze_order_failures', parameters: { range: 'last_30_days' } },
      { type: 'generate_report', parameters: { reportType: 'failed_orders', format: 'pdf', range: 'last_7_days' } },
    ])
    expect(different.plan.filter((step) => step.actionId === 'orders.analyzeFailures')).toHaveLength(2)
  })

  it('rejects invalid output references, weakened confirmation metadata, and real cycles', () => {
    const stock = plan([{ type: 'update_stock', parameters: { sku: 'SKU-001', operation: 'increase', quantity: 50 } }]).plan
    expect(validateWorkflowPlan(stock).valid).toBe(true)
    const [lookup, update] = stock
    expect(() => validateWorkflowPlan([{ ...lookup, dependsOn: [update.stepId] }, update])).toThrow(/cycle/)
    expect(() => validateWorkflowPlan([lookup, { ...update, requiresConfirmation: false }])).toThrow(/metadata/)
    expect(() => validateWorkflowPlan([lookup, { ...update, parameters: {
      ...update.parameters, productId: { fromStep: lookup.stepId, field: 'constructor' },
    } }])).toThrow(/reference/)
    expect(() => resolveStepParameters(update, new Map())).toThrow(/verified/)
    expect(resolveStepParameters(update, new Map([[lookup.stepId, { id, expectedVersion: 2 }]]))).toMatchObject({ productId: id, expectedVersion: 2 })
  })

  it('enforces access to the whole goal including underlying report permissions', () => {
    const employee = { userId: id, permissions: getPermissionsForRole('employee') }
    const stock = plan([{ type: 'update_stock', parameters: { sku: 'SKU-001', operation: 'increase', quantity: 50 } }], employee).plan
    expect(evaluateWorkflowPermissions(stock, employee)).toMatchObject({
      allowed: false, decisions: [{ allowed: true }, { missingPermissions: ['inventory:update'] }, { allowed: true }],
    })
    const report = plan([{ type: 'generate_report', parameters: { reportType: 'sales', format: 'pdf' } }]).plan
    expect(evaluateWorkflowPermissions(report, { permissions: ['reports:generate', 'reports:read_own'] }).decisions[0].missingPermissions).toEqual(['analytics:read', 'orders:read'])
  })

  it('chooses a cheaper authorized registry producer and rejects incomplete registrations', () => {
    const action = getAction('analytics.salesSummary')
    const { id: _id, ...definition } = action
    expect(() => registerAction({ ...definition, id: 'analytics.invalid', handler: undefined })).toThrow(/requires a handler/)
    registerAction({ ...definition, id: 'analytics.alternative', estimatedCost: 1, requiredPermissions: [...action.requiredPermissions, 'users:manage'] })
    const scope = [{ type: 'analyze_sales', parameters: { range: 'today' } }]
    expect(plan(scope).plan[0].actionId).toBe('analytics.alternative')
    expect(plan(scope, { userId: id, permissions: getPermissionsForRole('manager') }).plan[0].actionId).toBe('analytics.salesSummary')
    expect(() => registerAction({ ...definition, parameterSchema: z.string(), id: action.id })).toThrow(/Duplicate/)
  })

  it('keeps explicitly repeated writes and their reads distinct', () => {
    const intent = parseLocalIntent('Increase the stock of SKU-001 by 50 units then increase the stock of SKU-001 by 50 units')
    const result = plan(intent.goals, auth, intent.ordered)
    expect(result.plan.filter((step) => step.executionTarget === 'backend').map((step) => step.actionId)).toEqual(['inventory.get', 'inventory.updateStock', 'inventory.get', 'inventory.updateStock'])
    expect(result.plan.find((step) => step.stepId === 'step-4').dependsOn).toEqual(expect.arrayContaining(['step-2', 'step-3']))
  })

  it('isolates facts by canonical scope and user', () => {
    const facts = new FactStore()
    const day = { status: 'failed', range: 'today' }
    facts.createFact('orders', day, { count: 1 }, 'orders.list', id, true)
    expect(facts.getFact('orders', { range: 'today', status: 'failed' }, id)?.value).toEqual({ count: 1 })
    expect(facts.getFact('orders', { ...day, range: 'yesterday' }, id)).toBeNull()
    expect(facts.getFact('orders', day, 'another-user')).toBeNull()
    facts.invalidateType('orders')
    expect(facts.getFact('orders', day, id)).toBeNull()
  })

  it('validates registry input and runtime read outputs including empty pages', async () => {
    const parameters = validateActionParameters('orders.list', { page: 1, limit: 20, sortBy: 'orderDate', sortOrder: 'desc', status: 'failed', range: 'all_time' })
    const output = { orders: [], pagination: { page: 1, limit: 20, totalRecords: 0, totalPages: 0 },
      summary: { totalMatchingOrders: 0, matchingFailedOrders: 0 }, filters: parameters }
    const current = { ...auth, workflowReferenceTime: reference }
    await expect(verifyActionResult('orders.list', parameters, output, current)).resolves.toMatchObject({ verification: { verified: true } })
    await expect(verifyActionResult('orders.list', parameters, { ...output, summary: { ...output.summary, matchingFailedOrders: 2 } }, current)).rejects.toThrow(/requested state/)
  })

  it('keeps browser commands restricted to supported routes and filters', () => {
    expect(() => validateActionParameters('ui.navigateOrders', { route: 'https://example.com', filters: {} })).toThrow()
    expect(() => validateActionParameters('ui.applyFilters', { route: '/orders', filters: { status: 'all' } })).toThrow()
    expect(() => validateActionParameters('ui.applyFilters', { route: '/orders', filters: { url: 'javascript:alert(1)' } })).toThrow()
  })
})
