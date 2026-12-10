// Headless Mayor-mode simulation: plays many 12-week terms with simple strategies.
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL) {
      const tsUrl = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(tsUrl)) return next(tsUrl.href, context)
    }
    return next(specifier, context)
  },
})
const M = await import('../src/game/mayor.ts')
const { SEED_ISSUES } = await import('../src/data/seedIssues.ts')
const places = JSON.parse(readFileSync(new URL('../src/data/places.json', import.meta.url), 'utf8'))
const placeList = Array.isArray(places) ? places : places.places ?? Object.values(places)[0]

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) }

export function play(strategy, seed = 1) {
  const random = rng(seed)
  let issues = structuredClone(SEED_ISSUES)
  let state = M.newTerm(issues, null)
  state = { ...state, tutorial: null }
  let n = 0
  for (let guard = 0; guard < 20 && !state.over; guard++) {
    if (strategy !== 'idle') {
      // Repair the most votes per euro first while money lasts.
      const open = issues.filter((i) => i.status === 'new')
      const score = (i) => (1 + i.votes / 12) / M.repairPrice(i, false, state.policies)
      open.sort((a, b) => score(b) - score(a))
      if (strategy === 'smart') {
        // Turn on policies when there is a free slot.
        for (const id of ['voice', 'roads', 'clean']) { const t = M.togglePolicy(state, id); if (t && !state.policies.includes(id)) state = t }
      }
      for (const issue of open) {
        const urgent = strategy === 'smart' && state.budget > 5000 && issue.votes >= 10
        const next = M.startRepair(state, issue, urgent, random) ?? M.startRepair(state, issue, false, random)
        if (next) { state = next; issues = issues.map((i) => i.id === issue.id ? { ...i, status: 'in_progress' } : i) }
      }
    }
    const plan = M.planWeek(state, issues, placeList, random)
    const { fix, votes, add, start = [] } = plan.changes
    const created = add.map((a) => ({ ...a, id: `sim-${n++}`, status: 'new', createdAt: '', demo: true }))
    const fixed = new Set(fix)
    const started = new Set(start)
    const statusOf = (i) => fixed.has(i.id) && i.status === 'in_progress' ? 'fixed' : started.has(i.id) && i.status === 'new' ? 'in_progress' : i.status
    issues = [...created, ...issues.map((i) => ({ ...i, votes: i.votes + (votes[i.id] ?? 0), status: statusOf(i) }))]
    const turn = M.finishWeek(plan, issues, created, random)
    state = turn.state
    // Events: take the honest default (the pending one resolves next planWeek).
  }
  const last = state.history.at(-1)
  return { approval: last, budget: state.budget, level: state.level, fixed: state.fixedThisTerm, history: state.history }
}

if (process.argv[1]?.endsWith("sim.mjs")) {
  for (const s of ['idle', 'greedy', 'smart']) {
    const runs = Array.from({ length: 40 }, (_, i) => play(s, i + 1))
    const a = runs.map((r) => r.approval).sort((x, y) => x - y)
    const b = runs.map((r) => r.budget).sort((x, y) => x - y)
    console.log(s, 'approval min/med/max', a[0], a[20], a.at(-1), '| budget med', b[20], '| level med', runs.map(r=>r.level).sort()[20], '| fixed med', runs.map(r=>r.fixed).sort((x,y)=>x-y)[20])
    console.log('  sample history', runs[0].history.join(' '))
  }
}
