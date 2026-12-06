import { comparisonIds, isRecordId, queryKey, routeFiltersFromSearch, sections, validateFilters } from './workspaceRoutes.js'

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

const routes = {
  Dashboard: ['/dashboard', 'dashboard:read'], Orders: ['/orders', 'orders:read'],
  Inventory: ['/inventory', 'inventory:read'], Reports: ['/reports', 'reports:read_own'],
  Workflows: ['/workflows', 'workflows:read_own'], Profile: ['/profile', 'dashboard:read'],
}
const filterRoutes = ['/dashboard', '/orders', '/inventory']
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
  'ui.openReport': {
    kind: 'openReport', route: '/reports', permissions: ['reports:read_own'], validate: (p) => resource(p, 'reportId'),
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
  const required = route === '/dashboard' ? 'dashboard:read' : route === '/orders' ? 'orders:read' : route === '/inventory' ? 'inventory:read' : null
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
    case 'openReport':
    case 'downloadReport': query = { reportId: p.reportId }; break
    case 'highlightSection': query = { ...query, section: p.section }; break
    default: break
  }
  return { pathname: action.route, search: queryKey(query) }
}
