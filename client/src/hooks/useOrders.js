import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchOrders, fetchOrder } from '../services/order.service.js'
import { getApiError } from '../services/api.js'
import { useAuthStore } from '../stores/authStore.js'

const statuses = new Set(['pending','confirmed','processing','shipped','delivered','cancelled','failed'])
const paymentStatuses = new Set(['pending','paid','failed','refunded'])
const failureCodes = new Set(['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR'])

function filtersFromParams(params) {
  const status = params.get('status')
  const paymentStatus = params.get('paymentStatus')
  const failureCode = params.get('failureCode')
  const range = params.get('range')
  return {
    search: params.get('search') || '',
    status: statuses.has(status) ? status : '',
    paymentStatus: paymentStatuses.has(paymentStatus) ? paymentStatus : '',
    failureCode: failureCodes.has(failureCode) ? failureCode : '',
    range: ['today','yesterday','last_7_days','last_30_days','last_90_days','this_month','last_month','all_time','custom'].includes(range) && (range !== 'custom' || (params.get('startDate') && params.get('endDate'))) ? range : '',
    startDate: params.get('startDate') || '',
    endDate: params.get('endDate') || '',
  }
}

export function useOrders() {
  const [searchParams, setSearchParams] = useSearchParams()
  const userId = useAuthStore((state) => state.user?.id || state.user?._id || null)
  const [filters, setFilters] = useState(() => ({ ...filtersFromParams(searchParams), page: Number(searchParams.get('page')) || 1, limit: 20, sortBy: ['orderDate','totalAmountPaise','orderNumber','status'].includes(searchParams.get('sortBy')) ? searchParams.get('sortBy') : 'orderDate', sortOrder: searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc' }))
  const [data, setData] = useState(null)
  const [dataUserId, setDataUserId] = useState(userId)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const listController = useRef(null)
  const detailController = useRef(null)
  const sequence = useRef(0)

  useEffect(() => {
    if (listController.current) listController.current.abort()
    const controller = new AbortController()
    listController.current = controller
    const requestSequence = ++sequence.current
    fetchOrders(filters, controller.signal).then((result) => {
      if (requestSequence === sequence.current) {
        setData(result)
        setDataUserId(userId)
      }
    }).catch((requestError) => {
      if (requestError?.code === 'ERR_CANCELED') return
      if (requestSequence === sequence.current) setError(getApiError(requestError))
    }).finally(() => {
      if (requestSequence === sequence.current) setLoading(false)
    })

    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== '' && value !== null && value !== undefined && !(key === 'page' && Number(value) === 1) && !(key === 'limit' && Number(value) === 20) && key !== 'sortBy' && key !== 'sortOrder') params.set(key, String(value))
    })
    if (filters.page !== 1) params.set('page', String(filters.page))
    if (filters.sortBy !== 'orderDate') params.set('sortBy', filters.sortBy)
    if (filters.sortOrder !== 'desc') params.set('sortOrder', filters.sortOrder)
    setSearchParams(params, { replace: false })

    return () => controller.abort()
  }, [filters, setSearchParams, userId])

  const updateFilters = useCallback((patch) => {
    setLoading(true)
    setError(null)
    setFilters((current) => ({ ...current, ...patch, page: 1 }))
  }, [])

  const openDetail = useCallback(async (orderId) => {
    if (detailController.current) detailController.current.abort()
    const controller = new AbortController()
    detailController.current = controller
    setDetailLoading(true)
    setDetailError(null)
    setDetail(null)
    try {
      const order = await fetchOrder(orderId, controller.signal)
      setDetail(order)
    } catch (requestError) {
      if (requestError?.code !== 'ERR_CANCELED') setDetailError(getApiError(requestError))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  const closeDetail = useCallback(() => {
    detailController.current?.abort()
    setDetail(null)
    setDetailError(null)
  }, [])

  const refresh = useCallback(() => setFilters((current) => ({ ...current })), [])
  const toggleSelected = useCallback((id) => setSelectedIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next }), [])
  const clearSelection = useCallback(() => setSelectedIds(new Set()), [])

  return { filters, updateFilters, data: dataUserId === userId ? data : null, loading, error, detail, detailLoading, detailError, openDetail, closeDetail, refresh, selectedIds: dataUserId === userId ? selectedIds : new Set(), toggleSelected, clearSelection }
}
