import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isRecordId, queryKey, routeFiltersFromSearch } from '../engine/workspaceRoutes.js'
import { useWorkspaceRequest } from './useWorkspaceState.js'

export function useWorkspaceList(route, fetchList, defaults, detailKey, fetchDetail, clearSelection) {
  const location = useLocation()
  const navigate = useNavigate()
  const [revision, setRevision] = useState(0)
  const applied = routeFiltersFromSearch(route, location.search)
  const filters = { ...defaults, ...applied, ...(defaults.page ? { page: Number(applied.page) || 1 } : {}) }
  const detailId = new URLSearchParams(location.search).get(detailKey)
  const list = useWorkspaceRequest(fetchList, filters, { revision })
  const detail = useWorkspaceRequest(fetchDetail, detailId, { enabled: isRecordId(detailId), revision })
  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  const updateFilters = useCallback((patch) => {
    const changed = { ...routeFiltersFromSearch(route, location.search), ...patch }
    if (!Object.hasOwn(patch, 'page')) delete changed.page
    if (Object.hasOwn(patch, 'range')) delete changed.asOf
    if (changed.range !== 'custom') {
      delete changed.startDate
      delete changed.endDate
    }
    if (changed.page === 1) delete changed.page
    const next = queryKey(changed)
    if (next !== queryKey(Object.fromEntries(new URLSearchParams(location.search)))) {
      clearSelection?.()
      navigate({ pathname: route, search: next })
    }
  }, [clearSelection, location.search, navigate, route])

  const setDetail = useCallback((id) => {
    const params = new URLSearchParams(location.search)
    if (id === params.get(detailKey)) {
      if (id) refresh()
      return
    }
    if (id) params.set(detailKey, id)
    else params.delete(detailKey)
    navigate({ pathname: route, search: params.toString() })
  }, [detailKey, location.search, navigate, refresh, route])

  return {
    ...list, filters, applied, editorKey: location.key, refresh, updateFilters, detail: detail.data, detailLoading: detail.loading, detailError: detail.error,
    openDetail: setDetail, closeDetail: () => setDetail(null),
  }
}
