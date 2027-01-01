import { useLayoutEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertCircle,
  ArrowRight,
  ChevronRight,
  IndianRupee,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'
import { useUiStore } from '../stores/uiStore.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { useDashboard } from '../hooks/useDashboard.js'
import { useWorkspaceObservation } from '../hooks/useWorkspaceState.js'
import { sections } from '../engine/workspaceRoutes.js'
import DashboardSkeleton from '../components/dashboard/DashboardSkeleton.jsx'
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatPaise,
  formatPercent,
  statusLabel,
} from '../utils/formatters.js'

const STATUS_COLORS = {
  pending: '#94a3b8',
  confirmed: '#38bdf8',
  processing: '#6366f1',
  shipped: '#f59e0b',
  delivered: '#22c55e',
  cancelled: '#64748b',
  failed: '#ef4444',
}

function MetricCard({ title, value, icon: Icon, comparison, note }) {
  const percent = comparison?.percentageChange
  const comparable = comparison?.availability === 'available' && Number.isFinite(percent)
  return (
    <article className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium tracking-normal text-[var(--text-muted)]">{title}</h2>
        <span className="hidden size-8 shrink-0 sm:grid place-items-center rounded-xl bg-[var(--tint)] text-[var(--accent)]">
          <Icon size={17} />
        </span>
      </div>
      <p className="mt-2 text-xl sm:text-2xl font-bold tracking-tight break-words tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">
        {comparable ? (
          <>
            <span className={percent < 0 ? 'font-semibold text-rose-500' : 'font-semibold text-[var(--accent)]'}>
              {formatPercent(percent)}
            </span>{' '}
            vs prior period
          </>
        ) : (
          note
        )}
      </p>
    </article>
  )
}

function ChartTooltip({ active, payload, label, currency }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 text-[var(--text-muted)]">{label}</p>
      {payload.map((item) => (
        <p key={item.name} style={{ color: item.color }}>
          {item.name}: {currency ? formatPaise(item.value) : formatNumber(item.value)}
        </p>
      ))}
    </div>
  )
}

export default function Dashboard() {
  const { hasPermission } = usePermissions()
  const user = useAuthStore((state) => state.user)
  const setIntentPaletteOpen = useUiStore((state) => state.setIntentPaletteOpen)
  const [today] = useState(() => {
    const shifted = new Date(Date.now() + 5.5 * 60 * 60 * 1000)
    return shifted.toISOString().slice(0, 10)
  })
  const { filters, applied, editorKey, setFilters, data, loading, refreshing, error, refresh } = useDashboard()
  const [startDraft, setStartDraft] = useState(null)
  const [endDraft, setEndDraft] = useState(null)
  const customStart = startDraft?.key === editorKey && startDraft ? startDraft.value : filters.startDate
  const customEnd = endDraft?.key === editorKey && endDraft ? endDraft.value : filters.endDate
  const setCustomStart = (value) => setStartDraft({ key: editorKey, value })
  const setCustomEnd = (value) => setEndDraft({ key: editorKey, value })
  const [validationError, setValidationError] = useState('')

  function selectPreset(range) {
    setValidationError('')
    setFilters({ range, startDate: '', endDate: '' })
  }
  function applyCustom(event) {
    event.preventDefault()

    if (!customStart || !customEnd) return setValidationError('Choose both start and end dates.')
    if (customStart > customEnd) return setValidationError('End date cannot be before start date.')
    if (customStart > today || customEnd > today) return setValidationError('Future dates are not available.')
    setValidationError('')
    setFilters({ range: 'custom', startDate: customStart, endDate: customEnd })
  }

  const [params] = useSearchParams()
  const focus = params.get('section')
  const sectionId = Object.hasOwn(sections, focus) ? sections[focus] : null
  useLayoutEffect(() => {
    if (!sectionId || !data) return
    const node = document.getElementById(sectionId)
    if (!node) return
    node.scrollIntoView?.({ block: 'center' })
    node.classList.add('ring-2', 'ring-indigo-500')
    node.dataset.workflowHighlight = 'true'
    const timer = setTimeout(() => node.classList.remove('ring-2', 'ring-indigo-500'), 3500)
    return () => {
      clearTimeout(timer)
      delete node.dataset.workflowHighlight
      node.classList.remove('ring-2', 'ring-indigo-500')
    }
  }, [data, sectionId])
  useWorkspaceObservation('/dashboard', {
    filters: applied,
    data: Boolean(data),
    error,
    section: focus,
    sectionId,
  })

  const sales = data?.summary?.sales
  const orders = data?.summary?.orders
  const inventory = data?.summary?.inventory
  const customers = data?.summary?.customers

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight break-words">
            Welcome back, {user?.name?.trim().split(/\s+/)[0] || 'there'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Here’s what’s happening across your business.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Date range"
            value={filters.range}
            onChange={(event) => selectPreset(event.target.value)}
            className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last_7_days">Last 7 days</option>
            <option value="last_30_days">Last 30 days</option>
            <option value="last_90_days">Last 90 days</option>
            <option value="this_month">This month</option>
            <option value="last_month">Last month</option>
            <option value="all_time">All time</option>
            <option value="custom">Custom range</option>
          </select>
          <button
            type="button"
            onClick={refresh}
            disabled={loading || refreshing}
            className="grid h-10 w-10 place-items-center rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--hover)]"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {filters.range === 'custom' && (
        <form
          onSubmit={applyCustom}
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3"
        >
          <label className="grid gap-1 text-xs text-[var(--text-muted)]">
            Start
            <input
              type="date"
              value={customStart}
              max={today}
              onChange={(event) => setCustomStart(event.target.value)}
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
            />
          </label>
          <label className="grid gap-1 text-xs text-[var(--text-muted)]">
            End
            <input
              type="date"
              value={customEnd}
              max={today}
              onChange={(event) => setCustomEnd(event.target.value)}
              className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
            />
          </label>
          <button type="submit" className="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white">
            Apply
          </button>
          {validationError && <p className="text-xs text-red-400">{validationError}</p>}
        </form>
      )}

      {hasPermission('intents:execute') && (
        <section
          className="intent-banner flex items-center gap-4 rounded-2xl p-4 sm:px-5"
          aria-labelledby="intent-panel-title"
        >
          <div className="hidden size-11 shrink-0 place-items-center rounded-xl border border-white/25 bg-white/10 sm:grid">
            <Sparkles size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="intent-panel-title" className="text-lg font-semibold">
              Ask IntentFlow
            </h2>
            <p className="text-sm text-emerald-50">
              {hasPermission('orders:read') && hasPermission('inventory:read')
                ? 'Try “Show failed orders” or “Find low-stock products”.'
                : 'Describe a task to preview a workflow.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIntentPaletteOpen(true)}
            aria-label="Ask about your business"
            className="flex h-11 items-center justify-center gap-3 rounded-xl bg-white px-3 text-sm font-semibold text-[#00634e] hover:bg-emerald-50 sm:px-4"
          >
            <span className="hidden sm:inline">Start a request</span>
            <ArrowRight size={18} />
          </button>
        </section>
      )}

      {loading && !data ? (
        <DashboardSkeleton />
      ) : error ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 text-red-400" />
            <div>
              <h2 className="font-semibold">Dashboard unavailable</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">{error.message}</p>
              <button
                type="button"
                onClick={refresh}
                className="mt-4 flex items-center gap-2 rounded-md border border-[var(--border)] px-3 py-2 text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                Retry
              </button>
            </div>
          </div>
        </div>
      ) : data ? (
        <>
          <section
            className="grid gap-3 min-[370px]:grid-cols-2 xl:grid-cols-4"
            aria-label="Key performance indicators"
          >
            <MetricCard
              title="Sales"
              value={formatPaise(sales?.realizedSalesPaise)}
              icon={IndianRupee}
              comparison={sales?.comparison}
              note="Delivered and paid orders"
            />
            <MetricCard
              title="Total orders"
              value={formatNumber(orders?.total)}
              icon={ShoppingCart}
              comparison={orders?.comparison}
              note={data.range.label}
            />
            <MetricCard
              title="Failed-order rate"
              value={orders?.failedOrderRatePercent == null ? '—' : `${orders.failedOrderRatePercent.toFixed(1)}%`}
              icon={AlertCircle}
              note={
                orders?.statuses?.failed == null
                  ? data.range.label
                  : `${formatNumber(orders.statuses.failed)} failed orders`
              }
            />
            <MetricCard
              title="Average order value"
              value={formatPaise(sales?.averageDeliveredPaidOrderValuePaise)}
              icon={ReceiptText}
              note="Delivered and paid orders"
            />
          </section>

          <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
            <article
              className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
              id="sales-trend"
            >
              <h2 className="text-base font-semibold">Sales trend</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Delivered and paid sales</p>
              {data.salesTrend?.length ? (
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.salesTrend}>
                      <defs>
                        <linearGradient id="sales-shading" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" />
                      <XAxis
                        tickLine={false}
                        axisLine={false}
                        minTickGap={20}
                        dataKey="bucketStart"
                        tickFormatter={(value) => formatDate(value, { month: 'short', day: 'numeric' })}
                        stroke="var(--text-muted)"
                        tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        stroke="var(--text-muted)"
                        tick={{ fontSize: 12, fill: 'var(--text-muted)' }}
                        tickFormatter={(value) => formatPaise(value, { compact: true })}
                      />
                      <Tooltip content={<ChartTooltip currency />} />
                      <Area
                        type="monotone"
                        dataKey="salesPaise"
                        name="Sales"
                        stroke="var(--accent)"
                        strokeWidth={3}
                        fill="url(#sales-shading)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="grid h-72 place-items-center text-sm text-[var(--text-muted)]">
                  No delivered and paid sales in this period.
                </div>
              )}
            </article>
            <article
              className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
              id="order-status"
            >
              <h2 className="text-base font-semibold">Order status</h2>
              {data.orderStatusDistribution?.some((item) => item.count) ? (
                <>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.orderStatusDistribution.filter((item) => item.count)}
                          dataKey="count"
                          nameKey="status"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2}
                        >
                          {data.orderStatusDistribution
                            .filter((item) => item.count)
                            .map((item) => (
                              <Cell key={item.status} fill={STATUS_COLORS[item.status]} />
                            ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                    {data.orderStatusDistribution.map((item) => (
                      <div key={item.status} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[var(--text-muted)]">
                          <span
                            className="size-2 rounded-full"
                            style={{ background: STATUS_COLORS[item.status] }}
                          />
                          {statusLabel(item.status)}
                        </span>
                        <span>
                          {item.count} · {item.percentage.toFixed(0)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="grid h-72 place-items-center text-sm text-[var(--text-muted)]">
                  No orders in this period.
                </div>
              )}
            </article>
          </section>

          {customers && (
            <section aria-label="Customer activity" className="grid gap-3 min-[370px]:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                title="Active customers"
                value={formatNumber(customers.permittedActiveCustomerCount)}
                note="Current total"
                icon={UserRound}
              />
              <MetricCard
                title="New customers"
                value={formatNumber(customers.newCustomers)}
                note={data.range.label}
                icon={UserRound}
              />
              {customers.uniqueCustomersWithOrders != null && (
                <MetricCard
                  title="Customers with orders"
                  value={formatNumber(customers.uniqueCustomersWithOrders)}
                  note={data.range.label}
                  icon={UserRound}
                />
              )}
              {customers.returningCustomersInPeriod != null && (
                <MetricCard
                  title="Repeat purchasers"
                  value={formatNumber(customers.returningCustomersInPeriod)}
                  note="At least two delivered and paid orders in period"
                  icon={UserRound}
                />
              )}
            </section>
          )}

          <section className="grid gap-4 xl:grid-cols-2">
            <article
              className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
              id="failed-orders"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-base font-semibold">Failed-order analysis</h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">Based on recorded failure reasons</p>
                </div>
                <Link to="/orders?status=failed" className="flex items-center text-xs text-indigo-400">
                  View failed orders <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
              {data.failureAnalysis?.codes?.length ? (
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.failureAnalysis.codes} layout="vertical" margin={{ left: 18, right: 12 }}>
                      <CartesianGrid stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} stroke="var(--text-muted)" />
                      <YAxis
                        type="category"
                        dataKey="code"
                        width={118}
                        stroke="var(--text-muted)"
                        tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      />
                      <Tooltip content={<ChartTooltip />} />
                      <Bar dataKey="count" name="Failed orders" fill="#ef4444" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="grid h-64 place-items-center text-sm text-[var(--text-muted)]">
                  No failed orders in this period.
                </div>
              )}
            </article>
            <article
              className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
              id="inventory"
            >
              <h2 className="text-base font-semibold">Inventory health</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Current stock across all active products</p>
              {inventory ? (
                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md bg-[var(--surface)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">Active</p>
                    <p className="mt-2 text-xl font-semibold">{inventory.activeProductCount}</p>
                  </div>
                  <div className="rounded-md bg-[var(--surface)] p-3">
                    <p className="text-xs text-[var(--text-muted)]">Healthy</p>
                    <p className="mt-2 text-xl font-semibold text-emerald-400">{inventory.healthyStockCount}</p>
                  </div>
                  <Link
                    to="/inventory?stockStatus=low_stock"
                    className="rounded-md bg-[var(--surface)] p-3 hover:bg-[var(--hover)]"
                  >
                    <p className="text-xs text-[var(--text-muted)]">Low stock</p>
                    <p className="mt-2 text-xl font-semibold text-amber-400">{inventory.lowStockCount}</p>
                  </Link>
                  <Link
                    to="/inventory?stockStatus=out_of_stock"
                    className="rounded-md bg-[var(--surface)] p-3 hover:bg-[var(--hover)]"
                  >
                    <p className="text-xs text-[var(--text-muted)]">Out of stock</p>
                    <p className="mt-2 text-xl font-semibold text-red-400">{inventory.outOfStockCount}</p>
                  </Link>
                </div>
              ) : (
                <p className="mt-6 text-sm text-[var(--text-muted)]">Inventory analytics are not permitted.</p>
              )}
            </article>
          </section>

          <section className="grid gap-4 2xl:grid-cols-2">
            <article
              id="top-products"
              className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]"
            >
              <div className="border-b border-[var(--border)] px-4 py-3">
                <h2 className="text-base font-semibold">Top-performing products</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Units</th>
                      <th className="px-4 py-3 text-right">Merchandise sales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts?.length ? (
                      data.topProducts.map((item) => (
                        <tr key={item.productId} className="border-t border-[var(--border)]">
                          <td className="px-4 py-3">
                            <p className="font-medium">{item.productName}</p>
                            <p className="text-xs text-[var(--text-muted)]">{item.sku}</p>
                          </td>
                          <td className="px-4 py-3">{formatNumber(item.unitsSold)}</td>
                          <td className="px-4 py-3 text-right">{formatPaise(item.merchandiseSalesPaise)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="3" className="px-4 py-8 text-center text-[var(--text-muted)]">
                          No qualifying products.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
            <article className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
              <div className="border-b border-[var(--border)] px-4 py-3">
                <h2 className="text-base font-semibold">Low-stock products</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Stock</th>
                      <th className="px-4 py-3">Reorder</th>
                      <th className="px-4 py-3">State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lowStockProducts?.length ? (
                      data.lowStockProducts.map((item) => (
                        <tr key={item.id} className="border-t border-[var(--border)]">
                          <td className="px-4 py-3">
                            <p className="font-medium">{item.name}</p>
                            <p className="text-xs text-[var(--text-muted)]">{item.sku}</p>
                          </td>
                          <td className="px-4 py-3">{item.stock}</td>
                          <td className="px-4 py-3">{item.reorderLevel}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded px-2 py-1 text-xs ${item.classification === 'out_of_stock' ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400'}`}
                            >
                              {statusLabel(item.classification)}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" className="px-4 py-8 text-center text-[var(--text-muted)]">
                          No products require restocking.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>

          <article
            id="recent-orders"
            className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]"
          >
            <div className="border-b border-[var(--border)] px-4 py-3">
              <h2 className="text-base font-semibold">Recent orders</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Selected-period orders, newest first</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders?.length ? (
                    data.recentOrders.map((order) => (
                      <tr key={order.orderNumber} className="border-t border-[var(--border)]">
                        <td className="px-4 py-3 font-medium">
                          <Link
                            to={`/orders?search=${encodeURIComponent(order.orderNumber)}`}
                            className="text-indigo-400 hover:underline"
                          >
                            {order.orderNumber}
                          </Link>
                        </td>
                        <td className="px-4 py-3">{order.customerName || 'Restricted'}</td>
                        <td className="px-4 py-3 text-[var(--text-muted)]">{formatDate(order.orderDate)}</td>
                        <td className="px-4 py-3">{statusLabel(order.status)}</td>
                        <td className="px-4 py-3">{statusLabel(order.paymentStatus)}</td>
                        <td className="px-4 py-3 text-right">{formatPaise(order.totalAmountPaise)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-[var(--text-muted)]">
                        No recent orders in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
          <footer className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Last updated {formatDateTime(data.generatedAt)}</span>
            <span>{data.range.label}</span>
          </footer>
        </>
      ) : null}
    </div>
  )
}
