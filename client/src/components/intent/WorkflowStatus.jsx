import { useState } from 'react'
import { Link } from 'react-router-dom'
import { statusLabel } from '../../utils/formatters.js'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import { useUiStore } from '../../stores/uiStore.js'

export default function WorkflowStatus() {
  const { workflow, browserProgress, browserNeedsRefresh, resume, cancel, loading } = useWorkflowStore()
  const [collapsed, setCollapsed] = useState(false)
  if (!workflow || workflow.status === 'pending' && !workflow.startedAt) return null
  return <aside className="shrink-0 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2 text-xs">
    <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2" role="status">
      <span className="min-w-0">
        <strong>{statusLabel(workflow.status)}</strong> · {workflow.completedSteps}/{workflow.totalSteps} steps
        {!collapsed && browserProgress ? ` · ${browserProgress}` : workflow.error ? ` · ${workflow.error.message}` : ''}
      </span>
      <div className="flex items-center gap-3">
        {workflow.canCancel && !collapsed && <button type="button" className="text-indigo-500" disabled={loading} onClick={cancel}>Cancel workflow</button>}
        <button type="button" className="text-indigo-500" aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}>{collapsed ? 'Show progress' : 'Collapse progress'}</button>
        {browserNeedsRefresh && <button type="button" className="text-indigo-500" onClick={resume}>Refresh workflow</button>}
        {(workflow.canClarify || workflow.canResume || workflow.canConfirm || workflow.canExecute && workflow.startedAt && !workflow.continuationPending) &&
          <button type="button" className="text-indigo-500" onClick={() => useUiStore.getState().setIntentPaletteOpen(true)}>Review workflow</button>}
        <Link className="text-indigo-500" to={`/workflows?workflow=${workflow.id}`}>View workflow details</Link>
      </div>
    </div>
    {!collapsed && ['running', 'awaiting_client', 'awaiting_clarification', 'awaiting_confirmation'].includes(workflow.status) && <p className="mx-auto mt-1 max-w-7xl truncate text-[var(--text-muted)]">{workflow.originalIntent}{workflow.currentStepId && ` · ${workflow.plan.find((step) => step.stepId === workflow.currentStepId)?.description || ''}`}</p>}
  </aside>
}
