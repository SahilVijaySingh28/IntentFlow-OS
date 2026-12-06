export const WORKFLOW_STATUSES = Object.freeze([
  'pending',
  'planning',
  'awaiting_clarification',
  'awaiting_confirmation',
  'awaiting_client',
  'running',
  'completed',
  'partially_completed',
  'uncertain',
  'failed',
  'cancelled',
])

export const WORKFLOW_STEP_STATUSES = Object.freeze([
  'pending',
  'running',
  'completed',
  'failed',
  'skipped',
  'uncertain',
  'awaiting_confirmation',
  'awaiting_client',
])

export const AUDIT_EVENT_TYPES = Object.freeze([
  'intent_received',
  'intent_interpreted',
  'workflow_planned',
  'permission_allowed',
  'permission_denied',
  'clarification_requested',
  'confirmation_requested',
  'confirmation_received',
  'action_started',
  'action_completed',
  'action_failed',
  'action_retried',
  'state_verified',
  'verification_failed',
  'workflow_completed',
  'workflow_partially_completed',
  'workflow_failed',
  'workflow_cancelled',
])

export const AUDIT_SOURCES = Object.freeze(['manual', 'intent', 'system'])
export const AUDIT_STATUSES = Object.freeze(['started', 'completed', 'failed', 'cancelled', 'denied', 'skipped'])
