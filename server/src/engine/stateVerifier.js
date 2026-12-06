export function verifyActionResult(actionId, parameters, result) {
  if (actionId === 'orders.list') {
    if (!result?.orders || !result?.pagination || !result?.summary) throw new Error('Order list returned an invalid result contract')
    return { verified:true, summary:{totalMatchingOrders:result.summary.totalMatchingOrders, matchingFailedOrders:result.summary.matchingFailedOrders} }
  }
  if (actionId === 'orders.get') {
    if (!result?.id) throw new Error('Order details returned an invalid result contract')
    return { verified:true, summary:{orderId:result.id,status:result.status,expectedVersion:result.expectedVersion} }
  }
  if (actionId === 'orders.analyzeFailures') {
    if (!result || !Number.isInteger(result.totalFailed)) throw new Error('Failure analysis returned an invalid result contract')
    return { verified:true, summary:{totalFailed:result.totalFailed,failedOrderRatePercent:result.failedOrderRatePercent} }
  }
  if (actionId === 'inventory.list') {
    if (!result?.products || !result?.pagination) throw new Error('Inventory list returned an invalid result contract')
    return { verified:true, summary:{filteredRecordCount:result.pagination.totalRecords} }
  }
  if (actionId === 'inventory.get') {
    if (!result?.id) throw new Error('Product details returned an invalid result contract')
    return { verified:true, summary:{productId:result.id,stock:result.stock,expectedVersion:result.expectedVersion} }
  }
  if (actionId === 'inventory.compare') {
    if (!result?.products || result.products.length < 2) throw new Error('Product comparison returned an invalid result contract')
    return { verified:true, summary:{productCount:result.products.length} }
  }
  if (actionId === 'inventory.updateStock') {
    if (!result?.product?.id || result.updatedStock !== result.product.stock) throw new Error('Inventory mutation verification mismatch')
    return { verified:true, summary:{productId:result.product.id,previousStock:result.previousStock,updatedStock:result.updatedStock,recordVersion:result.updatedRecordVersion} }
  }
  if (actionId === 'analytics.salesSummary' || actionId === 'analytics.orderSummary' || actionId === 'analytics.compareSales' || actionId === 'analytics.inventorySummary') {
    if (!result) throw new Error('Analytics action returned an invalid result contract')
    return { verified:true, summary:{section:actionId} }
  }
  if (actionId === 'reports.generate') {
    if (!result?.id || !result?.reportNumber || result.status !== 'completed') throw new Error('Report generation verification mismatch')
    return { verified:true, summary:{reportId:result.id,reportNumber:result.reportNumber,recordCount:result.recordCount} }
  }
  if (actionId === 'reports.get') {
    if (!result?.id) throw new Error('Report retrieval returned an invalid result contract')
    return { verified:true, summary:{reportId:result.id} }
  }
  if (actionId.startsWith('ui.')) return { verified:false, summary:{frontendAction:'pending_client_acknowledgment'} }
  return { verified:true, summary:{} }
}
