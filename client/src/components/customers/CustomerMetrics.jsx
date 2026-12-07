import { Link } from 'react-router-dom'
import { formatDate, formatPaise, statusLabel } from '../../utils/formatters.js'
import { control } from './styles.js'

export function CustomerActivity({ activity, canReport, reportLink }) {
  const metrics = [
    ['Order attempts', activity.totalOrders], ['Delivered', activity.deliveredOrders], ['Failed', activity.failedOrders], ['Cancelled', activity.cancelledOrders],
    ['Attempted order value', formatPaise(activity.attemptedValuePaise)], ['Realized sales', formatPaise(activity.realizedSalesPaise)],
    ['Average realized order value', activity.averageRealizedOrderValuePaise == null ? '—' : formatPaise(activity.averageRealizedOrderValuePaise)],
    ['First order in period', activity.firstOrderDate ? formatDate(activity.firstOrderDate) : '—'],
    ['Last order in period', activity.lastOrderDate ? formatDate(activity.lastOrderDate) : '—'],
  ]
  const segments = {
    newCustomer: 'New customer', returningCustomer: 'Returning customer', highValueCustomer: 'High value',
    inactiveAccount: 'Inactive account', failedOrderHistory: 'Failed-order history', noRecordedOrders: 'No recorded orders',
  }
  return <div className="space-y-5">
    <dl className="grid grid-cols-2 gap-2">{metrics.map(([label, value]) =>
      <div key={label} className="rounded-md bg-[var(--surface)] p-3"><dt className="text-xs text-[var(--text-muted)]">{label}</dt><dd className="mt-1 text-sm font-medium">{value}</dd></div>)}</dl>
    <div><h3 className="text-sm font-semibold">Order status distribution</h3><ul className="mt-2 flex flex-wrap gap-2 text-xs">{Object.entries(activity.statusDistribution).map(([key, count]) => <li className={control} key={key}>{statusLabel(key)} {count}</li>)}</ul></div>
    <div><h3 className="text-sm font-semibold">Frequently purchased products</h3>{activity.topProducts.length ? <ul className="mt-2 space-y-1 text-sm">{activity.topProducts.map((item) => <li key={item.productId}>{item.name} · {item.quantity} units</li>)}</ul> : <p className="mt-2 text-sm text-[var(--text-muted)]">No qualifying purchases in this period.</p>}</div>
    <div><h3 className="text-sm font-semibold">Customer segments</h3><p className="mt-2 text-sm text-[var(--text-muted)]">{Object.entries(activity.segments).filter(([, active]) => active).map(([key]) => segments[key]).join(' · ') || 'No segment criteria matched.'}</p></div>
    {canReport && <Link to={reportLink} className={control}>Generate activity report</Link>}
  </div>
}

export function CustomerComparison({ data }) {
  const fields = {
    totalOrders: 'Order attempts', deliveredOrders: 'Delivered', failedOrders: 'Failed', realizedSalesPaise: 'Realized sales',
    averageRealizedOrderValuePaise: 'Average realized order value', lastOrderDate: 'Most recent order',
  }
  return <div className="overflow-x-auto">
    <table className="w-full border-collapse text-left text-sm">
      <thead><tr><th scope="col" className="px-3 py-2">Metric</th>{data.customers.map(({ customer }) =>
        <th scope="col" className="min-w-40 px-3 py-2" key={customer.id}>{customer.name}<span className="block text-xs font-normal text-[var(--text-muted)]">{customer.customerCode} · Since {formatDate(customer.customerSince)}</span></th>)}</tr></thead>
      <tbody>{Object.entries(fields).map(([key, label]) => <tr key={key} className="border-t border-[var(--border)]">
        <th scope="row" className="px-3 py-2 font-medium">{label}</th>{data.customers.map((row) => <td className="px-3 py-2" key={row.customer.id}>
          {row[key] == null ? '—' : key.endsWith('Paise') ? formatPaise(row[key]) : key === 'lastOrderDate' ? formatDate(row[key]) : row[key]}
          {data.leaders[key]?.length === 1 && data.leaders[key].includes(row.customer.id) && <span className="ml-2 text-xs text-[var(--text-muted)]">Highest</span>}
          {data.leaders[key]?.length > 1 && data.leaders[key].includes(row.customer.id) && <span className="ml-2 text-xs text-[var(--text-muted)]">Tie</span>}
        </td>)}</tr>)}
        <tr className="border-t border-[var(--border)]"><th scope="row" className="px-3 py-2 font-medium">Top products</th>{data.customers.map((row) => <td className="px-3 py-2" key={row.customer.id}>{row.topProducts.map((item) => item.name).join(', ') || '—'}</td>)}</tr>
      </tbody>
    </table>
  </div>
}
