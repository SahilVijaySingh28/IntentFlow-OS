import { formatDateTime, formatNumber, statusLabel } from '../../utils/formatters.js'

const neutralButton = 'rounded-md border border-[var(--border)] px-3 py-2 text-xs disabled:opacity-50'
const primaryButton = 'rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50'

function Confirmation({ confirmation }) {
  if (!confirmation || !['pending', 'approved'].includes(confirmation.status)) return null
  return (
    <section className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <h3 className="font-semibold">{confirmation.status === 'approved' ? 'Approved change' : 'Review this change'}</h3>
      {confirmation.preview.map(({ stepId, preview }) => (
        <div key={stepId} className="mt-2 space-y-1">
          {preview.productId ? (
            <>
              <p>{preview.productName} ({preview.sku})</p>
              <p>Stock changes from {formatNumber(preview.currentStock)} to {formatNumber(preview.proposedStock)} units.</p>
              <p>{statusLabel(preview.operation)} {preview.operation === 'set' ? 'to' : 'by'} {formatNumber(preview.quantity)} units requested.</p>
            </>
          ) : (
            <>
              <p>Order {preview.orderNumber} changes from {statusLabel(preview.currentStatus)} to {statusLabel(preview.proposedStatus)}.</p>
              <p>Payment is {statusLabel(preview.paymentStatus)}.</p>
              {preview.reason && <p>{preview.reason}. {preview.consequences}</p>}
            </>
          )}
          <p className="text-xs text-[var(--text-muted)]">Record version {preview.recordVersion} · expires {formatDateTime(confirmation.expiresAt)}</p>
        </div>
      ))}
    </section>
  )
}

function Result({ step, data }) {
  const summary = step.resultSummary?.summary
  const pending = step.resultSummary?.pendingCommand
  if (pending) return <p className="text-xs">Pending browser command <code>{pending.command}</code>{pending.parameters?.route && <> for {pending.parameters.route}</>}</p>
  if (step.resultSummary?.browserVerified) return <p className="text-xs text-emerald-500">{step.resultSummary.observedState?.downloadInitiated ? 'PDF download initiated' : 'Browser state verified'}</p>
  if (!summary) return null
  return (
    <div className="space-y-1 text-xs">
      <p className="text-emerald-500">Verified</p>
      {summary.totalMatchingOrders != null && <p>{formatNumber(summary.totalMatchingOrders)} matching orders</p>}
      {summary.totalFailed != null && <p>{formatNumber(summary.totalFailed)} failed orders out of {formatNumber(summary.totalOrders)}</p>}
      {summary.totalMatchingProducts != null && <p>{formatNumber(summary.totalMatchingProducts)} matching products</p>}
      {summary.productCount != null && <p>{summary.productCount} products compared · highest stock {formatNumber(summary.highestStock)}</p>}
      {summary.updatedStock != null && <p>Stock updated from {summary.previousStock} to {summary.updatedStock} units</p>}
      {summary.reportId && <p>Report {summary.reportNumber} · {summary.recordCount} records</p>}
      {data && (
        <details>
          <summary className="cursor-pointer text-[var(--text-muted)]">View verified result</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded bg-[var(--card)] p-2">{JSON.stringify(data.result, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}

export default function WorkflowPanel({ workflow, busy, error, onConfirm, onExecute, onCancel, onRefresh }) {
  const { plan, metrics } = workflow
  return (
    <section aria-label="Workflow plan" className="space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
      <header className="flex flex-wrap justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Workflow plan</h3>
          <p role="status" className="text-xs text-[var(--text-muted)]">{statusLabel(workflow.status)} · {workflow.completedSteps}/{workflow.totalSteps} steps completed</p>
        </div>
        {metrics?.optimizedEstimatedCost != null && (
          <p className="text-xs text-[var(--text-muted)]">Estimated cost {metrics.optimizedEstimatedCost}{metrics.reusedFacts > 0 && ` · ${metrics.reusedFacts} reused results`}</p>
        )}
      </header>
      {workflow.status === 'awaiting_client' && <p className="text-xs text-[var(--text-muted)]">Waiting for the browser to verify the requested workspace.</p>}
      {workflow.auditIncomplete && <p role="alert" className="text-xs text-amber-500">Some audit events could not be stored.</p>}
      <Confirmation confirmation={workflow.confirmation} />
      <ol className="space-y-2">
        {plan.map((step, index) => (
          <li key={step.stepId} className="space-y-1 rounded-md border border-[var(--border)] p-2">
            <p className="text-sm font-medium">{index + 1}. {step.description}</p>
            <p className="text-xs text-[var(--text-muted)]">{statusLabel(step.status)}
              {step.dependsOn?.length > 0 && ` · requires ${step.dependsOn.map((id) => `step ${plan.findIndex((item) => item.stepId === id) + 1}`).join(', ')}`}
            </p>
            {step.requiredPermissions?.length > 0 && <p className="text-xs text-[var(--text-muted)]">{step.requiredPermissions.join(', ')}</p>}
            {step.error && <p className="text-xs text-red-500">{step.error.message}</p>}
            {step.status === 'uncertain' && step.writeAttempt && <pre className="overflow-auto text-xs">{JSON.stringify(step.writeAttempt, null, 2)}</pre>}
            <Result step={step} data={workflow.stepResults?.[step.stepId]} />
          </li>
        ))}
      </ol>
      {(error || workflow.error) && <p role="alert" className="text-sm text-red-500">{(error || workflow.error).message}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {(error || workflow.status === 'running') && <button type="button" disabled={busy} className={neutralButton} onClick={onRefresh}>Refresh workflow</button>}
        {workflow.canCancel && <button type="button" disabled={busy} className={neutralButton} onClick={onCancel}>Cancel workflow</button>}
        {workflow.canConfirm && (
          <>
            <button type="button" disabled={busy} className={neutralButton} onClick={() => onConfirm('reject')}>Reject</button>
            <button type="button" disabled={busy} className={primaryButton} onClick={() => onConfirm('approve')}>Approve change</button>
          </>
        )}
        {workflow.canExecute && <button type="button" disabled={busy} className={primaryButton} onClick={onExecute}>{workflow.confirmation?.status === 'approved' ? 'Execute approved change' : 'Execute workflow'}</button>}
        {busy && <span role="status" className="py-2 text-xs text-[var(--text-muted)]">Working…</span>}
      </div>
    </section>
  )
}
