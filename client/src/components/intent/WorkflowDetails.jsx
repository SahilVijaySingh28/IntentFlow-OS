import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePermissions } from '../../hooks/usePermissions.js'
import { fetchAuditEvents } from '../../services/audit.service.js'
import { fetchReconciliation } from '../../services/workflow.service.js'
import { getApiError } from '../../services/api.js'
import { formatDateTime, statusLabel } from '../../utils/formatters.js'

const button = 'rounded-md border border-[var(--border)] px-2 py-1.5 text-xs disabled:opacity-50'

function Dependencies({ plan }) {
  const steps = new Map(plan.map((step) => [step.stepId, step]))
  const levels = new Map()
  function level(step) {
    if (!levels.has(step.stepId)) levels.set(step.stepId, Math.max(0, ...step.dependsOn.filter((id) => steps.has(id)).map((id) => level(steps.get(id)) + 1)))
    return levels.get(step.stepId)
  }
  const columns = []
  for (const step of plan) (columns[level(step)] ??= []).push(step)
  const coordinates = new Map(columns.flatMap((column, index) =>
    column.map((step, row) => [step.stepId, { x: index * 180 + 8, y: row * 64 + 8 }])))
  return <div className="overflow-auto rounded border border-[var(--border)] p-2">
    <svg aria-label="Workflow dependencies" role="img" width={columns.length * 180} height={Math.max(1, ...columns.map((column) => column.length)) * 64}>
      {plan.flatMap((step) => step.dependsOn.filter((id) => coordinates.has(id)).map((id) => {
        const start = coordinates.get(id)
        const end = coordinates.get(step.stepId)
        return <path key={id + step.stepId} d={`M ${start.x + 150} ${start.y + 24} H ${start.x + 164} V ${end.y + 24} H ${end.x} m -4 -3 l 4 3 -4 3`} fill="none" className="stroke-indigo-500" />
      }))}
      {plan.map((step) => {
        const { x, y } = coordinates.get(step.stepId)
        return <g key={step.stepId}>
          <title>{step.description} · {statusLabel(step.status)}{step.dependsOn.length ? ` · depends on ${step.dependsOn.join(', ')}` : ''}</title>
          <rect x={x} y={y} width="150" height="48" rx="5" className="fill-[var(--surface)] stroke-[var(--border)]" />
          <text x={x + 6} y={y + 18} className="fill-[var(--text)] text-[10px]">{step.description.length > 25 ? `${step.description.slice(0, 24)}…` : step.description}</text>
          <text x={x + 6} y={y + 34} className="fill-[var(--text-muted)] text-[10px]">{statusLabel(step.status)}</text>
        </g>
      })}
    </svg>
  </div>
}

export default function WorkflowDetails({ workflow }) {
  const { hasPermission } = usePermissions()
  const canReadHistory = hasPermission('audit:read_all') || hasPermission('audit:read_own')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [reconciliation, setReconciliation] = useState(null)
  const [reconciliationError, setReconciliationError] = useState(null)
  const [busy, setBusy] = useState(false)
  const { id, status, completedSteps, metrics, revisions, plan } = workflow
  const reduction = (initial, current) => initial > 0 && current != null ? Math.round((initial - current) / initial * 100) : null

  useEffect(() => {
    if (!canReadHistory) return
    const controller = new AbortController()
    fetchAuditEvents({ workflowId: id, order: 'asc', limit: 50 }, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setData(result); setError(null) }
    }).catch((reason) => { if (!controller.signal.aborted) setError(getApiError(reason)) })
    return () => controller.abort()
  }, [id, status, completedSteps, metrics?.retryCount, workflow.planVersion, canReadHistory])

  async function inspectAttempt() {
    setBusy(true)
    setReconciliationError(null)
    try { setReconciliation(await fetchReconciliation(id)) }
    catch (reason) { setReconciliationError(getApiError(reason)) }
    finally { setBusy(false) }
  }

  return <div className="mt-4 space-y-4 text-sm">
    {workflow.canReconcile && <section className="space-y-2 rounded border border-amber-500/40 p-3">
      <h3 className="font-semibold">Write outcome uncertain</h3>
      <p>Inspect the attempted change and current record before deciding how to proceed.</p>
      <button type="button" className={button} disabled={busy} onClick={inspectAttempt}>Check current record</button>
      {reconciliationError && <p role="alert">{reconciliationError.message}</p>}
      {reconciliation && <>
        <p>The workflow’s effect is unknown. Current record checked {formatDateTime(reconciliation.observedAt)}.</p>
        {[['Attempted', reconciliation.attempted], ['Previous', reconciliation.previous], ['Expected', reconciliation.expected], ['Observed', reconciliation.observed]]
          .filter(([, values]) => values).map(([label, values]) => <details key={label} open={label === 'Observed'}><summary>{label}</summary><pre className="overflow-auto text-xs">{JSON.stringify(values, null, 2)}</pre></details>)}
      </>}
    </section>}
    {plan.length > 0 && <section className="space-y-2"><h3 className="font-semibold">Dependencies</h3><Dependencies plan={plan} /></section>}
    {metrics && <section className="space-y-2"><h3 className="font-semibold">Workflow metrics</h3>
      <dl className="grid grid-cols-2 gap-2">
        {[
          ['Interpretation', metrics.interpretationDurationMs, ' ms'], ['Planning', metrics.planningDurationMs, ' ms'],
          ['Execution', metrics.executionDurationMs, ' ms'], ['Browser', metrics.browserDurationMs, ' ms'],
          ['Elapsed', metrics.totalDurationMs, ' ms'], ['Actions completed', metrics.executedActionCount],
          ['Candidate actions', metrics.initialCandidateStepCount], ['Planned actions', metrics.optimizedPlanStepCount],
          ['Estimated cost before optimization', metrics.initialEstimatedCost], ['Estimated plan cost', metrics.optimizedEstimatedCost],
          ['Action reduction', reduction(metrics.initialCandidateStepCount, metrics.optimizedPlanStepCount), '%'],
          ['Estimated cost reduction', reduction(metrics.initialEstimatedCost, metrics.optimizedEstimatedCost), '%'],
          ['Reused facts', metrics.reusedFacts], ['Retries', metrics.retryCount], ['Replans', metrics.replanCount], ['Resumptions', metrics.resumeCount],
          ['Search candidates', metrics.candidateActionCount], ['Search states', metrics.expandedStates],
          ['Search duration', metrics.searchDurationMs, ' ms'],
          ['Peak concurrent reads', metrics.maxObservedReadConcurrency],
        ].filter(([, value]) => value != null).map(([label, value, unit]) => <div key={label} className="rounded border border-[var(--border)] p-2 text-xs"><dt className="text-[var(--text-muted)]">{label}</dt><dd>{value}{unit}</dd></div>)}
      </dl>
      {metrics.searchTerminationReason && metrics.searchTerminationReason !== 'not_applicable' && <p className="text-xs text-[var(--text-muted)]">
        Read-plan search: {metrics.optimalityEstablished ? 'minimum registered cost established for the bounded read segment' : 'feasible fallback plan; minimum cost unproven'}
        {metrics.fallbackUsed ? ` (${metrics.searchTerminationReason})` : ''}.
      </p>}
      {metrics.removedRedundantActions?.length > 0 && <p className="text-xs">Removed repeated actions · {metrics.removedRedundantActions.join(', ')}</p>}
      {revisions?.map((revision) => <p key={revision.to} className="text-xs">{revision.reason === 'quantity_corrected'
        ? `Plan ${revision.to}: quantity changed from ${revision.previousQuantity} to ${revision.quantity}. Previous approval invalidated.`
        : revision.reason === 'objective_corrected'
          ? `Plan ${revision.to}: ${revision.field} changed to ${revision.value}. ${revision.approvalInvalidated ? 'Previous approval invalidated.' : 'Plan regenerated.'}`
        : `Plan ${revision.to} refreshed ${revision.invalidatedStepId} using ${revision.newStepId}. ${revision.preservedCompleted} completed steps preserved.`}</p>)}
    </section>}
    {canReadHistory && <section className="space-y-2">
      <div className="flex justify-between gap-2"><h3 className="font-semibold">Timeline</h3><Link className="text-xs text-indigo-500" to={`/action-history?workflowId=${id}`}>View all events</Link></div>
      {error && <p role="alert">{error.message}</p>}
      {data && <ol className="space-y-2 border-l border-[var(--border)] pl-3 text-xs">
        {data.events.map((event) => <li key={event.id}><strong>{statusLabel(event.eventType)}</strong>{event.stepId ? ` · ${event.stepId}` : ''}
          <p className="text-[var(--text-muted)]">{formatDateTime(event.createdAt)}{event.errorCode ? ` · ${event.errorCode}` : ''}</p></li>)}
      </ol>}
    </section>}
  </div>
}
