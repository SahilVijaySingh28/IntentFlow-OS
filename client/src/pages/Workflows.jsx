import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import WorkflowDetails from '../components/intent/WorkflowDetails.jsx'
import WorkflowPanel from '../components/intent/WorkflowPanel.jsx'
import { useAuthStore } from '../stores/authStore.js'
import { useIntentStore } from '../stores/intentStore.js'
import { useUiStore } from '../stores/uiStore.js'
import { usePermissions } from '../hooks/usePermissions.js'
import { useWorkflowStore } from '../stores/workflowStore.js'
import { useWorkspaceObservation } from '../hooks/useWorkspaceState.js'
import { fetchWorkflows, fetchWorkflow, confirmWorkflow, executeWorkflow, cancelWorkflow, clarifyWorkflow, resumeWorkflow } from '../services/workflow.service.js'
import { getApiError } from '../services/api.js'
import { formatDateTime, statusLabel } from '../utils/formatters.js'

const filters = ['pending', 'running', 'awaiting_clarification', 'awaiting_confirmation', 'awaiting_client', 'completed', 'partially_completed', 'failed', 'uncertain', 'cancelled']
const buttonClass = 'rounded-md border border-[var(--border)] px-3 py-2 text-xs disabled:opacity-50'

export default function Workflows() {
  const account = useAuthStore((state) => state.user?.id)
  return <WorkflowHistory key={account} />
}

function WorkflowHistory() {
  const { hasPermission } = usePermissions()
  const reuse = useIntentStore((state) => state.reuse)
  const openPalette = useUiStore((state) => state.setIntentPaletteOpen)
  const [search, setSearch] = useSearchParams()
  const workflowId = search.get('workflow')
  const status = search.get('status') || ''
  const page = Math.max(1, Number(search.get('page')) || 1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [listVersion, refresh] = useState(0)
  const [loadedDetail, setDetail] = useState(null)
  const [detailError, setDetailError] = useState(null)
  const [busy, setBusy] = useState(false)
  const actions = useRef(null)
  const tracked = useWorkflowStore((state) => state.workflow)
  const loaded = loadedDetail?.id === workflowId ? loadedDetail : null
  const detail = tracked?.id === workflowId && (!loaded || new Date(tracked.updatedAt) > new Date(loaded.updatedAt)) ? tracked : loaded
  useWorkspaceObservation('/workflows', { data: Boolean(data), error })

  function updateSearch(changes) {
    setSearch((current) => {
      const next = new URLSearchParams(current)
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    })
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchWorkflows({ page, limit: 20, status }, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setData(result); setError(null) }
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(getApiError(reason))
    })
    return () => controller.abort()
  }, [page, status, listVersion])

  useEffect(() => {
    if (!workflowId) return
    const controller = new AbortController()
    fetchWorkflow(workflowId, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setDetail(result); setDetailError(null) }
    }).catch((reason) => {
      if (!controller.signal.aborted) setDetailError(getApiError(reason))
    })
    return () => { controller.abort(); actions.current?.abort(); actions.current = null }
  }, [workflowId])

  useEffect(() => {
    if (detail?.status !== 'running' || busy) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetchWorkflow(detail.id, controller.signal).then((result) => {
        if (!controller.signal.aborted) {
          setDetail(result)
          if (result.status !== 'running') refresh((value) => value + 1)
        }
      }).catch((reason) => {
        if (!controller.signal.aborted) setDetailError(getApiError(reason))
      })
    }, 1800)
    return () => { clearTimeout(timer); controller.abort() }
  }, [busy, detail])

  async function perform(operation, track = false) {
    if (actions.current || !detail) return
    const controller = new AbortController()
    actions.current = controller
    setBusy(true)
    setDetailError(null)
    try {
      const result = await operation(detail, controller.signal)
      if (!controller.signal.aborted) {
        setDetail(result)
        refresh((value) => value + 1)
        if (track && (result.canRunBrowserCommands || result.continuationPending)) useWorkflowStore.getState().track(result)
      }
    } catch (reason) {
      if (!controller.signal.aborted) setDetailError(getApiError(reason))
    } finally {
      if (actions.current === controller) {
        actions.current = null
        setBusy(false)
      }
    }
  }

  function openWorkflow(id) {
    setDetailError(null)
    setBusy(false)
    updateSearch({ workflow: id })
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">Workflows</h1>
        <div className="flex items-center gap-2">
          <select aria-label="Filter workflows by status" className="rounded-md border border-[var(--border)] bg-[var(--card)] p-2 text-sm" value={status} onChange={(event) => updateSearch({ status: event.target.value, page: null })}>
            <option value="">All statuses</option>
            {filters.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}
          </select>
          <button type="button" onClick={() => refresh((value) => value + 1)} className={buttonClass} aria-label="Refresh workflows"><RefreshCw className="h-4 w-4" /></button>
        </div>
      </header>
      {error && <p role="alert" className="text-sm text-red-500">{error.message}</p>}
      {!data && !error && <p role="status" className="text-sm">Loading workflows…</p>}
      {data && <article className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-[var(--surface)] text-xs text-[var(--text-muted)]">
              <tr>{['Objective', 'Status', 'Steps', 'Created', 'Execution time'].map((title) => <th key={title} className="px-4 py-3">{title}</th>)}<th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {data.workflows.map((workflow) => <tr key={workflow.id} className="border-t border-[var(--border)]">
                <td className="px-4 py-3 font-medium">{workflow.originalIntent}</td>
                <td className="px-4 py-3">{statusLabel(workflow.status)}</td>
                <td className="px-4 py-3">{workflow.completedSteps}/{workflow.totalSteps}</td>
                <td className="px-4 py-3">{formatDateTime(workflow.createdAt)}</td>
                <td className="px-4 py-3">{workflow.metrics?.executionDurationMs > 0 ? `${workflow.metrics.executionDurationMs} ms` : '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    {hasPermission('intents:execute') && workflow.originalIntent && workflow.originalIntent !== 'Customer objective' && (
                      <button type="button" className="rounded-lg px-3 py-2 font-semibold text-[var(--accent)] hover:bg-[var(--tint)]"
                        onClick={() => { reuse(workflow.originalIntent); openPalette(true) }}>Reuse</button>
                    )}
                    <button type="button" className={buttonClass} onClick={() => openWorkflow(workflow.id)}>View</button>
                  </div>
                </td>
              </tr>)}
              {!data.workflows.length && <tr><td colSpan="6" className="px-4 py-10 text-center text-[var(--text-muted)]">No workflows match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] p-3 text-xs">
          <span>Page {page} of {data.pagination.totalPages || 1}</span>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={page <= 1} onClick={() => updateSearch({ page: page - 1 })}>Previous</button>
            <button type="button" className={buttonClass} disabled={page >= data.pagination.totalPages} onClick={() => updateSearch({ page: page + 1 })}>Next</button>
          </div>
        </div>
      </article>}
      {workflowId && <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60" onMouseDown={(event) => { if (event.target === event.currentTarget) openWorkflow(null) }}>
        <aside role="dialog" aria-modal="true" aria-labelledby="workflow-detail-title" className="h-full w-full max-w-xl overflow-y-auto border-l border-[var(--border)] bg-[var(--card)] p-5">
          <div className="mb-4 flex justify-between gap-2">
            <h2 id="workflow-detail-title" className="text-lg font-semibold">{detail?.originalIntent || 'Workflow details'}</h2>
            <button type="button" onClick={() => openWorkflow(null)} className={buttonClass}>Close</button>
          </div>
          {detail ? <WorkflowPanel key={`panel:${detail.id}`} workflow={detail} busy={busy} error={detailError}
            onRefresh={() => perform((item, signal) => fetchWorkflow(item.id, signal))}
            onExecute={() => perform((item, signal) => executeWorkflow(item.id, item.planVersion, signal), true)}
            onCancel={() => perform((item, signal) => cancelWorkflow(item.id, signal))}
            onClarify={(answer) => perform((item, signal) => clarifyWorkflow(item.id, { clarificationId: item.clarification.id, planVersion: item.planVersion, answer }, signal), true)}
            onResume={(refreshConfirmation) => perform((item, signal) => resumeWorkflow(item.id, { planVersion: item.planVersion, refreshConfirmation }, signal), true)}
            onConfirm={(decision) => perform((item, signal) => confirmWorkflow(item.id, { confirmationId: item.confirmation.id, planVersion: item.planVersion, decision }, signal))}
          /> : detailError ? <p role="alert" className="text-sm text-red-500">{detailError.message}</p> : <p role="status" className="text-sm">Loading workflow…</p>}
          {detail && <WorkflowDetails key={`details:${detail.id}`} workflow={detail} />}
          {detail?.canRunBrowserCommands && <button type="button" className={`mt-3 ${buttonClass}`} onClick={() => useWorkflowStore.getState().track(detail)}>Resume browser steps</button>}
        </aside>
      </div>}
    </div>
  )
}
