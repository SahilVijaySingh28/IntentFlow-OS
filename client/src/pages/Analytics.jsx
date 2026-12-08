import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import { useAuthStore } from '../stores/authStore.js'
import { useUiStore } from '../stores/uiStore.js'
import { useIntentStore } from '../stores/intentStore.js'
import { useWorkspaceObservation, useWorkspaceRequest } from '../hooks/useWorkspaceState.js'
import { fetchInvestigation, fetchInvestigationResult } from '../services/investigation.service.js'
import { generateReport } from '../services/report.service.js'
import { getApiError } from '../services/api.js'
import { downloadReportCsv } from '../utils/reportExport.js'
import { formatDateTime, statusLabel } from '../utils/formatters.js'
import { canInvestigate, failureCodes, investigationFields, investigationInputError, investigationSearch,
  isInvestigationReference, periods, rank, readInvestigationQuery, reportTypes, segments, stockStates, types } from '../engine/investigationRoutes.js'
import InvestigationResult from '../components/analytics/InvestigationResult.jsx'

const control = 'min-w-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm disabled:opacity-50'
const labels = {
  failureCode: 'Failure code', customerId: 'Customer ID', productId: 'Product ID', category: 'Product category',
  stockStatus: 'Current inventory', city: 'Customer city', state: 'Customer state', customerStatus: 'Customer account',
  status: 'Order status', paymentStatus: 'Payment status', paymentMethod: 'Payment method', productStatus: 'Product status',
  range: 'Reporting period', startDate: 'Period start', endDate: 'Period end', previousRange: 'Comparison period',
  previousStartDate: 'Comparison start', previousEndDate: 'Comparison end', rankBy: 'Rank products by',
  segment: 'Customer segment', highValuePaise: 'High-value threshold (paise)', inactivityDays: 'Purchasing inactivity (days)',
  minAmountPaise: 'Minimum order value (paise)', maxAmountPaise: 'Maximum order value (paise)', limit: 'Detailed rows per table',
}
const optionLabels = (items) => Object.fromEntries(items.map((item) => [item, statusLabel(item)]))
const choices = {
  range: periods, previousRange: { '': 'Previous comparable period', ...periods }, rankBy: rank, stockStatus: stockStates, segment: segments,
  failureCode: optionLabels(failureCodes), customerStatus: optionLabels(['active', 'inactive']),
  productStatus: optionLabels(['active', 'inactive', 'discontinued']),
  status: optionLabels(['pending','confirmed','processing','shipped','delivered','failed','cancelled']),
  paymentStatus: optionLabels(['pending','paid','failed','refunded']),
  paymentMethod: optionLabels(['upi','card','net_banking','cash_on_delivery','wallet']),
}
const required = new Set(['range', 'rankBy'])
const dates = new Set(['startDate','endDate','previousStartDate','previousEndDate'])
const numbers = new Set(['inactivityDays','highValuePaise','minAmountPaise','maxAmountPaise','limit'])

function InvestigationFilters({ source, permissions, onApply }) {
  const initialType = canInvestigate(source.investigationType, permissions) ? source.investigationType : 'order_failure_impact'
  const [type, setType] = useState(initialType)
  const [draft, setDraft] = useState({
    range: 'last_30_days', rankBy: 'merchandiseSalesPaise', limit: 10, ...source.filters,
    previousRange: source.filters.previous?.range || '', previousStartDate: source.filters.previous?.startDate || '',
    previousEndDate: source.filters.previous?.endDate || '', ...(source.limit ? { limit: source.limit } : {}),
  })
  const [error, setError] = useState('')
  const fields = investigationFields(type, permissions).filter((key) => key !== 'asOf' &&
    (!['startDate', 'endDate'].includes(key) || draft.range === 'custom') &&
    (!['previousStartDate', 'previousEndDate'].includes(key) || draft.previousRange === 'custom'))
  function setValue(key, value) {
    setDraft((current) => ({ ...current, [key]: value }))
  }
  function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(fields.filter((key) => draft[key] !== undefined && draft[key] !== '')
      .map((key) => [key, typeof draft[key] === 'string' ? draft[key].trim() : draft[key]]))
    const { previousRange, previousStartDate, previousEndDate, ...filters } = data
    if (type === 'inventory_related_failures') filters.failureCode = 'INSUFFICIENT_STOCK'
    if (previousRange) filters.previous = { range: previousRange,
      ...(previousRange === 'custom' ? { startDate: previousStartDate, endDate: previousEndDate } : {}) }
    const next = { investigationType: type, filters, limit: draft.limit || 10 }
    const issue = investigationInputError(next)
    setError(issue || '')
    if (!issue) onApply(next)
  }
  return <form onSubmit={submit} className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-4" aria-label="Investigation filters">
    <label className="grid max-w-sm gap-1 text-sm font-medium">Investigation
      <select aria-label="Investigation" value={type} className={control} onChange={(event) => {
        setType(event.target.value)
        setDraft({ range: 'last_30_days', rankBy: 'merchandiseSalesPaise', limit: 10 })
      }}>{Object.entries(types).filter(([key]) => canInvestigate(key, permissions)).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
    </label>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[...fields, 'limit'].map((key) => <label className="grid min-w-0 gap-1 text-xs" key={key}>{labels[key]}
        {choices[key] ? <select aria-label={labels[key]} className={control} value={key === 'failureCode' && type === 'inventory_related_failures' ? 'INSUFFICIENT_STOCK' : draft[key] || ''}
          disabled={key === 'failureCode' && type === 'inventory_related_failures'} onChange={(event) => setValue(key, event.target.value)}>
          {!required.has(key) && !Object.hasOwn(choices[key], '') && <option value="">All</option>}
          {Object.entries(choices[key]).map(([value, display]) => <option key={value} value={value}>{display}</option>)}
        </select> : <input aria-label={labels[key]} className={control} type={dates.has(key) ? 'date' : numbers.has(key) ? 'number' : 'text'} value={draft[key] ?? ''}
          min={key === 'limit' ? 1 : key === 'inactivityDays' ? 7 : 0} max={key === 'limit' ? 20 : key === 'inactivityDays' ? 366 : undefined}
          maxLength={key.endsWith('Id') ? 24 : 80} onChange={(event) => setValue(key, event.target.value)} />}
      </label>)}
    </div>
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    <button className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white" type="submit">Run investigation</button>
  </form>
}

export default function Analytics() {
  const location = useLocation()
  const navigate = useNavigate()
  const permissions = useAuthStore((state) => state.permissions)
  const reference = new URLSearchParams(location.search).get('result')
  const current = readInvestigationQuery(location.search)
  const invalid = reference ? (!isInvestigationReference(reference) && 'Invalid investigation result reference.') :
    investigationInputError(current) || (!canInvestigate(current.investigationType, permissions, current.filters) && 'This investigation requires additional business-data permissions.')
  const [revision, setRevision] = useState(0)
  const live = useWorkspaceRequest(fetchInvestigation, current, { enabled: !reference && !invalid, revision })
  const saved = useWorkspaceRequest(fetchInvestigationResult, reference, { enabled: Boolean(reference && !invalid), revision })
  const request = reference ? saved : live
  const data = request.data
  const [reportState, setReportState] = useState(null)
  const report = reportState?.location === location.key ? reportState : null
  const canReport = permissions.includes('reports:generate') && permissions.includes('reports:read_own')
  const canDownload = permissions.includes('reports:download')
  useWorkspaceObservation('/analytics', {
    data: Boolean(data), error: request.error || (invalid ? { code: 'FORBIDDEN', message: invalid } : null), filters: {},
    investigationReference: data?.reference || null, investigationQuery: data?.query || null,
  })

  function apply(query) {
    const search = investigationSearch(query)
    if ('?' + search === location.search) setRevision((value) => value + 1)
    else navigate({ pathname: '/analytics', search })
  }

  async function createReport(format) {
    if (!data || report?.busy) return
    setReportState({ location: location.key, busy: true })
    try {
      const output = await generateReport({
        reportType: reportTypes[data.query.investigationType], format,
        filters: { investigation: data.query, ...(data.reference ? { snapshotRef: data.reference } : {}) },
      })
      if (format === 'csv') await downloadReportCsv(output)
      setReportState({ location: location.key, value: output })
    } catch (error) {
      setReportState({ location: location.key, error: getApiError(error).message })
    }
  }

  function ask() {
    useIntentStore.getState().setObjective('Export this investigation as CSV')
    useUiStore.getState().setIntentPaletteOpen(true)
  }

  return <div className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Business Analytics</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">Investigate recorded order failures, historical sales and current inventory.</p></div>
      <button className={control + ' inline-flex items-center gap-2'} type="button" onClick={() => setRevision((value) => value + 1)}><RotateCcw size={16} />Refresh view</button>
    </header>
    <InvestigationFilters key={location.key + (reference && data ? ':loaded' : '')} source={data?.query || current} permissions={permissions} onApply={apply} />
    {request.loading && <p role="status" className="text-sm text-[var(--text-muted)]">Loading investigation…</p>}
    {(request.error || invalid) && <p role="alert" className="rounded border border-red-500/30 p-3 text-sm text-red-400">{request.error?.message || invalid}</p>}
    {data && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{types[data.query.investigationType]}</h2>
          <p className="text-xs text-[var(--text-muted)]">{data.scope.label} · {data.scope.timezone} · {data.reference ? 'Verified snapshot' : 'Live analysis'} · {formatDateTime(data.generatedAt)}</p></div>
        <div className="flex flex-wrap gap-2">
          {canReport && <button type="button" className={control} disabled={report?.busy} onClick={() => createReport('pdf')}>{data.reference ? 'Generate PDF report' : 'Generate fresh PDF report'}</button>}
          {canReport && canDownload && <button type="button" className={control} disabled={report?.busy} onClick={() => createReport('csv')}>{data.reference ? 'Export CSV' : 'Export fresh CSV'}</button>}
          {canReport && canDownload && permissions.includes('intents:execute') && <button type="button" className={control} onClick={ask}>Ask IntentFlow</button>}
        </div>
      </div>
      {report?.error && <p role="alert" className="text-sm text-red-400">{report.error}</p>}
      {report?.busy && <p role="status" className="text-sm">Generating report…</p>}
      {report?.value && <p className="text-sm"><Link to={'/reports?reportId=' + report.value.id} className="text-indigo-500 underline">Open {report.value.reportNumber}</Link></p>}
      <InvestigationResult data={data} permissions={permissions} />
    </>}
  </div>
}
