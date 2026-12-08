import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, Download, RefreshCw } from 'lucide-react'
import { fetchReport, fetchReports, generateReport } from '../services/report.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime, formatNumber, formatPaise, statusLabel } from '../utils/formatters.js'
import { fetchCustomer } from '../services/customer.service.js'
import { useProductSelectionStore } from '../stores/productSelectionStore.js'
import { downloadReportPdf, downloadReportCsv } from '../utils/reportExport.js'
import { useWorkspaceObservation, useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { customerPeriodFromSearch, isRecordId } from '../engine/workspaceRoutes.js'

export default function Reports() {
  const [params, setParams] = useSearchParams()
  const reportId = params.get('reportId')
  const [revision, setRevision] = useState(0)
  const { data, loading, error } = useWorkspaceRequest(fetchReports, { page: 1, limit: 20 }, { revision })
  const opened = useWorkspaceRequest(fetchReport, reportId, { enabled: isRecordId(reportId), revision })
  const { hasPermission, hasAllPermissions } = usePermissions()
  const customerId = params.get('forCustomer')
  const customerPeriod = customerPeriodFromSearch(params.toString())
  const customerReport = isRecordId(customerId) && hasAllPermissions(['customers:read', 'customers:orders:read', 'orders:read', 'analytics:read', 'customers:activity:read', 'reports:generate'])
  const customer = useWorkspaceRequest(fetchCustomer, customerId, { enabled: customerReport })
  const canDownload = hasPermission('reports:download')
  const [reportType, setReportType] = useState('failed_orders')
  const [range, setRange] = useState('last_30_days')
  const [format, setFormat] = useState('pdf')
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState(null)
  const [downloadError, setDownloadError] = useState(null)
  const [latestReport, setLatestReport] = useState(null)
  const selectedProductIdsSet = useProductSelectionStore((state) => state.selectedIds)
  const selectedProductIds = Array.from(selectedProductIdsSet)

  useWorkspaceObservation('/reports', {
    filters: {}, data: Boolean(data), error, report: opened.data, reportError: opened.error, reportLoading: opened.loading,
  })

  function openReport(id) {
    const query = new URLSearchParams(params)
    if (id) query.set('reportId', id)
    else query.delete('reportId')
    setParams(query)
  }

  async function submitGeneration(forCustomer = false) {
    if (generating) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const reportFilters = forCustomer ? {
        customerId, range: customerPeriod.range || 'all_time',
        ...(customerPeriod.range === 'custom' ? { startDate: customerPeriod.startDate, endDate: customerPeriod.endDate } : {}),
      } : reportType === 'sales' || reportType === 'failed_orders'
        ? { range }
        : reportType === 'product_comparison'
          ? { productIds: selectedProductIds }
          : {}
      const report = await generateReport({ reportType: forCustomer ? 'customer_activity' : reportType, format, filters: reportFilters })
      setLatestReport(report)
      setRevision((value) => value + 1)
    } catch (requestError) {
      setGenerateError(getApiError(requestError))
    } finally {
      setGenerating(false)
    }
  }

  async function download(report, format = report.format, table) {
    setDownloadError(null)
    try {
      if (format === 'csv') await downloadReportCsv(report, undefined, table)
      else await downloadReportPdf(report)
    } catch { setDownloadError('The report could not be downloaded. Try again.') }
  }

  const reports = data?.reports || []

  return <div className="space-y-5">
    <header className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase text-indigo-500">Analytics</p><h1 className="mt-1 text-2xl font-semibold">Reports</h1><p className="mt-1 text-sm text-[var(--text-muted)]">Generate and download authorized report snapshots.</p></div><button type="button" onClick={() => setRevision((value) => value + 1)} className="grid h-10 w-10 place-items-center rounded-md border border-[var(--border)] bg-[var(--card)]" aria-label="Refresh reports"><RefreshCw className="h-4 w-4" /></button></header>

    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><h2 className="text-sm font-semibold">Generate report</h2><div className="mt-3 flex flex-col gap-3 md:flex-row md:flex-wrap"><select aria-label="Report type" value={reportType} onChange={(event) => setReportType(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="failed_orders">Failed orders</option><option value="sales">Sales</option><option value="inventory">Inventory snapshot</option><option value="low_stock">Low-stock products</option><option value="product_comparison" disabled={selectedProductIds.length < 2}>Product comparison</option></select>{(reportType === 'sales' || reportType === 'failed_orders') && <select aria-label="Reporting period" value={range} onChange={(event) => setRange(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="today">Today</option><option value="last_7_days">Last 7 days</option><option value="last_30_days">Last 30 days</option><option value="last_90_days">Last 90 days</option><option value="this_month">This month</option><option value="all_time">All time</option></select>}<select aria-label="Report format" value={format} onChange={(event) => setFormat(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="pdf">PDF</option><option value="csv" disabled>CSV (not enabled)</option></select><button type="button" disabled={generating} onClick={() => submitGeneration()} className="h-10 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white disabled:opacity-60">{generating ? 'Generating…' : 'Generate report'}</button></div>{generateError && <p className="mt-3 text-sm text-red-400">{generateError.message}</p>}</section>

    {customerReport && <section className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
      <h2 className="text-sm font-semibold">Customer activity report</h2>
      {customer.error && <p role="alert" className="text-sm text-red-400">{customer.error.message}</p>}
      {customer.loading && <p role="status" className="text-sm">Loading customer…</p>}
      {customer.data && <p className="text-sm">{customer.data.name} · {statusLabel(customerPeriod.range || 'all_time')}</p>}
      <button type="button" disabled={!customer.data || generating} className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50" onClick={() => submitGeneration(true)}>Generate customer activity PDF</button>
    </section>}
    {downloadError && <p role="alert" className="text-sm text-red-500">{downloadError}</p>}
    {latestReport && <section className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-[var(--text-muted)]">Generated report</p><p className="mt-1 font-medium">{latestReport.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{latestReport.reportNumber}</p></div>{canDownload && latestReport.format === 'pdf' && <button type="button" onClick={() => download(latestReport)} className="flex h-9 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-sm"><Download className="h-4 w-4" />PDF</button>}</div></section>}

    {isRecordId(reportId) && <section aria-label="Report details" className="space-y-3 rounded-lg border border-indigo-500/30 bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{opened.data?.title || 'Report details'}</h2>
        <button type="button" className="rounded border border-[var(--border)] px-3 py-1 text-sm" onClick={() => openReport(null)}>Close report</button>
      </div>
      {opened.loading && <p role="status">Loading report snapshot…</p>}
      {opened.error && <p role="alert">{opened.error.message}</p>}
      {opened.data && <>
        <p className="text-sm">{opened.data.reportNumber} · {formatNumber(opened.data.recordCount)} records</p>
        {opened.data.summary?.range && <p className="text-sm">Reporting period {opened.data.summary.range.label}</p>}
        {opened.data.summary?.failedOrderCount != null && <p className="text-sm">{formatNumber(opened.data.summary.failedOrderCount)} failed orders</p>}
        {opened.data.reportType === 'customer_activity' && <p className="text-sm">{opened.data.summary.customer?.name} · {formatPaise(opened.data.summary.realizedSalesPaise)} realized sales</p>}
        {canDownload && opened.data.format === 'pdf' && <button type="button" className="rounded bg-indigo-600 px-3 py-2 text-sm text-white" onClick={() => download(opened.data)}>Download PDF</button>}
        {Array.isArray(opened.data.summary?.tables) && <div className="flex flex-wrap gap-2">
          {canDownload && opened.data.format === 'csv' && <button type="button" className="rounded border border-[var(--border)] px-3 py-2 text-sm" onClick={() => download(opened.data, 'pdf')}>Download PDF</button>}
          {canDownload && <button type="button" className="rounded border border-[var(--border)] px-3 py-2 text-sm" onClick={() => download(opened.data, 'csv')}>Download CSV</button>}
          {canDownload && opened.data.summary.tables.filter((table) => table.rows.length).map((table) =>
            <button type="button" key={table.key} className="rounded border border-[var(--border)] px-3 py-2 text-xs" onClick={() => download(opened.data, 'csv', table.key)}>
              CSV · {statusLabel(table.key.replace(/([a-z])([A-Z])/g, '$1_$2'))}
            </button>)}
        </div>}
        <details className="text-sm"><summary>View stored snapshot</summary><pre className="mt-2 max-h-80 overflow-auto text-xs">{JSON.stringify(opened.data.summary, null, 2)}</pre></details>
      </>}
    </section>}

    {loading ? <div className="h-72 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--card)]" /> : error ? <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6"><div className="flex gap-3"><AlertCircle className="h-5 w-5 text-red-400" /><div><h2 className="font-semibold">Reports unavailable</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{error.message}</p></div></div></div> : <article className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]"><div className="relative overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]"><tr><th className="px-4 py-3">Report</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Records</th><th className="px-4 py-3">Generated</th><th className="px-4 py-3"><span className="sr-only">Download</span></th></tr></thead><tbody>{reports.length ? reports.map((report) => <tr key={report.id} className="border-t border-[var(--border)]"><td className="px-4 py-3"><button type="button" onClick={() => openReport(report.id)} className="font-medium text-indigo-500 hover:underline">{report.title}</button><p className="text-xs text-[var(--text-muted)]">{report.reportNumber}</p></td><td className="px-4 py-3">{statusLabel(report.reportType)}</td><td className="px-4 py-3">{statusLabel(report.status)}</td><td className="px-4 py-3">{formatNumber(report.recordCount)}</td><td className="px-4 py-3 text-[var(--text-muted)]">{formatDateTime(report.generatedAt)}</td><td className="px-4 py-3">{canDownload && (report.format === 'pdf' || Array.isArray(report.summary?.tables)) && <button type="button" onClick={() => download(report)} className="flex h-8 items-center gap-2 rounded-md border border-[var(--border)] px-2 text-xs"><Download className="h-3 w-3" />{report.format.toUpperCase()}</button>}</td></tr>) : <tr><td colSpan="6" className="px-4 py-12 text-center text-[var(--text-muted)]">No reports generated yet.</td></tr>}</tbody></table></div></article>}
  </div>
}
