import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import NewOrder from './NewOrder.jsx'
import { AlertCircle, Plus, ChevronLeft, ChevronRight, RefreshCw, RotateCcw, Search, X } from 'lucide-react'
import { useOrders } from '../hooks/useOrders.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { useUiStore } from '../stores/uiStore.js'
import { cancelOrder, updateOrderStatus } from '../services/order.service.js'
import { getApiError } from '../services/api.js'
import { formatDate, formatNumber, formatPaise, statusLabel } from '../utils/formatters.js'
import { useWorkspaceObservation } from '../hooks/useWorkspaceState.js'

const STATUS_COLORS = { pending:'#94a3b8', confirmed:'#38bdf8', processing:'#6366f1', shipped:'#f59e0b', delivered:'#22c55e', cancelled:'#64748b', failed:'#ef4444' }

function StatusBadge({ status }) {
  return <span className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-xs"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[status] || '#94a3b8' }} />{statusLabel(status)}</span>
}

export default function Orders() {
  const { hasPermission } = usePermissions()
  const canUpdate = hasPermission('orders:update')
  const canCreate = ['orders:create', 'orders:read', 'customers:read', 'inventory:read'].every(hasPermission)
  const [creating, setCreating] = useState(false)
  const [, setParams] = useSearchParams()
  const canCancel = hasPermission('orders:cancel')
  const { filters, applied, editorKey, updateFilters, data, loading, error, detail, detailLoading, detailError, openDetail, closeDetail, refresh, selectedIds, toggleSelected } = useOrders()
  const [draft, setDraft] = useState(null)
  const search = draft?.key === editorKey && draft ? draft.value : filters.search
  const setSearch = (value) => setDraft({ key: editorKey, value })
  const [actionOpen, setActionOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [nextStatus, setNextStatus] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [startDraft, setStartDraft] = useState(null)
  const [endDraft, setEndDraft] = useState(null)
  const customStart = startDraft?.key === editorKey && startDraft ? startDraft.value : filters.startDate
  const customEnd = endDraft?.key === editorKey && endDraft ? endDraft.value : filters.endDate
  const setCustomStart = (value) => setStartDraft({ key: editorKey, value })
  const setCustomEnd = (value) => setEndDraft({ key: editorKey, value })
  const [customError, setCustomError] = useState('')
  const [today] = useState(() => new Date(Date.now()+5.5*60*60*1000).toISOString().slice(0,10))
  const [customOpenKey, setCustomOpenKey] = useState(null)
  const customOpen = filters.range === 'custom' || customOpenKey === editorKey
  const setCustomOpen = (open) => setCustomOpenKey(open ? editorKey : null)
  const drawerRef = useRef(null)

  useWorkspaceObservation('/orders', {
    filters: applied, data: Boolean(data), error, detailError, detailLoading,
    detail: detail && { id: detail.id, recordVersion: detail.expectedVersion, status: detail.status },
    selectedOrderIds: [...selectedIds].slice(0, 5),
  })

  useEffect(() => {
    if (search === filters.search) return
    const timeout = setTimeout(() => updateFilters({ search }), 350)
    return () => clearTimeout(timeout)
  }, [filters.search, search, updateFilters])

  useEffect(() => {
    if (detail || actionOpen || cancelOpen) drawerRef.current?.focus()
  }, [detail, actionOpen, cancelOpen])

  async function submitStatus() {
    if (!detail || !nextStatus) return
    setActionLoading(true)
    setActionError(null)
    try {
      await updateOrderStatus(detail.id, nextStatus, detail.expectedVersion)
      setActionOpen(false)
      setNextStatus('')
      await openDetail(detail.id)
      refresh()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally { setActionLoading(false) }
  }

  async function submitCancel() {
    if (!detail || cancelReason.trim().length < 3) return setActionError({ message: 'Enter a cancellation reason of at least 3 characters.' })
    setActionLoading(true)
    setActionError(null)
    try {
      await cancelOrder(detail.id, cancelReason.trim(), detail.expectedVersion)
      setCancelOpen(false)
      setCancelReason('')
      await openDetail(detail.id)
      refresh()
    } catch (requestError) {
      setActionError(getApiError(requestError))
    } finally { setActionLoading(false) }
  }

  function applyCustomRange(event) {
    event.preventDefault()
    if (!customStart || !customEnd) return setCustomError('Choose both start and end dates.')
    if (customStart > customEnd) return setCustomError('End date cannot precede start date.')
    if (customStart > today || customEnd > today) return setCustomError('Future dates are not available.')
    setCustomError('')
    updateFilters({ range: 'custom', startDate: customStart, endDate: customEnd })
  }

  const orders = data?.orders || []
  const pagination = data?.pagination
  const summary = data?.summary

  return <div className="space-y-5">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><h1 className="text-2xl font-semibold">Orders</h1><p className="mt-1 text-sm text-[var(--text-muted)]">Find orders, review payment details, and track fulfillment.</p></div><div className="flex flex-wrap items-center gap-3"><span className="text-xs text-[var(--text-muted)]">{selectedIds.size ? `${selectedIds.size} selected` : `${pagination?.totalRecords ?? 0} matching records`}</span><button type="button" onClick={refresh} className="grid h-10 w-10 place-items-center rounded-md border border-[var(--border)] bg-[var(--card)]" aria-label="Refresh orders"><RefreshCw className="h-4 w-4" /></button>
      {canCreate && <button type="button" className="flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white" onClick={() => setCreating(true)}>
        <Plus size={17} /> New order
      </button>}
    </div></header>

    {canCreate && creating && <NewOrder onClose={() => setCreating(false)} onSaved={(order) => {
      setCreating(false)
      for (const id of selectedIds) toggleSelected(id)
      setParams({ orderId: order.id })
      toast.success('Order created', { position: 'bottom-center' })
    }} />}

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Filtered order summary"><div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><p className="text-xs text-[var(--text-muted)]">Matching orders</p><p className="mt-2 text-2xl font-semibold">{formatNumber(summary?.totalMatchingOrders)}</p></div><div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><p className="text-xs text-[var(--text-muted)]">Pending</p><p className="mt-2 text-2xl font-semibold">{formatNumber(summary?.matchingPendingOrders)}</p></div><div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><p className="text-xs text-[var(--text-muted)]">Failed</p><p className="mt-2 text-2xl font-semibold text-red-400">{formatNumber(summary?.matchingFailedOrders)}</p></div><div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><p className="text-xs text-[var(--text-muted)]">Matching order value</p><p className="mt-2 text-xl font-semibold">{formatPaise(summary?.matchingOrderValuePaise)}</p></div></section>

    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3"><div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap"><label className="flex h-10 min-w-0 flex-1 items-center lg:min-w-40 gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"><Search className="h-4 w-4 text-[var(--text-muted)]" /><span className="sr-only">Search orders</span><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Search order, customer or SKU" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label><select aria-label="Order status" value={filters.status} onChange={(event)=>updateFilters({status:event.target.value})} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="">All statuses</option>{['pending','confirmed','processing','shipped','delivered','cancelled','failed'].map((status)=><option key={status} value={status}>{statusLabel(status)}</option>)}</select><select aria-label="Payment status" value={filters.paymentStatus} onChange={(event)=>updateFilters({paymentStatus:event.target.value})} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="">All payments</option>{['pending','paid','failed','refunded'].map((status)=><option key={status} value={status}>{statusLabel(status)}</option>)}</select><select aria-label="Failure code" value={filters.failureCode} onChange={(event)=>updateFilters({failureCode:event.target.value})} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="">All failures</option>{['PAYMENT_TIMEOUT','PAYMENT_DECLINED','INSUFFICIENT_STOCK','INVALID_ADDRESS','SERVICE_UNAVAILABLE','UNKNOWN_ERROR'].map((code)=><option key={code} value={code}>{statusLabel(code)}</option>)}</select><select aria-label="Date range" value={filters.range || 'all_time'} onChange={(event)=>{if(event.target.value==='custom'){setCustomOpen(true);setCustomError('');return}setCustomOpen(false);updateFilters({range:event.target.value,startDate:'',endDate:''})}} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="all_time">All time</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="last_7_days">Last 7 days</option><option value="last_30_days">Last 30 days</option><option value="last_90_days">Last 90 days</option><option value="this_month">This month</option><option value="last_month">Last month</option><option value="custom">Custom</option></select><button type="button" onClick={()=>{setSearch('');setCustomError('');setCustomOpen(false);setCustomStart('');setCustomEnd('');updateFilters({search:'',status:'',paymentStatus:'',failureCode:'',range:'',startDate:'',endDate:''})}} className="h-10 rounded-md border border-[var(--border)] px-3 text-sm">Clear</button></div></section>

    {customOpen && <form onSubmit={applyCustomRange} className="flex flex-wrap items-end gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3"><label className="grid gap-1 text-xs text-[var(--text-muted)]">Start<input type="date" value={customStart} max={today} onChange={(event)=>setCustomStart(event.target.value)} className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" /></label><label className="grid gap-1 text-xs text-[var(--text-muted)]">End<input type="date" value={customEnd} max={today} onChange={(event)=>setCustomEnd(event.target.value)} className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" /></label><button type="submit" className="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white">Apply</button>{customError && <p className="text-xs text-red-400">{customError}</p>}</form>}

    {loading ? <div className="h-96 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--card)]" /> : error ? <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6"><div className="flex items-start gap-3"><AlertCircle className="h-5 w-5 text-red-400"/><div><h2 className="font-semibold">Orders unavailable</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{error.message}</p><button type="button" onClick={refresh} className="mt-4 flex items-center gap-2 rounded-md border border-[var(--border)] px-3 py-2 text-sm"><RotateCcw className="h-4 w-4" />Retry</button></div></div></div> : <article className="min-w-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]"><div className="relative overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]"><tr><th className="w-12 px-4 py-3"><input type="checkbox" aria-label="Select visible orders" checked={orders.length > 0 && orders.every((order)=>selectedIds.has(order.id))} onChange={(event)=>orders.forEach((order)=>{if(event.target.checked&&!selectedIds.has(order.id))toggleSelected(order.id);if(!event.target.checked&&selectedIds.has(order.id))toggleSelected(order.id)})}/></th><th className="px-4 py-3">Order</th><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Items</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th></tr></thead><tbody>{orders.length ? orders.map((order)=><tr key={order.id} className="border-t border-[var(--border)]"><td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${order.orderNumber}`} checked={selectedIds.has(order.id)} onChange={()=>toggleSelected(order.id)}/></td><td className="px-4 py-3 font-medium"><button type="button" className="text-left text-[var(--accent)] hover:underline" onClick={() => openDetail(order.id)}>{order.orderNumber}</button></td><td className="px-4 py-3">{order.customer?.name || 'Restricted'}</td><td className="px-4 py-3 text-[var(--text-muted)]">{formatDate(order.orderDate)}</td><td className="px-4 py-3">{order.items.reduce((sum,item)=>sum+item.quantity,0)}</td><td className="px-4 py-3">{formatPaise(order.totalAmountPaise)}</td><td className="px-4 py-3"><StatusBadge status={order.status}/></td><td className="px-4 py-3"><StatusBadge status={order.paymentStatus}/></td><td className="px-4 py-3"><button type="button" onClick={()=>openDetail(order.id)} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs hover:bg-[var(--hover)]">View</button></td></tr>) : <tr><td colSpan="9" className="px-4 py-12 text-center text-[var(--text-muted)]">No matching orders.</td></tr>}</tbody></table></div>{pagination && <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3"><p className="text-xs text-[var(--text-muted)]">Page {pagination.page} of {pagination.totalPages || 1}</p><div className="flex gap-2"><button type="button" disabled={filters.page<=1} onClick={()=>updateFilters({page:filters.page-1})} className="grid h-9 w-9 place-items-center rounded-md border border-[var(--border)] disabled:opacity-40" aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button><button type="button" disabled={!pagination.totalPages || filters.page>=pagination.totalPages} onClick={()=>updateFilters({page:filters.page+1})} className="grid h-9 w-9 place-items-center rounded-md border border-[var(--border)] disabled:opacity-40" aria-label="Next page"><ChevronRight className="h-4 w-4" /></button></div></div>}</article>}

    {(detail || detailLoading || detailError) && <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)closeDetail()}}><aside ref={drawerRef} tabIndex={-1} role="dialog" aria-label="Order details" aria-modal="true" className="h-full w-full max-w-xl overflow-y-auto border-l border-[var(--border)] bg-[var(--card)] p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs text-[var(--text-muted)]">Order details</p><h2 className="mt-1 wrap-anywhere text-lg font-semibold">{detail?.orderNumber || 'Loading'}</h2></div><button type="button" onClick={closeDetail} className="grid h-9 w-9 shrink-0 place-items-center rounded-md hover:bg-[var(--hover)]" aria-label="Close order details"><X className="h-4 w-4" /></button></div>{detailLoading?<p className="mt-8 text-sm text-[var(--text-muted)]">Loading order…</p>:detailError?<p className="mt-8 text-sm text-red-400">{detailError.message}</p>:detail && <div className="mt-5 space-y-5"><div className="flex flex-wrap items-center gap-2"><span className="text-xs">Order</span><StatusBadge status={detail.status}/><span className="text-xs">Payment</span><StatusBadge status={detail.paymentStatus}/></div><section className="grid grid-cols-2 gap-3"><div className="rounded-md bg-[var(--surface)] p-3"><p className="text-xs text-[var(--text-muted)]">Customer</p><p className="mt-1 text-sm font-medium wrap-anywhere">{detail.customer?.name || 'Restricted'}</p></div><div className="rounded-md bg-[var(--surface)] p-3"><p className="text-xs text-[var(--text-muted)]">Order date</p><p className="mt-1 text-sm">{formatDate(detail.orderDate)}</p></div><div className="rounded-md bg-[var(--surface)] p-3"><p className="text-xs text-[var(--text-muted)]">Payment method</p><p className="mt-1 text-sm">{detail.paymentMethod === 'upi' ? 'UPI' : statusLabel(detail.paymentMethod)}</p></div><div className="rounded-md bg-[var(--surface)] p-3"><p className="text-xs text-[var(--text-muted)]">Total</p><p className="mt-1 text-sm">{formatPaise(detail.totalAmountPaise)}</p></div></section><section><h3 className="text-sm font-semibold">Items</h3><div className="mt-2 divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">{detail.items.map((item)=><div key={item.sku} className="flex items-start justify-between gap-3 p-3"><div><p className="text-sm font-medium wrap-anywhere">{item.productName}</p><p className="text-xs text-[var(--text-muted)] wrap-anywhere">{item.sku} · {item.quantity} × {formatPaise(item.unitPricePaise)}</p></div><p className="text-sm">{formatPaise(item.lineTotalPaise)}</p></div>)}</div></section><section className="grid grid-cols-2 gap-2 text-sm"><span className="text-[var(--text-muted)]">Subtotal</span><span className="text-right">{formatPaise(detail.subtotalPaise)}</span><span className="text-[var(--text-muted)]">Tax</span><span className="text-right">{formatPaise(detail.taxPaise)}</span><span className="text-[var(--text-muted)]">Discount</span><span className="text-right">-{formatPaise(detail.discountPaise)}</span><span className="text-[var(--text-muted)]">Shipping</span><span className="text-right">{formatPaise(detail.shippingPaise)}</span></section>{detail.failureCode && <section className="rounded-md border border-red-500/20 bg-red-500/5 p-3"><p className="text-sm font-semibold">{statusLabel(detail.failureCode)}</p><p className="mt-1 text-sm text-[var(--text-muted)]">{detail.failureReason}</p></section>}{detail.completedAt && <p className="text-xs text-[var(--text-muted)]">Completed {formatDate(detail.completedAt)}</p>}{detail.cancelledAt && <p className="text-xs text-[var(--text-muted)]">Cancelled {formatDate(detail.cancelledAt)} — {detail.cancellationReason}</p>}<div className="flex flex-wrap gap-2">{hasPermission('intents:execute') && <button type="button" onClick={() => useUiStore.getState().setIntentPaletteOpen(true)} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm">Ask about this order</button>}{canUpdate && detail.availableTransitions?.filter((status)=>status!=='cancelled').map((status)=><button type="button" key={status} onClick={()=>{setNextStatus(status);setActionError(null);setActionOpen(true)}} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white">Set {statusLabel(status)}</button>)}{canCancel && ['pending','confirmed','processing'].includes(detail.status) && detail.paymentStatus !== 'paid' && <button type="button" onClick={()=>{setCancelReason('');setActionError(null);setCancelOpen(true)}} className="rounded-md border border-red-500/40 px-3 py-2 text-sm text-red-400">Cancel order</button>}</div></div>}</aside></div>}

    {actionOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><h2 className="text-lg font-semibold">Confirm status update</h2><p className="mt-2 text-sm text-[var(--text-muted)]">Change this order from {statusLabel(detail?.status)} to {statusLabel(nextStatus)}?</p>{actionError && <p className="mt-3 text-sm text-red-400">{actionError.message}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={actionLoading} onClick={()=>setActionOpen(false)} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm">Cancel</button><button type="button" disabled={actionLoading} onClick={submitStatus} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white">Confirm</button></div></div></div>}

    {cancelOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--card)] p-5"><h2 className="text-lg font-semibold">Cancel order</h2><p className="mt-2 text-sm text-[var(--text-muted)]">{detail?.stockDeducted ? 'Cancellation is permanent. All items will be returned to inventory. No refund is issued.' : 'Cancellation is permanent. No refund or inventory change is performed.'}</p><label className="mt-4 block text-xs text-[var(--text-muted)]">Reason<textarea value={cancelReason} onChange={(event)=>setCancelReason(event.target.value)} maxLength={500} className="mt-1 h-24 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--text)]" /></label>{actionError && <p className="mt-3 text-sm text-red-400">{actionError.message}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={actionLoading} onClick={()=>setCancelOpen(false)} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm">Keep order</button><button type="button" disabled={actionLoading} onClick={submitCancel} className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white">Confirm cancellation</button></div></div></div>}
  </div>
}
