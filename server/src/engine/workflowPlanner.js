import { listActions } from './actionRegistry.js'
import { orderSemanticGoals } from './goalOrdering.js'
import { resolveGoals } from './goalResolver.js'
import { FactStore, factIdentity } from './factStore.js'
import { missingActionPermissions } from './permissionEngine.js'
import { validateStepParameters, outputReference } from './workflowValidator.js'
import { searchReadPlan } from './boundedReadPlanner.js'

const MAX_STEPS = 40
const MAX_CANDIDATES = 256

export function planWorkflow(intent, context, auth, referenceTime = new Date()) {
  intent = { ...intent, goals: orderSemanticGoals(intent.goals, intent.relationships), ordered: intent.ordered || Boolean(intent.relationships?.length) }
  const started = performance.now()
  const outcomes = resolveGoals(intent.goals)
  const actions = listActions().filter((action) => action.plan)
  const searchEligible = !intent.ordered && outcomes.length > 1 && outcomes.every((outcome) =>
    !outcome.condition && !outcome.selection && !outcome.download && actions.some((action) =>
      action.executionTarget === 'backend' && !action.mutatesState && action.provides.includes(outcome.type)))
  const searchStart = performance.now()
  const readSearch = searchEligible ? searchReadPlan(outcomes, auth, referenceTime) : null
  const searchDurationMs = readSearch ? Math.max(1, Math.round(performance.now() - searchStart)) : 0
  const steps = []
  if (readSearch?.optimal) steps.push(...readSearch.steps)
  let barrier = []
  let candidates = 0
  let reusedFacts = 0
  const removedRedundantActions = []
  const scope = (outcome) => ({ input: outcome.parameters, referenceTime: referenceTime.toISOString() })

  function build(outcome, state, visiting = new Set()) {
    const identity = factIdentity(outcome.type, scope(outcome), auth.userId)
    if (visiting.has(identity) || visiting.size >= 12) throw new Error('Workflow dependency cycle or depth limit.')
    const existing = state.facts.getFact(outcome.type, scope(outcome), auth.userId)?.value
    if (existing) {
      state.reused.push(existing.actionId)
      return existing
    }

    const options = []
    for (const action of actions.filter((entry) => entry.provides.includes(outcome.type))) {
      if (++candidates > MAX_CANDIDATES) throw new Error('Workflow planning exceeded the search limit.')
      const binding = action.plan(outcome, outcomes)
      if (!binding) continue
      const trial = { steps: [...state.steps], facts: state.facts.fork(), reused: [...state.reused] }
      try {
        const prerequisites = (binding.requires || []).map((requirement) =>
          build(requirement, trial, new Set([...visiting, identity])))
        const step = {
          stepId: `step-${trial.steps.length + 1}`,
          actionId: action.id,
          description: action.name,
          parameters: typeof binding.parameters === 'function' ? binding.parameters(prerequisites) : binding.parameters,
          dependsOn: [...new Set([...barrier, ...(binding.dependencyIds || []), ...prerequisites.map((dependency) => dependency.stepId)])],
          status: 'pending',
          attempts: 0,
          maxAttempts: action.retryPolicy.automaticRetry ? action.retryPolicy.maxAttempts : 1,
          estimatedCost: action.estimatedCost,
          requiresConfirmation: action.requiresConfirmation,
          mutatesState: action.mutatesState,
          executionTarget: action.executionTarget,
        }
        if (trial.steps.length >= MAX_STEPS) throw new Error('Workflow contains too many actions.')
        validateStepParameters(step, new Map(trial.steps.map((item) => [item.stepId, item])))
        trial.steps.push(step)
        if (!action.mutatesState && action.executionTarget === 'backend') {
          trial.facts.createFact(outcome.type, scope(outcome), step, action.id, auth.userId)
        }
        const added = trial.steps.slice(state.steps.length)
        options.push({
          trial, step,
          denied: added.filter((item) => missingActionPermissions(item, auth).length).length,
          cost: added.reduce((total, item) => total + item.estimatedCost, 0),
        })
      } catch (error) {
        if (error.message.includes('search limit')) throw error
        state.lastError = error
      }
    }
    options.sort((a, b) => a.denied - b.denied || a.cost - b.cost || a.trial.steps.length - b.trial.steps.length || a.step.actionId.localeCompare(b.step.actionId))
    const selected = options[0]
    if (!selected) throw state.lastError || new Error(`No registered action can satisfy ${outcome.type} with these inputs.`)
    Object.assign(state, selected.trial)
    return selected.step
  }

  let plannedFacts = readSearch?.optimal ? readSearch.factStore : new FactStore()
  const presentations = []
  const seenPresentations = new Set()
  const goalRoots = new Map()
  function appendPresentation(presentation) {
    const key = `${presentation.type}:${presentation.source}`
    if (seenPresentations.has(key)) return
    seenPresentations.add(key)
    const state = { steps, facts: new FactStore(), reused: [] }
    const offset = steps.length
    const opened = build(presentation, state)
    if (presentation.condition) {
      for (const step of state.steps.slice(offset)) {
        step.condition = presentation.condition
        step.dependsOn = [...new Set([...step.dependsOn, presentation.condition.fromStep])]
      }
    }
    if (presentation.download) {
      const download = build({ ...presentation, type: 'report_download_requested', download: false }, state)
      download.dependsOn.push(opened.stepId)
    }
    steps.splice(0, steps.length, ...state.steps)
  }
  for (const [outcomeIndex, outcome] of outcomes.entries()) {
    const state = { steps, facts: plannedFacts, reused: [] }
    if (outcome.selection) {
      const source = goalRoots.get(outcome.selection.fromGoal)
      if (!source) throw new Error('A result selection needs an earlier verified ranking.')
      barrier = [...new Set([...barrier, source.stepId])]
      const selected = build({ type: 'selected_product_ids', parameters: { reference: outputReference(source, 'reference'), count: outcome.selection.count,
        type: outcome.selection.type } }, state)
      barrier = [...new Set([...barrier, selected.stepId])]
      outcome.parameters = { productIds: outputReference(selected, 'productIds') }
    }
    const root = readSearch?.optimal ? readSearch.roots[outcomeIndex] : build(outcome, state)
    if (outcome.goalId) goalRoots.set(outcome.goalId, root)
    if (outcome.selection) outcome.parameters = { productIds: outputReference(root, 'productIds') }
    if (outcome.condition) {
      const lookup = root.actionId === 'inventory.get' ? root :
        state.steps.find((step) => step.stepId === root.parameters.expectedVersion?.fromStep)
      if (lookup?.actionId !== 'inventory.get') throw new Error('A stock condition requires a product lookup.')
      const gate = { fromStep: lookup.stepId, predicate: outcome.condition }
      if (root !== lookup) root.condition = gate
      outcome.gate = gate
    }
    steps.splice(0, steps.length, ...state.steps)
    plannedFacts = state.facts
    reusedFacts += state.reused.length
    removedRedundantActions.push(...state.reused)
    const presentation = outcomes.some((item) => item.selection?.fromGoal && item.selection.fromGoal === outcome.goalId) ? null : presentationFor(outcome, root)
    if (presentation) {
      if (intent.ordered) appendPresentation(presentation)
      else presentations.push(presentation)
    }

    // A write is an ordering boundary. Reads after it resolve again against current state.
    if (root.mutatesState) {
      plannedFacts = new FactStore()
    }
    if (root.mutatesState || intent.ordered) barrier = steps.map((step) => step.stepId)
  }

  barrier = []
  for (const presentation of presentations) appendPresentation(presentation)

  const optimizedEstimatedCost = steps.reduce((total, item) => total + item.estimatedCost, 0)
  return {
    plan: steps, factStore: plannedFacts,
    metrics: {
      initialCandidateStepCount: steps.length + reusedFacts,
      optimizedPlanStepCount: steps.length,
      initialEstimatedCost: optimizedEstimatedCost + removedRedundantActions.reduce((total, id) => total + actions.find((item) => item.id === id).estimatedCost, 0),
      optimizedEstimatedCost, removedRedundantActions, reusedFacts,
      planningDurationMs: Math.max(1, Math.round(performance.now() - started)),
      candidateActionCount: readSearch?.candidateActions ?? candidates,
      expandedStates: readSearch?.expandedStates ?? 0,
      searchDurationMs,
      optimalityEstablished: Boolean(readSearch?.optimal),
      fallbackUsed: Boolean(readSearch && !readSearch.optimal),
      searchTerminationReason: readSearch?.terminationReason || 'not_applicable',
    },
  }
}

function presentationFor(outcome, root) {
  const pairs = {
    filtered_orders: 'filter_command',
    inventory_results: 'filter_command',
    order_details: 'order_detail_command',
    updated_order: 'order_detail_command',
    cancelled_order: 'order_detail_command',
    product_details: 'product_detail_command',
    updated_product: 'product_detail_command',
    product_comparison: 'comparison_command',
    customer_results: 'filter_command',
    customer_details: 'customer_detail_command',
    created_customer: 'customer_detail_command',
    updated_customer: 'customer_detail_command',
    changed_customer_status: 'customer_detail_command',
    customer_orders: 'customer_orders_command',
    customer_activity: 'customer_activity_command',
    customer_comparison: 'customer_comparison_command',
    analytical_investigation: 'investigation_command',
    generated_report: 'report_detail_command',
    report_result: 'report_detail_command',
  }
  const type = pairs[outcome.type]
  if (!type || ['summary', 'table'].includes(outcome.preference)) return null
  return {
    type,
    parameters: type === 'filter_command'
      ? { route: { inventory_results: '/inventory', customer_results: '/customers' }[outcome.type] || '/orders',
        ...Object.fromEntries(Object.entries(outcome.parameters).map(([key, value]) => [key, key === 'logic' ? JSON.stringify(value) : String(value)])) }
      : { ...outcome.parameters, mutation: root.requiresConfirmation },
    source: root.stepId,
    condition: outcome.gate,
    download: outcome.download,
  }
}
