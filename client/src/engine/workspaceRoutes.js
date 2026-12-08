const ranges = ['today', 'yesterday', 'last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'all_time', 'custom']
const orderStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'failed']
const choice = (values) => (value) => values.includes(value)
const text = (value) => typeof value === 'string' && value.length > 0 && value.length <= 120
export const isRecordId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const whole = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
const page = (value) => whole(value) && Number(value) >= 1 && Number(value) <= 100000
const dateFilters = { range: choice(ranges), asOf: date, startDate: date, endDate: date }

const routeFilters = {
  '/dashboard': dateFilters,
  '/orders': {
    logic: (value) => { try { const parsed = JSON.parse(value); return value.length <= 600 && parsed && typeof parsed === 'object' && Object.keys(parsed).every((key) => ['all','any','not'].includes(key)) } catch { return false } },
    excludeStatus: choice(orderStatuses), excludeFailureCode: choice(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']),
    ...dateFilters, status: choice(orderStatuses), paymentStatus: choice(['pending','paid','failed','refunded']),
    paymentMethod: choice(['upi','card','net_banking','cash_on_delivery','wallet']),
    failureCode: choice(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR']),
    search: text, customerId: isRecordId, productId: isRecordId, page,
    sortBy: choice(['orderDate','totalAmountPaise','orderNumber','status']), sortOrder: choice(['asc','desc']),
  },
  '/inventory': {
    logic: (value) => { try { const parsed = JSON.parse(value); return value.length <= 600 && parsed && typeof parsed === 'object' && Object.keys(parsed).every((key) => ['all','any','not'].includes(key)) } catch { return false } },
    excludeStatus: choice(['active','inactive','discontinued']),
    category: text, status: choice(['active','inactive','discontinued']), search: text, page,
    stockStatus: choice(['healthy','low_stock','out_of_stock','reorder_needed']),
    minPricePaise: whole, maxPricePaise: whole, sortBy: choice(['name','sku','pricePaise','stock','updatedAt']), sortOrder: choice(['asc','desc']),
  },
  '/customers': {
    cityIn: (value) => value.length <= 120 && value.split(',').length >= 2 && value.split(',').length <= 5 && value.split(',').every((city) => /^[\p{L} .-]{1,40}$/u.test(city)),
    search: text, city: (value) => text(value) && value.length <= 80, state: (value) => text(value) && value.length <= 80,
    status: choice(['active', 'inactive']), customerSinceFrom: date, customerSinceTo: date, page,
    limit: (value) => page(value) && Number(value) <= 100,
    sortBy: choice(['name', 'customerCode', 'customerSince', 'createdAt']), sortOrder: choice(['asc', 'desc']),
  },
  '/reports': {},
  '/analytics': {},
  '/workflows': {},
  '/profile': {},
}

export function validateFilters(route, filters) {
  if (!Object.hasOwn(routeFilters, route) || typeof filters !== 'object' || !filters || Array.isArray(filters)) return false
  const rules = routeFilters[route]
  if (!Object.entries(filters).every(([name, value]) => Object.hasOwn(rules, name) && typeof value === 'string' && rules[name](value))) return false
  if (filters.range === 'custom') return Boolean(filters.startDate && filters.endDate && filters.startDate <= filters.endDate)
  if (filters.startDate || filters.endDate || (filters.asOf && !filters.range)) return false
  if (filters.customerSinceFrom && filters.customerSinceTo && filters.customerSinceFrom > filters.customerSinceTo) return false
  return !(filters.minPricePaise && filters.maxPricePaise && Number(filters.minPricePaise) > Number(filters.maxPricePaise))
}

export function routeFiltersFromSearch(route, search) {
  if (!Object.hasOwn(routeFilters, route)) return {}
  const rules = routeFilters[route]
  return Object.fromEntries([...new URLSearchParams(search)].filter(([key, value]) => Object.hasOwn(rules, key) && rules[key](value)))
}

export function queryKey(filters) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null))
  query.sort()
  return query.toString()
}

export const sections = {
  sales: 'sales-trend', orders: 'order-status', failures: 'failed-orders', inventory: 'inventory',
  'top-products': 'top-products', 'recent-orders': 'recent-orders',
}

export function comparisonIds(value) {
  const ids = typeof value === 'string' ? value.split(',') : value
  return Array.isArray(ids) && ids.length >= 2 && ids.length <= 5 && ids.every(isRecordId) && new Set(ids).size === ids.length ? ids : null
}

export function validateCustomerPeriod(filters = {}, withOrders = false) {
  const rules = withOrders ? { ...dateFilters, status: choice(orderStatuses), paymentStatus: choice(['pending', 'paid', 'failed', 'refunded']) } : dateFilters
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      !Object.entries(filters).every(([key, value]) => typeof value === 'string' && Object.hasOwn(rules, key) && rules[key](value))) return false
  if (filters.range === 'custom') return Boolean(filters.startDate && filters.endDate && filters.startDate <= filters.endDate)
  return !filters.startDate && !filters.endDate
}

export function customerPeriodFromSearch(search) {
  const params = new URLSearchParams(search)
  const keys = Object.keys(dateFilters)
  const period = Object.fromEntries(keys.filter((key) => params.has(key)).map((key) => [key, params.get(key)]))
  return validateCustomerPeriod(period) ? period : {}
}
