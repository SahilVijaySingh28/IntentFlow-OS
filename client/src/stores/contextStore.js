import { create } from 'zustand'
import { routeFiltersFromSearch } from '../engine/workspaceRoutes.js'
import { useCustomerSelectionStore } from './customerSelectionStore.js'

export const useContextStore = create(() => ({ workspace: null }))

export function captureApplicationContext(location, userId, selection, workflow) {
  const { pathname, search, key } = location
  const workspace = useContextStore.getState().workspace
  const active = workspace?.key === key && workspace.route === pathname && workspace.userId === userId ? workspace : {}
  const activeFilters = routeFiltersFromSearch(pathname, search)
  if (pathname === '/dashboard' && !activeFilters.range) activeFilters.range = 'last_30_days'
  const reportStep = workflow?.plan?.findLast((step) => step.actionId === 'reports.generate' && step.status === 'completed' && step.resultSummary?.verified)
  return {
    currentPage: ['/dashboard','/orders','/inventory','/customers','/analytics','/reports','/workflows','/action-history','/profile'].includes(pathname) ? pathname : '/dashboard',
    activeFilters,
    selectedProductIds: ['/inventory', '/reports'].includes(pathname) ? [...selection].slice(0, 5) : [],
    selectedOrderIds: pathname === '/orders' ? active.selectedOrderIds ?? [] : [],
    selectedCustomerIds: pathname === '/customers' ? useCustomerSelectionStore.getState().selectedIds : [],
    activeCustomerId: pathname === '/customers' ? active.detail?.id ?? null : null,
    ...(pathname === '/analytics' ? {
      activeInvestigationRef: active.investigationReference ?? null,
      currentInvestigation: active.investigationQuery ?? null,
    } : {}),
    activeProductId: pathname === '/inventory' ? active.detail?.id ?? null : null,
    activeOrderId: pathname === '/orders' ? active.detail?.id ?? null : null,
    activeReportId: pathname === '/reports' ? active.report?.id ?? null : null,
    previousWorkflowId: workflow?.plan?.some((step) => step.status === 'completed' && step.resultSummary?.verified) ? workflow.id : null,
    recentReportId: reportStep?.resultSummary?.summary?.reportId ?? null,
    comparisonProductIds: pathname === '/inventory' && Array.isArray(active.comparison) ? active.comparison : [],
  }
}
