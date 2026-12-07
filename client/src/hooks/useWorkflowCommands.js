import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore.js'
import { useUiStore } from '../stores/uiStore.js'
import { loadTrackedWorkflow, saveTrackedWorkflow, useWorkflowStore } from '../stores/workflowStore.js'
import { executeWorkflow, fetchWorkflow } from '../services/workflow.service.js'
import { getApiError } from '../services/api.js'
import { runBrowserCommand } from '../engine/workflowCommands.js'
import { useContextStore } from '../stores/contextStore.js'
import { BrowserActionError } from '../engine/uiActions.js'

const closed = new Set(['completed', 'failed', 'partially_completed', 'cancelled', 'uncertain'])
const commandKey = (workflow, command) => `${workflow.id}:${workflow.planVersion}:${command.commandId}`

export function useWorkflowCommands() {
  const userId = useAuthStore((state) => state.user?.id ?? state.user?._id)
  const location = useLocation()
  const navigate = useNavigate()
  const router = useRef(null)
  useLayoutEffect(() => {
    router.current = { location, navigate }
    useContextStore.setState({ location })
  }, [location, navigate])

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    const { signal } = controller
    let running
    let scheduled
    let scheduledPoll
    let trackingSince = Date.now()
    const seen = new Set()
    let announced
    const active = () => useWorkflowStore.getState().workflow
    const stillCurrent = (id) => !signal.aborted && active()?.id === id &&
      (useAuthStore.getState().user?.id ?? useAuthStore.getState().user?._id) === userId

    const update = (id, update) => {
      if (stillCurrent(id)) useWorkflowStore.setState(update)
    }
    const refreshLater = (workflow, interval = 1000) => {
      if (scheduledPoll || Date.now() - trackingSince > 125_000) return
      scheduledPoll = setTimeout(async () => {
        scheduledPoll = undefined
        if (!stillCurrent(workflow.id)) return
        try {
          const fresh = await fetchWorkflow(workflow.id, signal)
          update(workflow.id, { workflow: fresh })
        } catch (error) {
          update(workflow.id, { browserProgress: getApiError(error).message })
        }
      }, interval)
    }

    async function advance() {
      const workflow = active()
      if (signal.aborted || !workflow || running) return
      saveTrackedWorkflow(userId, workflow.id)
      if (closed.has(workflow.status)) {
        const outcome = `${workflow.id}:${workflow.status}:${workflow.completedSteps}:${workflow.planVersion}`
        if (announced === outcome || !seen.size) return
        announced = outcome
        const message = workflow.status === 'completed' ? 'Workflow completed and verified.' : workflow.error?.message
        if (message) toast[workflow.status === 'completed' ? 'success' : 'error'](message, { id: workflow.id })
        return
      }
      if (workflow.status === 'running') { refreshLater(workflow); return }
      if (workflow.cancellationRequestedAt) return
      const command = workflow.canRunBrowserCommands ? workflow.pendingCommands?.[0] : null
      if (command?.claimExpiresAt && new Date(command.claimExpiresAt) > new Date()) {
        update(workflow.id, { browserProgress: 'A browser tab claimed this PDF download.' })
        refreshLater(workflow, 2000)
        return
      }
      const key = command ? commandKey(workflow, command) : workflow.continuationPending ? `${workflow.id}:${workflow.planVersion}:${workflow.metrics?.resumeCount || 0}:continue` : null
      if (!key || seen.has(key)) return
      seen.add(key)
      if (seen.size > 100) seen.delete(seen.values().next().value)
      const operation = new AbortController()
      running = { workflowId: workflow.id, operation }
      if (command) useUiStore.getState().setIntentPaletteOpen(false)
      const operationSignal = AbortSignal.any([signal, operation.signal])
      try {
        const next = command
          ? await runBrowserCommand({
            workflow, command, actor: { userId, permissions: useAuthStore.getState().permissions },
            location: () => router.current.location,
            navigate: (destination) => router.current.navigate(destination, { replace: router.current.location.pathname === destination.pathname }),
            progress: (browserProgress) => update(workflow.id, { browserProgress }), signal: operationSignal,
          })
          : await executeWorkflow(workflow.id, workflow.planVersion, operationSignal)
        update(workflow.id, { workflow: next, browserProgress: null })
        if (next.pendingCommands?.[0]?.claimExpiresAt) seen.delete(key)
      } catch (error) {
        if (!operationSignal.aborted) update(workflow.id, {
          browserProgress: error instanceof BrowserActionError ? error.message : getApiError(error).message,
          browserNeedsRefresh: true,
        })
      } finally {
        running = null
        if (active() !== workflow) schedule()
      }
    }

    function schedule() {
      if (scheduled || signal.aborted) return
      scheduled = true
      queueMicrotask(() => { scheduled = false; void advance() })
    }

    const unsubscribe = useWorkflowStore.subscribe((state, previous) => {
      if (state.workflow === previous.workflow && state.browserRetry === previous.browserRetry) return
      if (state.workflow?.id !== previous.workflow?.id) {
        trackingSince = Date.now()
        clearTimeout(scheduledPoll)
        scheduledPoll = undefined
      }
      if (running && (state.workflow?.id !== running.workflowId || state.workflow?.cancellationRequestedAt)) running.operation.abort()
      if (state.browserRetry !== previous.browserRetry) {
        seen.clear()
        trackingSince = Date.now()
      }
      schedule()
    })
    const tracked = loadTrackedWorkflow(userId)
    if (!active() && tracked) {
      fetchWorkflow(tracked, signal).then((workflow) => {
        if (!signal.aborted && !active()) useWorkflowStore.getState().track(workflow)
      }).catch(() => {})
    }
    schedule()
    return () => { controller.abort(); clearTimeout(scheduledPoll); unsubscribe() }
  }, [userId])
}
