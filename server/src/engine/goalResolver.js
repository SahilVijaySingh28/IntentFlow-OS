export function resolveGoals(goals = []) {
  const outcomes = []
  for (const goal of goals) {
    const parameters = goal.parameters || {}
    if (goal.type === 'inspect_orders') outcomes.push({ type:'filtered_orders', parameters:{ status:parameters.status || null, failureCode:parameters.failureCode || null, range:parameters.range || 'all_time' } })
    else if (goal.type === 'inspect_order') outcomes.push({ type:'order_details', parameters:{ orderId:parameters.orderId || null, orderNumber:parameters.orderNumber || null, reference:parameters.reference || null } })
    else if (goal.type === 'analyze_order_failures') outcomes.push({ type:'failure_analysis', parameters:{ range:parameters.range || 'all_time', failureCode:parameters.failureCode || null } })
    else if (goal.type === 'inspect_inventory') outcomes.push({ type:'inventory_results', parameters:{ stockStatus:parameters.stockStatus || null, category:parameters.category || null, search:parameters.search || null } })
    else if (goal.type === 'inspect_product') outcomes.push({ type:'product_details', parameters:{ productId:parameters.productId || null, sku:parameters.sku || null, reference:parameters.reference || null } })
    else if (goal.type === 'compare_products') outcomes.push({ type:'product_comparison', parameters:{ productIds:parameters.productIds || null, reference:parameters.reference || null } })
    else if (goal.type === 'update_stock') outcomes.push({ type:'updated_product', parameters:{ productId:parameters.productId || null, sku:parameters.sku || null, reference:parameters.reference || null, operation:parameters.operation, quantity:parameters.quantity } })
    else if (goal.type === 'update_order_status') outcomes.push({ type:'updated_order', parameters:{ orderId:parameters.orderId || null, orderNumber:parameters.orderNumber || null, reference:parameters.reference || null, status:parameters.status } })
    else if (goal.type === 'cancel_order') outcomes.push({ type:'cancelled_order', parameters:{ orderId:parameters.orderId || null, orderNumber:parameters.orderNumber || null, reference:parameters.reference || null, reason:parameters.reason || 'Intent workflow cancellation' } })
    else if (goal.type === 'analyze_sales') outcomes.push({ type:'sales_summary', parameters:{ range:parameters.range || 'all_time' } })
    else if (goal.type === 'compare_sales') outcomes.push({ type:'sales_comparison', parameters:{ currentRange:parameters.currentRange, previousRange:parameters.previousRange || 'last_month' } })
    else if (goal.type === 'generate_report') outcomes.push({ type:'generated_report', parameters:{ reportType:parameters.reportType, format:parameters.format, range:parameters.range || null, productIds:parameters.productIds || null } })
    else if (goal.type === 'navigate_workspace') outcomes.push({ type:'workspace_navigated', parameters:{ route:parameters.route, filters:parameters.filters || {} } })
    else outcomes.push({ type:'unsupported_goal', parameters:{ type:goal.type } })
  }
  return outcomes
}
