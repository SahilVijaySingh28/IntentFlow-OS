import { useEffect } from 'react'
import { api } from '../services/api.js'
import { getStoredToken } from '../utils/storage.js'
import { useAuthStore } from '../stores/authStore.js'
import { useWorkflowStore } from '../stores/workflowStore.js'

const terminal = new Set(['completed', 'failed', 'partially_completed', 'cancelled', 'uncertain'])

export function useWorkflowProgress() {
  const userId = useAuthStore((state) => state.user?.id || state.user?._id)
  const workflowId = useWorkflowStore((state) => state.workflow?.id)
  const status = useWorkflowStore((state) => state.workflow?.status)

  useEffect(() => {
    if (!userId || !workflowId || terminal.has(status)) return
    const controller = new AbortController()
    let fallback = null
    const beginFallback = () => {
      if (!fallback) fallback = window.setInterval(() => useWorkflowStore.getState().refresh(), 5_000)
    }
    const stopFallback = () => { if (fallback) window.clearInterval(fallback); fallback = null }
    const wait = (milliseconds) => new Promise((resolve) => {
      const timer = window.setTimeout(resolve, milliseconds)
      controller.signal.addEventListener('abort', () => { window.clearTimeout(timer); resolve() }, { once: true })
    })
    const listen = async () => {
      while (!controller.signal.aborted) {
        const token = getStoredToken()
        if (!token) break
        try {
          const base = api.defaults.baseURL.replace(/\/$/, '')
          const url = new URL(`${base}/workflows/${workflowId}/events`, window.location.origin)
          const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: controller.signal })
          if (response.status === 401 && token === getStoredToken()) {
            window.dispatchEvent(new CustomEvent('intentflow:auth-expired'))
            break
          }
          if (!response.ok || !response.body) throw new Error('Workflow stream unavailable')
          stopFallback()
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            if (buffer.length > 8192) throw new Error('Workflow stream frame too large')
            const frames = buffer.split(/\r?\n\r?\n/)
            buffer = frames.pop()
            for (const frame of frames) {
              if (!frame.startsWith('event: changed\n')) continue
              const data = frame.split('\n').find((line) => line.startsWith('data: '))
              if (!data) continue
              const event = JSON.parse(data.slice(6))
              await useWorkflowStore.getState().refresh()
              if (terminal.has(event.status)) return
            }
          }
        } catch { if (controller.signal.aborted) break }
        if (controller.signal.aborted) break
        beginFallback()
        await wait(5_000)
      }
    }
    listen()
    return () => { controller.abort(); stopFallback() }
  }, [userId, workflowId, status])
}
