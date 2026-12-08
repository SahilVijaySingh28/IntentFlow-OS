import { describe, expect, it } from 'vitest'
import { searchReadPlan } from './boundedReadPlanner.js'

const action = (id, provides, estimatedCost, requires = []) => ({
  id, name: id, provides: [provides], estimatedCost, executionTarget: 'backend', mutatesState: false,
  retryPolicy: { automaticRetry: true, maxAttempts: 1 },
  plan: ({ parameters }) => ({ parameters, requires: requires.map((type) => ({ type, parameters })) }),
})
const fixture = [
  action('fixture.directA', 'A', 3), action('fixture.directB', 'B', 3),
  action('fixture.shared', 'C', 3), action('fixture.viaA', 'A', 1, ['C']), action('fixture.viaB', 'B', 1, ['C']),
]
const goals = [{ type: 'A', parameters: { period: 'last_month' } }, { type: 'B', parameters: { period: 'last_month' } }]
const auth = { userId: 'fixture-user', permissions: [] }
const limits = { maxExpandedStates: 512, maxCandidates: 256, maxDurationMs: 1000, maxSteps: 40 }
const environment = { actions: fixture, validate: () => {}, permitted: () => true }

// This reference examines every action subset and derives reachable facts to a fixed point.
function exhaustiveCost(actions, required) {
  let best = Infinity
  for (let mask = 0; mask < 2 ** actions.length; mask++) {
    const chosen = actions.filter((_, index) => mask & (1 << index))
    const cost = chosen.reduce((sum, item) => sum + item.estimatedCost, 0)
    if (cost >= best) continue
    const facts = new Set()
    for (let changed = true; changed;) {
      changed = false
      for (const item of chosen) {
        const binding = item.plan({ parameters: { period: 'last_month' } })
        if (binding.requires.every((goal) => facts.has(goal.type)) && !facts.has(item.provides[0])) {
          facts.add(item.provides[0]); changed = true
        }
      }
    }
    if (required.every((goal) => facts.has(goal.type))) best = cost
  }
  return best
}

describe('bounded read planning', () => {
  it('matches an independent exact solver on a shared-prerequisite counterexample', () => {
    const result = searchReadPlan(goals, auth, new Date('2026-12-08T00:00:00Z'), limits, environment)
    expect(result.optimal).toBe(true)
    expect(result.steps.reduce((sum, step) => sum + step.estimatedCost, 0)).toBe(exhaustiveCost(fixture, goals))
    expect(result.steps.map((step) => step.actionId)).toEqual(['fixture.shared', 'fixture.viaA', 'fixture.viaB'])
  })
  it('keeps parameterized facts separate and labels exhausted budgets honestly', () => {
    const scoped = [{ type: 'A', parameters: { period: 'last_month' } }, { type: 'B', parameters: { period: 'this_month' } }]
    const result = searchReadPlan(scoped, auth, new Date('2026-12-08T00:00:00Z'), limits, environment)
    expect(result.optimal).toBe(true)
    expect(result.steps.reduce((sum, step) => sum + step.estimatedCost, 0)).toBe(6)
    const limited = searchReadPlan(goals, auth, new Date('2026-12-08T00:00:00Z'), { ...limits, maxExpandedStates: 1 }, environment)
    expect(limited).toMatchObject({ optimal: false, terminationReason: 'search_limit' })
  })
})
