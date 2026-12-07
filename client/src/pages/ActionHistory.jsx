import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { usePermissions } from '../hooks/usePermissions.js'
import { fetchAuditEvents } from '../services/audit.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime, statusLabel } from '../utils/formatters.js'

const control = 'rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm disabled:opacity-50'
const events = [
  'intent_received', 'intent_interpreted', 'workflow_planned', 'workflow_optimized', 'permission_allowed', 'permission_denied',
  'clarification_requested', 'clarification_received', 'confirmation_requested', 'confirmation_received', 'confirmation_expired',
  'action_started', 'action_completed', 'action_failed', 'action_retry_scheduled', 'action_retried',
  'frontend_command_issued', 'frontend_command_acknowledged', 'workflow_replanned', 'workflow_resumed', 'recovery_started',
  'uncertain_mutation_detected', 'cancellation_requested', 'state_verified', 'verification_failed',
  'workflow_completed', 'workflow_partially_completed', 'workflow_failed', 'workflow_cancelled',
]

export default function ActionHistory() {
  const [search, setSearch] = useSearchParams()
  const { hasPermission } = usePermissions()
  const all = hasPermission('audit:read_all')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [active, setActive] = useState(null)
  const page = Number(search.get('page')) || 1
  const fields = ['source', 'status', 'eventType', 'actionId', 'workflowId', 'startDate', 'endDate', ...(all ? ['userId'] : [])]
  const query = search.toString()

  useEffect(() => {
    const controller = new AbortController()
    const params = Object.fromEntries(new URLSearchParams(query))
    fetchAuditEvents({ ...params, page, limit: 20 }, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setData(result); setError(null) }
    }).catch((reason) => { if (!controller.signal.aborted) { setData(null); setError(getApiError(reason)) } })
    return () => controller.abort()
  }, [query, page])

  function applyFilters(event) {
    event.preventDefault()
    const values = [...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)
    setActive(null)
    setSearch(values)
  }

  function goToPage(value) {
    setSearch((current) => {
      const next = new URLSearchParams(current)
      next.set('page', value)
      return next
    })
  }

  return <div className="space-y-4">
    <h1 className="text-2xl font-semibold">Action History</h1>
    <form key={fields.map((field) => search.get(field)).join('|')} onSubmit={applyFilters} className="flex flex-wrap items-end gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
      {[
        ['source', 'Source', ['manual', 'intent', 'system']],
        ['status', 'Status', ['started', 'completed', 'failed', 'denied', 'cancelled', 'skipped']],
        ['eventType', 'Event', events],
      ].map(([key, label, values]) => <label key={key} className="grid gap-1 text-xs">{label}
        <select className={control} name={key} defaultValue={search.get(key) || ''}><option value="">All</option>
          {values.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
        </select></label>)}
      {[
        ['actionId', 'Action ID', 'text'], ['workflowId', 'Workflow ID', 'text'],
        ['startDate', 'Start date', 'date'], ['endDate', 'End date', 'date'], ...(all ? [['userId', 'User ID', 'text']] : []),
      ].map(([key, label, type]) => <label key={key} className="grid gap-1 text-xs">{label}
        <input type={type} name={key} defaultValue={search.get(key) || ''} className={`${control} w-32`} />
      </label>)}
      <button type="submit" className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white">Apply filters</button>
      <button type="button" className={control} onClick={() => { setActive(null); setSearch({}) }}>Clear</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-500">{error.message}</p>}
    {!data && !error && <p role="status" className="text-sm">Loading action history…</p>}
    {data && <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card)]">
      <table className="w-full min-w-[680px] text-left text-sm">
        <thead className="bg-[var(--surface)] text-xs"><tr>{['Time', 'Event', 'Action', 'Source', 'Status', 'Details'].map((label) => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
        <tbody>{data.events.map((entry) => <tr key={entry.id} className="border-t border-[var(--border)]">
          <td className="p-3">{formatDateTime(entry.createdAt)}</td><td className="p-3">{statusLabel(entry.eventType)}</td><td className="p-3">{entry.actionId}</td>
          <td className="p-3">{statusLabel(entry.source)}</td><td className="p-3">{statusLabel(entry.status)}</td>
          <td className="p-3"><button type="button" className={control} onClick={() => setActive(entry)}>View</button></td>
        </tr>)}</tbody>
      </table>
      {!data.events.length && <p className="p-4 text-sm">No actions match these filters.</p>}
      <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] p-3 text-sm">
        <span>Page {page} of {data.pagination.totalPages || 1}</span>
        <button type="button" className={control} disabled={page <= 1} onClick={() => goToPage(page - 1)}>Previous</button>
        <button type="button" className={control} disabled={page >= data.pagination.totalPages} onClick={() => goToPage(page + 1)}>Next</button>
      </div>
    </div>}
    {active && <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60" onMouseDown={(event) => { if (event.currentTarget === event.target) setActive(null) }}>
      <aside role="dialog" aria-modal="true" aria-labelledby="audit-detail" className="h-full w-full max-w-lg space-y-3 overflow-y-auto border-l border-[var(--border)] bg-[var(--card)] p-5">
        <div className="flex items-start justify-between gap-2"><h2 id="audit-detail" className="text-lg font-semibold">{statusLabel(active.eventType)}</h2><button type="button" className={control} onClick={() => setActive(null)}>Close</button></div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {[
            ['Action', active.actionId], ['Source', statusLabel(active.source)], ['Status', statusLabel(active.status)],
            ['Recorded', formatDateTime(active.createdAt)], ['User ID', active.userId], ['Step', active.stepId], ['Plan version', active.planVersion],
            ['Attempt', active.attempt || null], ['Duration', active.durationMs != null ? `${active.durationMs} ms` : null], ['Error code', active.errorCode],
          ].filter(([, value]) => value != null).map(([label, value]) => <div key={label} className="contents"><dt className="text-[var(--text-muted)]">{label}</dt><dd>{value}</dd></div>)}
        </dl>
        {active.workflowId && <Link className="text-sm text-indigo-500" to={`/workflows?workflow=${active.workflowId}`}>View workflow</Link>}
        {[['Inputs', active.input], ['Results', active.output], ['Permission', active.permission], ['Verification', active.verification]]
          .filter(([, value]) => value && Object.keys(value).length).map(([label, value]) => <details key={label}><summary className="cursor-pointer text-sm">{label}</summary><pre className="mt-1 overflow-auto rounded bg-[var(--surface)] p-2 text-xs">{JSON.stringify(value, null, 2)}</pre></details>)}
      </aside>
    </div>}
  </div>
}
