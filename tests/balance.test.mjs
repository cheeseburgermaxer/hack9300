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

test('the tutorial explains each part of the screen, and a player who goes ahead skips the explanations', async () => {
  const M = await import('../src/game/mayor.ts')
  const P = await import('../src/game/progress.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const start = M.newTerm(SEED_ISSUES, null)
  const hint = (state) => P.TUTORIAL[state.tutorial]?.hint ?? null
  assert.equal(hint(start), 'goal')
  // Doing the wrong thing changes nothing.
  assert.equal(M.advanceTutorial(start, 'week'), start)
  // "Next" walks through an explanation; acting jumps over it.
  assert.equal(hint(M.advanceTutorial(start, 'next')), 'select')
  const selected = M.advanceTutorial(start, 'select')
  assert.equal(hint(selected), 'repair')
  const repaired = M.advanceTutorial(selected, 'repair')
  assert.equal(hint(repaired), 'works')
  assert.equal(repaired.budget, start.budget + 300)
  assert.equal(repaired.ledger.rewards, 300)
  assert.equal(P.tutorialReward(selected.tutorial, 'repair'), 300)
  assert.equal(P.tutorialReward(start.tutorial, 'repair'), 0)
  const week = M.advanceTutorial(repaired, 'week')
  assert.equal(hint(week), 'meters')
  // Level 2 never skips the last explanation, but "Next" finishes at once once it is won.
  assert.equal(M.advanceTutorial({ ...week, level: 2 }, 'level').tutorial, week.tutorial)
  const done = M.advanceTutorial({ ...week, level: 2 }, 'next')
  assert.equal(done.tutorial, null)
  assert.equal(done.budget, week.budget + 1_000)
  assert.equal(hint(M.advanceTutorial({ ...week, level: 1 }, 'next')), 'level')
  // Replaying starts from the first step.
  assert.equal(hint(M.restartTutorial({ ...start, tutorial: null })), 'goal')
})

test('saved games from the four-step tutorial keep their place', async () => {
  const P = await import('../src/game/progress.ts')
  const hint = (step) => (step === null ? null : P.TUTORIAL[step].hint)
  assert.deepEqual([0, 1, 2, 3].map((step) => hint(P.loadTutorialStep(step, undefined))), ['goal', 'repair', 'week', 'level'])
  assert.equal(hint(P.loadTutorialStep(3, P.TUTORIAL_VERSION)), 'works')
  assert.equal(P.loadTutorialStep(4, undefined), null)
  assert.equal(P.loadTutorialStep(null, P.TUTORIAL_VERSION), null)
  assert.equal(P.loadTutorialStep(-1, P.TUTORIAL_VERSION), null)
})

test('after the tutorial the advisor points at the most urgent thing', async () => {
  const M = await import('../src/game/mayor.ts')
  const { adviceFor } = await import('../src/game/advice.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const base = { ...M.newTerm(SEED_ISSUES, null), tutorial: null, week: 2 }
  assert.equal(adviceFor({ ...base, tutorial: 0 }, SEED_ISSUES), null)
  assert.equal(adviceFor({ ...base, scandal: 60 }, SEED_ISSUES)?.id, 'scandal')
  assert.equal(adviceFor({ ...base, level: 3 }, SEED_ISSUES)?.id, 'policySlot')
  assert.equal(adviceFor({ ...base, budget: 0 }, SEED_ISSUES)?.id, 'broke')
  const loud = SEED_ISSUES.map((issue) => issue.id === 'demo-13' ? { ...issue, votes: 40 } : issue)
  assert.deepEqual(adviceFor(base, loud), { id: 'loud', action: 'issue', issueId: 'demo-13', votes: 40 })
  // The sample reports crowd the centre: the advisor warns before a protest.
  assert.deepEqual(adviceFor(base, SEED_ISSUES)?.id, 'district')
  const calm = SEED_ISSUES.map((issue) => issue.status === 'new' ? { ...issue, status: 'in_progress' } : issue)
  assert.equal(adviceFor({ ...base, week: 3 }, calm)?.id, 'meetings')
  assert.equal(adviceFor({ ...base, over: true, scandal: 90 }, SEED_ISSUES), null)
})

test('districts: reports belong to the nearest neighbourhood and a neglected one can protest', async () => {
  const D = await import('../src/game/districts.ts')
  assert.equal(D.districtOf({ lat: 43.5697, lon: 27.8293 }), 'center')
  assert.equal(D.districtOf({ lat: 43.5526, lon: 27.8307 }), 'dobrotitsa')
  assert.equal(D.districtOf({ lat: 43.5643, lon: 27.8464 }), 'druzhba')
  const near = (i) => ({ id: `p${i}`, category: 'road', lat: 43.5526, lon: 27.8307, status: 'new', votes: 30, createdAt: '', photo: null })
  const angry = D.angriestDistrict([near(1), near(2), near(3), near(4)])
  assert.equal(angry?.id, 'dobrotitsa')
  assert.ok(angry.mood <= D.PROTEST_MOOD)
  // Repairs underway calm a district down.
  assert.equal(D.angriestDistrict([near(1), near(2), near(3), near(4)].map((i) => ({ ...i, status: 'in_progress' }))), null)
})

test('council goals: starting the right repairs pays the reward once', async () => {
  const M = await import('../src/game/mayor.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const { GOAL_REWARDS } = await import('../src/game/goals.ts')
  const open = SEED_ISSUES.filter((i) => i.status === 'new')
  const target = open[0]
  const state = { ...M.newTerm(SEED_ISSUES, null), tutorial: null, goal: { kind: 'loud', week: 1, target: 1, progress: 0, done: false, issueId: target.id } }
  const other = M.startRepair(state, open[1], false)
  assert.equal(other.goal.done, false)
  const hit = M.startRepair(state, target, false)
  assert.equal(hit.goal.done, true)
  assert.equal(hit.budget, state.budget - M.repairPrice(target, false) + GOAL_REWARDS.loud.money)
  assert.equal(hit.ledger.rewards, GOAL_REWARDS.loud.money)
  // A new term after the tutorial starts with a goal for week 1.
  assert.equal(M.newTerm(SEED_ISSUES, state).goal?.week, 1)
})

test('participatory budget: needs level 4 and repairs the most supported report for free', async () => {
  const M = await import('../src/game/mayor.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const base = { ...M.newTerm(SEED_ISSUES, null), tutorial: null, level: 3 }
  assert.equal(M.togglePolicy(base, 'people'), null)
  const state = M.togglePolicy({ ...base, level: 4 }, 'people')
  assert.deepEqual(state.policies, ['people'])
  const plan = M.planWeek(state, SEED_ISSUES, [], () => 0.99)
  const loudest = SEED_ISSUES.filter((i) => i.status === 'new').sort((a, b) => b.votes - a.votes)[0]
  assert.deepEqual(plan.changes.start, [loudest.id])
  assert.ok(plan.state.works.some((w) => w.issueId === loudest.id && w.cost === 0))
})

test('smart city: needs level 5 and makes its repairs one week shorter', async () => {
  const M = await import('../src/game/mayor.ts')
  const P = await import('../src/game/progress.ts')
  const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
  const base = { ...M.newTerm(SEED_ISSUES, null), tutorial: null, level: 4 }
  assert.equal(M.togglePolicy(base, 'smart'), null)
  const state = M.togglePolicy({ ...base, level: 5 }, 'smart')
  assert.deepEqual(state.policies, ['smart'])
  assert.equal(P.repairsForLevel(P.policyLevel('smart')), P.LEVELS[4].need)
  const water = { ...SEED_ISSUES[0], category: 'water', status: 'new' }
  const road = { ...water, category: 'road' }
  assert.equal(M.repairDueWeek(1, water, false, ['smart']), M.repairDueWeek(1, water, false, []) - 1)
  assert.equal(M.repairDueWeek(1, road, false, ['smart']), M.repairDueWeek(1, road, false, []))
  assert.ok(P.fewer(['smart'], 'streetlight') && !P.fewer(['smart'], 'trash'))
})
