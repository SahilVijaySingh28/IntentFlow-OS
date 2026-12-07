import { getAction } from './actionRegistry.js'
import { validateWorkflowPlan } from './workflowValidator.js'

export const MAX_REPLANS = 2
export const MAX_RESUMES = 3
export const MAX_INLINE_RETRIES = 4

export function explicitlyRequestsReport(objective) {
  if (/\b(?:don't|do\s+not|never|without|instead\s+of|avoid|stop)\b/i.test(objective)) return false
  return /\b(?:generate|create|make|prepare|produce|build|save|export)\b[^.!?]*\breport\b/i.test(objective)
}

export function chooseExecutionMode(plan, objective) {
  const { orderedStepIds } = validateWorkflowPlan(plan)
  const steps = new Map(plan.map((step) => [step.stepId, step]))
  const actions = orderedStepIds.map((id) => getAction(steps.get(id).actionId))
  const firstCreation = actions.findIndex(({ risk }) => risk === 'persistent_creation')
  const lastSensitive = actions.findLastIndex(({ risk }) => risk === 'sensitive_mutation')
  if (lastSensitive >= 0 && /\b(?:don't|do\s+not|never|negate)\b/i.test(objective)) {
    return { mode: 'restricted', message: 'Specify the sensitive change you want to review.' }
  }
  if (firstCreation >= 0 && !explicitlyRequestsReport(objective)) {
    return { mode: 'restricted', message: 'Request report generation explicitly before creating a report.' }
  }
  if (firstCreation >= 0 && firstCreation < lastSensitive) {
    return { mode: 'restricted', message: 'Submit the sensitive change and report creation separately so the change can be approved first.' }
  }
  const firstDownload = actions.findIndex(({ risk }) => risk === 'browser_effect')
  if (firstDownload >= 0 && firstDownload < lastSensitive) {
    return { mode: 'restricted', message: 'Submit the download and sensitive change as separate objectives.' }
  }
  return { mode: lastSensitive >= 0 ? 'confirmation_required' : 'automatic' }
}
