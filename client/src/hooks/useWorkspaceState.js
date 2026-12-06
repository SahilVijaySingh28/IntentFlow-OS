import { useEffect, useLayoutEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore.js'
import { useContextStore } from '../stores/contextStore.js'
import { getApiError } from '../services/api.js'
import { queryKey } from '../engine/workspaceRoutes.js'

export function useWorkspaceRequest(request, args, { enabled = true, revision = 0 } = {}) {
  const { key } = useLocation()
  const userId = useAuthStore((state) => state.user?.id ?? state.user?._id)
  const input = JSON.stringify(args)
  const identity = JSON.stringify([userId, key, revision, input])
  const [response, setResponse] = useState(null)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    request(JSON.parse(input), controller.signal).then((data) => {
      if (!controller.signal.aborted) setResponse({ identity, data })
    }).catch((error) => {
      if (!controller.signal.aborted) setResponse({ identity, error: getApiError(error) })
    })
    return () => controller.abort()
  }, [enabled, identity, input, request])
  const live = enabled && response?.identity === identity ? response : null
  return { data: live?.data ?? null, error: live?.error ?? null, loading: enabled && !live }
}

export function useWorkspaceObservation(route, state) {
  const location = useLocation()
  const userId = useAuthStore((value) => value.user?.id ?? value.user?._id)
  const filterIdentity = queryKey(state.filters ?? {})
  const loadedFilterIdentity = state.data ? filterIdentity : null
  useLayoutEffect(() => {
    if (location.pathname !== route) return
    const { sectionId, ...observation } = state
    const section = sectionId && document.getElementById(sectionId)?.dataset.workflowHighlight ? state.section : null
    const workspace = { ...observation, section, route, key: location.key, userId, filterIdentity, loadedFilterIdentity }
    useContextStore.setState({ workspace })
    return () => {
      if (useContextStore.getState().workspace === workspace) useContextStore.setState({ workspace: null })
    }
  })
}
