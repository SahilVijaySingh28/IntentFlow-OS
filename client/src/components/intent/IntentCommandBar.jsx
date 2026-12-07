import { useEffect, useRef } from 'react'
import { Command, Sparkles, X } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions.js'
import { useUiStore } from '../../stores/uiStore.js'
import { useIntentStore } from '../../stores/intentStore.js'
import { useProductSelectionStore } from '../../stores/productSelectionStore.js'
import IntentResultPanel from './IntentResultPanel.jsx'
import { Link, useLocation } from 'react-router-dom'
import { useWorkflowStore } from '../../stores/workflowStore.js'
import WorkflowPanel from './WorkflowPanel.jsx'
import { captureApplicationContext } from '../../stores/contextStore.js'
import { useAuthStore } from '../../stores/authStore.js'

export default function IntentCommandBar() {
  const open = useUiStore((state)=>state.intentPaletteOpen)
  const setOpen = useUiStore((state)=>state.setIntentPaletteOpen)
  const { hasPermission } = usePermissions()
  const location = useLocation()
  const objective = useIntentStore((state)=>state.objective)
  const setObjective = useIntentStore((state)=>state.setObjective)
  const selectedProductIdsSet = useProductSelectionStore((state)=>state.selectedIds)
  const workflow = useWorkflowStore((state)=>state.workflow)
  const workflowLoading = useWorkflowStore((state)=>state.loading)
  const workflowError = useWorkflowStore((state)=>state.error)
  const outcome = useWorkflowStore((state) => state.outcome)
  const startWorkflow = useWorkflowStore((state)=>state.start)
  const clarify = useWorkflowStore((state) => state.clarify)
  const recover = useWorkflowStore((state) => state.recover)
  const confirm = useWorkflowStore((state) => state.confirm)
  const execute = useWorkflowStore((state) => state.execute)
  const cancel = useWorkflowStore((state) => state.cancel)
  const refresh = useWorkflowStore((state) => state.refresh)
  const userId = useAuthStore((state) => state.user?.id ?? state.user?._id)
  const inputRef = useRef(null)

  useEffect(() => {
    function shortcut(event) { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') { event.preventDefault(); if(hasPermission('intents:execute')) setOpen(true) } }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [hasPermission, setOpen])

  useEffect(() => {
    if (open) { inputRef.current?.focus(); document.body.style.overflow = 'hidden' }
    function escape(event) { if(event.key==='Escape') setOpen(false) }
    window.addEventListener('keydown',escape)
    return () => { window.removeEventListener('keydown',escape); document.body.style.overflow='' }
  }, [open,setOpen])

  function contextSnapshot() {
    return captureApplicationContext(location, userId, selectedProductIdsSet, workflow)
  }

  async function submitWorkflow(preview = false) {
    if (!objective.trim() || workflowLoading) return
    const result = await startWorkflow(objective.trim(), contextSnapshot(), preview)
    if (!preview && ['awaiting_client', 'running'].includes(result?.workflow?.status)) setOpen(false)
  }

  if(!open || !hasPermission('intents:execute')) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[12vh] backdrop-blur-sm" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setOpen(false)}}>
      <section role="dialog" aria-modal="true" aria-labelledby="intent-title" className="max-h-[82vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3"><Sparkles className="h-5 w-5 text-indigo-500"/><div className="min-w-0 flex-1"><h2 id="intent-title" className="text-sm font-semibold">Intent command</h2><p className="text-xs text-[var(--text-muted)]">Describe the task you want to run</p></div><button type="button" onClick={()=>setOpen(false)} className="grid h-8 w-8 place-items-center rounded-md hover:bg-[var(--hover)]" aria-label="Close"><X className="h-4 w-4"/></button></div>
        <form className="p-4" onSubmit={(event) => { event.preventDefault(); submitWorkflow() }}><label htmlFor="intent-input" className="sr-only">What would you like to accomplish?</label><div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"><Command className="h-4 w-4 text-[var(--text-muted)]"/><input ref={inputRef} id="intent-input" value={objective} onChange={(event)=>setObjective(event.target.value)} maxLength={1000} placeholder="What would you like to accomplish?" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" /></div>
          <div className="mt-3 flex flex-wrap gap-2">{['Show failed orders','Find low-stock products','Compare selected products','Generate a sales report'].map((example)=><button type="button" key={example} onClick={()=>setObjective(example)} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]">{example}</button>)}</div>
          {!outcome?.workflow && <IntentResultPanel result={outcome?.interpretation} />}
          {outcome?.status === 'permission_denied' && <p role="alert" className="mt-3 text-sm text-red-500">Workflow denied. Missing {(outcome.permissionIssues || []).flatMap((issue) => issue.missingPermissions).join(', ')}.</p>}
          {outcome?.status === 'restricted' && <p role="alert" className="mt-3 text-sm text-red-500">{outcome.message || outcome.workflow?.error?.message || 'This combination cannot run as one workflow.'}</p>}
          {!workflow && workflowError && <p role="alert" className="mt-3 text-sm text-red-500">{workflowError.message}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={workflowLoading || !objective.trim()} onClick={() => submitWorkflow(true)} className="rounded-md border border-[var(--border)] px-4 py-2 text-sm disabled:opacity-50">Preview plan</button>
            <button type="submit" disabled={workflowLoading || !objective.trim()} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{workflowLoading ? 'Working…' : 'Run objective'}</button>
          </div>
        </form>
        {workflow && (!outcome || outcome.workflow) && <div className="space-y-2 px-4 pb-4">
          <p className="text-sm font-medium">{workflow.originalIntent}</p>
          <WorkflowPanel key={workflow.id} workflow={workflow} busy={workflowLoading} error={workflowError} onConfirm={confirm} onExecute={execute} onCancel={cancel} onRefresh={refresh} onClarify={clarify} onResume={recover} />
          <Link to={`/workflows?workflow=${workflow.id}`} onClick={() => setOpen(false)} className="inline-block text-sm text-indigo-500">View in workflow history</Link>
        </div>}
      </section>
    </div>
  )
}
