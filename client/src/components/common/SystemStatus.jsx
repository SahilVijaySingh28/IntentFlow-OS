import { useEffect, useState } from 'react'
import { CheckCircle2, LoaderCircle, RefreshCw, WifiOff } from 'lucide-react'
import { api } from '../../services/api.js'

export default function SystemStatus({ compact = false }) {
  const [backend,setBackend]=useState('checking')
  const [database,setDatabase]=useState('checking')
  const [refresh,setRefresh]=useState(0)

  useEffect(()=>{
    const controller=new AbortController()
    async function check(){
      setBackend('checking');setDatabase('checking')
      try{
        const health=await api.get('/health',{signal:controller.signal,timeout:5000})
        if(controller.signal.aborted)return
        if(health.data?.status!=='operational'){setBackend('unavailable');setDatabase('unknown');return}
        setBackend('connected')
        try{const ready=await api.get('/ready',{signal:controller.signal,timeout:5000,validateStatus:(status)=>status===200||status===503});if(!controller.signal.aborted)setDatabase(ready.data?.status==='ready'&&ready.data.database?.status==='connected'?'connected':'unavailable')}catch{if(!controller.signal.aborted)setDatabase('unavailable')}
      }catch{if(!controller.signal.aborted){setBackend('unavailable');setDatabase('unknown')}}
    }
    check()
    return()=>controller.abort()
  },[refresh])

  const icon=(status)=>status==='checking'?<LoaderCircle className="h-3.5 w-3.5 animate-spin"/>:status==='connected'?<CheckCircle2 className="h-3.5 w-3.5 text-emerald-500"/>:<WifiOff className="h-3.5 w-3.5 text-rose-500"/>
  return <div className={compact?'flex items-center gap-2':'flex flex-wrap items-center gap-2'} aria-live="polite"><div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">{icon(backend)}Backend {backend}</div><div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">{icon(database)}Database {database}</div>{!compact&&<button type="button" onClick={()=>setRefresh((value)=>value+1)} className="grid h-7 w-7 place-items-center rounded-md border border-[var(--border)]" aria-label="Refresh system status"><RefreshCw className="h-3.5 w-3.5"/></button>}</div>
}
