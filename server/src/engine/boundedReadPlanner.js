import { listActions } from './actionRegistry.js'
import { factIdentity, FactStore, stableSerialize } from './factStore.js'
import { missingActionPermissions } from './permissionEngine.js'
import { validateStepParameters } from './workflowValidator.js'

const DEFAULT_LIMITS = Object.freeze({ maxExpandedStates: 512, maxCandidates: 256, maxDurationMs: 150, maxSteps: 40 })

class MinHeap {
  constructor() { this.values = [] }
  push(item) {
    const values = this.values
    values.push(item)
    for (let index = values.length - 1; index > 0;) {
      const parent = Math.floor((index - 1) / 2)
      if (compare(values[parent], values[index]) <= 0) break
      ;[values[parent], values[index]] = [values[index], values[parent]]
      index = parent
    }
  }
  pop() {
    const values = this.values
    const first = values[0]
    const tail = values.pop()
    if (values.length) {
      values[0] = tail
      for (let index = 0;;) {
        let child = index * 2 + 1
        if (child >= values.length) break
        if (child + 1 < values.length && compare(values[child + 1], values[child]) < 0) child += 1
        if (compare(values[index], values[child]) <= 0) break
        ;[values[index], values[child]] = [values[child], values[index]]
        index = child
      }
    }
    return first
  }
  get length() { return this.values.length }
}
const compare = (a, b) => a.cost - b.cost || a.sequence - b.sequence

// Exact only for this finite, read-only grounded space. Pending action frames keep
// every prerequisite and binding until the action can be scheduled legally.
export function searchReadPlan(outcomes, auth, referenceTime, limits = DEFAULT_LIMITS, environment = {}) {
  const start = performance.now()
  const actions = (environment.actions || listActions()).filter((action) => action.plan && action.executionTarget === 'backend' && !action.mutatesState)
  const validate = environment.validate || validateStepParameters
  const permitted = environment.permitted || ((step) => !missingActionPermissions(step, auth).length)
  const scope = (outcome) => ({ input: outcome.parameters, referenceTime: referenceTime.toISOString() })
  const identity = (outcome) => factIdentity(outcome.type, scope(outcome), auth.userId)
  const agenda = outcomes.map((outcome) => ({ kind: 'goal', outcome, ancestors: [] }))
  const heap = new MinHeap()
  let sequence = 0, expandedStates = 0, candidateActions = 0
  heap.push({ agenda, facts: new Map(), steps: [], cost: 0, reused: 0, sequence: sequence++ })
  const best = new Map()
  while (heap.length) {
    if (expandedStates >= limits.maxExpandedStates || candidateActions >= limits.maxCandidates || performance.now() - start > limits.maxDurationMs) {
      return { optimal: false, terminationReason: 'search_limit', expandedStates, candidateActions }
    }
    const state = heap.pop()
    const key = stableSerialize({ facts: [...state.facts.entries()].map(([id, step]) => [id, step.actionId, step.parameters]).sort(([a], [b]) => a.localeCompare(b)), agenda: state.agenda.map((frame) =>
      [frame.kind, identity(frame.outcome), frame.action?.id, frame.ancestors]) })
    if ((best.get(key) ?? Infinity) <= state.cost) continue
    best.set(key, state.cost)
    expandedStates += 1
    if (!state.agenda.length) {
      const facts = new FactStore()
      for (const outcome of outcomes) {
        const step = state.facts.get(identity(outcome))
        if (!step) throw new Error('Search completed without a required fact.')
      }
      for (const [id, step] of state.facts) facts.setFact({ identity: id, type: step.factType, value: step, valid: true })
      return { optimal: true, terminationReason: 'exhausted_cheaper_states', expandedStates, candidateActions,
        steps: state.steps, factStore: facts, roots: outcomes.map((outcome) => state.facts.get(identity(outcome))), reusedFacts: state.reused }
    }
    const [frame, ...rest] = state.agenda
    const id = identity(frame.outcome)
    if (frame.kind === 'goal') {
      if (state.facts.has(id)) {
        heap.push({ ...state, agenda: rest, reused: state.reused + 1, sequence: sequence++ })
        continue
      }
      if (frame.ancestors.includes(id) || frame.ancestors.length >= 12) continue
      for (const action of actions) {
        if (!action.provides.includes(frame.outcome.type)) continue
        candidateActions += 1
        if (candidateActions > limits.maxCandidates) break
        let binding
        try { binding = action.plan(frame.outcome, outcomes) } catch { continue }
        if (!binding) continue
        const requirements = binding.requires || []
        const ancestors = [...frame.ancestors, id]
        if (requirements.some((requirement) => ancestors.includes(identity(requirement)))) continue
        heap.push({ ...state, agenda: [
          ...requirements.map((outcome) => ({ kind: 'goal', outcome, ancestors })),
          { kind: 'apply', action, outcome: frame.outcome, binding, requirements }, ...rest,
        ], sequence: sequence++ })
      }
      continue
    }
    if (state.facts.has(id)) {
      heap.push({ ...state, agenda: rest, sequence: sequence++ })
      continue
    }
    const prerequisites = frame.requirements.map((requirement) => state.facts.get(identity(requirement)))
    if (prerequisites.some((step) => !step) || state.steps.length >= limits.maxSteps) continue
    const step = {
      stepId: `step-${state.steps.length + 1}`, actionId: frame.action.id, description: frame.action.name,
      parameters: typeof frame.binding.parameters === 'function' ? frame.binding.parameters(prerequisites) : frame.binding.parameters,
      dependsOn: [...new Set([...(frame.binding.dependencyIds || []), ...prerequisites.map((step) => step.stepId)])],
      status: 'pending', attempts: 0, maxAttempts: frame.action.retryPolicy.automaticRetry ? frame.action.retryPolicy.maxAttempts : 1,
      estimatedCost: frame.action.estimatedCost, requiresConfirmation: false, mutatesState: false, executionTarget: 'backend',
    }
    try { validate(step, new Map(state.steps.map((item) => [item.stepId, item]))) } catch { continue }
    if (!permitted(step)) continue
    step.factType = frame.outcome.type
    const facts = new Map(state.facts)
    facts.set(id, step)
    heap.push({ ...state, agenda: rest, facts, steps: [...state.steps, step], cost: state.cost + step.estimatedCost, sequence: sequence++ })
  }
  return { optimal: false, terminationReason: 'no_read_plan', expandedStates, candidateActions }
}
