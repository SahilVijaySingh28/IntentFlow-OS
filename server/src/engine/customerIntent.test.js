import { describe, expect, it } from 'vitest'
import { registerApplicationActions } from '../actions/all.actions.js'
import { getAction } from './actionRegistry.js'
import { interpretIntent } from './intentInterpreter.js'
import { planWorkflow } from './workflowPlanner.js'
import { getPermissionsForRole } from '../constants/permissions.js'
import { browserEvidenceMatches } from './browserCommands.js'

registerApplicationActions()

const id = '507f1f77bcf86cd799439011'
const second = '507f1f77bcf86cd799439012'
const manager = { permissions: getPermissionsForRole('manager'), userId: id }
const context = { currentPage: '/customers', activeCustomerId: id, selectedCustomerIds: [second, id] }
const interpret = (objective, values = context) => interpretIntent(objective, values, manager, { geminiEnabled: false })

describe('Customer goals and verification contracts', () => {
  it.each([
    ['Show all customers', 'inspect_customers', {}],
    ['Show active customers', 'inspect_customers', { status: 'active' }],
    ['Find customers from Delhi', 'inspect_customers', { city: 'Delhi' }],
    ['Show customers from Maharashtra', 'inspect_customers', { state: 'Maharashtra' }],
    ['Open this customer', 'inspect_customer', { customerId: id }],
    ["Show this customer's failed orders", 'inspect_customer_orders', { customerId: id, status: 'failed' }],
    ["Show this customer's orders from last month", 'inspect_customer_orders', { customerId: id, range: 'last_month' }],
    ["Analyze this customer's purchasing activity", 'analyze_customer_activity', { customerId: id }],
    ['Compare these selected customers', 'compare_customers', { customerIds: [second, id] }],
    ['Generate a customer activity report', 'generate_report', { reportType: 'customer_activity', customerId: id }],
  ])('interprets %s locally', async (objective, type, parameters) => {
    expect(await interpret(objective)).toMatchObject({ status: 'understood', source: 'local', goals: [{ type, parameters }] })
  })

  it('clarifies ambiguous selection and admits only the policy-defined write actions', async () => {
    expect(await interpret('Open this customer', { selectedCustomerIds: [id, second] })).toMatchObject({
      status: 'needs_clarification', clarification: { missingFields: ['customerReference'] },
    })
    const mutation = await interpret('Update this customer: city=Pune')
    const plan = planWorkflow(mutation, context, manager).plan
    expect(plan.map((step) => step.actionId)).toEqual(['customers.get', 'customers.update', 'ui.openCustomerDetails'])
    expect(plan[1]).toMatchObject({
      parameters: { expectedVersion: { fromStep: 'step-1', field: 'expectedVersion' } }, requiresConfirmation: true, maxAttempts: 1,
    })
    for (const action of ['customers.create', 'customers.update', 'customers.updateStatus']) {
      expect(getAction(action)).toMatchObject({ mutatesState: true, requiresConfirmation: true, retryPolicy: { automaticRetry: false } })
    }
    expect(getAction('customers.get').retryPolicy).toMatchObject({ automaticRetry: true, maxAttempts: 3 })
  })

  it('requires matching scoped browser state and a refreshed profile version', () => {
    const evidence = { route: '/customers', dataLoaded: true, resourceId: id, recordVersion: 3, status: 'inactive' }
    const command = { command: 'openCustomerDetails', parameters: { customerId: id, expectedVersion: 3, expectedStatus: 'inactive' } }
    expect(browserEvidenceMatches(command, evidence)).toBe(true)
    expect(browserEvidenceMatches(command, { ...evidence, recordVersion: 2 })).toBe(false)
    expect(browserEvidenceMatches(command, { ...evidence, resourceId: second })).toBe(false)
  })
})
