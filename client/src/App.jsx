import { useEffect, useState } from 'react'
import axios from 'axios'
import {
  BrainCircuit,
  CheckCircle2,
  LoaderCircle,
  ServerCog,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  Workflow,
} from 'lucide-react'

const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')

function StatusIcon({ status }) {
  if (status === 'checking') return <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
  if (status === 'connected') return <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
  return <WifiOff className="h-4 w-4" aria-hidden="true" />
}

function statusLabel(service, status) {
  if (status === 'checking') return `${service}: Checking`
  if (status === 'connected') return `${service}: Connected`
  if (status === 'unavailable') return `${service}: Unavailable`
  if (status === 'unknown') return `${service}: Unknown`
  return `${service}: Disconnected`
}

const features = [
  {
    title: 'Intent Intelligence',
    description: 'Translate natural-language objectives into structured, verifiable intent.',
    icon: BrainCircuit,
  },
  {
    title: 'Workflow Engine',
    description: 'Plan efficient application workflows from registered actions and dependencies.',
    icon: Workflow,
  },
  {
    title: 'Secure Execution',
    description: 'Enforce permissions and confirm sensitive operations before they run.',
    icon: ShieldCheck,
  },
]

function App() {
  const [backendStatus, setBackendStatus] = useState('checking')
  const [databaseStatus, setDatabaseStatus] = useState('checking')
  const [refreshVersion, setRefreshVersion] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()

    async function checkStatus() {
      setBackendStatus('checking')
      setDatabaseStatus('checking')

      try {
        const healthResponse = await axios.get(`${apiUrl}/health`, {
          timeout: 5000,
          signal: controller.signal,
        })

        if (!active) return

        if (healthResponse.status === 200 && healthResponse.data?.status === 'operational') {
          setBackendStatus('connected')
        } else {
          setBackendStatus('disconnected')
          setDatabaseStatus('unknown')
          return
        }

        try {
          const readyResponse = await axios.get(`${apiUrl}/ready`, {
            timeout: 5000,
            signal: controller.signal,
            validateStatus: (status) => status === 200 || status === 503,
          })

          if (!active) return

          if (readyResponse.status === 200 && readyResponse.data?.database?.status === 'connected') {
            setDatabaseStatus('connected')
          } else {
            setDatabaseStatus('unavailable')
          }
        } catch {
          if (active) setDatabaseStatus('unavailable')
        }
      } catch {
        if (!active) return
        setBackendStatus('disconnected')
        setDatabaseStatus('unknown')
      }
    }

    checkStatus()

    return () => {
      active = false
      controller.abort()
    }
  }, [refreshVersion])

  const statusStyles = {
    checking: 'text-amber-300 border-amber-400/25 bg-amber-400/10',
    connected: 'text-emerald-300 border-emerald-400/25 bg-emerald-400/10',
    disconnected: 'text-rose-300 border-rose-400/25 bg-rose-400/10',
    unavailable: 'text-rose-300 border-rose-400/25 bg-rose-400/10',
    unknown: 'text-slate-300 border-white/10 bg-white/5',
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#070b18] text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between border-b border-white/8 pb-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg border border-indigo-400/30 bg-indigo-500/15">
              <Workflow className="h-5 w-5 text-indigo-300" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold text-white">IntentFlow OS</p>
              <p className="text-xs text-slate-400">WebIntentOS</p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs text-slate-300 sm:flex">
            <span className="h-2 w-2 rounded-full bg-indigo-400" />
            SNH-WD-05
          </div>
        </header>

        <section className="grid flex-1 items-center gap-10 py-12 lg:grid-cols-[1fr_280px] lg:py-16">
          <div className="max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200">
              <ServerCog className="h-3.5 w-3.5" aria-hidden="true" />
              Frontend initialized
            </div>
            <h1 className="text-4xl font-semibold leading-tight text-white sm:text-5xl lg:text-6xl">
              IntentFlow OS
            </h1>
            <p className="mt-4 text-xl font-medium text-indigo-300 sm:text-2xl">
              Think it. Say it. Execute it.
            </p>
            <p className="mt-6 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
              Convert natural-language objectives into secure, optimized and verifiable application workflows for modern business operations.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-2" role="status" aria-live="polite">
              <div className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${statusStyles[backendStatus]}`}>
                <StatusIcon status={backendStatus} />
                {statusLabel('Backend', backendStatus)}
              </div>
              <div className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${statusStyles[databaseStatus]}`}>
                <StatusIcon status={databaseStatus} />
                {statusLabel('Database', databaseStatus)}
              </div>
              <button
                type="button"
                onClick={() => setRefreshVersion((version) => version + 1)}
                className="inline-grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-indigo-400/30 hover:text-white"
                aria-label="Refresh system status"
                title="Refresh system status"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <aside className="border-l border-white/8 pl-0 lg:pl-7">
            <p className="mb-3 text-xs font-semibold uppercase text-slate-400">Problem track</p>
            <p className="text-lg font-semibold text-white">WebIntentOS</p>
            <p className="mt-2 text-sm leading-6 text-slate-400">Intent-Based Web Navigation</p>
          </aside>
        </section>

        <section className="grid gap-4 pb-8 md:grid-cols-3" aria-label="Core capabilities">
          {features.map(({ title, description, icon: Icon }) => (
            <article key={title} className="rounded-lg border border-white/8 bg-white/[0.035] p-5">
              <div className="mb-5 grid h-10 w-10 place-items-center rounded-md border border-indigo-400/20 bg-indigo-500/10">
                <Icon className="h-5 w-5 text-indigo-300" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold text-white">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
            </article>
          ))}
        </section>
      </div>
    </main>
  )
}

export default App
