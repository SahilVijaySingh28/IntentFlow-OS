import { create } from 'zustand'
import * as workflowService from '../services/workflow.service.js'
import { getApiError } from '../services/api.js'

const initial = { workflow: null, outcome: null, loading: false, error: null, controller: null, planRequest: null, browserProgress: null, browserNeedsRefresh: false, browserRetry: 0 }

const trackingKey = (userId) => `intentflow.activeWorkflow.${userId}`
export function loadTrackedWorkflow(userId) {
  try { return sessionStorage.getItem(trackingKey(userId)) } catch { return null }
}
export function saveTrackedWorkflow(userId, workflowId) {
  if (!userId) return
  try {
    if (workflowId) sessionStorage.setItem(trackingKey(userId), workflowId)
    else sessionStorage.removeItem(trackingKey(userId))
  } catch {}
}

export const useWorkflowStore = create((set, get) => {
  async function request(operation, savedFields = {}) {
    if (get().controller) return null
    const controller = new AbortController()
    set({ controller, loading: true, error: null, ...savedFields })
    try {
      const result = await operation(controller.signal)
      if (get().controller !== controller) return null
      set(result)
      return result
    } catch (error) {
      if (get().controller === controller) set({ error: getApiError(error) })
      return null
    } finally {
      if (get().controller === controller) set({ controller: null, loading: false })
    }
  }

  const updateWorkflow = (operation) => {
    const workflow = get().workflow
    if (!workflow) return null
    return request(async (signal) => ({ workflow: await operation(workflow, signal) }))
  }

  return {
    ...initial,
    track: (workflow) => set((state) => ({ workflow, browserProgress: null, browserNeedsRefresh: false, browserRetry: state.browserRetry + 1 })),
    clear: () => {
      get().controller?.abort()
      set(initial)
    },
    start: (objective, context, preview = false) => {
      const input = JSON.stringify({ objective, context, preview })
      const pending = get().planRequest
      const idempotencyKey = pending?.input === input ? pending.idempotencyKey : crypto.randomUUID()
      return request(async (signal) => {
        const outcome = await workflowService.startWorkflow({ objective, context, idempotencyKey, preview }, signal)
        return { outcome, workflow: outcome.workflow ?? get().workflow, planRequest: null }
      }, { outcome: null, browserProgress: null, browserNeedsRefresh: false, planRequest: { input, idempotencyKey } })
    },
    clarify: (answer) => updateWorkflow((workflow, signal) => workflowService.clarifyWorkflow(workflow.id, {
      clarificationId: workflow.clarification.id, planVersion: workflow.planVersion, answer,
    }, signal)),
    recover: (refreshConfirmation) => updateWorkflow((workflow, signal) => workflowService.resumeWorkflow(workflow.id, {
      planVersion: workflow.planVersion, refreshConfirmation,
    }, signal)),
    confirm: (decision) => updateWorkflow((workflow, signal) => workflowService.confirmWorkflow(workflow.id, {
      confirmationId: workflow.confirmation.id, planVersion: workflow.planVersion, decision,
    }, signal)),
    execute: () => updateWorkflow((workflow, signal) => workflowService.executeWorkflow(workflow.id, workflow.planVersion, signal)),
    refresh: () => updateWorkflow((workflow, signal) => workflowService.fetchWorkflow(workflow.id, signal)),
    resume: async () => {
      const updated = await get().refresh()
      if (updated?.workflow) get().track(updated.workflow)
    },
    cancel: () => updateWorkflow((workflow, signal) => workflowService.cancelWorkflow(workflow.id, signal)),
  }
})
