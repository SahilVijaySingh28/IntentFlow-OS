import { useCallback, useState } from 'react'
import { fetchOrders, fetchOrder } from '../services/order.service.js'
import { useWorkspaceList } from './useWorkspaceList.js'

const defaults = { search: '', status: '', paymentStatus: '', failureCode: '', range: '', startDate: '', endDate: '', page: 1, limit: 20, sortBy: 'orderDate', sortOrder: 'desc' }

export function useOrders() {
  const list = useWorkspaceList('/orders', fetchOrders, defaults, 'orderId', fetchOrder)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const toggleSelected = useCallback((id) => setSelectedIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  }), [])
  return { ...list, selectedIds, toggleSelected }
}
