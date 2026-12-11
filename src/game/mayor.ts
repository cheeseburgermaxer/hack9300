import type { WeekChanges } from '../data/issueStore'
import type { TKey } from '../i18n'
import { closeOption, makeNews, showIssue, stats, type NewsItem, type NewsKind, type NewsOption } from '../news/news'
import type { Issue, IssueCategory, Lang, NewIssue, Place, PlaceKind } from '../types'
import {
  faster,
  fewer,
  halfPrice,
  LEVELS,
  levelFor,
  levelName,
  policyMood,
  policySlots,
  peoplesChoice,
  policyLevel,
  policyUpkeep,
  taxRate,
  TUTORIAL_VERSION,
  tutorialStep,
  urgentUnlocked,
  type PolicyId,
  type TutorialEvent,
} from './progress'
import { MAX_VOICES, voice, weekVoices, type Voice } from './voices'
import { AGENDA, applyAction, clamp100, drift, MORALE_START, moraleWeeks, POWER_START, powerIncome, type ActionId } from './actions'
import { angriestDistrict, districtName, type DistrictId } from './districts'
import { GOAL_MISS_POWER, GOAL_REWARDS, goalCounts, pickGoal, type Goal } from './goals'

// Mayor mode: a small turn-based city game played on top of the real reports.
//
// One turn is one week. The mayor spends the budget on repairs; at the end of the
// week repairs finish, taxes come in, residents file new reports and support old
// ones, and sometimes a city event asks for a decision. Approval depends on how many
// open problems there are and how many votes they have. A term lasts TERM_WEEKS weeks.
//
// Everything here is plain functions, so the rules are easy to read and tweak.

export const TERM_WEEKS = 12
export const START_BUDGET = 6_000

/** Price (euro) and duration (weeks) of a repair, per category. Urgent repairs cost double and finish this week. */
export const REPAIRS: Record<IssueCategory, { cost: number; weeks: number }> = {
  streetlight: { cost: 450, weeks: 1 },
  road: { cost: 2_200, weeks: 2 },
  trash: { cost: 300, weeks: 1 },
  greenery: { cost: 750, weeks: 1 },
  playground: { cost: 1_500, weeks: 2 },
  water: { cost: 1_900, weeks: 2 },
  traffic: { cost: 900, weeks: 1 },
  other: { cost: 600, weeks: 1 },
}

export interface Work {
  issueId: string
  /** The repair finishes at the end of this week */
  due: number
  cost: number
  urgent: boolean
}

export type EventKind =
  | 'subsidy' | 'stormDamage' | 'festival' | 'petition' | 'frost' | 'donor'
  // Temptations: option "a" is the bad decision. It pays now and bites later.
  | 'envelope' | 'statue' | 'cheapAsphalt' | 'fireworks' | 'parkSale' | 'cousin'
  // A neglected district takes to the streets
  | 'protest'

/** A bad decision coming back to haunt the mayor some weeks later. */
export type FalloutKind = 'envelope' | 'cheapAsphalt' | 'cousin' | 'fireworks' | 'statue'

export const TEMPTATIONS: EventKind[] = ['envelope', 'statue', 'cheapAsphalt', 'fireworks', 'parkSale', 'cousin']
const FALLOUT_KINDS: FalloutKind[] = ['envelope', 'cheapAsphalt', 'cousin', 'fireworks', 'statue']
/** At this much suspicion the city council removes the mayor. */
export const SCANDAL_MAX = 100

export interface MayorState {
  term: number
  week: number
  budget: number
  /** Short-lived approval bonus or penalty from events; it fades every week */
  mood: number
  works: Work[]
  /** Approval at the start and at the end of every week, for the chart */
  history: number[]
  fixedThisTerm: number
  /** A city event waiting for the mayor's decision */
  pending: { kind: EventKind; newsId: string; district?: DistrictId } | null
  lastEvent: EventKind | null
  over: boolean
  termNewsId?: string
  introShown: boolean
  // ----- Kept from term to term -----
  /** Milestone 1–5 (see progress.ts) */
  level: number
  /** Repairs finished over all terms; they raise the level */
  repairsDone: number
  policies: PolicyId[]
  /** "Voice of the city", newest first */
  feed: Voice[]
  /** Tutorial step (index into TUTORIAL), or null when finished or skipped */
  tutorial: number | null
  /** Which TUTORIAL the step counts in (TUTORIAL_VERSION); missing in older saves */
  tutorialVersion?: number
  /** Suspicion 0–100: bad decisions raise it, it fades a little every week, at 100 the mayor is removed */
  scandal: number
  /** Consequences of bad decisions still on their way */
  fallout: { kind: FalloutKind; due: number }[]
  /** Bad decisions taken this term, for the "the city will remember you as…" title */
  deeds: EventKind[]
  /** The term ended early: the council removed the mayor */
  impeached?: boolean
  /** Political power 0–100: the council's backing (see actions.ts) */
  power: number
  /** Staff morale 0–100: how fast the city's crews work */
  morale: number
  /** Meetings left this week for mayor actions */
  agenda: number
  /** The week each mayor action was last used (for cooldowns) */
  used: Partial<Record<ActionId, number>>
  /** Set for the repeatable demo term: the same choices bring the same reports and events */
  seed?: number
  /** The council's goal for this week (see goals.ts), or null during the tutorial */
  goal: Goal | null
  /** Where the money went this week, for the weekly report */
  ledger: Ledger
  /** Council goals reached this term */
  goalsMet?: number
}

/** Money moved this week outside taxes. Spending is negative. */
export interface Ledger {
  repairs: number
  actions: number
  events: number
  rewards: number
}

export const EMPTY_LEDGER: Ledger = { repairs: 0, actions: 0, events: 0, rewards: 0 }

const book = (ledger: Ledger | undefined, entry: keyof Ledger, amount: number): Ledger =>
  amount ? { ...(ledger ?? EMPTY_LEDGER), [entry]: (ledger ?? EMPTY_LEDGER)[entry] + amount } : ledger ?? EMPTY_LEDGER

/**
 * The tutorial reacts to what the player did (see progress.ts), and pays its reward into the
 * week's ledger. Reaching the last step after level 2 is already won finishes it at once.
 */
export function advanceTutorial(state: MayorState, event: TutorialEvent): MayorState {
  const first = tutorialStep(state, event)
  const done = first.state.level >= 2 ? tutorialStep(first.state, 'level') : { state: first.state, reward: 0 }
  const reward = first.reward + done.reward
  return reward ? { ...done.state, ledger: book(done.state.ledger, 'rewards', reward) } : done.state
}

/** Starts the tutorial again from the first step (from "How to play"). */
export function restartTutorial(state: MayorState): MayorState {
  return { ...state, tutorial: 0, tutorialVersion: TUTORIAL_VERSION }
}

/** Seed of the demo term shown to the jury. */
export const DEMO_SEED = 9300

/** A repeatable random number generator (mulberry32) for one moment of a seeded game. */
export function seededRandom(...parts: (number | string)[]) {
  let h = 2166136261
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Math.random, or for a seeded (demo) game a generator that repeats for the same week and purpose. */
export function randomFor(state: Pick<MayorState, 'seed' | 'term' | 'week'>, purpose: string) {
  return state.seed === undefined ? Math.random : seededRandom(state.seed, state.term, state.week, purpose)
}

/** Event mood plus the permanent bonus of the policies, minus what the rumours cost. */
export const moodOf = (state: Pick<MayorState, 'mood' | 'policies'> & { scandal?: number }) =>
  state.mood + policyMood(state.policies) - scandalPenalty(state.scandal ?? 0)

/** Approval points lost to suspicion: nothing at first, then more and more. */
export const scandalPenalty = (scandal: number) => Math.floor(Math.max(0, scandal - 10) / 6)

// ---------- Numbers ----------

/** Residents' approval, 0–100. Every open problem lowers it, more so when it has many votes. */
export function approval(issues: Issue[], mood: number) {
  let pressure = 0
  for (const issue of issues) {
    if (issue.status === 'fixed') continue
    const weight = 1 + issue.votes / 12
    pressure += issue.status === 'in_progress' ? weight / 2 : weight
  }
  return clamp(Math.round(100 - pressure * 2 + mood), 0, 100)
}

/** Taxes for one week: a happier city pays more. Policies can lower taxes and cost upkeep. */
export function weeklyIncome(approvalValue: number, policies: PolicyId[] = [], power = POWER_START) {
  const taxes = Math.round(((700 + approvalValue * 18) * taxRate(policies)) / 10) * 10
  return taxes - policyUpkeep(policies) + powerIncome(power)
}

export function repairPrice(issue: Issue, urgent: boolean, policies: PolicyId[] = []) {
  return REPAIRS[issue.category].cost * (urgent ? 2 : 1) * (halfPrice(policies, issue.category) ? 0.5 : 1)
}

export function grade(approvalValue: number): TKey {
  if (approvalValue >= 80) return 'grade_legend'
  if (approvalValue >= 65) return 'grade_loved'
  if (approvalValue >= 50) return 'grade_good'
  if (approvalValue >= 35) return 'grade_mixed'
  return 'grade_poor'
}

/** "12 400 €" / "€12,400" */
export function euro(amount: number, lang: Lang) {
  return new Intl.NumberFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(amount)
}

/** Money inside a news item is stored as "#eur:1200" and formatted in the reader's language. */
const money = (amount: number) => `#eur:${Math.round(amount)}`

// ---------- Term ----------

export function newTerm(issues: Issue[], previous?: MayorState | null, seed = previous?.seed): MayorState {
  const works = (previous?.works ?? []).filter((w) => issues.some((i) => i.id === w.issueId && i.status === 'in_progress'))
  const policies = previous?.policies ?? []
  const state = withOrphanWorks({
    term: (previous?.term ?? 0) + 1,
    week: 1,
    budget: START_BUDGET,
    mood: 0,
    works: works.map((w) => ({ ...w, due: 1 })),
    history: [approval(issues, policyMood(policies))],
    fixedThisTerm: 0,
    pending: null,
    lastEvent: null,
    over: false,
    introShown: previous?.introShown ?? false,
    level: previous?.level ?? 1,
    repairsDone: previous?.repairsDone ?? 0,
    policies,
    feed: previous?.feed ?? [],
    tutorial: previous ? previous.tutorial : 0,
    tutorialVersion: TUTORIAL_VERSION,
    // A fresh term starts with a clean slate, but people don't forget everything.
    scandal: Math.min(30, Math.floor((previous?.scandal ?? 0) / 3)),
    fallout: [],
    deeds: [],
    // Some of the council's backing and the crews' spirit carry over to the next term.
    power: previous ? clamp100(previous.power * 0.5 + POWER_START * 0.5) : POWER_START,
    morale: previous ? clamp100(previous.morale * 0.5 + MORALE_START * 0.5) : MORALE_START,
    agenda: AGENDA,
    used: {},
    ...(seed === undefined ? {} : { seed }),
    goal: null,
    ledger: EMPTY_LEDGER,
    goalsMet: 0,
  }, issues)
  return withGoal(state, issues)
}

/** Gives the week a council goal when it has none (not during the tutorial or after the term). */
export function withGoal(state: MayorState, issues: Issue[]): MayorState {
  if (state.goal?.week === state.week || state.tutorial !== null || state.over) return state
  const goal = pickGoal(state.week, issues, approval(issues, moodOf(state)), randomFor(state, 'goal'), state.goal?.kind)
  return { ...state, goal }
}

/** Pays the goal's reward and marks it done. */
function reachGoal(state: MayorState): MayorState {
  if (!state.goal || state.goal.done) return state
  const reward = GOAL_REWARDS[state.goal.kind]
  return {
    ...state,
    goal: { ...state.goal, done: true, progress: state.goal.target },
    goalsMet: (state.goalsMet ?? 0) + 1,
    budget: state.budget + reward.money,
    power: clamp100(state.power + reward.power),
    mood: state.mood + reward.mood,
    ledger: book(state.ledger, 'rewards', reward.money),
  }
}

/** One step towards the goal; pays the reward when it is reached. */
function advanceGoal(state: MayorState, by = 1): MayorState {
  const goal = state.goal
  if (!goal || goal.done) return state
  const progress = Math.min(goal.target, goal.progress + by)
  const next = { ...state, goal: { ...goal, progress } }
  return progress >= goal.target ? reachGoal(next) : next
}

/** A mayor action (see actions.ts), with the money booked and the "hold meetings" goal counted. */
export function takeAction(state: MayorState, id: ActionId): MayorState | null {
  const next = applyAction(state, id)
  if (!next) return null
  const booked = { ...next, ledger: book(state.ledger, 'actions', next.budget - state.budget) }
  return booked.goal?.kind === 'meetings' ? advanceGoal(booked) : booked
}

/** Reports already "in progress" without a repair of ours (e.g. the sample reports) finish next week. */
function withOrphanWorks(state: MayorState, issues: Issue[]): MayorState {
  const live = new Set(issues.filter((i) => i.status === 'in_progress').map((i) => i.id))
  const works = state.works.filter((w) => live.has(w.issueId))
  const known = new Set(works.map((w) => w.issueId))
  const orphans = issues
    .filter((i) => i.status === 'in_progress' && !known.has(i.id))
    .map((i) => ({ issueId: i.id, due: state.week + 1, cost: 0, urgent: false }))
  return orphans.length || works.length !== state.works.length ? { ...state, works: [...works, ...orphans] } : state
}

export function introNews(): NewsItem {
  return makeNews('mayorIntro', {
    vars: { weeks: TERM_WEEKS, budget: money(START_BUDGET) },
    effects: [
      { label: 'effect_weeks', value: String(TERM_WEEKS), tone: 'neutral' },
      { label: 'effect_budget', value: money(START_BUDGET), tone: 'neutral' },
      { label: 'effect_goalApproval', value: '80 %', tone: 'good' },
    ],
    options: [{ label: 'news_mayorIntro_opt_start', hint: 'news_mayorIntro_opt_start_hint', action: { type: 'view', view: 'issues' } }],
  })
}

/** A new milestone: the reward and what it unlocks. */
export function levelUpNews(level: number, reward: number): NewsItem {
  const unlock = LEVELS[level - 1]?.unlock
  const slots = policySlots(level)
  return makeNews('levelUp', {
    vars: { level, name: `@${levelName(level)}`, reward: money(reward), unlock: unlock ? `@${unlock}` : '', slots },
    effects: [
      { label: 'effect_level', value: `@${levelName(level)}`, tone: 'good' },
      { label: 'effect_budget', value: `+${money(reward)}`, tone: 'good' },
      ...(unlock ? [{ label: 'effect_unlock', value: `@${unlock}`, tone: 'good' } as const] : []),
    ],
    options: [
      ...(slots > 0 ? [{ label: 'news_levelUp_opt_policies', hint: 'news_levelUp_opt_policies_hint', action: { type: 'mayor', choice: 'policies' } } as NewsOption] : []),
      closeOption('news_levelUp_opt_ok'),
    ],
  })
}

/** Turns a policy on or off. Returns null when there is no free slot. */
export function togglePolicy(state: MayorState, id: PolicyId): MayorState | null {
  if (state.over) return null
  if (state.policies.includes(id)) return { ...state, policies: state.policies.filter((p) => p !== id) }
  if (state.policies.length >= policySlots(state.level) || state.level < policyLevel(id)) return null
  return { ...state, policies: [...state.policies, id] }
}

// ---------- Repairs ----------

export function startRepair(state: MayorState, issue: Issue, urgent: boolean, random = Math.random): MayorState | null {
  const cost = repairPrice(issue, urgent, state.policies)
  if (state.over || cost > state.budget || issue.status !== 'new' || (urgent && !urgentUnlocked(state.level))) return null
  const due = repairDueWeek(state.week, issue, urgent, state.policies, state.morale)
  let next: MayorState = {
    ...state,
    budget: state.budget - cost,
    works: [...state.works.filter((w) => w.issueId !== issue.id), { issueId: issue.id, due, cost, urgent }],
    feed: addVoices(state.feed, [voice(issue.votes >= 8 ? 'voice_workingFinally' : 'voice_working', 'good', state.week, random, { issueId: issue.id })]),
    ledger: book(state.ledger, 'repairs', -cost),
  }
  if (goalCounts(state.goal, issue)) next = advanceGoal(next)
  const tutorial = tutorialStep(next, 'repair')
  return { ...tutorial.state, ledger: book(tutorial.state.ledger, 'rewards', tutorial.reward) }
}

export function repairDueWeek(week: number, issue: Issue, urgent: boolean, policies: PolicyId[] = [], morale = MORALE_START) {
  if (urgent) return week
  return week + Math.max(1, REPAIRS[issue.category].weeks - (faster(policies, issue.category) ? 1 : 0) + moraleWeeks(morale))
}

function addVoices(feed: Voice[], voices: Voice[]) {
  return [...voices, ...feed].slice(0, MAX_VOICES)
}

// ---------- End of the week ----------

export interface WeekPlan {
  changes: WeekChanges
  /** The game state after the week, before the new reports get their ids */
  state: MayorState
  done: string[]
  event: EventKind | null
  petitionIssue: string | null
  approvalBefore: number
  budgetBefore: number
  /** Bad decisions that came back this week */
  fallout: FalloutKind[]
  /** The district that protests (event "protest") */
  district: DistrictId | null
  /** The report residents chose for a free repair (participatory budget) */
  peoplesPick: string | null
}

/** Decides everything that happens at the end of the week. The caller saves `changes`, then calls finishWeek. */
export function planWeek(state: MayorState, issues: Issue[], places: Place[], random = Math.random): WeekPlan {
  const approvalBefore = approval(issues, moodOf(state))
  const { works } = withOrphanWorks(state, issues)
  const done = works.filter((w) => w.due <= state.week).map((w) => w.issueId)

  // Residents keep supporting problems that wait; popular ones grow faster.
  const votes: Record<string, number> = Object.create(null)
  for (const issue of issues) {
    if (issue.status !== 'new') continue
    const extra = Math.floor(random() * 3) + (issue.votes >= 15 ? 1 : 0)
    if (extra) votes[issue.id] = extra
  }

  // New reports from around the city
  const count = 3 + Math.floor(random() * 3)
  const add = Array.from({ length: count }, () => randomReport(places, random))
    .filter((r) => r !== null)
    // A cleaning policy prevents half of the litter and greenery problems
    .filter((r) => !fewer(state.policies, r.category) || random() < 0.5)

  // Sometimes a city event (not in the first week, never twice in a row)
  let event: EventKind | null = null
  let petitionIssue: string | null = null
  if (state.week >= 2 && random() < 0.6) {
    const kinds = (['subsidy', 'stormDamage', 'festival', 'petition', 'frost', 'donor', ...TEMPTATIONS] as EventKind[]).filter((k) => k !== state.lastEvent)
    event = kinds[Math.floor(random() * kinds.length)]
    if (event === 'petition') {
      const target = issues.filter((i) => i.status === 'new').sort((a, b) => b.votes - a.votes)[0]
      if (target) {
        petitionIssue = target.id
        votes[target.id] = (votes[target.id] ?? 0) + 12
      } else {
        event = 'donor'
      }
    }
  }

  // A district left with many waiting problems takes to the streets. Its own random
  // stream keeps the rest of a seeded (demo) week as it was.
  let district: DistrictId | null = null
  const angry = state.week >= 2 && state.lastEvent !== 'protest' && event !== 'petition' ? angriestDistrict(issues) : null
  if (angry && randomFor(state, 'protest')() < 0.5) {
    event = 'protest'
    district = angry.id
  }

  // Participatory budget: residents pick the most supported waiting problem; the city repairs it for free.
  const peoplesPick = peoplesChoice(state.policies)
    ? issues.filter((i) => i.status === 'new' && i.id !== petitionIssue).sort((a, b) => b.votes - a.votes)[0]?.id ?? null
    : null

  // An event left undecided gets its default outcome now
  let next: MayorState = { ...state, works: works.filter((w) => !done.includes(w.issueId)) }
  if (peoplesPick) next = { ...next, works: [...next.works, { issueId: peoplesPick, due: state.week + 1, cost: 0, urgent: false }] }
  const defaults = state.pending ? applyChoice(next, state.pending.kind, DEFAULT_CHOICE[state.pending.kind], places, random) : null
  if (defaults) {
    next = defaults.state
    add.push(...defaults.add)
  }

  // Bad decisions whose time has come
  const fired: FalloutKind[] = []
  for (const item of next.fallout.filter((f) => f.due <= state.week)) {
    // A bribe is not always found out; more suspicion, more journalists.
    if (item.kind === 'envelope' && random() > 0.55 + next.scandal / 200) continue
    const hit = FALLOUT[item.kind]
    next = {
      ...next,
      budget: Math.max(0, next.budget - (hit.fine ?? 0)),
      ledger: book(next.ledger, 'events', -Math.min(next.budget, hit.fine ?? 0)),
      mood: next.mood - (hit.mood ?? 0),
      scandal: clamp(next.scandal + (hit.scandal ?? 0), 0, SCANDAL_MAX),
    }
    if (hit.reports) add.push(...reportsOf(hit.reports[0], hit.reports[1], places, random))
    fired.push(item.kind)
  }
  next = { ...next, fallout: next.fallout.filter((f) => f.due > state.week) }

  return {
    changes: { fix: done, votes, add, ...(peoplesPick ? { start: [peoplesPick] } : {}) },
    state: next,
    done,
    event,
    petitionIssue,
    approvalBefore,
    budgetBefore: state.budget,
    fallout: fired,
    district,
    peoplesPick,
  }
}

/** After the week's changes are saved: taxes, the new week, and the stories for the news pop-ups. */
export function finishWeek(plan: WeekPlan, after: Issue[], created: Issue[], random = Math.random): { state: MayorState; stories: NewsItem[] } {
  let s = plan.state
  // The approval goal is checked now, before the new week starts.
  if (s.goal?.kind === 'approval' && !s.goal.done && approval(after, moodOf(s)) >= s.goal.target) s = reachGoal(s)
  const goal = s.goal
  const goalMissed = goal !== null && !goal.done
  const approvalNow = approval(after, moodOf(s))
  const taxes = weeklyIncome(approvalNow, s.policies, POWER_START) + policyUpkeep(s.policies)
  const council = powerIncome(s.power)
  const income = weeklyIncome(approvalNow, s.policies, s.power)
  // Finished repairs show the council the mayor delivers; otherwise power and morale drift to the middle.
  const powerNow = clamp100(drift(s.power, 45) + Math.min(4, plan.done.length) - (goalMissed ? GOAL_MISS_POWER : 0))
  const moraleNow = clamp100(drift(s.morale, 55))
  const upkeep = policyUpkeep(s.policies)
  const finishedWeek = s.week
  const impeached = s.scandal >= SCANDAL_MAX
  const over = finishedWeek >= TERM_WEEKS || impeached
  const mood = Math.trunc(s.mood * 0.6)
  const repairsDone = s.repairsDone + plan.done.length
  const level = Math.max(s.level, levelFor(repairsDone))
  const reward = LEVELS.slice(s.level, level).reduce((sum, l) => sum + l.reward, 0)
  const loudest = after.filter((i) => i.status === 'new').sort((a, b) => b.votes - a.votes)[0]
  const voices = weekVoices({
    week: finishedWeek,
    done: plan.done,
    created: created.map((i) => i.id),
    loudest: loudest ? { id: loudest.id, votes: loudest.votes } : null,
    approval: approvalNow,
    budget: s.budget + income,
    taxesCut: s.policies.includes('taxes'),
  }, random)
  if (plan.peoplesPick) voices.unshift(voice('voice_people', 'good', finishedWeek, random, { issueId: plan.peoplesPick }))
  let state: MayorState = withOrphanWorks({
    ...s,
    week: over ? finishedWeek : finishedWeek + 1,
    budget: Math.max(0, s.budget + income + reward),
    mood,
    history: [...s.history, approvalNow],
    fixedThisTerm: s.fixedThisTerm + plan.done.length,
    pending: null,
    lastEvent: plan.event ?? s.lastEvent,
    over,
    repairsDone,
    level,
    feed: addVoices(s.feed, voices),
    // Rumours fade slowly when nothing new happens.
    scandal: impeached ? s.scandal : Math.max(0, s.scandal - 5),
    impeached: impeached || undefined,
    power: powerNow,
    morale: moraleNow,
    agenda: AGENDA,
    ledger: EMPTY_LEDGER,
  }, after)
  const weekStep = tutorialStep(state, 'week')
  const levelStep = weekStep.state.level >= 2 ? tutorialStep(weekStep.state, 'level') : { state: weekStep.state, reward: 0 }
  state = withGoal(levelStep.state, after)
  const budget = state.budget
  const ledger = s.ledger ?? EMPTY_LEDGER
  // The budget at the start of the week: the ledger explains every euro from there to now.
  const weekStart = s.budget - ledger.repairs - ledger.actions - ledger.events - ledger.rewards
  const spent = (label: TKey, amount: number) =>
    amount ? [{ label, value: `${amount > 0 ? '+' : '−'}${money(Math.abs(amount))}`, tone: amount > 0 ? 'good' : 'bad' } as const] : []

  const stories: NewsItem[] = []
  const newest = created[0]
  // When the next repair now underway will be finished, for the report's headline
  const lastCheckpoint = s.history[s.history.length - 1] ?? plan.approvalBefore
  const nextDue = state.works.length ? Math.min(...state.works.map((w) => w.due)) : 0
  stories.push(
    makeNews('week', {
      ...(loudest ? { issueId: loudest.id } : {}),
      vars: { week: finishedWeek, done: plan.done.length, new: created.length, income: money(income + upkeep), ...(nextDue ? { nextDue } : {}), ...(loudest ? { votes: loudest.votes } : {}) },
      effects: [
        ...spent('effect_taxes', taxes),
        ...spent('effect_council', council),
        ...spent('effect_upkeep', -upkeep),
        ...spent('effect_spentRepairs', ledger.repairs),
        ...spent('effect_spentActions', ledger.actions),
        ...spent('effect_spentEvents', ledger.events),
        ...spent('effect_rewards', ledger.rewards + reward + weekStep.reward + levelStep.reward),
        { label: 'effect_budget', value: `${money(weekStart)} → ${money(budget)}`, tone: budget >= weekStart ? 'good' : 'bad' },
        // From the last weekly checkpoint (the same line the office's chart draws)
        { label: 'effect_approval', value: `${lastCheckpoint} % → ${approvalNow} %`, tone: tone(approvalNow - lastCheckpoint) },
        { label: 'effect_power', value: `${s.power} → ${powerNow}`, tone: tone(powerNow - s.power) },
        { label: 'effect_repairs', value: String(plan.done.length), tone: plan.done.length ? 'good' : 'neutral' },
        { label: 'effect_new', value: `+${created.length}`, tone: created.length ? 'bad' : 'neutral' },
        ...(goal ? [{ label: 'effect_goal', value: `@${goal.done ? 'goal_reached' : 'goal_missed'}`, tone: goal.done ? 'good' : 'bad' } as const] : []),
      ],
      options: [
        closeOption(over ? 'news_opt_ok' : 'news_week_opt_next'),
        ...(loudest
          ? [{ label: 'news_week_opt_loudest', hint: 'news_week_opt_loudest_hint', action: { type: 'issue', issueId: loudest.id } } as NewsOption]
          : newest ? [{ label: 'news_week_opt_newest', hint: 'news_opt_show_hint', action: { type: 'issue', issueId: newest.id } } as NewsOption] : []),
      ],
    }),
  )
  if (level > s.level) stories.push(levelUpNews(level, reward))
  for (const kind of plan.fallout) stories.push(falloutNews(kind))

  if (impeached) {
    const story = makeNews('impeached', {
      vars: { week: finishedWeek, scandal: s.scandal },
      effects: [
        { label: 'effect_scandal', value: `${s.scandal} %`, tone: 'bad' },
        { label: 'effect_approval', value: `${approvalNow} %`, tone: 'bad' },
        { label: 'effect_legacy', value: `@${legacyOf(s.deeds, s.scandal)}`, tone: 'bad' },
      ],
      options: [
        { label: 'news_term_opt_new', hint: 'news_impeached_opt_new_hint', action: { type: 'mayor', choice: 'newTerm' } },
        { label: 'news_term_opt_look', action: { type: 'close' } },
      ],
    })
    stories.push(story)
    return { state: { ...state, termNewsId: story.id }, stories }
  }

  if (over) {
    const fixed = stats(after).fixed
    if (plan.event === 'petition' && plan.petitionIssue) stories.push(eventNews('petition', plan.petitionIssue, after))
    const term = makeNews('term', {
        vars: { grade: `@${grade(approvalNow)}`, weeks: TERM_WEEKS, approval: `${approvalNow} %`, fixed: state.fixedThisTerm, budget: money(budget) },
        effects: [
          { label: 'effect_approval', value: `${approvalNow} %`, tone: approvalNow >= 50 ? 'good' : 'bad' },
          { label: 'effect_repairs', value: String(state.fixedThisTerm), tone: 'good' },
          ...(state.goalsMet ? [{ label: 'effect_goals', value: String(state.goalsMet), tone: 'good' } as const] : []),
          { label: 'effect_fixed', value: String(fixed), tone: 'neutral' },
          { label: 'effect_budget', value: money(budget), tone: 'neutral' },
          { label: 'effect_legacy', value: `@${legacyOf(s.deeds, s.scandal)}`, tone: s.deeds.length ? 'bad' : 'good' },
        ],
        options: [
          { label: 'news_term_opt_new', hint: 'news_term_opt_new_hint', action: { type: 'mayor', choice: 'newTerm' } },
          { label: 'news_term_opt_look', action: { type: 'close' } },
        ],
    })
    stories.push(term)
    return { state: { ...state, termNewsId: term.id }, stories }
  }

  if (plan.event) {
    const district = plan.district ?? undefined
    const story = eventNews(plan.event, plan.petitionIssue, after, district)
    stories.push(story)
    if (plan.event !== 'petition') return { state: { ...state, pending: { kind: plan.event, newsId: story.id, ...(district ? { district } : {}) } }, stories }
  }
  return { state, stories }
}

// ---------- City events ----------

const EVENT_AMOUNTS = {
  subsidyA: 4_000,
  subsidyB: 2_000,
  subsidyMood: 6,
  storm: 1_200,
  festival: 1_500,
  festivalMood: 8,
  festivalLoss: 4,
  frost: 1_000,
  donor: 1_500,
  // Temptations
  envelope: 5_000,
  envelopeScandal: 35,
  honestMood: 3,
  statue: 2_500,
  statueMood: 6,
  trees: 600,
  treesMood: 4,
  asphalt: 1_500,
  asphaltScandal: 15,
  fireworks: 1_800,
  fireworksMood: 14,
  parkSale: 4_000,
  parkSaleMood: 10,
  parkSaleScandal: 10,
  cousin: 1_200,
  cousinScandal: 25,
  protest: 300,
  protestMood: 5,
  protestTrust: 6,
  protestAnger: 6,
  protestPower: 5,
}

/** What each bad decision does when it comes back. */
const FALLOUT: Record<FalloutKind, { after: number; fine?: number; mood?: number; scandal?: number; reports?: [IssueCategory, number] }> = {
  envelope: { after: 3, fine: 2_000, mood: 12, scandal: 20 },
  cheapAsphalt: { after: 2, mood: 6, reports: ['road', 3] },
  cousin: { after: 3, mood: 8, scandal: 10, reports: ['other', 2] },
  fireworks: { after: 1, mood: 3, reports: ['trash', 2] },
  statue: { after: 2, mood: 4, scandal: 5, reports: ['trash', 1] },
}

/** What happens when an event pop-up is closed without a choice: always the honest, cautious one. */
const DEFAULT_CHOICE: Record<EventKind, string> = {
  subsidy: 'a',
  stormDamage: 'b',
  festival: 'b',
  petition: 'a',
  frost: 'b',
  donor: 'a',
  envelope: 'b',
  statue: 'c',
  cheapAsphalt: 'b',
  fireworks: 'b',
  parkSale: 'b',
  cousin: 'b',
  protest: 'b',
}

/** Options each event offers. "c" means "do nothing" and is only used as a default. */
const OPTIONS: Partial<Record<EventKind, string[]>> = { donor: ['a'] }
export const eventOptions = (kind: EventKind) => OPTIONS[kind] ?? ['a', 'b']

export function eventNews(kind: EventKind, petitionIssue: string | null, issues: Issue[], district?: DistrictId): NewsItem {
  const a = EVENT_AMOUNTS
  const option = (choice: 'a' | 'b'): NewsOption => ({
    label: `news_${kind}_opt_${choice}` as TKey,
    hint: `news_${kind}_opt_${choice}_hint` as TKey,
    action: { type: 'mayor', choice: `${kind}:${choice}` },
    // The tempting option of a temptation: shown with a small "risky" mark.
    risky: choice === 'a' && TEMPTATIONS.includes(kind),
  })
  const both = [option('a'), option('b')]
  switch (kind) {
    case 'subsidy':
      return makeNews(kind, { vars: { a: money(a.subsidyA), b: money(a.subsidyB), mood: a.subsidyMood }, options: both })
    case 'stormDamage':
      return makeNews(kind, { vars: { a: money(a.storm) }, options: both })
    case 'festival':
      return makeNews(kind, { vars: { a: money(a.festival), mood: a.festivalMood, moodLoss: a.festivalLoss }, options: both })
    case 'frost':
      return makeNews(kind, { vars: { a: money(a.frost) }, options: both })
    case 'donor':
      return makeNews(kind, { vars: { a: money(a.donor) }, options: [option('a')] })
    case 'envelope':
      return makeNews(kind, { vars: { a: money(a.envelope), mood: a.honestMood }, options: both })
    case 'statue':
      return makeNews(kind, { vars: { a: money(a.statue), mood: a.statueMood, b: money(a.trees), moodB: a.treesMood }, options: both })
    case 'cheapAsphalt':
      return makeNews(kind, { vars: { a: money(a.asphalt) }, options: both })
    case 'fireworks':
      return makeNews(kind, { vars: { a: money(a.fireworks), mood: a.fireworksMood }, options: both })
    case 'parkSale':
      return makeNews(kind, { vars: { a: money(a.parkSale), mood: a.parkSaleMood, moodB: a.honestMood }, options: both })
    case 'cousin':
      return makeNews(kind, { vars: { a: money(a.cousin) }, options: both })
    case 'protest':
      return makeNews(kind, {
        vars: { district: district ? `@${districtName(district)}` : '', a: money(a.protest), mood: a.protestMood, trust: a.protestTrust, anger: a.protestAnger, power: a.protestPower },
        options: both,
      })
    case 'petition': {
      const issue = issues.find((i) => i.id === petitionIssue)
      return makeNews(kind, {
        issueId: petitionIssue ?? undefined,
        vars: { extraVotes: 12 },
        effects: issue ? [{ label: 'effect_votes', value: `${issue.votes - 12} → ${issue.votes}`, tone: 'bad' }] : [],
        options: [...(issue ? [showIssue(issue.id)] : []), closeOption()],
      })
    }
  }
}

/** A bad decision catching up with the mayor. */
function falloutNews(kind: FalloutKind): NewsItem {
  const hit = FALLOUT[kind]
  return makeNews(FALLOUT_NEWS[kind], {
    vars: { fine: money(hit.fine ?? 0), mood: hit.mood ?? 0, reports: hit.reports?.[1] ?? 0 },
    effects: [
      ...(hit.fine ? [{ label: 'effect_budget', value: `−${money(hit.fine)}`, tone: 'bad' } as const] : []),
      ...(hit.mood ? [{ label: 'effect_approval', value: `−${hit.mood}`, tone: 'bad' } as const] : []),
      ...(hit.scandal ? [{ label: 'effect_scandal', value: `+${hit.scandal}`, tone: 'bad' } as const] : []),
      ...(hit.reports ? [{ label: 'effect_new', value: `+${hit.reports[1]}`, tone: 'bad' } as const] : []),
    ],
    options: [closeOption('news_fallout_opt_ok')],
  })
}

const FALLOUT_NEWS: Record<FalloutKind, NewsKind> = {
  envelope: 'falloutEnvelope',
  cheapAsphalt: 'falloutAsphalt',
  cousin: 'falloutCousin',
  fireworks: 'falloutFireworks',
  statue: 'falloutStatue',
}

/** How the city will remember the mayor: the worst deed of the term, or clean hands. */
export function legacyOf(deeds: EventKind[], scandal: number): TKey {
  const order: EventKind[] = ['envelope', 'cousin', 'parkSale', 'cheapAsphalt', 'statue', 'fireworks']
  const worst = order.find((kind) => deeds.includes(kind))
  if (worst) return `legacy_${worst}` as TKey
  return scandal > 0 ? 'legacy_quiet' : 'legacy_clean'
}

const COSTS: Partial<Record<string, number>> = {
  'stormDamage:a': EVENT_AMOUNTS.storm,
  'festival:a': EVENT_AMOUNTS.festival,
  'frost:a': EVENT_AMOUNTS.frost,
  'statue:a': EVENT_AMOUNTS.statue,
  'statue:b': EVENT_AMOUNTS.trees,
  'fireworks:a': EVENT_AMOUNTS.fireworks,
  'protest:a': EVENT_AMOUNTS.protest,
}

export function choiceCost(kind: EventKind, choice: string) {
  return COSTS[`${kind}:${choice}`] ?? 0
}

/** Applies an event decision. Returns null when the budget is too small for it. */
export function applyChoice(state: MayorState, kind: EventKind, choice: string, places: Place[], random = Math.random) {
  const a = EVENT_AMOUNTS
  let budget = state.budget - choiceCost(kind, choice)
  if (budget < 0) return null
  let mood = state.mood
  let scandal = state.scandal
  let power = state.power
  let add: (NewIssue & { votes: number })[] = []
  const fallout = [...state.fallout]
  const later = (k: FalloutKind) => fallout.push({ kind: k, due: state.week + FALLOUT[k].after })
  const bad = choice === 'a' && TEMPTATIONS.includes(kind)
  if (kind === 'subsidy') {
    budget += choice === 'a' ? a.subsidyA : a.subsidyB
    if (choice === 'b') mood += a.subsidyMood
  } else if (kind === 'stormDamage') {
    if (choice === 'b') add = reportsOf('greenery', 2, places, random)
  } else if (kind === 'festival') {
    mood += choice === 'a' ? a.festivalMood : -a.festivalLoss
    if (choice === 'a') power += 3
  } else if (kind === 'frost') {
    if (choice === 'b') add = reportsOf('road', 2, places, random)
  } else if (kind === 'donor') {
    budget += a.donor
  } else if (kind === 'envelope') {
    if (bad) {
      budget += a.envelope
      power += 8
      scandal += a.envelopeScandal
      later('envelope')
    } else mood += a.honestMood
  } else if (kind === 'statue') {
    if (bad) {
      mood -= a.statueMood
      scandal += 10
      later('statue')
    } else if (choice === 'b') mood += a.treesMood
  } else if (kind === 'cheapAsphalt') {
    if (bad) {
      budget += a.asphalt
      scandal += a.asphaltScandal
      later('cheapAsphalt')
    }
  } else if (kind === 'fireworks') {
    if (bad) {
      mood += a.fireworksMood
      later('fireworks')
    }
  } else if (kind === 'parkSale') {
    if (bad) {
      budget += a.parkSale
      mood -= a.parkSaleMood
      scandal += a.parkSaleScandal
      add = reportsOf('greenery', 3, places, random)
    } else mood += a.honestMood
  } else if (kind === 'cousin') {
    if (bad) {
      budget += a.cousin
      power += 5
      scandal += a.cousinScandal
      later('cousin')
    }
  } else if (kind === 'protest') {
    if (choice === 'a') {
      mood += a.protestMood
      scandal -= a.protestTrust
    } else {
      mood -= a.protestAnger
      power -= a.protestPower
    }
  }
  return {
    state: {
      ...state,
      budget,
      ledger: book(state.ledger, 'events', budget - state.budget),
      mood,
      power: clamp100(power),
      scandal: clamp(scandal, 0, SCANDAL_MAX),
      fallout,
      deeds: bad ? [...state.deeds, kind] : state.deeds,
      pending: null,
    },
    add,
  }
}

export function isFalloutKind(kind: unknown): kind is FalloutKind {
  return typeof kind === 'string' && (FALLOUT_KINDS as string[]).includes(kind)
}

export function isEventKind(kind: unknown): kind is EventKind {
  return typeof kind === 'string' && Object.hasOwn(DEFAULT_CHOICE, kind)
}

// ---------- Simulated reports ----------

/** Which problems are typical near each kind of place. */
const TYPICAL: Record<PlaceKind, IssueCategory[]> = {
  playground: ['playground', 'playground', 'trash', 'streetlight'],
  park: ['greenery', 'greenery', 'trash', 'streetlight'],
  bus_stop: ['traffic', 'road', 'other', 'trash', 'streetlight'],
  school: ['road', 'traffic', 'streetlight'],
  health: ['road', 'other', 'streetlight'],
  culture: ['other', 'streetlight', 'trash'],
  sport: ['other', 'greenery', 'trash'],
}

function randomReport(places: Place[], random: () => number, category?: IssueCategory): (NewIssue & { votes: number }) | null {
  const pool = places.filter((p) => (p.name || p.nameEn) && (!category || TYPICAL[p.kind].includes(category)))
  const place = pool[Math.floor(random() * pool.length)]
  if (!place) return null
  const typical = TYPICAL[place.kind]
  const meters = 25 + random() * 70
  const angle = random() * Math.PI * 2
  return {
    category: category ?? typical[Math.floor(random() * typical.length)],
    lat: place.lat + (meters * Math.cos(angle)) / 111_320,
    lon: place.lon + (meters * Math.sin(angle)) / (111_320 * Math.cos((place.lat * Math.PI) / 180)),
    photo: null,
    votes: 1 + Math.floor(random() * 5),
  }
}

function reportsOf(category: IssueCategory, count: number, places: Place[], random: () => number) {
  return Array.from({ length: count }, () => randomReport(places, random, category)).filter((r) => r !== null)
}

// ---------- Display helpers ----------

export function approvalLevel(value: number) {
  return value >= 60 ? 'high' : value >= 40 ? 'mid' : 'low'
}

function dueKey(weeksLeft: number): TKey {
  return weeksLeft <= 0 ? 'dueThisWeek' : weeksLeft === 1 ? 'dueNextWeek' : 'dueInWeeks'
}

/** "at the end of this week" / "in 1 week" / "in 3 weeks" */
export function dueText(due: number, state: MayorState, t: (k: TKey) => string, tf: (k: TKey, v: Record<string, string | number>) => string) {
  if (state.over || due > TERM_WEEKS) return t('dueNextTerm')
  const weeksLeft = due - state.week
  const key = dueKey(weeksLeft)
  return key === 'dueInWeeks' ? tf(key, { n: weeksLeft }) : t(key)
}

// ---------- Helpers ----------

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function tone(delta: number): 'good' | 'bad' | 'neutral' {
  return delta > 0 ? 'good' : delta < 0 ? 'bad' : 'neutral'
}

export const MAYOR_KINDS: NewsKind[] = [
  'mayorIntro', 'week', 'term', 'levelUp', 'subsidy', 'stormDamage', 'festival', 'petition', 'frost', 'donor',
  ...TEMPTATIONS, 'protest', 'falloutEnvelope', 'falloutAsphalt', 'falloutCousin', 'falloutFireworks', 'falloutStatue', 'impeached',
] as NewsKind[]
