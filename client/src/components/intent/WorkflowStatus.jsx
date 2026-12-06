import { Link } from 'react-router-dom'
import { statusLabel } from '../../utils/formatters.js'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import { useUiStore } from '../../stores/uiStore.js'

export default function WorkflowStatus() {
  const { workflow, browserProgress, browserNeedsRefresh, resume } = useWorkflowStore()
  if (!workflow || workflow.status === 'pending' && !workflow.startedAt) return null
  return <aside className="shrink-0 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2 text-xs">
    <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2" role="status">
      <span className="min-w-0">
        <strong>{statusLabel(workflow.status)}</strong> · {workflow.completedSteps}/{workflow.totalSteps} steps
        {browserProgress ? ` · ${browserProgress}` : workflow.error ? ` · ${workflow.error.message}` : ''}
      </span>
      <div className="flex items-center gap-3">
        {browserNeedsRefresh && <button type="button" className="text-indigo-500" onClick={resume}>Refresh workflow</button>}
        {(workflow.canConfirm || workflow.canExecute && workflow.startedAt && !workflow.continuationPending) &&
          <button type="button" className="text-indigo-500" onClick={() => useUiStore.getState().setIntentPaletteOpen(true)}>Review workflow</button>}
        <Link className="text-indigo-500" to={`/workflows?workflow=${workflow.id}`}>View workflow details</Link>
      </div>
    </div>
  </aside>
}
