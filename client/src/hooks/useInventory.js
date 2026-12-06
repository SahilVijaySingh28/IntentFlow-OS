import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { fetchProducts, fetchProduct } from '../services/product.service.js'
import { getApiError } from '../services/api.js'
import { useAuthStore } from '../stores/authStore.js'
import { useProductSelectionStore } from '../stores/productSelectionStore.js'

const stockStatuses = new Set(['healthy', 'low_stock', 'out_of_stock', 'reorder_needed'])
const productStatuses = new Set(['active', 'inactive', 'discontinued'])

function filtersFromParams(params) {
  return {
    search: params.get('search') || '',
    category: params.get('category') || '',
    status: productStatuses.has(params.get('status')) ? params.get('status') : '',
    stockStatus: stockStatuses.has(params.get('stockStatus')) ? params.get('stockStatus') : '',
    minPricePaise: params.get('minPricePaise') || '',
    maxPricePaise: params.get('maxPricePaise') || '',
  }
}

export function useInventory() {
  const [searchParams, setSearchParams] = useSearchParams()
  const userId = useAuthStore((state) => state.user?.id || state.user?._id || null)
  const clearSelection = useProductSelectionStore((state) => state.clearSelection)
  const [filters, setFilters] = useState(() => ({
    ...filtersFromParams(searchParams),
    page: Number(searchParams.get('page')) || 1,
    limit: 20,
    sortBy: ['name', 'sku', 'pricePaise', 'stock', 'updatedAt'].includes(searchParams.get('sortBy')) ? searchParams.get('sortBy') : 'name',
    sortOrder: searchParams.get('sortOrder') === 'desc' ? 'desc' : 'asc',
  }))
  const [data, setData] = useState(null)
  const [dataUserId, setDataUserId] = useState(userId)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState(null)
  const listController = useRef(null)
  const detailController = useRef(null)
  const sequence = useRef(0)

  useEffect(() => () => clearSelection(), [userId, clearSelection])

  useEffect(() => {
    listController.current?.abort()
    const controller = new AbortController()
    listController.current = controller
    const requestSequence = ++sequence.current
    fetchProducts(filters, controller.signal).then((result) => {
      if (requestSequence === sequence.current) {
        setData(result)
        setDataUserId(userId)
      }
    }).catch((requestError) => {
      if (requestError?.code !== 'ERR_CANCELED' && requestSequence === sequence.current) setError(getApiError(requestError))
    }).finally(() => {
      if (requestSequence === sequence.current) setLoading(false)
    })

    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== '' && value !== null && value !== undefined && !(key === 'page' && Number(value) === 1) && !(key === 'limit' && Number(value) === 20) && key !== 'sortBy' && key !== 'sortOrder') params.set(key, String(value))
    })
    if (filters.page !== 1) params.set('page', String(filters.page))
    if (filters.sortBy !== 'name') params.set('sortBy', filters.sortBy)
    if (filters.sortOrder !== 'asc') params.set('sortOrder', filters.sortOrder)
    setSearchParams(params, { replace: false })
    return () => controller.abort()
  }, [filters, setSearchParams, userId])

  const updateFilters = useCallback((patch) => {
    clearSelection()
    setFilters((current) => ({ ...current, ...patch, page: 1 }))
  }, [clearSelection])

  const openDetail = useCallback(async (productId) => {
    detailController.current?.abort()
    const controller = new AbortController()
    detailController.current = controller
    setDetailLoading(true)
    setDetailError(null)
    setDetail(null)
    try {
      const product = await fetchProduct(productId, controller.signal)
      setDetail(product)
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

  return { filters, updateFilters, data: dataUserId === userId ? data : null, loading, error, detail, detailLoading, detailError, openDetail, closeDetail, refresh }
}
