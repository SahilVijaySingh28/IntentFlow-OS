import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { queryKey } from '../../engine/workspaceRoutes.js'
import { rank, segments } from '../../engine/investigationRoutes.js'
import { formatDate, formatNumber, formatPaise, statusLabel } from '../../utils/formatters.js'

const tableNames = {
  failureDistribution: 'Recorded failure categories', paymentMethods: 'Payment methods in failed orders', failureTrend: 'Failure trend',
  failedOrders: 'Matching failed orders', associatedProducts: 'Associated products', affectedCustomers: 'Affected customers',
  productPerformance: 'Product performance', customerSegments: 'Segment counts', customerPerformance: 'Customer activity',
  periods: 'Reporting periods', periodComparison: 'Period comparison', currentPeriodProducts: 'Current period products',
  previousPeriodProducts: 'Previous period products',
}

const labels = {
  attemptedValuePaise: 'Attempted order value', realizedSalesPaise: 'Realized sales', merchandiseSalesPaise: 'Merchandise sales',
  failureRatePercent: 'Failure rate', recordCount: 'Returned records', failedItemQuantity: 'Recorded failed-order items',
  unitsToThreshold: 'Units to reorder threshold', unitsAboveThreshold: 'Units to move above threshold',
  averageHistoricalUnitPricePaise: 'Average historical unit price', averageRealizedOrderValuePaise: 'Average realized order value',
  stock: 'Current stock', stockStatus: 'Current inventory', currentHasOrdersOrSales: 'Current data available',
  previousHasOrdersOrSales: 'Previous data available', accountStatus: 'Customer account status',
}

const label = (field) => labels[field] || statusLabel(field.replace(/([a-z])([A-Z])/g, '$1_$2'))
const numeric = (field, value, row) => {
  if (field.endsWith('Paise') || ['current', 'previous', 'change'].includes(field) && row.metric?.endsWith('Paise')) return formatPaise(value)
  if (field === 'change' && row.changeUnit === 'percentagePoints') return Number(value.toFixed(2)) + ' pp'
  if (field === 'percentageChange' || field.endsWith('Percent') || ['current', 'previous'].includes(field) && row.metric === 'failureRatePercent') return Number(value.toFixed(2)) + '%'
  if (field.endsWith('Available') || field.endsWith('HasOrdersOrSales')) return value ? 'Yes' : 'No'
  return Number.isInteger(value) ? formatNumber(value) : Number(value.toFixed(2))
}

function valueFor(field, value, row = {}) {
  if (value == null) return '—'
  if (typeof value === 'number') return numeric(field, value, row)
  if (field === 'metric') return label(value)
  if (field === 'segment') return segments[value]
  if (field.endsWith('Date') || ['start', 'endExclusive'].includes(field)) return formatDate(value)
  if (field === 'segments') return Object.entries(value).filter(([, enabled]) => enabled).map(([key]) => segments[key]).join(', ') || '—'
  if (Array.isArray(value)) return value.join(', ') || '—'
  if (['failureCode', 'stockStatus', 'paymentMethod', 'accountStatus'].includes(field)) return statusLabel(value)
  return String(value)
}

const identityFields = new Set(['productId', 'customerId', 'orderId', 'changeUnit'])
const reportingCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
function calendarDay(instant) {
  const fields = Object.fromEntries(reportingCalendar.formatToParts(instant).map(({ type, value }) => [type, value]))
  return [fields.year, fields.month, fields.day].join('-')
}

function RelatedValue({ field, row, value, filters, scope, permissions }) {
  let to
  if (field === 'productName' && row.productId && permissions.includes('inventory:read')) to = '/inventory?productId=' + row.productId
  if (field === 'name' && row.customerId && permissions.includes('customers:read')) to = '/customers?customerId=' + row.customerId
  if (field === 'orderNumber' && row.orderId) to = '/orders?orderId=' + row.orderId
  if (field === 'failureCode' && !row.orderId && scope?.start && scope?.end &&
      !['category', 'customerStatus', 'city', 'state', 'productStatus', 'minAmountPaise', 'maxAmountPaise'].some((key) => filters[key])) {
    const keys = ['customerId','productId','paymentStatus','paymentMethod']
    const endDate = calendarDay(Date.parse(scope.end) - 1)
    const period = scope.preset === 'all_time' ? { range: 'all_time', asOf: endDate } :
      { range: 'custom', startDate: calendarDay(Date.parse(scope.start)), endDate }
    to = '/orders?' + queryKey({ ...Object.fromEntries(keys.map((key) => [key, filters[key]])), ...period, status: 'failed', failureCode: row.failureCode })
  }
  return to ? <Link className="text-indigo-500 underline" to={to}>{value}</Link> : value
}

function ResultTable({ result, filters, scope, permissions }) {
  const headers = [...new Set(result.rows.flatMap((row) => Object.keys(row)))].filter((key) => !identityFields.has(key))
  return <section aria-label={tableNames[result.key]} className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]">
    <header className="p-4">
      <h3 className="font-semibold">{tableNames[result.key]}</h3>
      <p className="text-xs text-[var(--text-muted)]">Showing {formatNumber(result.rows.length)} of {formatNumber(result.total)}</p>
    </header>
    {!result.rows.length ? <p className="px-4 pb-4 text-sm text-[var(--text-muted)]">No matching results.</p> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-[var(--surface)] text-xs"><tr>{headers.map((field) => <th key={field} scope="col" className="whitespace-nowrap px-3 py-2">{label(field)}</th>)}</tr></thead>
        <tbody>{result.rows.map((row, index) => <tr key={row.orderId || row.productId || row.customerId || row.metric || index} className="border-t border-[var(--border)]">
          {headers.map((field) => <td className="min-w-24 px-3 py-2" key={field}>
            <RelatedValue field={field} row={row} value={valueFor(field, row[field], row)} filters={filters} scope={scope} permissions={permissions} />
          </td>)}
        </tr>)}</tbody>
      </table></div>}
  </section>
}

function InvestigationChart({ data }) {
  const preferred = ['failureTrend', 'productPerformance', 'customerSegments', 'periodComparison']
  const key = preferred.find((name) => data.tables.some((item) => item.key === name && item.rows.length > 1))
  if (!key) return null
  const table = data.tables.find((item) => item.key === key)
  const ranking = data.query.filters.rankBy || 'merchandiseSalesPaise'
  const chartLabel = key === 'productPerformance' ? rank[ranking] :
    key === 'periodComparison' ? 'Order volume by period' : tableNames[key]
  let rows
  if (key === 'failureTrend') rows = [...table.rows].reverse().map(({ bucket, count }) => ({ name: bucket, value: count }))
  if (key === 'productPerformance') rows = table.rows.slice(0, 8).map((row) => ({ name: row.sku, value: ranking.endsWith('Paise') ? row[ranking] / 100 : row[ranking] }))
  if (key === 'customerSegments') rows = table.rows.map((row) => ({ name: segments[row.segment], value: row.count }))
  if (key === 'periodComparison') {
    const row = table.rows.find(({ metric }) => metric === 'totalOrders')
    if (!row) return null
    rows = [{ name: 'Current', value: row.current }, { name: 'Previous', value: row.previous }]
  }
  return <section className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--card)] p-4" aria-label={chartLabel}>
    <h3 className="mb-3 font-semibold">{chartLabel}{key === 'productPerformance' && ranking.endsWith('Paise') ? ' (INR)' : ''}</h3>
    <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={rows}>
      <CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
      <YAxis allowDecimals={ranking.endsWith('Paise')} tick={{ fontSize: 11 }} />
      <Tooltip cursor={{ fill: 'var(--hover)' }} /><Bar name={chartLabel} dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
    </BarChart></ResponsiveContainer></div>
  </section>
}

export default function InvestigationResult({ data, permissions }) {
  return <div className="space-y-4" aria-label="Investigation result">
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">{Object.entries(data.summary).map(([key, value]) =>
      <div key={key} className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
        <dt className="text-xs text-[var(--text-muted)]">{label(key)}</dt><dd className="mt-1 text-xl font-semibold">{valueFor(key, value)}</dd>
      </div>)}</dl>
    <InvestigationChart data={data} />
    {data.tables.map((item) => <ResultTable key={item.key} result={item} filters={data.query.filters} scope={data.scope} permissions={permissions} />)}
    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
      <h3 className="font-semibold">How to read these results</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--text-muted)]">{data.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
    </section>
  </div>
}
