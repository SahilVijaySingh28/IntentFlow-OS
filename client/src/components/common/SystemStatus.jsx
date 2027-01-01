import { useEffect, useState } from 'react'
import { LoaderCircle, WifiOff } from 'lucide-react'
import { api } from '../../services/api.js'

export default function SystemStatus() {
  const [status, setStatus] = useState('checking')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function check() {
      try {
        const health = await api.get('/health', { signal, timeout: 45000 })
        if (signal.aborted) return
        if (health.data?.status !== 'operational') {
          setStatus('offline')
          return
        }
        const ready = await api.get('/ready', { signal, timeout: 5000 })
        const connected = ready.data?.status === 'ready' && ready.data.database?.status === 'connected'
        if (!signal.aborted) setStatus(connected ? 'online' : 'offline')
      } catch {
        if (!signal.aborted) setStatus('offline')
      }
    }
    check()
    return () => controller.abort()
  }, [refresh])

  function retry() {
    setStatus('checking')
    setRefresh((value) => value + 1)
  }

  const checking = status === 'checking'
  const online = status === 'online'

  return (
    <button
      type="button"
      onClick={retry}
      className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-[var(--text-muted)] hover:bg-[var(--hover)]"
      disabled={checking}
      aria-live="polite"
      title="Refresh connection status"
    >
      {checking ? (
        <LoaderCircle size={14} className="animate-spin" />
      ) : online ? (
        <span className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-500/10" />
      ) : (
        <WifiOff size={15} />
      )}
      {checking ? 'Connecting…' : online ? 'Systems online' : 'Offline · Retry'}
    </button>
  )
}
