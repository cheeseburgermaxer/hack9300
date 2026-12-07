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
  policyUpkeep,
  taxRate,
  tutorialStep,
  urgentUnlocked,
  type PolicyId,
} from './progress'
import { MAX_VOICES, voice, weekVoices, type Voice } from './voices'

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

export type EventKind = 'subsidy' | 'stormDamage' | 'festival' | 'petition' | 'frost' | 'donor'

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
  pending: { kind: EventKind; newsId: string } | null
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
}

/** Event mood plus the permanent bonus of the policies. */
export const moodOf = (state: Pick<MayorState, 'mood' | 'policies'>) => state.mood + policyMood(state.policies)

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
export function weeklyIncome(approvalValue: number, policies: PolicyId[] = []) {
  const taxes = Math.round(((800 + approvalValue * 20) * taxRate(policies)) / 10) * 10
  return taxes - policyUpkeep(policies)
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

export function newTerm(issues: Issue[], previous?: MayorState | null): MayorState {
  const works = (previous?.works ?? []).filter((w) => issues.some((i) => i.id === w.issueId && i.status === 'in_progress'))
  const policies = previous?.policies ?? []
  return withOrphanWorks({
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
  }, issues)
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
      { label: 'effect_budget', value: money(START_BUDGET), tone: 'neutral' },
      { label: 'effect_weeks', value: String(TERM_WEEKS), tone: 'neutral' },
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
  if (state.policies.length >= policySlots(state.level)) return null
  return { ...state, policies: [...state.policies, id] }
}

// ---------- Repairs ----------

export function startRepair(state: MayorState, issue: Issue, urgent: boolean, random = Math.random): MayorState | null {
  const cost = repairPrice(issue, urgent, state.policies)
  if (state.over || cost > state.budget || issue.status !== 'new' || (urgent && !urgentUnlocked(state.level))) return null
  const due = repairDueWeek(state.week, issue, urgent, state.policies)
  const next: MayorState = {
    ...state,
    budget: state.budget - cost,
    works: [...state.works.filter((w) => w.issueId !== issue.id), { issueId: issue.id, due, cost, urgent }],
    feed: addVoices(state.feed, [voice(issue.votes >= 8 ? 'voice_workingFinally' : 'voice_working', 'good', state.week, random, { issueId: issue.id })]),
  }
  return tutorialStep(next, 'repair').state
}

export function repairDueWeek(week: number, issue: Issue, urgent: boolean, policies: PolicyId[] = []) {
  if (urgent) return week
  return week + Math.max(1, REPAIRS[issue.category].weeks - (faster(policies, issue.category) ? 1 : 0))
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
  const count = 2 + Math.floor(random() * 3)
  const add = Array.from({ length: count }, () => randomReport(places, random))
    .filter((r) => r !== null)
    // A cleaning policy prevents half of the litter and greenery problems
    .filter((r) => !fewer(state.policies, r.category) || random() < 0.5)

  // Sometimes a city event (not in the first week, never twice in a row)
  let event: EventKind | null = null
  let petitionIssue: string | null = null
  if (state.week >= 2 && random() < 0.5) {
    const kinds = (['subsidy', 'stormDamage', 'festival', 'petition', 'frost', 'donor'] as EventKind[]).filter((k) => k !== state.lastEvent)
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

  // An event left undecided gets its default outcome now
  let next: MayorState = { ...state, works: works.filter((w) => !done.includes(w.issueId)) }
  const defaults = state.pending ? applyChoice(next, state.pending.kind, DEFAULT_CHOICE[state.pending.kind], places, random) : null
  if (defaults) {
    next = defaults.state
    add.push(...defaults.add)
  }

  return {
    changes: { fix: done, votes, add },
    state: next,
    done,
    event,
    petitionIssue,
    approvalBefore,
    budgetBefore: state.budget,
  }
}

/** After the week's changes are saved: taxes, the new week, and the stories for the news pop-ups. */
export function finishWeek(plan: WeekPlan, after: Issue[], created: Issue[], random = Math.random): { state: MayorState; stories: NewsItem[] } {
  const s = plan.state
  const approvalNow = approval(after, moodOf(s))
  const income = weeklyIncome(approvalNow, s.policies)
  const upkeep = policyUpkeep(s.policies)
  const finishedWeek = s.week
  const over = finishedWeek >= TERM_WEEKS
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
  }, after)
  state = tutorialStep(state, 'week').state
  if (state.level >= 2) state = tutorialStep(state, 'level').state
  const budget = state.budget

  const stories: NewsItem[] = []
  const newest = created[0]
  stories.push(
    makeNews('week', {
      vars: { week: finishedWeek, done: plan.done.length, new: created.length, income: money(income + upkeep) },
      effects: [
        ...(upkeep ? [{ label: 'effect_upkeep', value: `−${money(upkeep)}`, tone: 'bad' } as const] : []),
        { label: 'effect_budget', value: `${money(plan.budgetBefore)} → ${money(budget)}`, tone: budget >= plan.budgetBefore ? 'good' : 'bad' },
        { label: 'effect_approval', value: `${plan.approvalBefore} % → ${approvalNow} %`, tone: tone(approvalNow - plan.approvalBefore) },
        { label: 'effect_repairs', value: String(plan.done.length), tone: plan.done.length ? 'good' : 'neutral' },
        { label: 'effect_new', value: `+${created.length}`, tone: created.length ? 'bad' : 'neutral' },
      ],
      options: [
        closeOption(over ? 'news_opt_ok' : 'news_week_opt_next'),
        ...(newest ? [{ label: 'news_week_opt_newest', hint: 'news_opt_show_hint', action: { type: 'issue', issueId: newest.id } } as NewsOption] : []),
      ],
    }),
  )
  if (level > s.level) stories.push(levelUpNews(level, reward))

  if (over) {
    const fixed = stats(after).fixed
    if (plan.event === 'petition' && plan.petitionIssue) stories.push(eventNews('petition', plan.petitionIssue, after))
    const term = makeNews('term', {
        vars: { grade: `@${grade(approvalNow)}`, weeks: TERM_WEEKS, approval: `${approvalNow} %`, fixed: state.fixedThisTerm, budget: money(budget) },
        effects: [
          { label: 'effect_approval', value: `${approvalNow} %`, tone: approvalNow >= 50 ? 'good' : 'bad' },
          { label: 'effect_repairs', value: String(state.fixedThisTerm), tone: 'good' },
          { label: 'effect_fixed', value: String(fixed), tone: 'neutral' },
          { label: 'effect_budget', value: money(budget), tone: 'neutral' },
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
    const story = eventNews(plan.event, plan.petitionIssue, after)
    stories.push(story)
    if (plan.event !== 'petition') return { state: { ...state, pending: { kind: plan.event, newsId: story.id } }, stories }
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
}

/** What happens when an event pop-up is closed without a choice. */
const DEFAULT_CHOICE: Record<EventKind, string> = {
  subsidy: 'a',
  stormDamage: 'b',
  festival: 'b',
  petition: 'a',
  frost: 'b',
  donor: 'a',
}

export function eventNews(kind: EventKind, petitionIssue: string | null, issues: Issue[]): NewsItem {
  const a = EVENT_AMOUNTS
  const option = (choice: 'a' | 'b'): NewsOption => ({
    label: `news_${kind}_opt_${choice}` as TKey,
    hint: `news_${kind}_opt_${choice}_hint` as TKey,
    action: { type: 'mayor', choice: `${kind}:${choice}` },
  })
  switch (kind) {
    case 'subsidy':
      return makeNews(kind, { vars: { a: money(a.subsidyA), b: money(a.subsidyB), mood: a.subsidyMood }, options: [option('a'), option('b')] })
    case 'stormDamage':
      return makeNews(kind, { vars: { a: money(a.storm) }, options: [option('a'), option('b')] })
    case 'festival':
      return makeNews(kind, { vars: { a: money(a.festival), mood: a.festivalMood, moodLoss: a.festivalLoss }, options: [option('a'), option('b')] })
    case 'frost':
      return makeNews(kind, { vars: { a: money(a.frost) }, options: [option('a'), option('b')] })
    case 'donor':
      return makeNews(kind, { vars: { a: money(a.donor) }, options: [option('a')] })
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

export function choiceCost(kind: EventKind, choice: string) {
  if (choice !== 'a') return 0
  if (kind === 'stormDamage') return EVENT_AMOUNTS.storm
  if (kind === 'festival') return EVENT_AMOUNTS.festival
  if (kind === 'frost') return EVENT_AMOUNTS.frost
  return 0
}

/** Applies an event decision. Returns null when the budget is too small for it. */
export function applyChoice(state: MayorState, kind: EventKind, choice: string, places: Place[], random = Math.random) {
  const a = EVENT_AMOUNTS
  let budget = state.budget - choiceCost(kind, choice)
  if (budget < 0) return null
  let mood = state.mood
  let add: (NewIssue & { votes: number })[] = []
  if (kind === 'subsidy') {
    budget += choice === 'a' ? a.subsidyA : a.subsidyB
    if (choice === 'b') mood += a.subsidyMood
  } else if (kind === 'stormDamage') {
    if (choice === 'b') add = reportsOf('greenery', 2, places, random)
  } else if (kind === 'festival') {
    mood += choice === 'a' ? a.festivalMood : -a.festivalLoss
  } else if (kind === 'frost') {
    if (choice === 'b') add = reportsOf('road', 2, places, random)
  } else if (kind === 'donor') {
    budget += a.donor
  }
  return { state: { ...state, budget, mood, pending: null }, add }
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

export const MAYOR_KINDS: NewsKind[] = ['mayorIntro', 'week', 'term', 'levelUp', 'subsidy', 'stormDamage', 'festival', 'petition', 'frost', 'donor']
