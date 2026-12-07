import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'
import { resolveIntentContext } from './contextResolver.js'
import { customerGoalPermissions, isCustomerWrite, requiresCustomerIdentity } from './customerIntent.js'
import { customerActivityRead } from '../policies/customer.policy.js'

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
  if (parsed.status !== 'understood') return { ...parsed, requiresConfirmation:false, permissionIssues:[], goals:parsed.goals || [] }

  const resolvedGoals = []
  const permissionIssues = []
  let requiresConfirmation = false

  for (const goal of parsed.goals) {
    validateGoalParameters(goal.type, goal.parameters)
    const permissions = customerGoalPermissions[goal.type] || (goal.type === 'generate_report' && goal.parameters.reportType === 'customer_activity'
      ? [...customerActivityRead, 'reports:generate'] : GOAL_PERMISSIONS[goal.type] || [])
    const required = goal.type === 'inspect_customer' && goal.parameters.includeContacts
      ? [...permissions, 'customers:read_sensitive'] : permissions
    const missing = required.filter((permission) => !authContext.permissions?.includes(permission))
    if (missing.length) permissionIssues.push({ goalType: goal.type, missingPermissions: missing })
    const effective = requiresCustomerIdentity(goal) && !['customerId', 'customerCode', 'customerName', 'reference'].some((key) => goal.parameters[key])
      ? { ...goal, parameters: { ...goal.parameters, reference: 'this_customer' } } : goal
    const resolved = resolveIntentContext(context, effective)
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
      if (!parameters.productIds && !parameters.reference) {
        return { schemaVersion:1, status:'needs_clarification', goals:[], clarification:{ question:'Which products would you like to compare?', missingFields:['productReference'] }, requiresConfirmation:false, permissionIssues:[] }
      }
    }
    if (goal.type === 'update_stock') {
      if (!parameters.productId && !parameters.sku) {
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
