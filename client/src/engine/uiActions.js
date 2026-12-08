import { comparisonIds, isRecordId, queryKey, routeFiltersFromSearch, sections, validateFilters, validateCustomerPeriod } from './workspaceRoutes.js'
import { isInvestigationReference } from './investigationRoutes.js'

export class BrowserActionError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
const exactKeys = (object, keys) => object && !Array.isArray(object) && typeof object === 'object' && Object.keys(object).every((key) => keys.includes(key))
const nonnegative = (value) => Number.isSafeInteger(value) && value >= 0
const optional = (value, rule) => value === undefined || rule(value)
const optionalVersion = (p, key, rule) => (p.expectedVersion === undefined && p[key] === undefined) ||
  (nonnegative(p.expectedVersion) && rule(p[key]))
const resource = (p, key) => exactKeys(p, [key]) && isRecordId(p[key])
const isOrderStatus = (value) => ['pending','confirmed','processing','shipped','delivered','cancelled','failed'].includes(value)
const customerOrders = ['customers:orders:read', 'orders:read']
const customerActivity = [...customerOrders, 'analytics:read', 'customers:activity:read']

const routes = {
  Dashboard: ['/dashboard', 'dashboard:read'], Orders: ['/orders', 'orders:read'],
  Inventory: ['/inventory', 'inventory:read'], Reports: ['/reports', 'reports:read_own'],
  Customers: ['/customers', 'customers:read'],
  Analytics: ['/analytics', 'analytics:read'],
  Workflows: ['/workflows', 'workflows:read_own'], Profile: ['/profile', 'dashboard:read'],
}
const filterRoutes = ['/dashboard', '/orders', '/inventory', '/customers']
const routeActions = Object.fromEntries(Object.entries(routes).map(([name, [route, needed]]) => [`ui.navigate${name}`, {
  kind: 'navigate', route, permissions: [needed],
  validate: (p) => exactKeys(p, ['route', 'filters']) && p.route === route && validateFilters(route, p.filters ?? {}),
}]))
const actions = {
  ...routeActions,
  'ui.applyFilters': {
    kind: 'applyFilters', permissions: [], validate: (p) => exactKeys(p, ['route', 'filters']) &&
      filterRoutes.includes(p.route) && validateFilters(p.route, p.filters),
  },
  'ui.openOrderDetails': {
    kind: 'openOrderDetails', route: '/orders', permissions: ['orders:read'],
    validate: (p) => exactKeys(p, ['orderId', 'expectedVersion', 'expectedStatus']) && isRecordId(p.orderId) &&
      optionalVersion(p, 'expectedStatus', isOrderStatus),
  },
  'ui.openProductDetails': {
    kind: 'openProductDetails', route: '/inventory', permissions: ['inventory:read'],
    validate: (p) => exactKeys(p, ['productId', 'expectedVersion', 'expectedStock']) && isRecordId(p.productId) &&
      optionalVersion(p, 'expectedStock', nonnegative),
  },
  'ui.showComparison': {
    kind: 'showComparison', route: '/inventory', permissions: ['inventory:read', 'inventory:compare'],
    validate: (p) => exactKeys(p, ['productIds']) && Array.isArray(p.productIds) && Boolean(comparisonIds(p.productIds)),
  },
  'ui.openCustomerDetails': {
    kind: 'openCustomerDetails', route: '/customers', permissions: ['customers:read'],
    validate: (p) => exactKeys(p, ['customerId', 'expectedVersion', 'expectedStatus']) && isRecordId(p.customerId) &&
      optionalVersion(p, 'expectedStatus', (value) => ['active', 'inactive'].includes(value)),
  },
  'ui.openCustomerOrders': {
    kind: 'openCustomerOrders', route: '/customers', permissions: customerOrders,
    validate: (p) => exactKeys(p, ['customerId', 'filters']) && isRecordId(p.customerId) && validateCustomerPeriod(p.filters, true),
  },
  'ui.openCustomerActivity': {
    kind: 'openCustomerActivity', route: '/customers', permissions: customerActivity,
    validate: (p) => exactKeys(p, ['customerId', 'filters']) && isRecordId(p.customerId) && validateCustomerPeriod(p.filters),
  },
  'ui.showCustomerComparison': {
    kind: 'showCustomerComparison', route: '/customers', permissions: [...customerActivity, 'customers:compare'],
    validate: (p) => {
      if (!exactKeys(p, ['customerIds', 'range', 'startDate', 'endDate', 'asOf'])) return false
      const { customerIds, ...period } = p
      return Array.isArray(customerIds) && Boolean(comparisonIds(customerIds)) && validateCustomerPeriod(period)
    },
  },
  'ui.openReport': {
    kind: 'openReport', route: '/reports', permissions: ['reports:read_own'], validate: (p) => resource(p, 'reportId'),
  },
  'ui.openInvestigation': {
    kind: 'openInvestigation', route: '/analytics', permissions: ['analytics:read', 'orders:read'],
    validate: (p) => exactKeys(p, ['reference']) && isInvestigationReference(p.reference),
  },
  'ui.downloadReport': {
    kind: 'downloadReport', route: '/reports', permissions: ['reports:read_own', 'reports:download'], effect: true,
    validate: (p) => resource(p, 'reportId'),
  },
  'ui.highlightSection': {
    kind: 'highlightSection', route: '/dashboard', permissions: ['dashboard:read'],
    validate: (p) => exactKeys(p, ['section', 'filters']) && Object.hasOwn(sections, p.section) &&
      optional(p.filters, (filters) => validateFilters('/dashboard', filters)),
  },
}

export function resolveUiAction(command, permissions) {
  const action = Object.hasOwn(actions, command.actionId) ? actions[command.actionId] : null
  if (!action || command.command !== action.kind) throw new BrowserActionError('UI_ACTION_UNSUPPORTED', 'This browser action is unavailable.')
  const p = command.parameters
  if (!action.validate(p) || (command.route !== undefined && command.route !== action.route)) {
    throw new BrowserActionError('UI_ACTION_INVALID_PARAMETERS', 'The browser action parameters are invalid.')
  }
  const route = action.route ?? p.route
  const required = { '/dashboard': 'dashboard:read', '/orders': 'orders:read', '/inventory': 'inventory:read', '/customers': 'customers:read', '/analytics': 'orders:read' }[route]
  if (![...action.permissions, ...(required ? [required] : [])].every((permission) => permissions.includes(permission))) {
    throw new BrowserActionError('UI_PERMISSION_DENIED', 'The current session cannot open this workspace.')
  }
  return { ...action, route, parameters: p }
}

export function actionDestination(action, location) {
  const p = action.parameters
  const visibleFilters = location.pathname === action.route ? routeFiltersFromSearch(action.route, location.search) : {}
  let query = p.filters ?? {}
  switch (action.kind) {
    case 'openOrderDetails': query = { ...visibleFilters, orderId: p.orderId }; break
    case 'openProductDetails': query = { ...visibleFilters, productId: p.productId }; break
    case 'showComparison': query = { ...visibleFilters, compare: p.productIds.join(',') }; break
    case 'openCustomerDetails': query = { ...visibleFilters, customerId: p.customerId }; break
    case 'openCustomerOrders': {
      const { status, paymentStatus, ...period } = p.filters
      query = { ...visibleFilters, ...period, customerId: p.customerId, customerView: 'orders', orderStatus: status, orderPayment: paymentStatus }
      break
    }
    case 'openCustomerActivity': query = { ...visibleFilters, ...p.filters, customerId: p.customerId, customerView: 'activity' }; break
    case 'showCustomerComparison': {
      const { customerIds, ...period } = p
      query = { ...visibleFilters, ...period, compareCustomers: customerIds.join(',') }
      break
    }
    case 'openReport':
    case 'downloadReport': query = { reportId: p.reportId }; break
    case 'openInvestigation': query = { result: p.reference }; break
    case 'highlightSection': query = { ...query, section: p.section }; break
    default: break
  }
  return { pathname: action.route, search: queryKey(query) }
}
