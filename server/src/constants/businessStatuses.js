export const PRODUCT_STATUSES = Object.freeze(['active', 'inactive', 'discontinued'])
export const CUSTOMER_STATUSES = Object.freeze(['active', 'inactive'])
export const ORDER_STATUSES = Object.freeze(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'failed'])
export const PAYMENT_STATUSES = Object.freeze(['pending', 'paid', 'failed', 'refunded'])
export const PAYMENT_METHODS = Object.freeze(['upi', 'card', 'net_banking', 'cash_on_delivery', 'wallet'])
export const FAILURE_CODES = Object.freeze([
  'PAYMENT_TIMEOUT',
  'PAYMENT_DECLINED',
  'INSUFFICIENT_STOCK',
  'INVALID_ADDRESS',
  'SERVICE_UNAVAILABLE',
  'UNKNOWN_ERROR',
])

export const REPORT_TYPES = Object.freeze([
  'sales',
  'failed_orders',
  'inventory',
  'low_stock',
  'product_comparison',
  'customer_activity',
  'order_failure_analysis',
  'inventory_failure_impact',
  'customer_failure_analysis',
  'product_performance',
  'customer_segments',
  'business_period_comparison',
  'cross_module_investigation',
  'workflow_efficiency',
])
export const REPORT_STATUSES = Object.freeze(['pending', 'generating', 'completed', 'failed'])
export const REPORT_FORMATS = Object.freeze(['pdf', 'csv'])
