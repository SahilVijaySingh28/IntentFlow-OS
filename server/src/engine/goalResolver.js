import { investigationGoalTypes } from './investigationIntent.js'
import { advancedReportTypes, investigationSchema } from '../validators/investigation.validators.js'

const outcomes = {
  ...Object.fromEntries(Object.keys(investigationGoalTypes).map((type) => [type, 'analytical_investigation'])),
  inspect_orders: 'filtered_orders',
  inspect_order: 'order_details',
  analyze_order_failures: 'failure_analysis',
  inspect_inventory: 'inventory_results',
  inspect_product: 'product_details',
  compare_products: 'product_comparison',
  update_stock: 'updated_product',
  update_order_status: 'updated_order',
  cancel_order: 'cancelled_order',
  analyze_sales: 'sales_summary',
  compare_sales: 'sales_comparison',
  generate_report: 'generated_report',
  open_report: 'report_result',
  highlight_dashboard: 'highlight_command',
  navigate_workspace: 'navigation_command',
  inspect_customers: 'customer_results',
  inspect_customer: 'customer_details',
  inspect_customer_orders: 'customer_orders',
  analyze_customer_activity: 'customer_activity',
  compare_customers: 'customer_comparison',
  create_customer: 'created_customer',
  update_customer: 'updated_customer',
  update_customer_status: 'changed_customer_status',
}

export function compactParameters(parameters) {
  return Object.fromEntries(Object.entries(parameters).filter(([, value]) => value != null))
}

export function orderIdentity({ orderId, orderNumber }) {
  return orderId ? { orderId: orderId.toLowerCase() } : compactParameters({ orderNumber: orderNumber?.toUpperCase() })
}

export function productIdentity({ productId, sku }) {
  return productId ? { productId: productId.toLowerCase() } : compactParameters({ sku: sku?.toUpperCase() })
}

export function rangeParameters({ range = 'all_time', startDate, endDate }) {
  return compactParameters({ range, startDate, endDate })
}

export function resolveGoals(goals = []) {
  return goals.map(({ type, parameters = {}, outputPreference, condition, goalId, selection }) => {
    if (Object.hasOwn(investigationGoalTypes, type)) return { type: 'analytical_investigation', parameters: investigationSchema.parse(parameters.query), preference: outputPreference, goalId }
    const { reference, requiresConfirmation, outputPreference: preference, download, ...scope } = parameters
    if (!Object.hasOwn(outcomes, type)) throw new Error('This objective contains an unsupported goal.')
    if (type === 'inspect_orders' || type === 'analyze_order_failures' || type === 'analyze_sales') {
      Object.assign(scope, rangeParameters(scope))
    }
    if (type === 'generate_report' && ['failed_orders', 'sales'].includes(scope.reportType)) {
      Object.assign(scope, rangeParameters(scope))
    }
    if (type === 'inspect_product' || type === 'update_stock') {
      delete scope.sku
      Object.assign(scope, productIdentity(parameters))
    }
    if (['inspect_order', 'update_order_status', 'cancel_order'].includes(type)) {
      delete scope.orderNumber
      Object.assign(scope, orderIdentity(parameters))
    }
    if (scope.productIds) scope.productIds = scope.productIds.map((id) => id.toLowerCase())
    if (scope.investigation) scope.investigation = investigationSchema.parse(scope.investigation)
    return { type: outcomes[type], parameters: scope, condition, goalId, selection, preference: outputPreference || preference,
      download: type === 'generate_report' && (scope.format === 'pdf' || Object.hasOwn(advancedReportTypes, scope.reportType)) && download === true }
  })
}
