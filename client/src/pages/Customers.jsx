import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { RotateCcw, UserPlus, X } from 'lucide-react'
import { useCustomers } from '../hooks/useCustomers.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { useWorkspaceObservation, useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { useCustomerSelectionStore } from '../stores/customerSelectionStore.js'
import { useIntentStore } from '../stores/intentStore.js'
import { useUiStore } from '../stores/uiStore.js'
import { compareCustomers, fetchCustomerActivity, fetchCustomerOrders } from '../services/customer.service.js'
import { comparisonIds, customerPeriodFromSearch, isRecordId, queryKey } from '../engine/workspaceRoutes.js'
import { formatDate, formatNumber, formatPaise, statusLabel } from '../utils/formatters.js'
import CustomerEditor from '../components/customers/CustomerEditor.jsx'
import { CustomerActivity, CustomerComparison } from '../components/customers/CustomerMetrics.jsx'
import { control, panel, dateRanges } from '../components/customers/styles.js'

const filters = ['search', 'city', 'state', 'status', 'customerSinceFrom', 'customerSinceTo', 'sortBy', 'sortOrder']
const orderPermissions = ['customers:orders:read', 'orders:read']
const activityPermissions = [...orderPermissions, 'analytics:read', 'customers:activity:read']
const statuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'failed', 'cancelled']
const payments = ['pending', 'paid', 'failed', 'refunded']

function CustomerFilters({ applied, apply }) {
  const [datesInvalid, setDatesInvalid] = useState(false)
  function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const next = Object.fromEntries(filters.map((key) => [key, data.get(key).trim()]))
    if (next.customerSinceFrom && next.customerSinceTo && next.customerSinceFrom > next.customerSinceTo) {
      setDatesInvalid(true)
      return
    }
    setDatesInvalid(false)
    apply(next)
  }
  return <form className={panel + ' space-y-3 p-3'} onSubmit={submit}>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <input aria-label="Search customers" name="search" maxLength={120} placeholder="Search customers" defaultValue={applied.search} className={control} />
      <input aria-label="City" name="city" maxLength={80} placeholder="City" defaultValue={applied.city} className={control} />
      <input aria-label="State" name="state" maxLength={80} placeholder="State" defaultValue={applied.state} className={control} />
      <select aria-label="Customer status" name="status" defaultValue={applied.status || ''} className={control}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <label className="grid gap-1 text-xs">Customer since from<input type="date" name="customerSinceFrom" defaultValue={applied.customerSinceFrom} className={control} /></label>
      <label className="grid gap-1 text-xs">Customer since through<input type="date" name="customerSinceTo" defaultValue={applied.customerSinceTo} className={control} /></label>
      <label className="grid gap-1 text-xs">Sort by<select name="sortBy" defaultValue={applied.sortBy || 'name'} className={control}><option value="name">Name</option><option value="customerCode">Customer code</option><option value="customerSince">Customer since</option><option value="createdAt">Created date</option></select></label>
      <label className="grid gap-1 text-xs">Sort order<select name="sortOrder" defaultValue={applied.sortOrder || 'asc'} className={control}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
    </div>
    {datesInvalid && <p role="alert" className="text-sm text-red-400">The end date must be on or after the start date.</p>}
    <div className="flex gap-2"><button className={control} type="submit">Apply filters</button><button className={control} type="button" onClick={() => apply(Object.fromEntries(filters.map((key) => [key, ''])))}>Clear filters</button></div>
  </form>
}

function Pager({ pagination, change, label }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-3 text-sm">
    <span>Page {pagination.page} of {pagination.totalPages || 1}</span>
    <div className="flex gap-2">
      <button type="button" className={control} aria-label={'Previous ' + label + ' page'} disabled={pagination.page <= 1} onClick={() => change(pagination.page - 1)}>Previous</button>
      <button type="button" className={control} aria-label={'Next ' + label + ' page'} disabled={pagination.page >= pagination.totalPages} onClick={() => change(pagination.page + 1)}>Next</button>
    </div>
  </div>
}

function Period({ value, change }) {
  return <select aria-label="Customer period" className={control} value={value || 'all_time'} onChange={(event) => change(event.target.value)}>
    {value && !Object.hasOwn(dateRanges, value) && <option value={value}>{statusLabel(value)}</option>}
    {Object.entries(dateRanges).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select>
}

function LoadStatus({ request, label, retry, children }) {
  if (request.loading) return <p role="status" className="py-3 text-sm text-[var(--text-muted)]">Loading {label}…</p>
  if (request.error) return <div role="alert" className="space-y-2 py-3"><p className="text-sm text-red-400">{request.error.message}</p><button type="button" className={control} onClick={retry}>Retry</button></div>
  return request.data ? children(request.data) : null
}

export default function Customers() {
  const list = useCustomers()
  const { hasPermission, hasAllPermissions } = usePermissions()
  const location = useLocation()
  const navigate = useNavigate()
  const selectedIds = useCustomerSelectionStore((state) => state.selectedIds)
  const toggle = useCustomerSelectionStore((state) => state.toggleSelected)
  const clear = useCustomerSelectionStore((state) => state.clearSelection)
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const params = new URLSearchParams(location.search)
  const id = params.get('customerId')
  const comparison = comparisonIds(params.get('compareCustomers'))
  const section = params.get('customerView') || 'profile'
  const canOrders = hasAllPermissions(orderPermissions)
  const canActivity = hasAllPermissions(activityPermissions)
  const canCompare = canActivity && hasPermission('customers:compare')
  const period = customerPeriodFromSearch(location.search)
  const orderFilters = {
    ...period,
    ...(statuses.includes(params.get('orderStatus')) ? { status: params.get('orderStatus') } : {}),
    ...(payments.includes(params.get('orderPayment')) ? { paymentStatus: params.get('orderPayment') } : {}),
  }
  const orderPage = Number(params.get('orderPage') || 1)
  const orders = useWorkspaceRequest(fetchCustomerOrders, { id, filters: { ...orderFilters, page: Number.isSafeInteger(orderPage) && orderPage > 0 && orderPage <= 100000 ? orderPage : 1 } },
    { enabled: canOrders && isRecordId(id) && section === 'orders', revision })
  const activity = useWorkspaceRequest(fetchCustomerActivity, { id, filters: period }, { enabled: canActivity && isRecordId(id) && section === 'activity', revision })
  const compared = useWorkspaceRequest(compareCustomers, { customerIds: comparison, ...period }, { enabled: canCompare && Boolean(comparison), revision })

  useWorkspaceObservation('/customers', {
    data: list.data, error: list.error, filters: list.applied,
    detail: list.detail ? { id: list.detail.id, recordVersion: list.detail.expectedVersion, status: list.detail.status } : null,
    detailError: list.detailError,
    customerOrders: orders.data ? { id: orders.data.customer.id, filters: orderFilters } : null,
    customerOrdersError: orders.error,
    customerActivity: activity.data ? { id: activity.data.customer.id, filters: period } : null,
    customerActivityError: activity.error,
    customerComparison: compared.data ? { ids: compared.data.customerIds, filters: period } : null,
    comparisonError: compared.error,
  })

  function patchUrl(changes, { listOnly = false } = {}) {
    const base = listOnly ? list.applied : Object.fromEntries(params)
    const search = queryKey({ ...base, ...changes })
    if (search !== queryKey(Object.fromEntries(params))) navigate({ pathname: '/customers', search })
  }

  function refresh() {
    list.refresh()
    setRevision((value) => value + 1)
  }

  function saved(customer) {
    setEditor(null)
    setNotice('Customer saved.')
    patchUrl({ customerId: customer.id }, { listOnly: true })
    refresh()
  }

  function askAboutCustomer() {
    useIntentStore.getState().setObjective('Open this customer')
    useUiStore.getState().setIntentPaletteOpen(true)
  }

  const closeDrawer = () => patchUrl({}, { listOnly: true })
  const changeSection = (value) => patchUrl({ customerId: id, customerView: value === 'profile' ? '' : value }, { listOnly: true })
  const changePeriod = (range) => patchUrl({ range, asOf: '', startDate: '', endDate: '', orderPage: '' })
  const detail = list.detail
  const reportLink = '/reports?' + queryKey({ forCustomer: id, ...period })
  const invalidDetail = Boolean(id && !isRecordId(id))
  const summary = list.data?.summary

  return <div className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Customers</h1><p className="mt-1 text-sm text-[var(--text-muted)]">Browse customer profiles and review purchasing activity.</p></div>
      <div className="flex gap-2">
        <button type="button" className={control + ' inline-flex items-center gap-2'} onClick={refresh}><RotateCcw size={16} />Refresh</button>
        {hasAllPermissions(['customers:create', 'customers:read_sensitive']) && <button type="button" className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-3 py-2 text-sm text-white" onClick={() => setEditor('create')}><UserPlus size={16} />Add customer</button>}
      </div>
    </header>
    {notice && <p role="status" className="text-sm text-emerald-500">{notice}</p>}
    <CustomerFilters key={list.editorKey} applied={list.applied} apply={list.updateFilters} />
    {summary && <dl aria-label="Filtered customer counts" className="grid grid-cols-3 gap-2">{[['Matching customers', summary.totalMatchingCustomers], ['Active matches', summary.activeCustomers], ['Inactive matches', summary.inactiveCustomers]].map(([label, count]) =>
      <div className={panel + ' p-3 sm:p-4'} key={label}><dt className="text-xs text-[var(--text-muted)]">{label}</dt><dd className="mt-1 text-xl font-semibold">{formatNumber(count)}</dd></div>)}</dl>}
    {canCompare && <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{selectedIds.length} selected</span>
      <button type="button" className={control} disabled={selectedIds.length < 2} onClick={() => patchUrl({ compareCustomers: selectedIds.join(',') }, { listOnly: true })}>Compare selected</button>
      <button type="button" className={control} disabled={!selectedIds.length} onClick={clear}>Clear selection</button>
    </div>}
    <LoadStatus request={list} label="customers" retry={refresh}>{({ customers, pagination }) => <div className={panel}>
      <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm">
        <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]"><tr>{canCompare && <th scope="col" className="px-3 py-3">Select</th>}
          {['Customer code', 'Name', 'Location', 'Status', 'Customer since', ''].map((label) => <th key={label} scope="col" className="px-3 py-3">{label || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody>{customers.map((customer) => <tr key={customer.id} className="border-t border-[var(--border)]">
          {canCompare && <td className="px-3 py-3"><input type="checkbox" aria-label={'Select ' + customer.name} checked={selectedIds.includes(customer.id)} disabled={selectedIds.length === 5 && !selectedIds.includes(customer.id)} onChange={() => toggle(customer.id)} /></td>}
          <td className="px-3 py-3 text-xs">{customer.customerCode}</td><td className="px-3 py-3 font-medium">{customer.name}</td>
          <td className="px-3 py-3">{customer.city}, {customer.state}</td><td className="px-3 py-3">{statusLabel(customer.status)}</td>
          <td className="px-3 py-3">{formatDate(customer.customerSince)}</td>
          <td className="px-3 py-3"><button type="button" aria-label={'View ' + customer.name} className={control} onClick={() => patchUrl({ customerId: customer.id }, { listOnly: true })}>View</button></td>
        </tr>)}</tbody>
      </table>{!customers.length && <p className="p-8 text-center text-sm text-[var(--text-muted)]">No matching customers.</p>}</div>
      <Pager pagination={pagination} change={(page) => list.updateFilters({ page })} label="customers" />
    </div>}</LoadStatus>
    {comparison && canCompare && <section aria-label="Customer comparison" className={panel + ' space-y-3 p-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Customer comparison</h2><div className="flex gap-2"><Period value={period.range} change={changePeriod} /><button type="button" className={control} onClick={closeDrawer}>Close comparison</button></div></div>
      <LoadStatus request={compared} label="comparison" retry={refresh}>{(data) => <CustomerComparison data={data} />}</LoadStatus>
    </section>}
    {id && <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDrawer() }}>
      <aside role="dialog" aria-modal="true" aria-label="Customer details" className="h-full w-full max-w-2xl overflow-y-auto border-l border-[var(--border)] bg-[var(--card)] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">{detail?.name || 'Customer details'}</h2>{detail && <p className="mt-1 break-all text-sm text-[var(--text-muted)]">{detail.customerCode}</p>}</div>
          <button type="button" aria-label="Close customer details" className={control} onClick={closeDrawer}><X size={18} /></button></div>
        {invalidDetail && <p role="alert" className="mt-4 text-sm text-red-400">Invalid customer identifier.</p>}
        <LoadStatus request={{ data: detail, loading: list.detailLoading, error: list.detailError }} label="customer details" retry={refresh}>{(customer) => <div className="mt-4 space-y-4">
          <nav aria-label="Customer detail sections" className="flex flex-wrap gap-2">
            <button type="button" className={control} aria-pressed={section === 'profile'} onClick={() => changeSection('profile')}>Overview</button>
            {canOrders && <button type="button" className={control} aria-pressed={section === 'orders'} onClick={() => changeSection('orders')}>Order history</button>}
            {canActivity && <button type="button" className={control} aria-pressed={section === 'activity'} onClick={() => changeSection('activity')}>Purchasing activity</button>}
          </nav>
          {section === 'profile' && <>
            <dl className="grid grid-cols-2 gap-3 text-sm">{Object.entries({
              Status: statusLabel(customer.status), Location: [customer.city, customer.state, customer.country].join(', '),
              'Customer since': formatDate(customer.customerSince), ...(hasPermission('customers:read_sensitive') ? { Email: customer.email, Phone: customer.phone || '—' } : {}),
            }).map(([key, value]) => <div key={key} className="break-words rounded-md bg-[var(--surface)] p-3"><dt className="text-xs text-[var(--text-muted)]">{key}</dt><dd className="mt-1">{value}</dd></div>)}</dl>
            <div className="flex flex-wrap gap-2">
              {hasPermission('intents:execute') && <button type="button" className={control} onClick={askAboutCustomer}>Ask about this customer</button>}
              {hasAllPermissions(['customers:update', 'customers:read_sensitive']) && <button type="button" className={control} onClick={() => setEditor('edit')}>Edit customer</button>}
              {hasPermission('customers:status:update') && <button type="button" className={control} onClick={() => setEditor('status')}>{customer.status === 'active' ? 'Deactivate customer' : 'Activate customer'}</button>}
            </div>
          </>}
          {section === 'orders' && canOrders && <div className="space-y-3">
            <div className="flex flex-wrap gap-2"><Period value={period.range} change={changePeriod} />
              <select aria-label="Customer order status" className={control} value={orderFilters.status || ''} onChange={(event) => patchUrl({ orderStatus: event.target.value, orderPage: '' })}><option value="">All order statuses</option>{statuses.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}</select>
              <select aria-label="Customer payment status" className={control} value={orderFilters.paymentStatus || ''} onChange={(event) => patchUrl({ orderPayment: event.target.value, orderPage: '' })}><option value="">All payments</option>{payments.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}</select>
            </div>
            <LoadStatus request={orders} label="order history" retry={refresh}>{(data) => <div className={panel}>
              {data.orders.length ? <ul className="divide-y divide-[var(--border)]">{data.orders.map((order) => <li key={order.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
                <div><Link className="font-medium text-indigo-500 underline" to={'/orders?' + queryKey({ orderId: order.id })}>{order.orderNumber}</Link><p className="text-xs text-[var(--text-muted)]">{formatDate(order.orderDate)}</p></div>
                <span>{statusLabel(order.status)} · {statusLabel(order.paymentStatus)} · {formatPaise(order.totalAmountPaise)}</span>
              </li>)}</ul> : <p className="p-3 text-sm text-[var(--text-muted)]">No matching orders.</p>}
              <Pager pagination={data.pagination} change={(page) => patchUrl({ orderPage: page === 1 ? '' : page })} label="customer orders" />
            </div>}</LoadStatus>
          </div>}
          {section === 'activity' && canActivity && <div className="space-y-3"><Period value={period.range} change={changePeriod} />
            <LoadStatus request={activity} label="purchasing activity" retry={refresh}>{(data) => <CustomerActivity activity={data} canReport={hasPermission('reports:generate')} reportLink={reportLink} />}</LoadStatus>
          </div>}
          {((section === 'orders' && !canOrders) || (section === 'activity' && !canActivity)) && <p role="alert" className="text-sm">This section is restricted.</p>}
        </div>}</LoadStatus>
      </aside>
    </div>}
    {editor && (editor === 'create' || detail) && <CustomerEditor key={editor} customer={editor === 'create' ? null : detail} operation={editor} onClose={() => setEditor(null)} onSaved={saved}
      onConflict={() => { setEditor(null); refresh() }} />}
  </div>
}
