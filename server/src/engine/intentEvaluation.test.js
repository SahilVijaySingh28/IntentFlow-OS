import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { parseLocalIntent } from './localIntentParser.js'
const cases = JSON.parse(readFileSync(new URL('../../tests/fixtures/intent-evaluation/step17.json', import.meta.url)))
for (const sample of cases) it(sample.category + ': ' + sample.objective, () => {
  const actual = parseLocalIntent(sample.objective, {}, new Date('2026-12-08T06:00:00Z'))
  expect(actual.status).toBe(sample.status)
  if (sample.types) expect(actual.goals.map((goal) => goal.type)).toEqual(sample.types)
  if (sample.parameters) expect(actual.goals[0].parameters).toMatchObject(sample.parameters)
  if (sample.condition) expect(actual.goals[0].condition).toEqual(sample.condition)
  if (sample.selection) expect(actual.goals[1].selection).toEqual(sample.selection)
  if (sample.ordered) expect(actual.ordered).toBe(true)
  if (sample.blocked) expect(actual.goals).toEqual([])
})
