import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'
import { buildDateRange } from '../utils/dateRange.js'
import { orderSemanticGoals } from './goalOrdering.js'
import { resolveIntentContext } from './contextResolver.js'
import { customerGoalPermissions, isCustomerWrite, requiresCustomerIdentity } from './customerIntent.js'
import { customerActivityRead } from '../policies/customer.policy.js'
import { investigationPermissions } from '../policies/investigation.policy.js'
import { investigationGoalTypes } from './investigationIntent.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'

const GOAL_ACTIONS = {
  inspect_orders:'orders.list', inspect_order:'orders.get', analyze_order_failures:'orders.analyzeFailures',
  update_order_status:'orders.updateStatus', cancel_order:'orders.cancel', inspect_inventory:'inventory.list',
  inspect_product:'inventory.get', compare_products:'inventory.compare', update_stock:'inventory.updateStock',
  analyze_sales:'analytics.salesSummary', compare_sales:'analytics.compareSales', generate_report:'reports.generate',
  navigate_workspace:'ui.navigateDashboard',
}

const GOAL_PERMISSIONS = {
  inspect_orders:['orders:read'], inspect_order:['orders:read'], analyze_order_failures:['orders:read'],
  update_order_status:['orders:update'], cancel_order:['orders:cancel'], inspect_inventory:['inventory:read'],
  inspect_product:['inventory:read'], compare_products:['inventory:read','inventory:compare'], update_stock:['inventory:update'],
  analyze_sales:['analytics:read','orders:read'], compare_sales:['analytics:read','orders:read'],
  generate_report:['reports:generate'], navigate_workspace:['dashboard:read'],
  open_report:['reports:read_own'], highlight_dashboard:['dashboard:read'],
}

export function semanticValidateIntent(intent, context, authContext) {
  const parsed = interpretedIntentSchema.parse(intent)
  parsed.goals = orderSemanticGoals(parsed.goals, parsed.relationships)
  if (parsed.relationships?.length) parsed.ordered = true
  if (parsed.status !== 'understood') return { ...parsed, requiresConfirmation:false, permissionIssues:[], goals:parsed.goals || [] }

  const resolvedGoals = []
  const permissionIssues = []
  let requiresConfirmation = false
  const ids = parsed.goals.filter((goal) => goal.goalId).map((goal) => goal.goalId)
  if (new Set(ids).size !== ids.length) throw new Error('Goal identifiers must be unique.')

  for (const goal of parsed.goals) {
    if (goal.selection) {
      const source = parsed.goals.findIndex((candidate) => candidate.goalId === goal.selection.fromGoal)
      if (source < 0 || source >= parsed.goals.indexOf(goal) || parsed.goals[source].type !== 'analyze_product_performance') throw new Error('Selection requires an earlier product ranking.')
    }
    validateGoalParameters(goal.type, goal.parameters)
    const p = goal.parameters
    if (p.city && p.cityIn) throw new Error('Choose a city or a city list, not both.')
    if (p.range === 'custom') buildDateRange(p)
    if (p.productIds && new Set(p.productIds).size !== p.productIds.length) throw new Error('Comparison requires distinct products.')
    if (goal.type === 'update_stock' && p.operation !== 'set' && p.quantity === 0) throw new Error('Stock adjustments require a positive quantity.')
    if ((p.status && p.status === p.excludeStatus) || (p.failureCode && p.failureCode === p.excludeFailureCode)) throw new Error('The requested filters contradict each other.')
    const investigationType = investigationGoalTypes[goal.type] || (goal.type === 'generate_report' && advancedReportTypes[goal.parameters.reportType])
    const permissions = investigationType ? [
      ...investigationPermissions(investigationType, (goal.parameters.query || goal.parameters.investigation)?.filters),
      ...(goal.type === 'generate_report' ? ['reports:generate'] : []),
    ] : customerGoalPermissions[goal.type] || (goal.type === 'generate_report' && goal.parameters.reportType === 'customer_activity'
      ? [...customerActivityRead, 'reports:generate'] : GOAL_PERMISSIONS[goal.type] || [])
    const required = goal.type === 'inspect_customer' && goal.parameters.includeContacts
      ? [...permissions, 'customers:read_sensitive'] : permissions
    const missing = required.filter((permission) => !authContext.permissions?.includes(permission))
    if (missing.length) permissionIssues.push({ goalType: goal.type, missingPermissions: missing })
    const effective = requiresCustomerIdentity(goal) && !['customerId', 'customerCode', 'customerName', 'reference'].some((key) => goal.parameters[key])
      ? { ...goal, parameters: { ...goal.parameters, reference: 'this_customer' } } : goal
    const resolved = goal.selection ? { parameters: goal.parameters } : resolveIntentContext(context, effective)
    if (resolved.clarification) {
      const customerClarification = resolved.clarification.missingFields.includes('customerReference')
      if (customerClarification && missing.length) {
        resolvedGoals.push(effective)
        continue
      }
      return { schemaVersion:1, status:'needs_clarification', goals:[], clarification: {
        ...resolved.clarification,
        ...(customerClarification ? { draftGoals: parsed.goals, customerGoalIndex: parsed.goals.indexOf(goal), ordered: parsed.ordered } : {}),
      }, requiresConfirmation:false, permissionIssues:[] }
    }

    if (goal.type === 'update_stock' || goal.type === 'update_order_status' || goal.type === 'cancel_order' || isCustomerWrite(goal.type)) requiresConfirmation = true

    let parameters = resolved.parameters
    if (goal.type === 'compare_products') {
      if (!parameters.productIds && !parameters.reference && !goal.selection) {
        return { schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which products would you like to compare?', missingFields:['productReference'] }, requiresConfirmation:false, permissionIssues:[] }
      }
    }
    if (goal.type === 'update_stock') {
      if (!parameters.productId && !parameters.sku && !parameters.productName) {
        return { schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which product would you like to update?', missingFields:['productReference'] }, requiresConfirmation:false, permissionIssues:[] }
      }
      if (!parameters.operation || !Number.isSafeInteger(parameters.quantity)) {
        return { schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'What stock operation and quantity should be applied?', missingFields:['operation','quantity'] }, requiresConfirmation:false, permissionIssues:[] }
      }
    }

    resolvedGoals.push({ ...goal, parameters })
  }

  return { ...parsed, goals:resolvedGoals, requiresConfirmation, permissionIssues }
}
