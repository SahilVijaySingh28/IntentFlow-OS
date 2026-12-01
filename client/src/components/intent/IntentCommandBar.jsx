import { useEffect, useRef, useState } from 'react'
import { Command, Sparkles, X } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions.js'
import { useUiStore } from '../../stores/uiStore.js'

export default function IntentCommandBar() {
  const open = useUiStore((state)=>state.intentPaletteOpen)
  const setOpen = useUiStore((state)=>state.setIntentPaletteOpen)
  const { hasPermission } = usePermissions()
  const [text,setText] = useState('')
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

  if(!open || !hasPermission('intents:execute')) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[12vh] backdrop-blur-sm" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setOpen(false)}}>
      <section role="dialog" aria-modal="true" aria-labelledby="intent-title" className="w-full max-w-xl rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3"><Sparkles className="h-5 w-5 text-indigo-500"/><div className="min-w-0 flex-1"><h2 id="intent-title" className="text-sm font-semibold">Intent command</h2><p className="text-xs text-[var(--text-muted)]">Execution becomes available in a later step</p></div><button type="button" onClick={()=>setOpen(false)} className="grid h-8 w-8 place-items-center rounded-md hover:bg-[var(--hover)]" aria-label="Close"><X className="h-4 w-4"/></button></div>
        <div className="p-4"><label htmlFor="intent-input" className="sr-only">What would you like to accomplish?</label><div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"><Command className="h-4 w-4 text-[var(--text-muted)]"/><input ref={inputRef} id="intent-input" value={text} onChange={(event)=>setText(event.target.value)} placeholder="What would you like to accomplish?" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" /></div>
          <div className="mt-3 flex flex-wrap gap-2">{['Show failed orders','Find low-stock products','Compare selected products','Generate a sales report'].map((example)=><button type="button" key={example} onClick={()=>setText(example)} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]">{example}</button>)}</div>
          <div className="mt-4 flex justify-end"><button type="button" disabled className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white opacity-50" title="Intent execution is not implemented yet">Execute intent</button></div>
        </div>
      </section>
    </div>
  )
}
