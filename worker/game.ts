// The shared city: one public Dobrich that every player joins. Plain functions over one state object,
// so the server can retry them safely (see store.ts). The city game itself is the solo Mayor mode
// (src/game/mayor.ts); this file adds elections, residents' votes, surveys and the decision record.

import placesData from '../src/data/places.json' with { type: 'json' }
import { SEED_ISSUES } from '../src/data/seedIssues'
import {
  applyChoice,
  approval,
  eventOptions,
  finishWeek,
  grade,
  moodOf,
  newTerm,
  planWeek,
  repairPrice,
  startRepair,
  takeAction,
  TERM_WEEKS,
  togglePolicy,
  weeklyIncome,
  withGoal,
  type MayorState,
} from '../src/game/mayor'
import { actionProblem, isActionId } from '../src/game/actions'
import { DISTRICT_IDS, districtCentre, districtMoods, districtOf, isDistrictId, type DistrictId } from '../src/game/districts'
import { isPolicyId, policyLevel, urgentUnlocked } from '../src/game/progress'
import type { Issue, IssueCategory, NewIssue, Place } from '../src/types'
import type {
  Candidate,
  CityView,
  MpAction,
  MpConfig,
  MpErrorCode,
  Paper,
  PaperStory,
  Phase,
  PublicDecision,
  PublicIssue,
  SurveyAnswers,
  SurveyKind,
  SurveyTotals,
  TermRecap,
} from '../src/multiplayer/protocol'
import { NOTE_MAX, REASON_MAX, scrub } from './text'
import {
  areaOf,
  BUDGET_AREAS,
  debatePrice,
  DEBATE_DISCOUNT,
  DEBATE_WEEKS,
  isBudgetArea,
  SEASON_REPORTS,
  seasonAt,
  WEATHER_EFFECTS,
  weatherKind,
  type BadgeId,
  type BudgetArea,
  type WeatherNow,
} from '../src/multiplayer/rules'

export const PLACES = placesData as Place[]
export const CATEGORIES: IssueCategory[] = ['streetlight', 'road', 'trash', 'greenery', 'playground', 'water', 'traffic', 'other']
const isCategory = (value: unknown): value is IssueCategory => typeof value === 'string' && (CATEGORIES as string[]).includes(value)

export const DEFAULT_CONFIG: MpConfig = {
  minPlayers: 3,
  electionSeconds: 90,
  mayorTimeoutSeconds: 300,
  handoverSeconds: 90,
  minVoteSeconds: 45,
  reportsPerWeek: 3,
  aiCandidate: 1,
  aiWeekSeconds: 60,
}

/** Players seen within this time count as online. */
export const ONLINE_MS = 45_000
const FLAGS_TO_HIDE = 3
const MAX_ISSUES = 140

// ---------- State ----------

/** One vote and the decision that recorded it (so a change can point at what it replaces). */
interface Vote<T> {
  c: T
  ref: string
}

export interface MpIssue extends Issue {
  district: DistrictId
  /** Players who support the report (player id → decision) */
  supporters: Record<string, string>
  /** The player who filed it */
  authorId?: string
  /** Comment moderation: pending until a moderator approves or redacts it */
  noteReview?: 'pending' | 'approved' | 'redacted'
  hidden?: boolean
  flaggedBy?: string[]
  /** A moderator kept the report after flags: flags no longer hide it */
  byStaff?: 'kept'
}

interface OpenSurvey {
  id: string
  kind: SurveyKind
  term: number
  week: number
  openedAt: number
  answers: Record<string, { a: SurveyAnswers; ref: string; review?: 'pending' | 'approved' | 'redacted' }>
}

export interface ClosedBallot {
  id: string
  term: number
  week: number
  priority: { issueId: string; category: IssueCategory; district: DistrictId; votes: number }[]
  voters: number
  event: { kind: string; a: number; b: number; decided: string | null } | null
}

export interface ClosedSurvey {
  id: string
  kind: SurveyKind
  term: number
  week: number
  responses: number
  totals: SurveyTotals
  /** Comments a moderator approved (already free of contact details) */
  comments: string[]
}

interface ElectionResult {
  id: string
  round: number
  winner: Candidate | null
  runnerUp: Candidate | null
  totals: (Candidate & { votes: number })[]
}

export interface MpState {
  v: 1
  game: MayorState
  issues: MpIssue[]
  phase: Phase
  candidates: (Candidate & { at: number })[]
  election: { id: string; round: number; openedAt: number; closesAt: number; candidates: Candidate[]; ballots: Record<string, Vote<string>> } | null
  lastElection: ElectionResult | null
  mayor: (Candidate & { since: number; activeAt: number }) | null
  handover: (Candidate & { until: number }) | null
  /** Runners-up who turned the office down this term */
  declined: string[]
  ballot: {
    id: string
    term: number
    week: number
    openedAt: number
    priority: Record<string, Vote<string>>
    event: Record<string, Vote<'a' | 'b'>> | null
    eventDecided: string | null
  }
  closedBallots: ClosedBallot[]
  surveys: OpenSurvey[]
  closedSurveys: ClosedSurvey[]
  /** Reports filed this week, per player */
  filed: Record<string, number>
  /** The mayor's reasons, by decision */
  reasons: Record<string, string>
  /** Decisions of the current mayor this term (the only ones whose reason they may edit) */
  mayorRefs: string[]
  /** The decision that switched each policy on */
  policyRefs: Partial<Record<string, string>>
  recaps: TermRecap[]
  termStats: { mayors: number; elections: number; decisions: number; started: number }
  config: Partial<MpConfig>
  /** Counter for decision refs D-1, D-2… */
  seq: number
  /** Counter for outcome refs */
  oseq: number
  /** The term's budget debate: residents pick the area whose repairs get cheaper */
  debate: { term: number; votes: Record<string, Vote<BudgetArea>>; result: BudgetArea | null; closed: boolean }
  /** Each player's badges and streaks (shown only to that player) */
  pstats: Record<string, PlayerStats>
  /** The latest real weather in Dobrich, read when a week ends */
  weather: WeatherNow | null
  /** Dobri, the AI candidate: its platform and its reasons in both languages */
  ai: { promises: AiPromise[]; reasons: Record<string, { bg: string; en: string }> }
  /** What the mayor did this week, for the newspaper */
  weekLog: PaperStory[]
  /** Front pages, newest first */
  papers: Paper[]
}

/** One promise on the AI candidate's platform, built from the city's data. */
export type AiPromise =
  | { kind: 'loudest'; issueId: string; category: IssueCategory; district: DistrictId; votes: number }
  | { kind: 'district'; district: DistrictId; mood: number }
  | { kind: 'listen' }

export const AI_ID = 'ai-dobri'
export const AI_NICK = 'Добри (AI)'

export interface PlayerStats {
  badges: BadgeId[]
  /** Weeks in a row with a priority vote */
  streak: number
  lastBallot: string | null
  surveys: number
  reports: number
}

const newDebate = (term: number): MpState['debate'] => ({ term, votes: {}, result: null, closed: false })

/** Fills in fields added after a city was first saved, so older saves keep working. */
export function upgradeState(state: MpState): MpState {
  state.debate ??= { ...newDebate(state.game.term), closed: state.game.week > DEBATE_WEEKS }
  state.pstats ??= {}
  state.weather ??= null
  state.ai ??= { promises: [], reasons: {} }
  state.weekLog ??= []
  state.papers ??= []
  return state
}

function statsOf(state: MpState, id: string): PlayerStats {
  return (state.pstats[id] ??= { badges: [], streak: 0, lastBallot: null, surveys: 0, reports: 0 })
}

function award(state: MpState, id: string, badge: BadgeId) {
  if (id === AI_ID) return
  const stats = statsOf(state, id)
  if (!stats.badges.includes(badge)) stats.badges.push(badge)
}

export interface NewDecision {
  ref: string
  term: number
  week: number
  at: number
  kind: string
  role: 'resident' | 'mayor' | 'system' | 'admin'
  payload: Record<string, unknown>
  reverses?: string
}

export interface NewOutcome {
  ref: string
  term: number
  week: number
  at: number
  budget: number
  approval: number
  open: number
  working: number
  fixed: number
  districts: { id: DistrictId; mood: number; open: number; working: number }[]
  repairs: { issueId: string; due: number; urgent: boolean }[]
  scandal: number
  power: number
  morale: number
}

export interface Ctx {
  now: number
  /** The acting player (null for system ticks and staff) */
  player: { id: string; nick: string; muted: boolean } | null
  online: Set<string>
  config: MpConfig
  random: () => number
  /** Fresh weather for the end of the week (read by the server before the write) */
  weather?: WeatherNow | null
  /** Highest chat message number (for the view) */
  chatSeq?: number
}

export interface Change {
  decisions: NewDecision[]
  outcome: NewOutcome | null
  result?: Record<string, unknown>
}

export class GameError extends Error {
  readonly code: MpErrorCode
  constructor(code: MpErrorCode) {
    super(code)
    this.code = code
  }
}
const fail = (code: MpErrorCode): never => {
  throw new GameError(code)
}

export function configOf(state: MpState | null, env: Partial<Record<string, unknown>>): MpConfig {
  const fromEnv = (key: keyof MpConfig, name: string) => {
    const raw = env[name]
    const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : typeof raw === 'number' ? raw : NaN
    return Number.isFinite(n) && n >= (key === 'minPlayers' ? 1 : 0) ? Math.round(n) : DEFAULT_CONFIG[key]
  }
  const base: MpConfig = {
    minPlayers: fromEnv('minPlayers', 'MP_MIN_PLAYERS'),
    electionSeconds: fromEnv('electionSeconds', 'MP_ELECTION_SECONDS'),
    mayorTimeoutSeconds: fromEnv('mayorTimeoutSeconds', 'MP_MAYOR_TIMEOUT_SECONDS'),
    handoverSeconds: fromEnv('handoverSeconds', 'MP_HANDOVER_SECONDS'),
    minVoteSeconds: fromEnv('minVoteSeconds', 'MP_MIN_VOTE_SECONDS'),
    reportsPerWeek: fromEnv('reportsPerWeek', 'MP_REPORTS_PER_WEEK'),
    aiCandidate: fromEnv('aiCandidate', 'MP_AI_CANDIDATE'),
    aiWeekSeconds: fromEnv('aiWeekSeconds', 'MP_AI_WEEK_SECONDS'),
  }
  return { ...base, ...(state?.config ?? {}) }
}

const live = (state: MpState) => state.issues.filter((i) => !i.hidden)

function toMpIssue(issue: Issue): MpIssue {
  return { ...issue, district: districtOf(issue), supporters: {} }
}

export function initialState(now: number): MpState {
  const issues = SEED_ISSUES.map((issue) => toMpIssue({ ...issue }))
  const game = withGoal({ ...newTerm(issues, null), tutorial: null, introShown: true }, issues)
  return {
    v: 1,
    game,
    issues,
    phase: 'nominating',
    candidates: [],
    election: null,
    lastElection: null,
    mayor: null,
    handover: null,
    declined: [],
    ballot: openBallot(game, now),
    closedBallots: [],
    surveys: [],
    closedSurveys: [],
    filed: {},
    reasons: {},
    mayorRefs: [],
    policyRefs: {},
    recaps: [],
    termStats: { mayors: 0, elections: 0, decisions: 0, started: now },
    config: {},
    seq: 0,
    oseq: 0,
    debate: newDebate(game.term),
    pstats: {},
    weather: null,
    ai: { promises: [], reasons: {} },
    weekLog: [],
    papers: [],
  }
}

function openBallot(game: MayorState, now: number): MpState['ballot'] {
  return { id: `B-${game.term}-${game.week}`, term: game.term, week: game.week, openedAt: now, priority: {}, event: game.pending ? {} : null, eventDecided: null }
}

// ---------- Recording ----------

function recorder(state: MpState, ctx: Ctx) {
  const decisions: NewDecision[] = []
  const record = (kind: string, role: NewDecision['role'], payload: Record<string, unknown>, reverses?: string, when?: { term: number; week: number }) => {
    state.seq += 1
    state.termStats.decisions += 1
    const decision: NewDecision = {
      ref: `D-${state.seq}`,
      term: when?.term ?? state.game.term,
      week: when?.week ?? state.game.week,
      at: ctx.now,
      kind,
      role,
      payload,
      ...(reverses ? { reverses } : {}),
    }
    decisions.push(decision)
    return decision.ref
  }
  return { decisions, record }
}

export function measure(state: MpState, now: number): NewOutcome {
  const issues = live(state)
  state.oseq += 1
  return {
    ref: `O-${state.oseq}`,
    term: state.game.term,
    week: state.game.week,
    at: now,
    budget: state.game.budget,
    approval: currentApproval(state),
    open: issues.filter((i) => i.status === 'new').length,
    working: issues.filter((i) => i.status === 'in_progress').length,
    fixed: issues.filter((i) => i.status === 'fixed').length,
    districts: districtMoods(issues).map(({ id, mood, open, working }) => ({ id, mood, open, working })),
    repairs: state.game.works.map((w) => ({ issueId: w.issueId, due: w.due, urgent: w.urgent })),
    scandal: state.game.scandal,
    power: state.game.power,
    morale: state.game.morale,
  }
}

export function currentApproval(state: MpState) {
  return state.game.over ? state.game.history.at(-1) ?? 0 : approval(live(state), moodOf(state.game))
}

/** Short public description of a report, used in decision records (never a player). */
const issueRef = (issue: MpIssue) => ({ issueId: issue.id, category: issue.category, district: issue.district })

// ---------- Time: elections, handovers, inactivity ----------

/** Moves the city along when a timer has run out. Returns null when nothing is due. */
export function tick(state: MpState, ctx: Ctx): Change | null {
  const { decisions, record } = recorder(state, ctx)
  const { now, config, online } = ctx
  const outcome: NewOutcome | null = null

  for (let guard = 0; guard < 4; guard++) {
    const before = decisions.length
    if (state.phase === 'nominating') {
      const candidates = state.candidates.filter((c) => online.has(c.id))
      if (online.size >= config.minPlayers && candidates.length > 0) {
        state.termStats.elections += 1
        state.election = {
          id: `E-${state.game.term}-${state.termStats.elections}`,
          round: 1,
          openedAt: now,
          closesAt: now + config.electionSeconds * 1000,
          candidates: [
            ...candidates.map(({ id, nick }) => ({ id, nick })),
            // Dobri, the AI, runs against the humans with a platform from the city's data.
            ...(config.aiCandidate ? [{ id: AI_ID, nick: AI_NICK }] : []),
          ],
          ballots: {},
        }
        if (config.aiCandidate) state.ai.promises = aiPlatform(state)
        state.phase = 'election'
        record('election.opened', 'system', { election: state.election.id, round: 1, candidates: candidates.length, players: online.size })
      }
    } else if (state.phase === 'election' && state.election && now >= state.election.closesAt) {
      closeElection(state, ctx, record)
    } else if (state.phase === 'governing' && state.mayor?.id === AI_ID) {
      if (!config.aiCandidate) {
        record('mayor.ai_stepped_down', 'system', {})
        openNominations(state, record, 'aiTurnedOff')
      } else {
        state.mayor.activeAt = now
        aiGovern(state, ctx, record)
      }
      // The AI takes at most one step per tick, so people can follow it.
      break
    } else if (state.phase === 'governing' && state.mayor && now - state.mayor.activeAt > config.mayorTimeoutSeconds * 1000) {
      record('mayor.inactive', 'system', { timeoutSeconds: config.mayorTimeoutSeconds })
      offerOrReelect(state, ctx, record, state.mayor.id)
    } else if (state.phase === 'handover' && state.handover && now >= state.handover.until) {
      record('handover.expired', 'system', {})
      state.declined.push(state.handover.id)
      state.handover = null
      openNominations(state, record, 'handoverExpired')
    }
    if (decisions.length === before) break
  }
  if (!decisions.length) return null
  return { decisions, outcome: state.phase === 'governing' && state.mayor?.id === AI_ID ? measure(state, now) : outcome }
}

type Record_ = ReturnType<typeof recorder>['record']

function closeElection(state: MpState, ctx: Ctx, record: Record_) {
  const election = state.election!
  const counts = new Map(election.candidates.map((c) => [c.id, 0]))
  for (const vote of Object.values(election.ballots)) counts.set(vote.c, (counts.get(vote.c) ?? 0) + 1)
  const order = new Map(state.candidates.map((c, i) => [c.id, i]))
  const totals = election.candidates
    .map((c, i) => ({ ...c, votes: counts.get(c.id) ?? 0, i }))
    .sort((a, b) => b.votes - a.votes || (order.get(a.id) ?? a.i) - (order.get(b.id) ?? b.i))
  const anonymous = totals.map((c) => ({ candidate: `C${c.i + 1}`, votes: c.votes }))
  const ballots = Object.keys(election.ballots).length
  if (!ballots) {
    record('election.closed', 'system', { election: election.id, round: election.round, ballots: 0, result: 'noBallots' })
    state.election = null
    state.phase = 'nominating'
    return
  }
  const top = totals[0].votes
  const tied = totals.filter((c) => c.votes === top)
  if (tied.length > 1 && election.round === 1) {
    record('election.runoff', 'system', { election: election.id, ballots, totals: anonymous, tied: tied.length })
    state.election = {
      id: election.id,
      round: 2,
      openedAt: ctx.now,
      closesAt: ctx.now + ctx.config.electionSeconds * 1000,
      candidates: tied.map(({ id, nick }) => ({ id, nick })),
      ballots: {},
    }
    return
  }
  const winner = totals[0]
  const runnerUp = totals[1] ?? null
  record('election.closed', 'system', {
    election: election.id,
    round: election.round,
    ballots,
    totals: anonymous,
    result: tied.length > 1 ? 'tieBrokenByNominationOrder' : 'elected',
  })
  state.lastElection = {
    id: election.id,
    round: election.round,
    winner: { id: winner.id, nick: winner.nick },
    runnerUp: runnerUp ? { id: runnerUp.id, nick: runnerUp.nick } : null,
    totals: totals.map(({ id, nick, votes }) => ({ id, nick, votes })),
  }
  for (const [voter, vote] of Object.entries(election.ballots)) if (vote.c === winner.id) award(state, voter, 'kingmaker')
  becomeMayor(state, { id: winner.id, nick: winner.nick }, ctx.now, record, 'election')
  state.election = null
}

function becomeMayor(state: MpState, who: Candidate, now: number, record: Record_, how: string) {
  state.mayor = { ...who, since: now, activeAt: now }
  state.phase = 'governing'
  state.candidates = []
  state.handover = null
  state.mayorRefs = []
  state.termStats.mayors += 1
  award(state, who.id, 'elected')
  // The residents' vote has had no mayor to answer it; give the new one a fresh voting window.
  state.ballot.openedAt = Math.max(state.ballot.openedAt, now - 1)
  record('mayor.took_office', 'system', { how })
}

function openNominations(state: MpState, record: Record_, why: string) {
  state.mayor = null
  state.handover = null
  state.election = null
  state.candidates = []
  state.phase = state.game.over ? 'termEnd' : 'nominating'
  record('election.nominations_opened', 'system', { why })
}

/** The mayor is gone: offer the office to the last runner-up, or hold a new election. */
function offerOrReelect(state: MpState, ctx: Ctx, record: Record_, leaving: string) {
  const runner = state.lastElection?.runnerUp
  state.mayor = null
  if (runner && runner.id !== leaving && ctx.online.has(runner.id) && !state.declined.includes(runner.id)) {
    state.handover = { ...runner, until: ctx.now + ctx.config.handoverSeconds * 1000 }
    state.phase = 'handover'
    record('handover.offered', 'system', { seconds: ctx.config.handoverSeconds })
  } else {
    openNominations(state, record, runner ? 'runnerUpUnavailable' : 'noRunnerUp')
  }
}

// ---------- Player and mayor actions ----------

export function apply(state: MpState, action: MpAction, ctx: Ctx): Change {
  const me = ctx.player ?? fail('unauthorized')
  const { decisions, record } = recorder(state, ctx)
  let outcome: NewOutcome | null = null
  let result: Record<string, unknown> | undefined
  const game = state.game
  const isMayor = state.phase === 'governing' && state.mayor?.id === me.id
  const mayorOnly = () => {
    if (!isMayor) fail('notMayor')
    state.mayor!.activeAt = ctx.now
  }
  const reasonOf = (raw: unknown) => scrub(raw, REASON_MAX) || undefined
  const mayorRecord = (kind: string, payload: Record<string, unknown>, reason?: string, reverses?: string) => {
    const ref = record(kind, 'mayor', payload, reverses)
    if (reason) state.reasons[ref] = reason
    state.mayorRefs.push(ref)
    return ref
  }
  const findIssue = (id: unknown) => {
    const issue = state.issues.find((i) => i.id === id && !i.hidden)
    return issue ?? fail('notFound')
  }

  switch (action.type) {
    case 'nominate': {
      // Nominations stay open through the first round, so late candidates still make the ballot.
      const late = state.phase === 'election' && state.election?.round === 1
      if (state.phase !== 'nominating' && !late) fail('wrongPhase')
      if (state.candidates.some((c) => c.id === me.id)) fail('closed')
      state.candidates.push({ id: me.id, nick: me.nick, at: ctx.now })
      if (late) state.election!.candidates.push({ id: me.id, nick: me.nick })
      record('election.nominated', 'resident', { candidates: state.candidates.length, late })
      break
    }
    case 'withdraw': {
      if (state.phase !== 'nominating' || !state.candidates.some((c) => c.id === me.id)) fail('closed')
      state.candidates = state.candidates.filter((c) => c.id !== me.id)
      record('election.withdrawn', 'resident', { candidates: state.candidates.length })
      break
    }
    case 'ballot': {
      const election = state.election
      if (state.phase !== 'election' || !election) fail('wrongPhase')
      const index = election!.candidates.findIndex((c) => c.id === action.candidate)
      if (index < 0) fail('notFound')
      const previous = election!.ballots[me.id]
      if (previous?.c === action.candidate) break
      const ref = record(previous ? 'election.ballot_changed' : 'election.ballot', 'resident', { election: election!.id, round: election!.round, candidate: `C${index + 1}` }, previous?.ref)
      election!.ballots[me.id] = { c: action.candidate, ref }
      break
    }
    case 'support': {
      const issue = findIssue(action.issueId)
      if (issue.status !== 'new') fail('closed')
      const previous = issue.supporters[me.id]
      if (action.on === Boolean(previous)) break
      if (action.on) {
        issue.supporters[me.id] = record('report.supported', 'resident', issueRef(issue))
        issue.votes += 1
      } else {
        record('report.support_withdrawn', 'resident', issueRef(issue), previous)
        delete issue.supporters[me.id]
        issue.votes = Math.max(0, issue.votes - 1)
      }
      break
    }
    case 'votePriority': {
      const previous = state.ballot.priority[me.id]
      if (action.issueId === null) {
        if (!previous) break
        record('vote.priority_withdrawn', 'resident', { ballot: state.ballot.id }, previous.ref)
        delete state.ballot.priority[me.id]
        break
      }
      const issue = findIssue(action.issueId)
      if (issue.status !== 'new') fail('closed')
      if (previous?.c === issue.id) break
      const ref = record(previous ? 'vote.priority_changed' : 'vote.priority', 'resident', { ballot: state.ballot.id, ...issueRef(issue) }, previous?.ref)
      state.ballot.priority[me.id] = { c: issue.id, ref }
      award(state, me.id, 'firstVote')
      break
    }
    case 'voteEvent': {
      const votes = state.ballot.event
      if (!game.pending || !votes || state.ballot.eventDecided) fail('closed')
      const previous = votes![me.id]
      if (action.choice === null) {
        if (!previous) break
        record('vote.event_withdrawn', 'resident', { ballot: state.ballot.id, event: game.pending!.kind }, previous.ref)
        delete votes![me.id]
        break
      }
      if (!eventOptions(game.pending!.kind).includes(action.choice)) fail('badRequest')
      if (previous?.c === action.choice) break
      const ref = record(previous ? 'vote.event_changed' : 'vote.event', 'resident', { ballot: state.ballot.id, event: game.pending!.kind, choice: action.choice }, previous?.ref)
      votes![me.id] = { c: action.choice, ref }
      award(state, me.id, 'firstVote')
      break
    }
    case 'voteBudget': {
      const debate = state.debate
      if (debate.closed || debate.term !== game.term || game.over) fail('closed')
      const previous = debate.votes[me.id]
      if (action.area === null) {
        if (!previous) break
        record('vote.budget_withdrawn', 'resident', { term: debate.term }, previous.ref)
        delete debate.votes[me.id]
        break
      }
      if (!isBudgetArea(action.area)) fail('badRequest')
      if (previous?.c === action.area) break
      const ref = record(previous ? 'vote.budget_changed' : 'vote.budget', 'resident', { term: debate.term, area: action.area }, previous?.ref)
      debate.votes[me.id] = { c: action.area, ref }
      award(state, me.id, 'firstVote')
      award(state, me.id, 'debater')
      break
    }
    case 'fileReport': {
      if (me.muted) fail('muted')
      if (game.over) fail('termOver')
      if (!isCategory(action.category) || !isDistrictId(action.district)) fail('badRequest')
      if ((state.filed[me.id] ?? 0) >= ctx.config.reportsPerWeek) fail('limit')
      const note = scrub(action.note, NOTE_MAX)
      const point = pointIn(action.district, ctx.random)
      const issue: MpIssue = {
        id: `mp-${ctx.now.toString(36)}-${Math.floor(ctx.random() * 1e6).toString(36)}`,
        category: action.category,
        lat: point.lat,
        lon: point.lon,
        status: 'new',
        votes: 1,
        createdAt: new Date(ctx.now).toISOString(),
        photo: null,
        demo: true,
        district: action.district,
        supporters: {},
        authorId: me.id,
        ...(note ? { note, noteReview: 'pending' as const } : {}),
      }
      issue.supporters[me.id] = record('report.filed', 'resident', { ...issueRef(issue), hasComment: Boolean(note) })
      state.issues.unshift(issue)
      state.filed[me.id] = (state.filed[me.id] ?? 0) + 1
      if (++statsOf(state, me.id).reports >= 3) award(state, me.id, 'reporter')
      result = { issueId: issue.id }
      break
    }
    case 'flag': {
      const issue = findIssue(action.issueId)
      if (issue.authorId === me.id) fail('badRequest')
      issue.flaggedBy ??= []
      if (issue.flaggedBy.includes(me.id)) break
      issue.flaggedBy.push(me.id)
      const hide = issue.flaggedBy.length >= FLAGS_TO_HIDE && issue.byStaff !== 'kept'
      record('report.flagged', 'resident', { ...issueRef(issue), flags: issue.flaggedBy.length, autoHidden: hide })
      if (hide) issue.hidden = true
      break
    }
    case 'survey': {
      const survey = state.surveys.find((s) => s.id === action.surveyId) ?? fail('closed')
      const answers = cleanAnswers(survey.kind, action.answers) ?? fail('badRequest')
      const previous = survey.answers[me.id]
      if (answers.comment && me.muted) delete answers.comment
      const ref = record(previous ? 'survey.answer_changed' : 'survey.answered', 'resident', {
        survey: survey.id,
        kind: survey.kind,
        rating: answers.rating,
        ...(answers.focus ? { focus: answers.focus } : {}),
        ...(answers.reelect ? { reelect: answers.reelect } : {}),
        hasComment: Boolean(answers.comment),
      }, previous?.ref)
      survey.answers[me.id] = { a: answers, ref, ...(answers.comment ? { review: 'pending' as const } : {}) }
      if (!previous && ++statsOf(state, me.id).surveys >= 5) award(state, me.id, 'surveyor')
      break
    }
    case 'acceptHandover': {
      if (state.phase !== 'handover' || state.handover?.id !== me.id) fail('closed')
      record('handover.accepted', 'resident', {})
      becomeMayor(state, { id: me.id, nick: me.nick }, ctx.now, record, 'handover')
      break
    }
    case 'declineHandover': {
      if (state.phase !== 'handover' || state.handover?.id !== me.id) fail('closed')
      record('handover.declined', 'resident', {})
      state.declined.push(me.id)
      openNominations(state, record, 'runnerUpDeclined')
      break
    }
    case 'freshTerm': {
      if (state.phase !== 'termEnd') fail('wrongPhase')
      startFreshTerm(state, ctx, record)
      outcome = measure(state, ctx.now)
      break
    }
    case 'resign': {
      if (!isMayor) fail('notMayor')
      mayorRecord('mayor.resigned', {})
      offerOrReelect(state, ctx, record, me.id)
      break
    }
    case 'repair': {
      mayorOnly()
      const issue = findIssue(action.issueId)
      if (game.over) fail('termOver')
      if (issue.status !== 'new') fail('unavailable')
      if (action.urgent && !urgentUnlocked(game.level)) fail('locked')
      const cost = repairPrice(issue, action.urgent, game.policies)
      // The budget debate's area: its repairs cost less this term (paid back from the residents' fund).
      const discount = state.debate.result && state.debate.term === game.term && areaOf(issue.category) === state.debate.result
        ? Math.round(cost * DEBATE_DISCOUNT)
        : 0
      if (cost - discount > game.budget) fail('notEnoughMoney')
      const next = startRepair({ ...game, budget: game.budget + discount }, issue, action.urgent, ctx.random) ?? fail('notEnoughMoney')
      state.game = discount
        ? { ...next, ledger: { ...next.ledger, repairs: next.ledger.repairs + discount }, works: next.works.map((w) => (w.issueId === issue.id ? { ...w, cost: w.cost - discount } : w)) }
        : next
      issue.status = 'in_progress'
      const residents = Object.values(state.ballot.priority).filter((v) => v.c === issue.id).length
      state.weekLog.push({ kind: 'repairStarted', category: issue.category, district: issue.district, issueId: issue.id })
      mayorRecord('mayor.repair', { ...issueRef(issue), urgent: action.urgent, cost: cost - discount, ...(discount ? { debateDiscount: discount } : {}), votes: issue.votes, priorityVotes: residents }, reasonOf(action.reason))
      outcome = measure(state, ctx.now)
      break
    }
    case 'policy': {
      mayorOnly()
      if (!isPolicyId(action.policy)) fail('badRequest')
      const on = !game.policies.includes(action.policy)
      const next = togglePolicy(game, action.policy)
      if (!next) fail(game.over ? 'termOver' : game.level < policyLevel(action.policy) ? 'locked' : 'noPolicySlot')
      state.game = next!
      const ref = mayorRecord(on ? 'mayor.policy_on' : 'mayor.policy_off', { policy: action.policy }, reasonOf(action.reason), on ? undefined : state.policyRefs[action.policy])
      state.weekLog.push({ kind: 'policy', policy: action.policy, on })
      if (on) state.policyRefs[action.policy] = ref
      else delete state.policyRefs[action.policy]
      outcome = measure(state, ctx.now)
      break
    }
    case 'mayorAction': {
      mayorOnly()
      if (!isActionId(action.action)) fail('badRequest')
      const problem = actionProblem(game, action.action)
      if (problem) fail(problem)
      state.game = takeAction(game, action.action) ?? fail('closed')
      mayorRecord('mayor.action', { action: action.action, budgetBefore: game.budget, budgetAfter: state.game.budget }, reasonOf(action.reason))
      outcome = measure(state, ctx.now)
      break
    }
    case 'eventChoice': {
      mayorOnly()
      const pending = game.pending ?? fail('closed')
      if (!eventOptions(pending.kind).includes(action.choice)) fail('badRequest')
      const choice = applyChoice(game, pending.kind, action.choice, PLACES, ctx.random) ?? fail('notEnoughMoney')
      state.game = choice.state
      addReports(state, choice.add, ctx.now, ctx.random)
      const votes = Object.values(state.ballot.event ?? {})
      state.ballot.eventDecided = action.choice
      state.weekLog.push({ kind: 'event', event: pending.kind, choice: action.choice, a: votes.filter((v) => v.c === 'a').length, b: votes.filter((v) => v.c === 'b').length })
      mayorRecord('mayor.event', {
        event: pending.kind,
        choice: action.choice,
        residents: { a: votes.filter((v) => v.c === 'a').length, b: votes.filter((v) => v.c === 'b').length },
        newReports: choice.add.length,
      }, reasonOf(action.reason))
      outcome = measure(state, ctx.now)
      break
    }
    case 'reason': {
      mayorOnly()
      if (!state.mayorRefs.includes(action.ref)) fail('notFound')
      const reason = reasonOf(action.reason) ?? fail('badRequest')
      state.reasons[action.ref] = reason
      mayorRecord('mayor.reason_edited', { decision: action.ref }, undefined, action.ref)
      break
    }
    case 'advanceWeek': {
      mayorOnly()
      if (game.over) fail('termOver')
      const voters = [...ctx.online].filter((id) => id !== me.id)
      const everyone = voters.length > 0 && voters.every((id) => state.ballot.priority[id])
      if (!everyone && ctx.now < state.ballot.openedAt + ctx.config.minVoteSeconds * 1000) fail('tooSoon')
      advanceWeek(state, ctx, record, reasonOf(action.reason))
      outcome = measure(state, ctx.now)
      break
    }
    default:
      fail('badRequest')
  }
  return { decisions, outcome, ...(result ? { result } : {}) }
}

function cleanAnswers(kind: SurveyKind, raw: unknown): SurveyAnswers | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Partial<SurveyAnswers>
  if (!Number.isInteger(a.rating) || a.rating! < 1 || a.rating! > 5) return null
  const answers: SurveyAnswers = { rating: a.rating! }
  if (kind === 'term') {
    if (a.focus !== undefined) {
      if (!isCategory(a.focus)) return null
      answers.focus = a.focus
    }
    if (a.reelect !== undefined) {
      if (a.reelect !== 'yes' && a.reelect !== 'no' && a.reelect !== 'unsure') return null
      answers.reelect = a.reelect
    }
    const comment = scrub(a.comment, NOTE_MAX)
    if (comment) answers.comment = comment
  }
  return answers
}

/** A random point near a real place of the district (or near its centre). */
function pointIn(district: DistrictId, random: () => number) {
  const pool = PLACES.filter((p) => districtOf(p) === district)
  const base = pool.length ? pool[Math.floor(random() * pool.length)] : districtCentre(district)
  const meters = 20 + random() * 60
  const angle = random() * Math.PI * 2
  return {
    lat: base.lat + (meters * Math.cos(angle)) / 111_320,
    lon: base.lon + (meters * Math.sin(angle)) / (111_320 * Math.cos((base.lat * Math.PI) / 180)),
  }
}

function addReports(state: MpState, add: (NewIssue & { votes: number })[], now: number, random: () => number) {
  const created = add.map((input, i): MpIssue => ({
    ...input,
    id: `mp-${now.toString(36)}-${i}${Math.floor(random() * 1e5).toString(36)}`,
    status: 'new',
    createdAt: new Date(now).toISOString(),
    demo: true,
    district: districtOf(input),
    supporters: {},
  }))
  state.issues.unshift(...created)
  return created
}

function surveyTotals(survey: OpenSurvey): SurveyTotals {
  const totals: SurveyTotals = { rating: [0, 0, 0, 0, 0], focus: {}, reelect: { yes: 0, no: 0, unsure: 0 }, comments: 0 }
  for (const { a } of Object.values(survey.answers)) {
    totals.rating[a.rating - 1] += 1
    if (a.focus) totals.focus[a.focus] = (totals.focus[a.focus] ?? 0) + 1
    if (a.reelect) totals.reelect[a.reelect] += 1
    if (a.comment) totals.comments += 1
  }
  return totals
}

export const publicSurveyTotals = surveyTotals

function closeSurvey(state: MpState, survey: OpenSurvey, record: Record_) {
  const totals = surveyTotals(survey)
  const responses = Object.keys(survey.answers).length
  const comments = Object.values(survey.answers).filter((x) => x.review === 'approved' && x.a.comment).map((x) => x.a.comment!)
  state.closedSurveys = [{ id: survey.id, kind: survey.kind, term: survey.term, week: survey.week, responses, totals, comments }, ...state.closedSurveys].slice(0, 40)
  state.surveys = state.surveys.filter((s) => s.id !== survey.id)
  record('survey.closed', 'system', { survey: survey.id, kind: survey.kind, responses, rating: totals.rating, reelect: totals.reelect, focus: totals.focus })
}

function closeBallot(state: MpState, record: Record_) {
  const ballot = state.ballot
  const previousBallot = `B-${ballot.term}-${ballot.week - 1}`
  for (const [voter, vote] of Object.entries(ballot.priority)) {
    const stats = statsOf(state, voter)
    stats.streak = stats.lastBallot === previousBallot ? stats.streak + 1 : 1
    stats.lastBallot = ballot.id
    if (stats.streak >= 5) award(state, voter, 'streak5')
    // The mayor started the repair the voter asked for
    const chosen = state.issues.find((i) => i.id === vote.c)
    if (chosen && chosen.status !== 'new') award(state, voter, 'priorityWon')
  }
  const counts = new Map<string, number>()
  for (const vote of Object.values(ballot.priority)) counts.set(vote.c, (counts.get(vote.c) ?? 0) + 1)
  const priority = [...counts.entries()]
    .map(([issueId, votes]) => {
      const issue = state.issues.find((i) => i.id === issueId)
      return issue ? { issueId, category: issue.category, district: issue.district, votes } : null
    })
    .filter((x) => x !== null)
    .sort((a, b) => b.votes - a.votes)
  const events = Object.values(ballot.event ?? {})
  const closed: ClosedBallot = {
    id: ballot.id,
    term: ballot.term,
    week: ballot.week,
    priority,
    voters: Object.keys(ballot.priority).length,
    event: state.game.pending || ballot.eventDecided
      ? { kind: state.game.pending?.kind ?? 'decided', a: events.filter((v) => v.c === 'a').length, b: events.filter((v) => v.c === 'b').length, decided: ballot.eventDecided }
      : null,
  }
  state.closedBallots = [closed, ...state.closedBallots].slice(0, 40)
  record('ballot.closed', 'system', { ballot: ballot.id, voters: closed.voters, priority: priority.slice(0, 8), event: closed.event })
}

function advanceWeek(state: MpState, ctx: Ctx, record: Record_, reason?: string) {
  const before = state.game
  const issues = live(state)
  const plan = planWeek(before, issues, PLACES, ctx.random)
  const defaulted = before.pending && !state.ballot.eventDecided ? before.pending.kind : null
  closeBallot(state, record)
  for (const survey of state.surveys.filter((s) => s.kind === 'week' || s.term < before.term)) closeSurvey(state, survey, record)

  // Apply the week's changes to the reports (as the solo game's issue store does)
  const fixed = new Set(plan.changes.fix)
  const started = new Set(plan.changes.start ?? [])
  for (const issue of state.issues) {
    if (issue.hidden) continue
    const extra = plan.changes.votes[issue.id] ?? 0
    if (fixed.has(issue.id) && issue.status === 'in_progress') {
      issue.status = 'fixed'
      if (issue.authorId) award(state, issue.authorId, 'reportFixed')
    } else if (started.has(issue.id) && issue.status === 'new') issue.status = 'in_progress'
    issue.votes += extra
  }
  const created = addReports(state, plan.changes.add, ctx.now, ctx.random)
  created.push(...seasonAndWeather(state, plan, ctx, record, before))
  closeDebate(state, record, before)
  const after = live(state)
  const turn = finishWeek(plan, after, created, ctx.random)
  state.game = { ...turn.state, introShown: true }
  state.filed = {}
  state.papers = [frontPage(state, before, plan, created.length, ctx.now), ...state.papers].slice(0, 12)
  state.weekLog = []

  const ref = record('week.advanced', 'mayor', {
    from: before.week,
    repairsFinished: plan.done.length,
    newReports: created.length,
    event: plan.event,
    fallout: plan.fallout,
    peoplesPick: plan.peoplesPick,
    approvalBefore: plan.approvalBefore,
    approvalAfter: state.game.history.at(-1),
    budgetBefore: before.budget,
    budgetAfter: state.game.budget,
    level: state.game.level,
    goal: before.goal ? { kind: before.goal.kind, done: Boolean(state.game.goalsMet && state.game.goalsMet > (before.goalsMet ?? 0)) } : null,
  }, undefined, { term: before.term, week: before.week })
  if (reason) state.reasons[ref] = reason
  state.mayorRefs.push(ref)
  if (defaulted) record('event.defaulted', 'system', { event: defaulted }, undefined, { term: before.term, week: before.week })

  if (state.game.over) {
    endTerm(state, ctx, record)
  } else {
    state.ballot = openBallot(state.game, ctx.now)
    state.surveys.push({ id: `S-${before.term}-${before.week}`, kind: 'week', term: before.term, week: before.week, openedAt: ctx.now, answers: {} })
  }
}

/**
 * The season and the real weather in Dobrich shape the week: a seasonal report, and for snow, ice,
 * storms, heavy rain or heat extra reports and a cost for the crews. Recorded as a system decision.
 */
function seasonAndWeather(state: MpState, plan: ReturnType<typeof planWeek>, ctx: Ctx, record: Record_, before: MayorState) {
  const season = seasonAt(ctx.now)
  if (ctx.weather && ctx.now - ctx.weather.at < 6 * 3_600_000) state.weather = ctx.weather
  const weather = state.weather && ctx.now - state.weather.at < 6 * 3_600_000 ? state.weather : null
  const kind = weather ? weatherKind(weather) : 'calm'
  const effect = WEATHER_EFFECTS[kind]
  const seasonal = SEASON_REPORTS[season]
  const categories = [seasonal[Math.floor(ctx.random() * seasonal.length)], ...effect.reports]
  const add = categories.map((category) => {
    const district = DISTRICT_IDS[Math.floor(ctx.random() * DISTRICT_IDS.length)]
    return { category, ...pointIn(district, ctx.random), photo: null, votes: 1 + Math.floor(ctx.random() * 3) }
  })
  const cost = Math.min(effect.cost, plan.state.budget)
  if (cost) plan.state = { ...plan.state, budget: plan.state.budget - cost, ledger: { ...plan.state.ledger, events: plan.state.ledger.events - cost } }
  lastWeather = { season, kind, temperature: weather ? Math.round(weather.temperature) : null, reports: add.length, cost }
  record('weather.week', 'system', {
    season,
    weather: kind,
    ...(weather ? { temperature: Math.round(weather.temperature) } : {}),
    newReports: add.length,
    cost,
  }, undefined, { term: before.term, week: before.week })
  return addReports(state, add, ctx.now, ctx.random)
}

/** The weather of the week being closed, for its front page (set by seasonAndWeather). */
let lastWeather: Paper['weather'] & { reports: number; cost: number } = { season: 'winter', kind: 'calm', temperature: null, reports: 0, cost: 0 }

/** The week's front page, written from what happened: the biggest story leads. */
function frontPage(state: MpState, before: MayorState, plan: ReturnType<typeof planWeek>, created: number, now: number): Paper {
  const after = state.game
  const approvalAfter = after.history.at(-1) ?? 0
  const stories: PaperStory[] = []
  if (after.over) stories.push({ kind: 'termEnd', approval: approvalAfter, grade: grade(approvalAfter), impeached: Boolean(after.impeached) })
  for (const fallout of plan.fallout) stories.push({ kind: 'fallout', fallout })
  stories.push(...state.weekLog.filter((s) => s.kind === 'event'))
  if (lastWeather.kind !== 'calm') stories.push({ kind: 'weather', weather: lastWeather.kind, reports: lastWeather.reports, cost: lastWeather.cost })
  if (plan.done.length) {
    const categories = plan.done.map((id) => state.issues.find((i) => i.id === id)?.category).filter((c): c is IssueCategory => Boolean(c))
    stories.push({ kind: 'repairs', count: plan.done.length, categories: [...new Set(categories)] })
  }
  if (Math.abs(approvalAfter - plan.approvalBefore) >= 5) stories.push({ kind: 'approval', from: plan.approvalBefore, to: approvalAfter })
  if (state.debate.closed && state.debate.term === before.term && before.week === DEBATE_WEEKS) stories.push({ kind: 'debate', area: state.debate.result })
  if (plan.event && plan.event !== 'petition') stories.push({ kind: 'newEvent', event: plan.event })
  stories.push(...state.weekLog.filter((s) => s.kind === 'repairStarted' || s.kind === 'policy').slice(0, 3))
  const [lead = { kind: 'quiet' as const }, ...rest] = stories
  return {
    id: `P-${before.term}-${before.week}`,
    term: before.term,
    week: before.week,
    at: now,
    lead,
    stories: rest.slice(0, 4),
    numbers: { approvalBefore: plan.approvalBefore, approvalAfter, budgetBefore: before.budget, budgetAfter: after.budget, repairsFinished: plan.done.length, newReports: created },
    weather: { season: lastWeather.season, kind: lastWeather.kind, temperature: lastWeather.temperature },
    mayor: state.mayor ? { nick: state.mayor.nick, ai: state.mayor.id === AI_ID } : null,
    spots: [
      ...plan.done.map((id) => ({ id, kind: 'fixed' as const })),
      ...state.weekLog.flatMap((x) => (x.kind === 'repairStarted' && x.issueId ? [{ id: x.issueId, kind: 'started' as const }] : [])),
    ]
      .map(({ id, kind }) => {
        const issue = state.issues.find((i) => i.id === id)
        return issue ? { lat: issue.lat, lon: issue.lon, category: issue.category, district: issue.district, kind } : null
      })
      .filter((x) => x !== null)
      .slice(0, 6),
  }
}

/** The budget debate closes when the mayor ends week DEBATE_WEEKS; the most chosen area wins. */
function closeDebate(state: MpState, record: Record_, before: MayorState) {
  const debate = state.debate
  if (debate.closed || debate.term !== before.term || before.week < DEBATE_WEEKS) return
  const totals = Object.fromEntries((Object.keys(BUDGET_AREAS) as BudgetArea[]).map((area) => [area, 0])) as Record<BudgetArea, number>
  for (const vote of Object.values(debate.votes)) totals[vote.c] += 1
  const best = Math.max(...Object.values(totals))
  // A tie goes to the first area in the list, so the result never depends on timing.
  debate.result = best > 0 ? (Object.keys(totals) as BudgetArea[]).find((area) => totals[area] === best)! : null
  debate.closed = true
  record('budget.decided', 'system', { term: debate.term, voters: Object.keys(debate.votes).length, totals, result: debate.result, discount: DEBATE_DISCOUNT }, undefined, { term: before.term, week: before.week })
}

function endTerm(state: MpState, ctx: Ctx, record: Record_) {
  const game = state.game
  if (state.mayor) award(state, state.mayor.id, 'fullTerm')
  const approvalNow = game.history.at(-1) ?? 0
  const termSurveys = state.closedSurveys.filter((s) => s.term === game.term)
  const responses = termSurveys.reduce((sum, s) => sum + s.responses, 0)
  const ratingSum = termSurveys.reduce((sum, s) => sum + s.totals.rating.reduce((acc, n, i) => acc + n * (i + 1), 0), 0)
  const recap: TermRecap = {
    term: game.term,
    endedAt: ctx.now,
    weeks: game.week,
    approval: approvalNow,
    approvalHistory: game.history,
    budget: game.budget,
    repairs: game.fixedThisTerm,
    goalsMet: game.goalsMet ?? 0,
    impeached: Boolean(game.impeached),
    mayors: state.termStats.mayors,
    elections: state.termStats.elections,
    decisions: state.termStats.decisions,
    surveyResponses: responses,
    averageRating: responses ? Math.round((ratingSum / responses) * 10) / 10 : null,
    grade: grade(approvalNow),
  }
  state.recaps = [recap, ...state.recaps].slice(0, 12)
  record('term.ended', 'system', { ...recap, approvalHistory: undefined })
  state.mayor = null
  state.handover = null
  state.candidates = []
  state.phase = 'termEnd'
  state.surveys.push({ id: `S-${game.term}-term`, kind: 'term', term: game.term, week: game.week, openedAt: ctx.now, answers: {} })
}

function startFreshTerm(state: MpState, ctx: Ctx, record: Record_) {
  // Keep every open report; drop the oldest finished ones so the city does not grow forever.
  const open = state.issues.filter((i) => i.status !== 'fixed' && !i.hidden)
  const rest = state.issues.filter((i) => i.status === 'fixed' || i.hidden).slice(0, Math.max(20, MAX_ISSUES - open.length))
  state.issues = [...open, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const issues = live(state)
  state.game = withGoal({ ...newTerm(issues, state.game), tutorial: null, introShown: true }, issues)
  state.ballot = openBallot(state.game, ctx.now)
  state.phase = 'nominating'
  state.mayor = null
  state.candidates = []
  state.declined = []
  state.lastElection = null
  state.reasons = {}
  state.mayorRefs = []
  state.policyRefs = {}
  state.filed = {}
  state.debate = newDebate(state.game.term)
  state.termStats = { mayors: 0, elections: 0, decisions: 0, started: ctx.now }
  record('term.started', 'resident', { term: state.game.term })
}

// ---------- Dobri, the AI mayor ----------

/** The AI's platform: the loudest problem, the unhappiest district, and listening to the votes. */
function aiPlatform(state: MpState): AiPromise[] {
  const issues = live(state)
  const loudest = issues.filter((i) => i.status === 'new').sort((a, b) => b.votes - a.votes)[0]
  const worst = districtMoods(issues)[0]
  return [
    ...(loudest ? [{ kind: 'loudest' as const, issueId: loudest.id, category: loudest.category, district: loudest.district, votes: loudest.votes }] : []),
    ...(worst ? [{ kind: 'district' as const, district: worst.id, mood: worst.mood }] : []),
    { kind: 'listen' },
  ]
}

const CAT_BG: Record<IssueCategory, string> = {
  streetlight: 'уличното осветление', road: 'пътната настилка', trash: 'отпадъците', greenery: 'зелените площи',
  playground: 'детската площадка', water: 'ВиК', traffic: 'знаците и светофарите', other: 'проблема',
}
const CAT_EN: Record<IssueCategory, string> = {
  streetlight: 'the street lights', road: 'the road', trash: 'the waste', greenery: 'the green space',
  playground: 'the playground', water: 'the water and drains', traffic: 'the signs and traffic lights', other: 'the problem',
}

/**
 * One step of the AI mayor's week: decide a waiting event the way most residents advised, repair
 * what residents put first (then the most supported per euro, up to two a week), and end the week
 * once residents had their voting time. Every step records a reason in both languages.
 */
function aiGovern(state: MpState, ctx: Ctx, record: Record_) {
  const game = state.game
  if (game.over) return
  // Residents get the first half of the AI's week to vote; it acts on their votes after that.
  const wait = Math.max(ctx.config.aiWeekSeconds, ctx.config.minVoteSeconds) * 1000
  if (ctx.now - state.ballot.openedAt < wait / 2) return
  const say = (ref: string, bg: string, en: string) => {
    state.reasons[ref] = bg
    state.ai.reasons[ref] = { bg, en }
    state.mayorRefs.push(ref)
  }

  if (game.pending && !state.ballot.eventDecided) {
    const kind = game.pending.kind
    const votes = Object.values(state.ballot.event ?? {})
    const a = votes.filter((v) => v.c === 'a').length
    const b = votes.filter((v) => v.c === 'b').length
    const options = eventOptions(kind)
    // The residents' majority; on a tie, the cautious option the game uses as its default.
    const preferred = a > b ? 'a' : b > a ? 'b' : options.includes('b') ? 'b' : 'a'
    for (const choice of [preferred, ...options.filter((o) => o !== preferred)]) {
      const result = applyChoice(game, kind, choice, PLACES, ctx.random)
      if (!result) continue
      state.game = result.state
      addReports(state, result.add, ctx.now, ctx.random)
      state.ballot.eventDecided = choice
      state.weekLog.push({ kind: 'event', event: kind, choice, a, b })
      const ref = record('mayor.event', 'mayor', { event: kind, choice, residents: { a, b }, newReports: result.add.length, ai: true })
      const followed = choice === preferred && a + b > 0
      say(ref,
        followed ? `Жителите гласуваха ${a}:${b}, затова избрах ${choice.toUpperCase()}.` : `Избрах предпазливия вариант ${choice.toUpperCase()}: така не рискуваме бъдещето на града.`,
        followed ? `Residents voted ${a}:${b}, so I chose ${choice.toUpperCase()}.` : `I chose the cautious option ${choice.toUpperCase()}, so the city's future is not put at risk.`)
      return
    }
  }

  const priority = new Map<string, number>()
  for (const v of Object.values(state.ballot.priority)) priority.set(v.c, (priority.get(v.c) ?? 0) + 1)
  const promised = new Set(state.ai.promises.flatMap((p) => (p.kind === 'loudest' ? [p.issueId] : [])))
  const promisedDistrict = state.ai.promises.find((p) => p.kind === 'district')?.district
  const budgetLeft = game.budget - 500
  const ballotWeek = `${state.ballot.term}-${state.ballot.week}`
  const doneThisWeek = state.mayorRefs.filter((ref) => state.ai.reasons[ref]?.en.startsWith(`Repairing (week ${ballotWeek})`)).length
  if (doneThisWeek < 2) {
    const candidates = live(state)
      .filter((i) => i.status === 'new')
      .map((issue) => {
        const cost = debatePrice(repairPrice(issue, false, game.policies), issue.category, state.debate.term === game.term ? state.debate.result : null)
        const score = ((priority.get(issue.id) ?? 0) * 5 + (promised.has(issue.id) ? 6 : 0) + (issue.district === promisedDistrict ? 2 : 0) + 1 + issue.votes / 12) / cost
        return { issue, cost, score }
      })
      .filter((c) => c.cost <= budgetLeft)
      .sort((x, y) => y.score - x.score)
    const pick = candidates[0]
    if (pick) {
      const discount = repairPrice(pick.issue, false, game.policies) - pick.cost
      const next = startRepair({ ...game, budget: game.budget + discount }, pick.issue, false, ctx.random)
      if (next) {
        state.game = discount
          ? { ...next, ledger: { ...next.ledger, repairs: next.ledger.repairs + discount }, works: next.works.map((w) => (w.issueId === pick.issue.id ? { ...w, cost: w.cost - discount } : w)) }
          : next
        pick.issue.status = 'in_progress'
        state.weekLog.push({ kind: 'repairStarted', category: pick.issue.category, district: pick.issue.district, issueId: pick.issue.id })
        const votes = priority.get(pick.issue.id) ?? 0
        const ref = record('mayor.repair', 'mayor', { ...issueRef(pick.issue), urgent: false, cost: pick.cost, votes: pick.issue.votes, priorityVotes: votes, ai: true })
        const why = votes
          ? { bg: `${votes} жители го поставиха на първо място`, en: `${votes} residents put it first` }
          : promised.has(pick.issue.id)
            ? { bg: 'това беше обещание от кампанията ми', en: 'it was a campaign promise' }
            : { bg: `${pick.issue.votes} подкрепи на най-добра цена`, en: `${pick.issue.votes} supporters for the best price` }
        say(ref, `Ремонтирам ${CAT_BG[pick.issue.category]} (седмица ${ballotWeek}): ${why.bg}.`, `Repairing (week ${ballotWeek}) ${CAT_EN[pick.issue.category]}: ${why.en}.`)
        return
      }
    }
  }

  if (ctx.now - state.ballot.openedAt >= wait) {
    const voters = Object.keys(state.ballot.priority).length
    advanceWeek(state, ctx, record)
    // advanceWeek records the week as the mayor's last decision
    const ref = state.mayorRefs.at(-1)
    if (ref) {
      const bg = `Седмицата приключи: ${voters} жители гласуваха за приоритети. Следвам гласа на града.`
      state.reasons[ref] = bg
      state.ai.reasons[ref] = { bg, en: `The week is over: ${voters} residents voted on priorities. I follow the city's vote.` }
    }
  }
}

// ---------- Moderation (staff) ----------

export type ModAction =
  | { action: 'hideReport' | 'unhideReport' | 'clearFlags' | 'approveNote' | 'redactNote'; issueId: string }
  | { action: 'approveComment' | 'redactComment'; surveyId: string; index: number }
  | { action: 'playerRemoved'; playerId: string }

/** Applies a moderation step to the shared city. Player status itself lives in the players table. */
export function moderate(state: MpState, step: ModAction, ctx: Ctx): Change {
  const { decisions, record } = recorder(state, ctx)
  let outcome: NewOutcome | null = null
  const issueOf = (id: string) => state.issues.find((i) => i.id === id) ?? fail('notFound')
  switch (step.action) {
    case 'hideReport': {
      const issue = issueOf(step.issueId)
      if (issue.hidden) break
      issue.hidden = true
      // Votes for a hidden report no longer count.
      for (const [player, vote] of Object.entries(state.ballot.priority)) if (vote.c === issue.id) delete state.ballot.priority[player]
      state.game = { ...state.game, works: state.game.works.filter((w) => w.issueId !== issue.id) }
      record('moderation.report_hidden', 'admin', issueRef(issue))
      outcome = measure(state, ctx.now)
      break
    }
    case 'unhideReport': {
      const issue = issueOf(step.issueId)
      if (!issue.hidden) break
      issue.hidden = false
      issue.flaggedBy = []
      issue.byStaff = 'kept'
      record('moderation.report_restored', 'admin', issueRef(issue))
      outcome = measure(state, ctx.now)
      break
    }
    case 'clearFlags': {
      const issue = issueOf(step.issueId)
      issue.flaggedBy = []
      issue.byStaff = 'kept'
      record('moderation.flags_cleared', 'admin', issueRef(issue))
      break
    }
    case 'approveNote':
    case 'redactNote': {
      const issue = issueOf(step.issueId)
      if (!issue.note) fail('notFound')
      issue.noteReview = step.action === 'approveNote' ? 'approved' : 'redacted'
      if (step.action === 'redactNote') issue.note = undefined
      record(step.action === 'approveNote' ? 'moderation.comment_approved' : 'moderation.comment_redacted', 'admin', issueRef(issue))
      break
    }
    case 'approveComment':
    case 'redactComment': {
      const survey = state.surveys.find((s) => s.id === step.surveyId) ?? fail('notFound')
      const entry = Object.values(survey.answers).filter((x) => x.a.comment)[step.index] ?? fail('notFound')
      entry.review = step.action === 'approveComment' ? 'approved' : 'redacted'
      if (step.action === 'redactComment') delete entry.a.comment
      record(step.action === 'approveComment' ? 'moderation.comment_approved' : 'moderation.comment_redacted', 'admin', { survey: survey.id })
      break
    }
    case 'playerRemoved': {
      const id = step.playerId
      const dropped = { ballots: 0, supports: 0 }
      state.candidates = state.candidates.filter((c) => c.id !== id)
      if (state.election) {
        if (state.election.ballots[id]) dropped.ballots += 1
        delete state.election.ballots[id]
        state.election.candidates = state.election.candidates.filter((c) => c.id !== id)
        for (const [voter, vote] of Object.entries(state.election.ballots)) if (vote.c === id) delete state.election.ballots[voter]
        if (!state.election.candidates.length) {
          state.election = null
          state.phase = 'nominating'
        }
      }
      if (state.ballot.priority[id]) dropped.ballots += 1
      delete state.ballot.priority[id]
      if (state.ballot.event) delete state.ballot.event[id]
      for (const issue of state.issues) {
        if (issue.supporters[id] && issue.status === 'new') {
          delete issue.supporters[id]
          issue.votes = Math.max(0, issue.votes - 1)
          dropped.supports += 1
        }
      }
      record('moderation.player_votes_removed', 'admin', dropped)
      if (state.mayor?.id === id) {
        record('mayor.removed_by_staff', 'admin', {})
        offerOrReelect(state, ctx, record, id)
      }
      if (state.handover?.id === id) openNominations(state, record, 'runnerUpRemoved')
      if (state.lastElection?.runnerUp?.id === id) state.lastElection.runnerUp = null
      break
    }
  }
  return { decisions, outcome }
}

export function setConfig(state: MpState, patch: Partial<MpConfig>, ctx: Ctx): Change {
  const { decisions, record } = recorder(state, ctx)
  const clean: Partial<MpConfig> = {}
  const limits: Record<keyof MpConfig, [number, number]> = {
    minPlayers: [1, 50],
    electionSeconds: [15, 3600],
    mayorTimeoutSeconds: [30, 86_400],
    handoverSeconds: [15, 3600],
    minVoteSeconds: [0, 3600],
    reportsPerWeek: [0, 20],
    aiCandidate: [0, 1],
    aiWeekSeconds: [10, 3600],
  }
  for (const [key, [min, max]] of Object.entries(limits) as [keyof MpConfig, [number, number]][]) {
    const value = patch[key]
    if (value === undefined) continue
    if (!Number.isInteger(value) || value < min || value > max) fail('badRequest')
    clean[key] = value
  }
  state.config = { ...state.config, ...clean }
  record('config.changed', 'admin', clean)
  return { decisions, outcome: null }
}

// ---------- What a player sees ----------

export function viewFor(state: MpState, ctx: Ctx, players: number, log: PublicDecision[], revision: number): CityView {
  const me = ctx.player
  const game = state.game
  const issues = live(state)
  const approvalNow = currentApproval(state)
  const workOf = new Map(game.works.map((w) => [w.issueId, w]))
  const publicIssue = (i: MpIssue): PublicIssue => {
    const work = workOf.get(i.id)
    const showNote = i.note && (i.noteReview === 'approved' || i.authorId === me?.id || (!i.authorId && i.noteReview === undefined))
    return {
      id: i.id,
      category: i.category,
      district: i.district,
      lat: i.lat,
      lon: i.lon,
      status: i.status,
      votes: i.votes,
      createdAt: i.createdAt,
      ...(showNote ? { note: i.note } : {}),
      byPlayer: Boolean(i.authorId),
      supported: Boolean(me && i.supporters[me.id]),
      mine: Boolean(me && i.authorId === me.id),
      flagged: Boolean(me && i.flaggedBy?.includes(me.id)),
      ...(work ? { work: { due: work.due, urgent: work.urgent } } : {}),
    }
  }
  const priority = new Map<string, number>()
  for (const v of Object.values(state.ballot.priority)) priority.set(v.c, (priority.get(v.c) ?? 0) + 1)
  const eventVotes = Object.values(state.ballot.event ?? {})
  const voters = [...ctx.online].filter((id) => id !== state.mayor?.id)
  const everyone = voters.length > 0 && voters.every((id) => state.ballot.priority[id])
  const electionCounts = new Map<string, number>()
  for (const v of Object.values(state.election?.ballots ?? {})) electionCounts.set(v.c, (electionCounts.get(v.c) ?? 0) + 1)

  return {
    revision,
    now: ctx.now,
    simulation: true,
    phase: state.phase,
    online: ctx.online.size,
    players,
    game: {
      term: game.term,
      week: game.week,
      weeks: TERM_WEEKS,
      budget: game.budget,
      approval: approvalNow,
      history: game.history,
      level: game.level,
      policies: game.policies,
      power: game.power,
      morale: game.morale,
      agenda: game.agenda,
      scandal: game.scandal,
      used: game.used,
      works: game.works,
      goal: game.goal,
      ledger: game.ledger,
      pending: game.pending ? { kind: game.pending.kind, ...(game.pending.district ? { district: game.pending.district } : {}) } : null,
      over: game.over,
      nextIncome: weeklyIncome(approvalNow, game.policies, game.power),
      fixedThisTerm: game.fixedThisTerm,
    },
    issues: issues.map(publicIssue),
    districts: districtMoods(issues).map(({ id, mood, open, working }) => ({ id, mood, open, working })),
    mayor: state.mayor
      ? { id: state.mayor.id, nick: state.mayor.nick, since: state.mayor.since, activeAt: state.mayor.activeAt, timeoutAt: state.mayor.activeAt + ctx.config.mayorTimeoutSeconds * 1000 }
      : null,
    candidates: state.candidates.map(({ id, nick }) => ({ id, nick })),
    election: state.election
      ? {
          id: state.election.id,
          round: state.election.round,
          closesAt: state.election.closesAt,
          candidates: state.election.candidates.map((c) => ({ ...c, votes: electionCounts.get(c.id) ?? 0 })),
          ballots: Object.keys(state.election.ballots).length,
          myBallot: (me && state.election.ballots[me.id]?.c) ?? null,
        }
      : null,
    lastElection: state.lastElection
      ? { round: state.lastElection.round, winner: state.lastElection.winner, runnerUp: state.lastElection.runnerUp, totals: state.lastElection.totals }
      : null,
    handover: state.handover ? { to: { id: state.handover.id, nick: state.handover.nick }, until: state.handover.until } : null,
    ballot: {
      id: state.ballot.id,
      week: state.ballot.week,
      openedAt: state.ballot.openedAt,
      advanceAt: everyone ? state.ballot.openedAt : state.ballot.openedAt + ctx.config.minVoteSeconds * 1000,
      priority: [...priority.entries()].map(([issueId, votes]) => ({ issueId, votes })).sort((a, b) => b.votes - a.votes),
      priorityVoters: Object.keys(state.ballot.priority).length,
      event: state.ballot.event ? { a: eventVotes.filter((v) => v.c === 'a').length, b: eventVotes.filter((v) => v.c === 'b').length } : null,
      myPriority: (me && state.ballot.priority[me.id]?.c) ?? null,
      myEvent: (me && state.ballot.event?.[me.id]?.c) ?? null,
    },
    surveys: state.surveys.map((s) => ({
      id: s.id,
      kind: s.kind,
      term: s.term,
      week: s.week,
      responses: Object.keys(s.answers).length,
      mine: (me && s.answers[me.id]?.a) ?? null,
      totals: surveyTotals(s),
    })),
    recaps: state.recaps,
    log: log.map((d) => (state.reasons[d.ref] ? { ...d, reason: state.reasons[d.ref], ...(state.ai.reasons[d.ref] ? { reasonI18n: state.ai.reasons[d.ref] } : {}) } : d)),
    ai: { enabled: Boolean(ctx.config.aiCandidate), id: AI_ID, promises: state.ai.promises, isMayor: state.mayor?.id === AI_ID },
    papers: state.papers.slice(0, 6),
    config: ctx.config,
    me: me
      ? {
          id: me.id,
          nick: me.nick,
          muted: me.muted,
          isMayor: state.phase === 'governing' && state.mayor?.id === me.id,
          isCandidate: state.candidates.some((c) => c.id === me.id),
          reportsLeft: Math.max(0, ctx.config.reportsPerWeek - (state.filed[me.id] ?? 0)),
          badges: state.pstats[me.id]?.badges ?? [],
          streak: state.pstats[me.id]?.streak ?? 0,
        }
      : null,
    debate: {
      term: state.debate.term,
      open: !state.debate.closed && state.debate.term === game.term && !game.over,
      closesAfterWeek: DEBATE_WEEKS,
      totals: (Object.keys(BUDGET_AREAS) as BudgetArea[]).reduce((acc, area) => {
        acc[area] = Object.values(state.debate.votes).filter((v) => v.c === area).length
        return acc
      }, {} as Record<BudgetArea, number>),
      voters: Object.keys(state.debate.votes).length,
      myVote: (me && state.debate.votes[me.id]?.c) ?? null,
      result: state.debate.term === game.term ? state.debate.result : null,
      discount: DEBATE_DISCOUNT,
    },
    season: seasonAt(ctx.now),
    weather: state.weather ? { kind: weatherKind(state.weather), temperature: Math.round(state.weather.temperature), at: state.weather.at } : null,
    chatSeq: ctx.chatSeq ?? 0,
  }
}

// ---------- Staff views (no nicknames, no per-player history) ----------

/** Flagged and hidden reports and comments waiting for review, with the author for moderation. */
export function moderationQueue(state: MpState) {
  return {
    reports: state.issues
      .filter((i) => i.hidden || (i.flaggedBy?.length ?? 0) > 0 || i.noteReview === 'pending')
      .map((i) => ({
        id: i.id,
        category: i.category,
        district: i.district,
        status: i.status,
        votes: i.votes,
        createdAt: i.createdAt,
        hidden: Boolean(i.hidden),
        flags: i.flaggedBy?.length ?? 0,
        note: i.note ?? null,
        noteReview: i.noteReview ?? null,
        authorId: i.authorId ?? null,
      })),
    comments: state.surveys.flatMap((s) =>
      Object.values(s.answers)
        .filter((x) => x.a.comment)
        .map((x, index) => ({ surveyId: s.id, index, comment: x.a.comment!, review: x.review ?? 'pending' })),
    ),
  }
}

/** Notes a moderator approved (and the app's own sample notes), for briefings and exports. */
export function approvedNotes(state: MpState) {
  return state.issues
    .filter((i) => !i.hidden && i.note && (i.noteReview === 'approved' || (!i.authorId && !i.noteReview)))
    .map((i) => ({ issueId: i.id, category: i.category, district: i.district, note: i.note! }))
}
