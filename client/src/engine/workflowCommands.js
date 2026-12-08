import { resolveUiAction, actionDestination, BrowserActionError } from './uiActions.js'
import { verifyWorkspace, waitForWorkspace } from './uiStateVerifier.js'
import { isRecordId, queryKey } from './workspaceRoutes.js'
import { fetchWorkflow, acknowledgeBrowserCommand, claimBrowserExport } from '../services/workflow.service.js'
import { useContextStore } from '../stores/contextStore.js'
import { downloadReportPdf, downloadReportCsv } from '../utils/reportExport.js'

const transient = (error) => !error.response || error.response.status >= 500

async function acknowledge(workflow, command, input, signal) {
  const body = { commandId: command.commandId, planVersion: workflow.planVersion, ...input }
  try {
    return await acknowledgeBrowserCommand(workflow.id, command.stepId, body, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!transient(error)) throw error
    return acknowledgeBrowserCommand(workflow.id, command.stepId, body, signal)
  }
}

export async function runBrowserCommand({ workflow, command, actor, location, navigate, progress, signal }) {
  const pending = workflow.plan.find((step) => step.stepId === command.stepId)
  if (!workflow.canRunBrowserCommands || !isRecordId(workflow.id) || !Number.isSafeInteger(workflow.planVersion) || workflow.planVersion < 1 ||
      !/^step-[1-9][0-9]?$/.test(command.stepId) || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(command.commandId) ||
      pending?.executionTarget !== 'frontend' || pending.status !== 'awaiting_client' || pending.actionId !== command.actionId) {
    throw new BrowserActionError('UI_ACTION_INVALID_PARAMETERS', 'The browser command does not match the active workflow.')
  }
  let claimId
  let acknowledgment
  try {
    signal.throwIfAborted()
    const action = resolveUiAction(command, actor.permissions)
    if (action.effect && command.claimExpiresAt) {
      if (new Date(command.claimExpiresAt) > new Date()) {
        throw new BrowserActionError('UI_EXPORT_ALREADY_CLAIMED', 'A browser tab already claimed this download. The report has a manual Download PDF button.')
      }
      throw new BrowserActionError('UI_EXPORT_UNCERTAIN', 'The previous download could not be confirmed. Use Download PDF in Reports if needed.')
    }

    const current = location()
    const destination = actionDestination(action, current)
    progress('Applying application state')
    const changingLocation = pending.attempts > 1 || current.pathname !== destination.pathname ||
      queryKey(Object.fromEntries(new URLSearchParams(current.search))) !== destination.search ||
      (action.parameters.expectedVersion !== undefined && useContextStore.getState().workspace?.detail?.recordVersion !== action.parameters.expectedVersion)
    if (changingLocation) {
      try { navigate(destination) } catch { throw new BrowserActionError('UI_NAVIGATION_FAILED', 'The requested workspace could not be opened.') }
    }

    progress('Verifying application state')
    const { evidence, report } = await waitForWorkspace(
      useContextStore, (workspace) => {
        const actual = location()
        if (changingLocation && actual.key === current.key) return null
        return verifyWorkspace(action, destination, actual, workspace, actor.userId)
      }, signal,
    )
    signal.throwIfAborted()
    if (action.effect) {
      if (!['pdf', 'csv'].includes(report.format)) throw new BrowserActionError('UI_EXPORT_FAILED', 'The stored report format is unavailable.')
      const pendingClaim = crypto.randomUUID()
      try {
        await claimBrowserExport(workflow.id, command.stepId, { commandId: command.commandId, planVersion: workflow.planVersion, claimId: pendingClaim }, signal)
        claimId = pendingClaim
      } catch {
        signal.throwIfAborted()
        const latest = await fetchWorkflow(workflow.id, signal)
        if (latest.pendingCommands[0]?.claimExpiresAt || latest.status !== 'awaiting_client') return latest
        throw new BrowserActionError('UI_EXPORT_FAILED', 'The browser could not claim this PDF download.')
      }
      signal.throwIfAborted()
      progress('Initiating ' + report.format.toUpperCase() + ' download')
      try {
        await (report.format === 'csv' ? downloadReportCsv(report, signal) : downloadReportPdf(report, signal))
      } catch { throw new BrowserActionError('UI_EXPORT_FAILED', 'The report download failed.') }
      evidence.downloadInitiated = true
    }
    acknowledgment = { status: 'completed', observedState: evidence, ...(claimId ? { claimId } : {}) }
  } catch (error) {
    signal.throwIfAborted()
    if (error.code === 'UI_EXPORT_ALREADY_CLAIMED') throw error
    acknowledgment = { status: 'failed', errorCode: error instanceof BrowserActionError ? error.code : 'UI_NAVIGATION_FAILED', ...(claimId ? { claimId } : {}) }
  }
  return acknowledge(workflow, command, acknowledgment, signal)
}
