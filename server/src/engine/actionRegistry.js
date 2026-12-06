import { z } from 'zod'

const registry = new Map()

function validateDefinition(definition) {
  const schema = z.object({
    id: z.string().regex(/^([a-z]+\.)+[A-Za-z][A-Za-z0-9]*$/),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(500),
    module: z.enum(['orders','inventory','analytics','reports','ui']),
    requiredPermissions: z.array(z.string().trim().min(1).max(80)).max(10),
    parameterSchema: z.custom((value) => value && typeof value.safeParse === 'function'),
    outputContract: z.record(z.string(), z.unknown()),
    executionTarget: z.enum(['backend','frontend']),
    capability: z.string().trim().min(1).max(120),
    requires: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    provides: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    preconditions: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    estimatedCost: z.number().int().min(0).max(100),
    mutatesState: z.boolean(),
    requiresConfirmation: z.boolean(),
    retryPolicy: z.object({ automaticRetry: z.boolean(), maxAttempts: z.number().int().min(0).max(10).optional() }).strict(),
    handler: z.custom((value) => typeof value === 'function').optional(),
    frontendCommand: z.record(z.string(), z.unknown()).optional(),
    verificationStrategy: z.string().trim().min(1).max(300),
  }).strict()
  return schema.parse(definition)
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
      mutatesState: action.mutatesState,
      requiresConfirmation: action.requiresConfirmation,
      retryPolicy: { ...action.retryPolicy },
      verificationStrategy: action.verificationStrategy,
      available,
    }
  })
}
