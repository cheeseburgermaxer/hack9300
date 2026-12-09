import assert from 'node:assert/strict'
import { test } from 'node:test'
import { play } from './sim.mjs'

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const terms = (strategy) => Array.from({ length: 30 }, (_, i) => play(strategy, i + 1))

test('a mayor who does nothing loses the city', () => {
  for (const term of terms('idle')) assert.equal(term.approval, 0)
})

test('steady repairs keep approval in the middle band, so the top grade needs more than repairs', () => {
  const runs = terms('greedy')
  const approval = median(runs.map((r) => r.approval))
  assert.ok(approval >= 50 && approval <= 80, `median approval ${approval}`)
  // The last milestone is a goal for a second term, not something one term hands out.
  assert.ok(median(runs.map((r) => r.level)) < 5)
})
