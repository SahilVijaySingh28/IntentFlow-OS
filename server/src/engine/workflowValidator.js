import { getAction } from './actionRegistry.js'
import { conditionGateSchema } from './conditions.js'

export function outputReference(step, field) {
  return { fromStep: step.stepId, field }
}

function mapParameters(parameters, read) {
  if (Array.isArray(parameters)) return parameters.map((item) => mapParameters(item, read))
  if (!parameters || typeof parameters !== 'object') return parameters
  if (Object.hasOwn(parameters, 'fromStep')) {
    if (Object.keys(parameters).length !== 2 || typeof parameters.field !== 'string') throw new Error('Invalid output reference.')
    return read(parameters.fromStep, parameters.field)
  }
  return Object.fromEntries(Object.entries(parameters).map(([key, value]) => [key, mapParameters(value, read)]))
}

export function validateStepParameters(step, stepsById) {
  const action = getAction(step.actionId)
  if (step.condition) {
    const gate = conditionGateSchema.parse(step.condition)
    const source = stepsById.get(gate.fromStep)
    if (source?.actionId !== 'inventory.get' || source.stepId === step.stepId ||
        !['inventory.updateStock', 'ui.openProductDetails', 'ui.navigateInventory'].includes(step.actionId)) throw new Error('Invalid condition source or branch.')
    if (step.actionId === 'inventory.updateStock' && step.parameters.expectedVersion?.fromStep !== gate.fromStep) {
      throw new Error('A conditional stock change must use the evaluated record version.')
    }
  }
  const parameters = mapParameters(step.parameters, (sourceId, field) => {
    const source = stepsById.get(sourceId)
    const fields = source && getAction(source.actionId).referenceFields
    if (!step.dependsOn.includes(sourceId) || !fields || !Object.hasOwn(fields, field)) {
      throw new Error(`Invalid output reference for ${step.actionId}.`)
    }
    return fields[field]
  })
  if (!action.parameterSchema.safeParse(parameters).success) throw new Error(`Invalid parameters for ${step.actionId}.`)
}

export function resolveStepParameters(step, facts) {
  const params = mapParameters(step.parameters, (sourceId, field) => {
    const fact = facts.get(sourceId)
    if (!fact || !Object.hasOwn(fact, field)) throw new Error('Missing verified dependency output.')
    return fact[field]
  })
  return getAction(step.actionId).parameterSchema.parse(params)
}

export function validateWorkflowPlan(plan) {
  if (!Array.isArray(plan) || plan.length === 0 || plan.length > 100) throw new Error('Invalid workflow size.')
  const steps = new Map()
  for (const step of plan) {
    if (!/^step-[1-9][0-9]*$/.test(step.stepId) || steps.has(step.stepId)) throw new Error('Invalid or duplicate workflow step ID.')
    steps.set(step.stepId, step)
    const action = getAction(step.actionId)
    if (!action || action.executionTarget !== step.executionTarget || action.mutatesState !== step.mutatesState ||
        action.estimatedCost !== step.estimatedCost ||
        action.requiresConfirmation !== step.requiresConfirmation || !Array.isArray(step.dependsOn) ||
        new Set(step.dependsOn).size !== step.dependsOn.length) throw new Error(`Invalid metadata for ${step.actionId}.`)
  }

  const visiting = new Set()
  const visited = new Set()
  const orderedStepIds = []
  function visit(id) {
    if (visiting.has(id)) throw new Error('Workflow dependency cycle detected.')
    if (visited.has(id)) return
    if (!steps.has(id)) throw new Error('Unknown workflow dependency.')
    visiting.add(id)
    for (const dependency of steps.get(id).dependsOn) visit(dependency)
    visiting.delete(id)
    visited.add(id)
    orderedStepIds.push(id)
  }
  for (const id of steps.keys()) visit(id)
  for (const step of plan) validateStepParameters(step, steps)
  return { valid: true, orderedStepIds }
}
