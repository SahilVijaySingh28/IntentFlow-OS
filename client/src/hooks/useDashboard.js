import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchDashboardOverview } from '../services/dashboard.service.js'
import { getApiError } from '../services/api.js'
import { useAuthStore } from '../stores/authStore.js'

const allowedRanges = new Set(['today','yesterday','last_7_days','last_30_days','last_90_days','this_month','last_month','all_time','custom'])

export function useDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const userId = useAuthStore((state) => state.user?.id || state.user?._id || null)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const requestedRange = searchParams.get('range')
  const initialRange = requestedRange === 'custom' && (!searchParams.get('startDate') || !searchParams.get('endDate'))
    ? 'last_30_days'
    : allowedRanges.has(requestedRange) ? requestedRange : 'last_30_days'
  const [filters, setFiltersState] = useState({ range: initialRange, startDate: searchParams.get('startDate') || '', endDate: searchParams.get('endDate') || '' })
  const [data, setData] = useState(null)
  const [dataUserId, setDataUserId] = useState(userId)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const controllerRef = useRef(null)
  const requestSequence = useRef(0)

  const load = useCallback(async (nextFilters, manual = false) => {
    if (controllerRef.current) controllerRef.current.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    const sequence = ++requestSequence.current
    if (manual) setRefreshing(true)
    setError(null)

    try {
      const result = await fetchDashboardOverview(nextFilters, controller.signal)
      if (sequence === requestSequence.current) {
        setData(result)
        setDataUserId(userId)
      }
    } catch (requestError) {
      if (requestError?.code === 'ERR_CANCELED') return
      if (sequence === requestSequence.current) setError(getApiError(requestError))
    } finally {
      if (sequence === requestSequence.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [userId])

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      return undefined
    }
    const controller = new AbortController()
    controllerRef.current = controller
    const sequence = ++requestSequence.current

    fetchDashboardOverview(filters, controller.signal)
      .then((result) => {
        if (sequence === requestSequence.current) {
          setData(result)
          setDataUserId(userId)
          setLoading(false)
        }
      })
      .catch((requestError) => {
        if (requestError?.code === 'ERR_CANCELED') return
        if (sequence === requestSequence.current) {
          setError(getApiError(requestError))
          setLoading(false)
        }
      })
    return () => {
      requestSequence.current += 1
      controllerRef.current?.abort()
    }
  }, [filters, userId, isAuthenticated])

  const setFilters = useCallback((next) => {
    setFiltersState(next)
    setLoading(true)
    const params = new URLSearchParams({ range: next.range })
    if (next.range === 'custom') {
      if (next.startDate) params.set('startDate', next.startDate)
      if (next.endDate) params.set('endDate', next.endDate)
    }
    setSearchParams(params, { replace: false })
  }, [setSearchParams])

  const refresh = useCallback(() => load(filters, true), [filters, load])

  return { filters, setFilters, data: dataUserId === userId ? data : null, loading, refreshing, error, refresh, setError }
}
