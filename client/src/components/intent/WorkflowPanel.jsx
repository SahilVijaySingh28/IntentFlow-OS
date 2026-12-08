import { useState } from 'react'
import { formatDateTime, formatNumber, formatPaise, statusLabel } from '../../utils/formatters.js'

const neutralButton = 'rounded-md border border-[var(--border)] px-3 py-2 text-xs disabled:opacity-50'
const primaryButton = 'rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50'

function Confirmation({ confirmation }) {
  if (!confirmation || !['pending', 'approved'].includes(confirmation.status)) return null
  return (
    <section className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <h3 className="font-semibold">{confirmation.status === 'approved' ? 'Approved change' : 'Review this change'}</h3>
      {confirmation.preview.map(({ stepId, preview, parameters }) => (
        <div key={stepId} className="mt-2 space-y-1">
          {preview.productId ? (
            <>
              <p>{preview.productName} ({preview.sku})</p>
              <p>Stock changes from {formatNumber(preview.currentStock)} to {formatNumber(preview.proposedStock)} units.</p>
              <p>{statusLabel(preview.operation)} {preview.operation === 'set' ? 'to' : 'by'} {formatNumber(preview.quantity)} units requested.</p>
            </>
          ) : preview.resource?.type === 'customer' ? (
            <>
              <p>{preview.resource.id ? 'Update customer profile' : 'Create an active customer profile'}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {preview.proposed.changedFields?.map((field) => <div className="contents" key={field}>
                  <dt className="capitalize text-[var(--text-muted)]">{field}</dt>
                  <dd className="break-all">{preview.before[field] == null ? '' : preview.before[field] + ' → '}{parameters[field] ?? 'Clear field'}</dd>
                </div>)}
              </dl>
              {preview.proposed.status && preview.resource.id && <p>Existing orders and user accounts are preserved.</p>}
              {parameters.reason && <p>Reason: {parameters.reason}</p>}
            </>
          ) : (
            <>
              <p>Order {preview.orderNumber} changes from {statusLabel(preview.currentStatus)} to {statusLabel(preview.proposedStatus)}.</p>
              <p>Payment is {statusLabel(preview.paymentStatus)}.</p>
              {preview.reason && <p>{preview.reason}. {preview.consequences}</p>}
            </>
          )}
          <p className="text-xs text-[var(--text-muted)]">{(preview.recordVersion ?? preview.resource?.version) != null && <>Record version {preview.recordVersion ?? preview.resource?.version} · </>}Expires {formatDateTime(confirmation.expiresAt)}</p>
        </div>
      ))}
    </section>
  )
}

function Result({ step, data }) {
  const summary = step.resultSummary?.summary
  const compared = data?.result?.products
  const filters = data?.result?.filters
  const pending = step.resultSummary?.pendingCommand
  if (pending) return <p className="text-xs">Pending browser command <code>{pending.command}</code>{pending.parameters?.route && <> for {pending.parameters.route}</>}</p>
  if (step.resultSummary?.browserVerified) return <p className="text-xs text-emerald-500">{step.resultSummary.observedState?.downloadInitiated ? 'Report download initiated' : 'Browser state verified'}</p>
  if (!summary) return null
  return (
    <div className="space-y-1 text-xs">
      <p className="text-emerald-500">Verified</p>
      {summary.totalMatchingOrders != null && <p>{formatNumber(summary.totalMatchingOrders)} matching orders{filters?.status && ` · ${statusLabel(filters.status)}`}{filters?.range && ` · ${statusLabel(filters.range)}`}</p>}
      {summary.totalFailed != null && <p>{formatNumber(summary.totalFailed)} failed orders out of {formatNumber(summary.totalOrders)}</p>}
      {summary.totalMatchingProducts != null && <p>{formatNumber(summary.totalMatchingProducts)} matching products</p>}
      {summary.totalMatchingCustomers != null && <p>{formatNumber(summary.totalMatchingCustomers)} matching customers</p>}
      {summary.realizedSalesPaise != null && <p>{formatPaise(summary.realizedSalesPaise)} in realized sales</p>}
      {summary.changedFields && summary.customerCode && <p>{summary.customerCode} · saved version {summary.recordVersion}</p>}
      {step.actionId === 'inventory.compare' && compared && <p>{compared.map((item) => item.name).join(', ')}. Highest stock {formatNumber(summary.highestStock)}. Lowest price {formatPaise(summary.lowestPricePaise)}. {compared.filter((item) => ['low_stock', 'out_of_stock'].includes(item.stockClassification)).length} at low or zero stock.</p>}
      {summary.updatedStock != null && <p>{summary.productName} ({summary.sku}) · stock updated from {summary.previousStock} to {summary.updatedStock} units · version {summary.recordVersion}</p>}
      {summary.reportId && <p>Report {summary.reportNumber} · {statusLabel(summary.reportType)}{summary.range && ` · ${summary.range}`} · {summary.recordCount} records{summary.generatedAt && ` · ${formatDateTime(summary.generatedAt)}`}</p>}
      {data && (
        <details>
          <summary className="cursor-pointer text-[var(--text-muted)]">View verified result</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded bg-[var(--card)] p-2">{JSON.stringify(data.result, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}

export default function WorkflowPanel({ workflow, busy, error, onConfirm, onExecute, onCancel, onRefresh, onClarify, onResume }) {
  const { plan, metrics, clarification } = workflow
  const [answer, setAnswer] = useState('')
  const refreshRequired = workflow.refreshConfirmation || ['CONFIRMATION_EXPIRED', 'CONFIRMATION_STATE_CHANGED'].includes(error?.code)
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
      {workflow.cancellationRequestedAt && workflow.status === 'running' && <p role="status" className="text-xs">Cancellation requested. Waiting for the current action to finish.</p>}
      {workflow.status === 'awaiting_clarification' && clarification && <div className="space-y-2 rounded-md border border-[var(--border)] p-3">
        <h4 className="text-sm font-medium">{clarification.question}</h4>
        <p className="text-xs text-[var(--text-muted)]">{clarification.answerHint}</p>
        {clarification.choices?.length > 0 && <ul className="space-y-1 text-xs">
          {clarification.choices.map((choice) => <li key={choice.customerCode || choice.sku || choice.reportNumber}><button type="button" className={neutralButton} onClick={() => setAnswer(choice.customerCode || choice.sku || choice.reportNumber)}>
            {choice.name || choice.title} · {choice.customerCode || choice.sku || choice.reportNumber} · {choice.customerCode ? `${choice.city}, ${choice.state}` : choice.sku ? `${choice.category} · ${choice.status}` : `${choice.reportType} · ${choice.format}`}
          </button></li>)}
        </ul>}
        {workflow.canClarify && clarification.kind !== 'unsupported' && <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (answer.trim()) onClarify(answer.trim()) }}>
          <input aria-label="Clarification answer" value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={240} className="min-w-40 flex-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 text-sm" />
          <button type="submit" className={primaryButton} disabled={busy || !answer.trim()}>Continue workflow</button>
        </form>}
      </div>}
      <Confirmation confirmation={workflow.confirmation} />
      {clarification?.resolved && <p className="text-xs">Already provided: {Object.entries(clarification.resolved).map(([field, value]) => `${field}: ${value}`).join(', ')}.</p>}
      <ol className="space-y-2">
        {plan.map((step, index) => (
          <li key={step.stepId} className="space-y-1 rounded-md border border-[var(--border)] p-2">
            <p className="text-sm font-medium">{index + 1}. {step.description}</p>
            {step.condition && <p className="text-xs">Condition: stock {({ lt: 'below', lte: 'at most', gt: 'above', gte: 'at least', eq: 'equal to', neq: 'different from' })[step.condition.predicate.operator]} {step.condition.predicate.value} units.</p>}
            {step.resultSummary?.condition && <p className="text-xs">Observed stock: {step.resultSummary.condition.observed} units. {step.resultSummary.condition.met ? 'Condition met.' : 'Condition not met; this action was skipped.'}</p>}
            <p className="text-xs text-[var(--text-muted)]">{statusLabel(step.status)}
              {step.dependsOn?.length > 0 && ` · requires ${step.dependsOn.map((id) => `step ${plan.findIndex((item) => item.stepId === id) + 1}`).join(', ')}`}
            </p>
            {step.requiredPermissions?.length > 0 && <p className="text-xs text-[var(--text-muted)]">{step.requiredPermissions.join(', ')}</p>}
            {step.nextRetryAt && <p className="text-xs">Retry scheduled for {formatDateTime(step.nextRetryAt)}</p>}
            {step.attempts > 1 && <p className="text-xs">{step.attempts} attempts</p>}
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
        {(workflow.canResume || refreshRequired && error && ['CONFIRMATION_EXPIRED', 'CONFIRMATION_STATE_CHANGED'].includes(error.code)) && <button type="button" className={primaryButton} disabled={busy} onClick={() => onResume(refreshRequired)}>{refreshRequired ? 'Refresh confirmation' : 'Resume workflow'}</button>}
        {workflow.canConfirm && !refreshRequired && (
          <>
            <button type="button" disabled={busy} className={neutralButton} onClick={() => onConfirm('reject')}>Reject</button>
            <button type="button" disabled={busy} className={primaryButton} onClick={() => onConfirm('approve')}>Approve change</button>
          </>
        )}
        {workflow.canExecute && !refreshRequired && <button type="button" disabled={busy} className={primaryButton} onClick={onExecute}>{workflow.confirmation?.status === 'approved' ? 'Execute approved change' : 'Execute workflow'}</button>}
        {busy && <span role="status" className="py-2 text-xs text-[var(--text-muted)]">Working…</span>}
      </div>
    </section>
  )
}
