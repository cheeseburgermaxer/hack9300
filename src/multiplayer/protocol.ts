// What the multiplayer server sends to players and staff. Shared by the Worker (worker/) and the client.
// Everything here is simulation data: the city, its reports and its outcomes come from the game.

import type { DistrictId } from '../game/districts'
import type { EventKind, Ledger, Work } from '../game/mayor'
import type { Goal } from '../game/goals'
import type { PolicyId } from '../game/progress'
import type { ActionId } from '../game/actions'
import type { IssueCategory, IssueStatus } from '../types'
import type { BadgeId, BudgetArea, Season, WeatherKind } from './rules'

export type Phase = 'nominating' | 'election' | 'governing' | 'handover' | 'termEnd'

export interface PublicIssue {
  id: string
  category: IssueCategory
  district: DistrictId
  lat: number
  lon: number
  status: IssueStatus
  votes: number
  createdAt: string
  /** A resident's comment, with contact details removed */
  note?: string
  /** Filed by a player (not by the simulation) */
  byPlayer: boolean
  /** This player supports the report */
  supported: boolean
  /** This player filed it */
  mine: boolean
  /** This player flagged it */
  flagged: boolean
  /** The repair underway, if any */
  work?: { due: number; urgent: boolean }
}

export interface Candidate {
  id: string
  nick: string
}

export interface ElectionView {
  id: string
  round: number
  closesAt: number
  candidates: (Candidate & { votes: number })[]
  ballots: number
  /** The candidate this player voted for */
  myBallot: string | null
}

export interface BallotView {
  id: string
  week: number
  openedAt: number
  /** Earliest moment the mayor may end the week (unless every online resident voted) */
  advanceAt: number
  priority: { issueId: string; votes: number }[]
  priorityVoters: number
  event: { a: number; b: number } | null
  myPriority: string | null
  myEvent: 'a' | 'b' | null
}

export type SurveyKind = 'week' | 'term'

export interface SurveyView {
  id: string
  kind: SurveyKind
  term: number
  week: number
  responses: number
  /** This player's answers, or null when not answered yet */
  mine: SurveyAnswers | null
  totals: SurveyTotals
}

export interface SurveyAnswers {
  /** 1–5: how this week (or term) went for the player */
  rating: number
  /** Term survey: the area that matters most */
  focus?: IssueCategory
  /** Term survey: would re-elect the outgoing mayor */
  reelect?: 'yes' | 'no' | 'unsure'
  /** Term survey: an optional comment, moderated before anyone else reads it */
  comment?: string
}

export interface SurveyTotals {
  rating: number[]
  focus: Partial<Record<IssueCategory, number>>
  reelect: { yes: number; no: number; unsure: number }
  comments: number
}

export interface TermRecap {
  term: number
  endedAt: number
  weeks: number
  approval: number
  approvalHistory: number[]
  budget: number
  repairs: number
  goalsMet: number
  impeached: boolean
  mayors: number
  elections: number
  decisions: number
  surveyResponses: number
  averageRating: number | null
  grade: string
}

export interface PublicDecision {
  ref: string
  at: number
  term: number
  week: number
  kind: string
  role: 'resident' | 'mayor' | 'system' | 'admin'
  summary: Record<string, unknown>
  reason?: string
  /** The AI mayor's reason in both languages */
  reasonI18n?: { bg: string; en: string }
}

export interface GameView {
  term: number
  week: number
  weeks: number
  budget: number
  approval: number
  history: number[]
  level: number
  policies: PolicyId[]
  power: number
  morale: number
  agenda: number
  scandal: number
  used: Partial<Record<ActionId, number>>
  works: Work[]
  goal: Goal | null
  ledger: Ledger
  pending: { kind: EventKind; district?: DistrictId } | null
  over: boolean
  nextIncome: number
  fixedThisTerm: number
}

export interface Me {
  id: string
  nick: string
  muted: boolean
  isMayor: boolean
  isCandidate: boolean
  reportsLeft: number
  /** Badges this player earned (shown only to them) */
  badges: BadgeId[]
  /** Weeks in a row with a priority vote */
  streak: number
}

export interface DebateView {
  term: number
  open: boolean
  closesAfterWeek: number
  totals: Record<BudgetArea, number>
  voters: number
  myVote: BudgetArea | null
  result: BudgetArea | null
  discount: number
}

export interface CityView {
  revision: number
  now: number
  simulation: true
  phase: Phase
  online: number
  players: number
  game: GameView
  issues: PublicIssue[]
  districts: { id: DistrictId; mood: number; open: number; working: number }[]
  mayor: (Candidate & { since: number; activeAt: number; timeoutAt: number }) | null
  candidates: Candidate[]
  election: ElectionView | null
  lastElection: { round: number; winner: Candidate | null; runnerUp: Candidate | null; totals: (Candidate & { votes: number })[] } | null
  handover: { to: Candidate; until: number } | null
  ballot: BallotView | null
  surveys: SurveyView[]
  recaps: TermRecap[]
  log: PublicDecision[]
  config: MpConfig
  me: Me | null
  debate: DebateView
  season: Season
  weather: { kind: WeatherKind; temperature: number; at: number } | null
  /** Highest chat message number, so clients know when to fetch new messages */
  chatSeq: number
  ai: { enabled: boolean; id: string; promises: AiPromise[]; isMayor: boolean }
  /** The newest front pages, newest first */
  papers: Paper[]
}

export interface ChatMessage {
  seq: number
  at: number
  nick: string
  text: string
  mine: boolean
}

export interface MpConfig {
  minPlayers: number
  electionSeconds: number
  mayorTimeoutSeconds: number
  handoverSeconds: number
  minVoteSeconds: number
  reportsPerWeek: number
  /** 1: Dobri, the AI, runs in every election; 0: humans only */
  aiCandidate: number
  /** Seconds the AI mayor gives residents to vote before it ends a week */
  aiWeekSeconds: number
}

export type AiPromise =
  | { kind: 'loudest'; issueId: string; category: IssueCategory; district: DistrictId; votes: number }
  | { kind: 'district'; district: DistrictId; mood: number }
  | { kind: 'listen' }

export interface Briefing {
  source: 'gemini' | 'builtin'
  scope: 'public' | 'full'
  lang: 'bg' | 'en'
  revision: number
  term: number
  week: number
  createdAt: number
  cached: boolean
  model?: string
  /** Why Gemini was not used or failed (built-in briefing shown instead) */
  notice?: 'noKey' | 'failed' | 'rateLimited'
  direct: BriefingItem[]
  links: BriefingItem[]
  uncertainty: BriefingItem[]
  options: BriefingItem[]
}

export interface BriefingItem {
  text: string
  /** Recorded decisions (D-…) and outcomes (O-…) the point is based on */
  refs: string[]
}

export type MpAction =
  | { type: 'nominate' }
  | { type: 'withdraw' }
  | { type: 'ballot'; candidate: string }
  | { type: 'support'; issueId: string; on: boolean }
  | { type: 'votePriority'; issueId: string | null }
  | { type: 'voteEvent'; choice: 'a' | 'b' | null }
  | { type: 'voteBudget'; area: BudgetArea | null }
  | { type: 'fileReport'; category: IssueCategory; district: DistrictId; note?: string }
  | { type: 'flag'; issueId: string }
  | { type: 'survey'; surveyId: string; answers: SurveyAnswers }
  | { type: 'acceptHandover' }
  | { type: 'declineHandover' }
  | { type: 'freshTerm' }
  | { type: 'repair'; issueId: string; urgent: boolean; reason?: string }
  | { type: 'policy'; policy: PolicyId; reason?: string }
  | { type: 'mayorAction'; action: ActionId; reason?: string }
  | { type: 'eventChoice'; choice: 'a' | 'b'; reason?: string }
  | { type: 'reason'; ref: string; reason: string }
  | { type: 'advanceWeek'; reason?: string }
  | { type: 'resign' }

export type MpErrorCode =
  | 'badRequest' | 'unauthorized' | 'forbidden' | 'banned' | 'muted' | 'notFound' | 'nickTaken' | 'nickInvalid'
  | 'notMayor' | 'wrongPhase' | 'closed' | 'notEnoughMoney' | 'unavailable' | 'tooSoon' | 'limit' | 'busy'
  | 'termOver' | 'locked' | 'noAgenda' | 'actionCooldown' | 'notEnoughPower' | 'notEnoughMorale' | 'noPolicySlot'
  | 'rateLimited' | 'notConfigured'

// ---------- The weekly newspaper ----------

export type PaperStory =
  | { kind: 'repairs'; count: number; categories: IssueCategory[] }
  | { kind: 'repairStarted'; category: IssueCategory; district: DistrictId; issueId?: string }
  | { kind: 'event'; event: string; choice: string; a: number; b: number }
  | { kind: 'newEvent'; event: string }
  | { kind: 'weather'; weather: WeatherKind; reports: number; cost: number }
  | { kind: 'fallout'; fallout: string }
  | { kind: 'approval'; from: number; to: number }
  | { kind: 'debate'; area: BudgetArea | null }
  | { kind: 'policy'; policy: string; on: boolean }
  | { kind: 'termEnd'; approval: number; grade: string; impeached: boolean }
  | { kind: 'quiet' }

export interface Paper {
  id: string
  term: number
  week: number
  at: number
  lead: PaperStory
  stories: PaperStory[]
  numbers: { approvalBefore: number; approvalAfter: number; budgetBefore: number; budgetAfter: number; repairsFinished: number; newReports: number }
  weather: { season: Season; kind: WeatherKind; temperature: number | null }
  mayor: { nick: string; ai: boolean } | null
  /** Where the week's repairs happened, for the cinematic camera */
  spots?: { lat: number; lon: number; category: IssueCategory; district: DistrictId; kind: 'fixed' | 'started' }[]
}

/** The Gemini-written edition of a front page (cached per paper and language). */
export interface PaperEdition {
  paperId: string
  lang: 'bg' | 'en'
  model: string
  headline: string
  subhead: string
  stories: { title: string; text: string }[]
  quote: { text: string; who: string } | null
}

/** One finding in the council report, with the decision and outcome refs it rests on. */
export interface ReportItem { text: string; refs: string[] }

/**
 * A report on the shared city for the mayor and the council: the measured numbers (computed, not
 * written by AI) and a plain-language explanation (Gemini, or the built-in one without a key).
 * Anonymous: no nicknames, no player ids, only group totals and moderated comments.
 */
export interface CityReport {
  scope: 'public' | 'full'
  lang: 'bg' | 'en'
  revision: number
  term: number
  week: number
  createdAt: number
  cached: boolean
  source: 'gemini' | 'builtin'
  model?: string
  notice?: 'noKey' | 'rateLimited' | 'failed'
  data: {
    weeks: number
    approvalNow: number
    approvalByWeek: number[]
    budget: number
    open: number
    working: number
    fixed: number
    priorityVoters: number
    survey: { responses: number; average: number | null } | null
    districts: { id: string; name: string; mood: number; open: number; working: number }[]
    categories: { id: string; name: string; open: number; working: number; fixed: number; votes: number }[]
    topReports: { id: string; category: string; district: string; votes: number; priority: number }[]
  }
  text: {
    headline: string
    situation: string
    problems: ReportItem[]
    residents: ReportItem[]
    trend: ReportItem[]
    risks: ReportItem[]
    actions: (ReportItem & { when: 'now' | 'soon' | 'later' })[]
    caveats: string
  }
}
