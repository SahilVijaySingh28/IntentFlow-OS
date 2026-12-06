import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { fetchDashboardOverview } from '../services/dashboard.service.js'
import { queryKey, routeFiltersFromSearch } from '../engine/workspaceRoutes.js'
import { useWorkspaceRequest } from './useWorkspaceState.js'

export function useDashboard() {
  const location = useLocation()
  const navigate = useNavigate()
  const applied = routeFiltersFromSearch('/dashboard', location.search)
  if (applied.range === 'custom' && (!applied.startDate || !applied.endDate)) delete applied.range
  const filters = { range: 'last_30_days', startDate: '', endDate: '', ...applied }
  const [revision, setRevision] = useState(0)
  const state = useWorkspaceRequest(fetchDashboardOverview, filters, { revision })
  return {
    ...state, filters, applied, editorKey: location.key,
    setFilters: (next) => navigate({ pathname: '/dashboard', search: queryKey(next) }),
    refresh: () => setRevision((value) => value + 1),
    refreshing: revision > 0 && state.loading,
  }
}
