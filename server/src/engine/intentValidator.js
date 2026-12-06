import { interpretedIntentSchema, validateGoalParameters } from './intentSchemas.js'
import { resolveIntentContext } from './contextResolver.js'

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
    const resolved = resolveIntentContext(context, goal)
    if (resolved.clarification) {
      return { schemaVersion:1, status:'needs_clarification', goals:[], clarification:resolved.clarification, requiresConfirmation:false, permissionIssues:[] }
    }

    const permissions = GOAL_PERMISSIONS[goal.type] || []
    const missing = permissions.filter((permission) => !authContext.permissions?.includes(permission))
    if (missing.length) {
      permissionIssues.push({ goalType:goal.type, missingPermissions:missing })
    }

    if (goal.type === 'update_stock' || goal.type === 'update_order_status' || goal.type === 'cancel_order') requiresConfirmation = true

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
