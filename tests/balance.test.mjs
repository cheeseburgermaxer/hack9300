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

test('the jury demo term repeats: same seed and choices give the same week', async () => {
  const M = await import('../src/game/mayor.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const { readFileSync } = await import('node:fs')
  const places = JSON.parse(readFileSync(new URL('../src/data/places.json', import.meta.url), 'utf8'))
  const state = { ...M.newTerm(SEED_ISSUES, null, M.DEMO_SEED), week: 3 }
  assert.equal(state.seed, M.DEMO_SEED)
  const once = () => M.planWeek(state, SEED_ISSUES, places, M.randomFor(state, 'week'))
  const [a, b] = [once(), once()]
  assert.deepEqual(a.changes, b.changes)
  assert.equal(a.event, b.event)
  // A normal term is not seeded, and a new term keeps the demo seed.
  assert.equal(M.newTerm(SEED_ISSUES, null).seed, undefined)
  assert.equal(M.newTerm(SEED_ISSUES, state).seed, M.DEMO_SEED)
})
