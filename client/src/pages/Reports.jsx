import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Download, RefreshCw } from 'lucide-react'
import { fetchReports, generateReport } from '../services/report.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime, formatNumber, statusLabel } from '../utils/formatters.js'
import { useProductSelectionStore } from '../stores/productSelectionStore.js'
import { downloadReportPdf } from '../utils/reportExport.js'

export default function Reports() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [reportType, setReportType] = useState('failed_orders')
  const [range, setRange] = useState('last_30_days')
  const [format, setFormat] = useState('pdf')
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState(null)
  const [latestReport, setLatestReport] = useState(null)
  const controller = useRef(null)
  const selectedProductIdsSet = useProductSelectionStore((state) => state.selectedIds)
  const selectedProductIds = Array.from(selectedProductIdsSet)

  async function loadReports(signal) {
    try {
      setData(await fetchReports({ page: 1, limit: 20 }, signal))
    } catch (requestError) {
      if (requestError?.code !== 'ERR_CANCELED') setError(getApiError(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    controller.current?.abort()
    const nextController = new AbortController()
    controller.current = nextController
    fetchReports({ page: 1, limit: 20 }, nextController.signal).then((result) => {
      setData(result)
    }).catch((requestError) => {
      if (requestError?.code !== 'ERR_CANCELED') setError(getApiError(requestError))
    }).finally(() => setLoading(false))
    return () => nextController.abort()
  }, [])

  async function submitGeneration() {
    setGenerating(true)
    setGenerateError(null)
    try {
      const reportFilters = reportType === 'sales' || reportType === 'failed_orders'
        ? { range }
        : reportType === 'product_comparison'
          ? { productIds: selectedProductIds }
          : {}
      const report = await generateReport({ reportType, format, filters: reportFilters })
      setLatestReport(report)
      await loadReports()
    } catch (requestError) {
      setGenerateError(getApiError(requestError))
    } finally {
      setGenerating(false)
    }
  }

  const reports = data?.reports || []

  return <div className="space-y-5">
    <header className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase text-indigo-500">Analytics</p><h1 className="mt-1 text-2xl font-semibold">Reports</h1><p className="mt-1 text-sm text-[var(--text-muted)]">Generate and download authorized report snapshots.</p></div><button type="button" onClick={() => controller.current ? loadReports(controller.current.signal) : undefined} className="grid h-10 w-10 place-items-center rounded-md border border-[var(--border)] bg-[var(--card)]" aria-label="Refresh reports"><RefreshCw className="h-4 w-4" /></button></header>

    <section className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4"><h2 className="text-sm font-semibold">Generate report</h2><div className="mt-3 flex flex-col gap-3 md:flex-row"><select aria-label="Report type" value={reportType} onChange={(event) => setReportType(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="failed_orders">Failed orders</option><option value="sales">Sales</option><option value="inventory">Inventory snapshot</option><option value="low_stock">Low-stock products</option><option value="product_comparison" disabled={selectedProductIds.length < 2}>Product comparison</option></select>{(reportType === 'sales' || reportType === 'failed_orders') && <select aria-label="Reporting period" value={range} onChange={(event) => setRange(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="today">Today</option><option value="last_7_days">Last 7 days</option><option value="last_30_days">Last 30 days</option><option value="last_90_days">Last 90 days</option><option value="this_month">This month</option><option value="all_time">All time</option></select>}<select aria-label="Report format" value={format} onChange={(event) => setFormat(event.target.value)} className="h-10 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"><option value="pdf">PDF</option><option value="csv" disabled>CSV (not enabled)</option></select><button type="button" disabled={generating} onClick={submitGeneration} className="h-10 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white disabled:opacity-60">{generating ? 'Generating…' : 'Generate report'}</button></div>{generateError && <p className="mt-3 text-sm text-red-400">{generateError.message}</p>}</section>

    {latestReport && <section className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-[var(--text-muted)]">Generated report</p><p className="mt-1 font-medium">{latestReport.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{latestReport.reportNumber}</p></div>{latestReport.format === 'pdf' && <button type="button" onClick={() => downloadReportPdf(latestReport)} className="flex h-9 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-sm"><Download className="h-4 w-4" />PDF</button>}</div></section>}

    {loading ? <div className="h-72 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--card)]" /> : error ? <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6"><div className="flex gap-3"><AlertCircle className="h-5 w-5 text-red-400" /><div><h2 className="font-semibold">Reports unavailable</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{error.message}</p></div></div></div> : <article className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]"><tr><th className="px-4 py-3">Report</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Records</th><th className="px-4 py-3">Generated</th><th className="px-4 py-3"><span className="sr-only">Download</span></th></tr></thead><tbody>{reports.length ? reports.map((report) => <tr key={report.id} className="border-t border-[var(--border)]"><td className="px-4 py-3"><p className="font-medium">{report.title}</p><p className="text-xs text-[var(--text-muted)]">{report.reportNumber}</p></td><td className="px-4 py-3">{statusLabel(report.reportType)}</td><td className="px-4 py-3">{statusLabel(report.status)}</td><td className="px-4 py-3">{formatNumber(report.recordCount)}</td><td className="px-4 py-3 text-[var(--text-muted)]">{formatDateTime(report.generatedAt)}</td><td className="px-4 py-3">{report.format === 'pdf' && <button type="button" onClick={() => downloadReportPdf(report)} className="flex h-8 items-center gap-2 rounded-md border border-[var(--border)] px-2 text-xs"><Download className="h-3 w-3" />PDF</button>}</td></tr>) : <tr><td colSpan="6" className="px-4 py-12 text-center text-[var(--text-muted)]">No reports generated yet.</td></tr>}</tbody></table></div></article>}
  </div>
}
