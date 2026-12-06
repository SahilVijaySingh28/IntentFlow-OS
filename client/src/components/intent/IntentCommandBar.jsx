import { useEffect, useRef } from 'react'
import { Command, Sparkles, X } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions.js'
import { useUiStore } from '../../stores/uiStore.js'
import { useIntentStore } from '../../stores/intentStore.js'
import { useProductSelectionStore } from '../../stores/productSelectionStore.js'
import IntentResultPanel from './IntentResultPanel.jsx'
import { useLocation } from 'react-router-dom'
import { useWorkflowStore } from '../../stores/workflowStore.js'

export default function IntentCommandBar() {
  const open = useUiStore((state)=>state.intentPaletteOpen)
  const setOpen = useUiStore((state)=>state.setIntentPaletteOpen)
  const { hasPermission } = usePermissions()
  const location = useLocation()
  const objective = useIntentStore((state)=>state.objective)
  const setObjective = useIntentStore((state)=>state.setObjective)
  const result = useIntentStore((state)=>state.result)
  const loading = useIntentStore((state)=>state.loading)
  const error = useIntentStore((state)=>state.error)
  const submit = useIntentStore((state)=>state.submit)
  const selectedProductIdsSet = useProductSelectionStore((state)=>state.selectedIds)
  const workflow = useWorkflowStore((state)=>state.workflow)
  const workflowLoading = useWorkflowStore((state)=>state.loading)
  const workflowError = useWorkflowStore((state)=>state.error)
  const planWorkflow = useWorkflowStore((state)=>state.plan)
  const inputRef = useRef(null)

  useEffect(() => {
    function shortcut(event) { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') { event.preventDefault(); if(hasPermission('intents:execute')) setOpen(true) } }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [hasPermission, setOpen])

  useEffect(() => {
    if(open) { setTimeout(()=>inputRef.current?.focus(),0); document.body.style.overflow='hidden' }
    else document.body.style.overflow=''
    function escape(event) { if(event.key==='Escape') setOpen(false) }
    window.addEventListener('keydown',escape)
    return () => { window.removeEventListener('keydown',escape); document.body.style.overflow='' }
  }, [open,setOpen])

  async function submitIntent(event) {
    event?.preventDefault()
    const activeFilters = Object.fromEntries(new URLSearchParams(location.search).entries())
    await submit({
      currentPage: location.pathname,
      selectedProductIds: [...selectedProductIdsSet],
      selectedOrderIds: [],
      activeFilters,
      activeProductId:null,
      activeOrderId:null,
    })
  }

  async function submitWorkflow(event) {
    event?.preventDefault()
    const activeFilters=Object.fromEntries(new URLSearchParams(location.search).entries())
    await planWorkflow(objective,{currentPage:location.pathname,selectedProductIds:[...selectedProductIdsSet],selectedOrderIds:[],activeFilters,activeProductId:null,activeOrderId:null})
  }

  if(!open || !hasPermission('intents:execute')) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[12vh] backdrop-blur-sm" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setOpen(false)}}>
      <section role="dialog" aria-modal="true" aria-labelledby="intent-title" className="w-full max-w-xl rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3"><Sparkles className="h-5 w-5 text-indigo-500"/><div className="min-w-0 flex-1"><h2 id="intent-title" className="text-sm font-semibold">Intent command</h2><p className="text-xs text-[var(--text-muted)]">Interpret structured goals and preview a persisted workflow</p></div><button type="button" onClick={()=>setOpen(false)} className="grid h-8 w-8 place-items-center rounded-md hover:bg-[var(--hover)]" aria-label="Close"><X className="h-4 w-4"/></button></div>
        <form className="p-4" onSubmit={submitIntent}><label htmlFor="intent-input" className="sr-only">What would you like to accomplish?</label><div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"><Command className="h-4 w-4 text-[var(--text-muted)]"/><input ref={inputRef} id="intent-input" value={objective} onChange={(event)=>setObjective(event.target.value)} onKeyDown={(event)=>{if(event.key==='Enter'&&!event.shiftKey)submitIntent(event)}} placeholder="What would you like to accomplish?" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" /></div>
          <div className="mt-3 flex flex-wrap gap-2">{['Show failed orders','Find low-stock products','Compare selected products','Generate a sales report'].map((example)=><button type="button" key={example} onClick={()=>setObjective(example)} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]">{example}</button>)}</div>
          <IntentResultPanel result={result} error={error}/>
          {workflowError&&<p className="mt-3 text-xs text-red-400">{workflowError.message}</p>}
          {workflow&&<div className="mt-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3"><p className="text-xs font-medium">Workflow preview</p><p className="mt-1 text-xs text-[var(--text-muted)]">Status: {workflow.status} · {workflow.totalSteps} step(s) · Plan v{workflow.planVersion}</p>{workflow.confirmation&&<p className="mt-1 text-xs text-amber-400">Confirmation required before sensitive execution.</p>}<div className="mt-2 space-y-1">{workflow.plan?.slice(0,6).map((step)=><p key={step.stepId} className="text-xs text-[var(--text-muted)]">{step.stepId}: {step.actionId}</p>)}</div></div>}
          <div className="mt-4 flex justify-end gap-2"><button type="button" disabled={workflowLoading || !objective.trim()} onClick={submitWorkflow} className="rounded-md border border-[var(--border)] px-4 py-2 text-sm">Plan workflow</button><button type="submit" disabled={loading || !objective.trim()} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{loading?'Interpreting…':'Interpret intent'}</button></div>
        </form>
      </section>
    </div>
  )
}
