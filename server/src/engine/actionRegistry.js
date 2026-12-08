import { z } from 'zod'
import { PERMISSIONS } from '../constants/permissions.js'

const registry = new Map()
const permissions = new Set(Object.values(PERMISSIONS))

function validateDefinition(definition) {
  const schema = z.object({
    id: z.string().regex(/^([a-z]+\.)+[A-Za-z][A-Za-z0-9]*$/),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(500),
    module: z.enum(['orders','inventory','customers','analytics','reports','ui']),
    requiredPermissions: z.array(z.string().refine((value) => permissions.has(value))).max(10),
    parameterSchema: z.custom((value) => value && typeof value.safeParse === 'function'),
    outputContract: z.record(z.string(), z.unknown()),
    executionTarget: z.enum(['backend','frontend']),
    capability: z.string().trim().min(1).max(120),
    requires: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    provides: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    preconditions: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    estimatedCost: z.number().int().min(0).max(100),
    risk: z.enum(['read_only','reversible_ui','persistent_creation','sensitive_mutation','browser_effect']),
    mutatesState: z.boolean(),
    requiresConfirmation: z.boolean(),
    retryPolicy: z.object({ automaticRetry: z.boolean(), maxAttempts: z.number().int().min(0).max(10).optional() }).strict(),
    plan: z.function().optional(),
    outputSchema: z.custom((value) => value && typeof value.safeParse === 'function').optional(),
    referenceFields: z.record(z.string(), z.unknown()).default({}),
    verify: z.function().optional(),
    verificationKey: z.string().optional(),
    handler: z.custom((value) => typeof value === 'function').optional(),
    frontendCommand: z.record(z.string(), z.unknown()).optional(),
    verificationStrategy: z.string().trim().min(1).max(300),
  }).strict()
  const action = schema.parse(definition)
  if (action.executionTarget === 'backend' && (!action.handler || !action.outputSchema)) throw new Error(`Backend action ${action.id} requires a handler and output schema.`)
  if (action.executionTarget === 'frontend' && (!action.frontendCommand || action.handler || action.mutatesState)) throw new Error(`Frontend action ${action.id} requires a registered command.`)
  if ((action.requiresConfirmation && !action.mutatesState) || (action.mutatesState && action.retryPolicy.automaticRetry)) throw new Error(`Invalid write policy for ${action.id}.`)
  const expectedRisk = action.executionTarget === 'frontend'
    ? (action.frontendCommand.command === 'downloadReport' ? 'browser_effect' : 'reversible_ui')
    : action.requiresConfirmation ? 'sensitive_mutation' : action.mutatesState ? 'persistent_creation' : 'read_only'
  if (action.risk !== expectedRisk || action.retryPolicy.automaticRetry && action.risk !== 'read_only') throw new Error(`Invalid risk policy for ${action.id}.`)
  return action
}

export function registerAction(definition) {
  const validated = validateDefinition(definition)
  if (registry.has(validated.id)) throw new Error(`Duplicate action identifier: ${validated.id}`)
  registry.set(validated.id, Object.freeze(validated))
  return registry.get(validated.id)
}

export function getAction(actionId) {
  return registry.get(actionId) || null
}

export function hasAction(actionId) {
  return registry.has(actionId)
}

export function listActions() {
  return [...registry.values()].map((action) => action)
}

export function validateActionParameters(actionId, parameters) {
  const action = getAction(actionId)
  if (!action) throw new Error(`Unknown action identifier: ${actionId}`)
  return action.parameterSchema.parse(parameters)
}

export function getActionsForCapability(capability) {
  return listActions().filter((action) => action.capability === capability)
}

export function getPublicActionMetadata(authContext) {
  return listActions().map((action) => {
    const available = action.requiredPermissions.every((permission) => authContext?.permissions?.includes(permission))
    return {
      id: action.id,
      name: action.name,
      description: action.description,
      module: action.module,
      capability: action.capability,
      requiredPermissions: [...action.requiredPermissions],
      executionTarget: action.executionTarget,
      requires: [...action.requires],
      provides: [...action.provides],
      preconditions: [...action.preconditions],
      estimatedCost: action.estimatedCost,
      risk: action.risk,
      mutatesState: action.mutatesState,
      requiresConfirmation: action.requiresConfirmation,
      retryPolicy: { ...action.retryPolicy },
      verificationStrategy: action.verificationStrategy,
      available,
    }
  })
}
