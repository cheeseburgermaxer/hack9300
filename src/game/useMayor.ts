import { useCallback, useEffect, useRef, useState } from 'react'
import { IssueStorageError, issueStorageError, mayorIssueStore as store } from '../data/issueStore'
import type { TKey } from '../i18n'
import type { NewsItem } from '../news/news'
import type { Issue, Place } from '../types'
import {
  advanceTutorial,
  applyChoice,
  approval,
  choiceCost,
  DEMO_SEED,
  EMPTY_LEDGER,
  eventNews,
  finishWeek,
  introNews,
  isEventKind,
  isFalloutKind,
  moodOf,
  SCANDAL_MAX,
  newTerm,
  planWeek,
  randomFor,
  restartTutorial,
  startRepair,
  takeAction,
  TERM_WEEKS,
  togglePolicy,
  weeklyIncome,
  withGoal,
  type EventKind,
  type Ledger,
  type MayorState,
  type Work,
} from './mayor'
import { districtOf, isDistrictId } from './districts'
import { emitCinema } from '../cinema/cues'
import { isGoalKind, type Goal } from './goals'
import { CATEGORIES } from '../config'
import { isPolicyId, levelFor, loadTutorialStep, MAX_LEVEL, policyLevel, policySlots, TUTORIAL_VERSION, urgentUnlocked, type PolicyId, type TutorialEvent } from './progress'
import { playSound } from './sound'
import { ACTIONS, actionProblem, AGENDA, isActionId, MORALE_START, POWER_START, type ActionId } from './actions'
import { NAMES, type Voice } from './voices'
import { SEED_ISSUES } from '../data/seedIssues'

const KEY = 'dobrich.mayor.v2'
const LEGACY_KEY = 'dobrich.mayor.v1'

function load(): MayorState | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? 'null') as Partial<MayorState> | null
    if (!raw || typeof raw !== 'object' || !isCount(raw.week, 1) || !isCount(raw.budget)) return null
    const week = Math.min(raw.week, TERM_WEEKS)
    const over = raw.week > TERM_WEEKS || (raw.over === true && (week === TERM_WEEKS || raw.impeached === true))
    const works = new Map<string, Work>()
    if (Array.isArray(raw.works)) {
      for (const work of raw.works) {
        if (!work || typeof work.issueId !== 'string' || !isCount(work.due, 1) || !isCount(work.cost)) continue
        if (!works.has(work.issueId)) works.set(work.issueId, { ...work, urgent: work.urgent === true })
      }
    }
    const pending = raw.pending
    const fixedThisTerm = isCount(raw.fixedThisTerm) ? raw.fixedThisTerm : 0
    const repairsDone = isCount(raw.repairsDone) ? raw.repairsDone : fixedThisTerm
    const level = isCount(raw.level, 1) ? Math.min(Math.max(raw.level, levelFor(repairsDone)), MAX_LEVEL) : levelFor(repairsDone)
    const policies = Array.isArray(raw.policies) ? [...new Set(raw.policies.filter(isPolicyId))].slice(0, policySlots(level)) : []
    return {
      term: isCount(raw.term, 1) ? raw.term : 1,
      week,
      budget: raw.budget,
      mood: typeof raw.mood === 'number' && Number.isSafeInteger(raw.mood) ? raw.mood : 0,
      works: [...works.values()],
      history: Array.isArray(raw.history) ? raw.history.filter((n) => isCount(n) && n <= 100).slice(0, TERM_WEEKS + 1) : [],
      fixedThisTerm,
      pending: !over && pending && isEventKind(pending.kind) && pending.kind !== 'petition' &&
        typeof pending.newsId === 'string' && pending.newsId
        ? { kind: pending.kind, newsId: pending.newsId, ...(isDistrictId(pending.district) ? { district: pending.district } : {}) }
        : null,
      lastEvent: raw.lastEvent && isEventKind(raw.lastEvent) ? raw.lastEvent : null,
      over,
      termNewsId: over && typeof raw.termNewsId === 'string' ? raw.termNewsId : undefined,
      introShown: raw.introShown !== false,
      level,
      repairsDone,
      policies,
      feed: Array.isArray(raw.feed) ? raw.feed.filter(isVoice).slice(0, 30) : [],
      tutorial: loadTutorialStep(raw.tutorial, raw.tutorialVersion),
      tutorialVersion: TUTORIAL_VERSION,
      scandal: isCount(raw.scandal) ? Math.min(raw.scandal, SCANDAL_MAX) : 0,
      fallout: Array.isArray(raw.fallout)
        ? raw.fallout.filter((f) => f && isFalloutKind(f.kind) && isCount(f.due, 1)).slice(0, 20)
        : [],
      deeds: Array.isArray(raw.deeds) ? raw.deeds.filter(isEventKind).slice(0, 30) : [],
      impeached: over && raw.impeached === true ? true : undefined,
      // Saves from before the meters existed start them in the middle.
      power: isCount(raw.power) ? Math.min(raw.power, 100) : POWER_START,
      morale: isCount(raw.morale) ? Math.min(raw.morale, 100) : MORALE_START,
      agenda: isCount(raw.agenda) ? Math.min(raw.agenda, AGENDA) : AGENDA,
      used: raw.used && typeof raw.used === 'object'
        ? Object.fromEntries(Object.entries(raw.used).filter(([id, week]) => isActionId(id) && isCount(week, 1))) as Partial<Record<ActionId, number>>
        : {},
      ...(isCount(raw.seed) ? { seed: raw.seed } : {}),
      goal: loadGoal(raw.goal),
      ledger: loadLedger(raw.ledger),
      goalsMet: isCount(raw.goalsMet) ? raw.goalsMet : 0,
    }
  } catch {
    return null
  }
}

function loadGoal(raw: unknown): Goal | null {
  if (!raw || typeof raw !== 'object') return null
  const goal = raw as Partial<Goal>
  if (!isGoalKind(goal.kind) || !isCount(goal.week, 1) || !isCount(goal.target, 1) || !isCount(goal.progress)) return null
  return {
    kind: goal.kind,
    week: goal.week,
    target: goal.target,
    progress: Math.min(goal.progress, goal.target),
    done: goal.done === true,
    ...(isDistrictId(goal.district) ? { district: goal.district } : {}),
    ...(typeof goal.category === 'string' && Object.hasOwn(CATEGORIES, goal.category) ? { category: goal.category } : {}),
    ...(typeof goal.issueId === 'string' ? { issueId: goal.issueId } : {}),
  }
}

function loadLedger(raw: unknown): Ledger {
  if (!raw || typeof raw !== 'object') return EMPTY_LEDGER
  const ledger = raw as Partial<Ledger>
  const n = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) ? v : 0)
  return { repairs: n(ledger.repairs), actions: n(ledger.actions), events: n(ledger.events), rewards: n(ledger.rewards) }
}

function isVoice(v: unknown): v is Voice {
  if (!v || typeof v !== 'object') return false
  const voice = v as Partial<Voice>
  return typeof voice.id === 'string' && typeof voice.key === 'string' && isCount(voice.who) && voice.who < NAMES.length &&
    isCount(voice.week, 1) && (voice.tone === 'good' || voice.tone === 'bad' || voice.tone === 'neutral') &&
    !!voice.vars && typeof voice.vars === 'object' && (voice.issueId === undefined || typeof voice.issueId === 'string')
}

function isCount(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min
}

/** Stage the Mayor data before a related issue write and restore it if that write fails. */
function stage(state: MayorState) {
  let previous: string | null
  try {
    previous = localStorage.getItem(KEY)
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch (error) {
    throw issueStorageError(error)
  }
  return () => {
    try {
      if (previous === null) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, previous)
    } catch (error) {
      throw issueStorageError(error)
    }
  }
}

function storageMessage(error: unknown): TKey {
  if (!(error instanceof IssueStorageError)) throw error
  return error.reason === 'quota' ? 'storageFull' : 'storageUnavailable'
}

function choiceProblem(state: MayorState | null, active: boolean, choice: string, storyId: string): MayorResult {
  if (choice === 'play') return null
  if (!active || !state) return 'mayorRequired'
  if (choice === 'policies') return null
  if (choice === 'newTerm') return state.over && state.termNewsId === storyId ? null : 'choiceMade'
  const [kind, option, extra] = choice.split(':')
  if (state.over || !isEventKind(kind) || state.pending?.kind !== kind || state.pending.newsId !== storyId ||
    (option !== 'a' && (option !== 'b' || kind === 'donor')) || extra !== undefined) return 'choiceMade'
  return choiceCost(kind, option) > state.budget ? 'notEnoughMoney' : null
}

/** Result of a mayor action, shown as a short message. */
export type MayorResult = TKey | null

/**
 * Mayor mode. `active` is true while the user plays as the mayor; the game starts
 * (and shows its intro story) the first time it becomes active.
 */
export function useMayor(
  issues: Issue[],
  places: Place[],
  active: boolean,
  push: (stories: NewsItem[], inboxOnly?: boolean) => void,
  open: (id: string, fallback?: NewsItem) => void,
  onError: (message: TKey) => void,
  weekBlocked: TKey | null,
) {
  const [state, setState] = useState<MayorState | null>(load)
  // The ref is the source of truth for actions (it never lags behind a render); `state` re-renders.
  const stateRef = useRef(state)
  const update = useCallback((next: MayorState | null) => {
    stateRef.current = next
    setState(next)
  }, [])

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) update(load())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [update])

  // Start a term and tell the story the first time the mayor sits down.
  useEffect(() => {
    if (!active || stateRef.current?.introShown) return
    const next = { ...(stateRef.current ?? newTerm(store.getAll())), introShown: true }
    try {
      stage(next)
    } catch (error) {
      onError(storageMessage(error))
    }
    update(next)
    push([introNews()])
  }, [active, onError, push, state, update])

  const repair = useCallback((issue: Issue, urgent: boolean): MayorResult => {
    const current = stateRef.current
    if (!current) return null
    if (current.over) return 'termOver'
    const liveIssue = store.getAll().find((item) => item.id === issue.id)
    if (!liveIssue || liveIssue.status !== 'new') return 'repairUnavailable'
    if (urgent && !urgentUnlocked(current.level)) return 'urgentLocked'
    const next = startRepair(current, liveIssue, urgent, randomFor(current, `repair:${issue.id}`))
    if (!next) return 'notEnoughMoney'
    try {
      if (!store.setStatus(issue.id, 'in_progress', () => stage(next), 'new')) return 'repairUnavailable'
    } catch (error) {
      return storageMessage(error)
    }
    update(next)
    const goalReached = next.goal?.done && !current.goal?.done
    playSound(next.tutorial !== current.tutorial || goalReached ? 'success' : 'coin')
    emitCinema({ kind: 'repair', category: liveIssue.category, lat: liveIssue.lat, lon: liveIssue.lon, district: districtOf(liveIssue), urgent })
    if (goalReached) emitCinema({ kind: 'goal' })
    return goalReached ? 'goalReachedToast' : 'repairStarted'
  }, [update])

  /** `auto`: the week clock ended it, so the routine weekly report goes to the inbox without a pop-up. */
  const endWeek = useCallback((auto = false) => {
    const current = stateRef.current
    if (!active || weekBlocked || !current || current !== state) return false
    try {
      if (current.over) {
        const next = newTerm(store.getAll(), current)
        stage(next)
        update(next)
        emitCinema({ kind: 'term', term: next.term })
        return true
      }
      const random = randomFor(current, 'week')
      const plan = planWeek(current, store.getAll(), places, random)
      let next = current
      let stories: NewsItem[] = []
      store.applyWeek(plan.changes, (after, created) => {
        const turn = finishWeek(plan, after, created, random)
        next = turn.state
        stories = turn.stories
        return stage(next)
      })
      update(next)
      const quiet = auto ? stories.filter((story) => story.kind === 'week') : []
      if (quiet.length) push(quiet, true)
      push(stories.filter((story) => !quiet.includes(story)))
      const kinds = new Set(stories.map((story) => story.kind))
      const caught = [...kinds].some((kind) => kind.startsWith('fallout') || kind === 'impeached')
      playSound(caught ? 'scandal' : kinds.has('levelUp') || kinds.has('term') ? 'level' : stories.length > 1 ? 'event' : next.tutorial !== current.tutorial ? 'success' : 'week')
      if (current.tutorial !== null && next.tutorial === null) onError('tutorialDone')
      // Film moments of the week: finished repairs, a new event, a scandal coming back, a new level.
      const all = store.getAll()
      const done = plan.done.map((id) => all.find((i) => i.id === id)).filter((i): i is Issue => Boolean(i))
      if (done.length) emitCinema({ kind: 'repairsDone', count: done.length, spots: done.map((i) => ({ lat: i.lat, lon: i.lon, category: i.category })) })
      for (const kind of plan.fallout) emitCinema({ kind: 'scandal', fallout: kind })
      if (next.pending && next.pending.kind !== current.pending?.kind) emitCinema({ kind: 'event', event: next.pending.kind, district: next.pending.district })
      if (next.level > current.level) emitCinema({ kind: 'levelUp', level: next.level })
      // A quiet week the mayor ended by hand still gets its moment: the city from above, the numbers.
      const filmed = done.length || plan.fallout.length || (next.pending && next.pending.kind !== current.pending?.kind) || next.level > current.level
      if (!filmed && !auto) emitCinema({ kind: 'week', week: current.week, approval: approval(all, moodOf(next)), budget: next.budget })
      return true
    } catch (error) {
      onError(storageMessage(error))
      return false
    }
  }, [active, onError, places, push, state, update, weekBlocked])

  /** Saves a change that touches only the game (not the reports). */
  const save = useCallback((next: MayorState): MayorResult => {
    try {
      stage(next)
    } catch (error) {
      return storageMessage(error)
    }
    update(next)
    return null
  }, [update])

  const policy = useCallback((id: PolicyId): MayorResult => {
    const current = stateRef.current
    if (!current) return null
    const next = togglePolicy(current, id)
    if (!next) return current.over ? 'termOver' : current.level < policyLevel(id) ? 'policyLevelLocked' : 'noPolicySlot'
    playSound('click')
    const saved = save(next)
    if (!saved) emitCinema({ kind: 'policy', policy: id, on: next.policies.includes(id) })
    return saved
  }, [save])

  /** A mayor action (press conference, lobbying…): it moves the meters and takes one meeting. */
  const act = useCallback((id: ActionId): MayorResult => {
    const current = stateRef.current
    if (!current || !active) return 'mayorRequired'
    const problem = actionProblem(current, id)
    if (problem) return problem
    const next = takeAction(current, id)
    if (!next) return 'choiceMade'
    const saved = save(next)
    if (saved) return saved
    const { money = 0 } = ACTIONS[id].effect
    const goalReached = next.goal?.done && !current.goal?.done
    playSound(money > 0 && !goalReached ? 'coin' : 'success')
    emitCinema({ kind: 'action', action: id })
    if (goalReached) emitCinema({ kind: 'goal' })
    return goalReached ? 'goalReachedToast' : 'actionDone'
  }, [active, save])

  /** Something happened that a tutorial step may be waiting for. */
  const tutorial = useCallback((event: TutorialEvent) => {
    const current = stateRef.current
    if (!active || !current) return
    const stepped = advanceTutorial(current, event)
    if (stepped === current) return
    playSound(event === 'next' ? 'click' : 'success')
    save(withGoal(stepped, store.getAll()))
    if (stepped.tutorial === null) onError('tutorialDone')
  }, [active, onError, save])

  const skipTutorial = useCallback(() => {
    const current = stateRef.current
    if (current && current.tutorial !== null) save(withGoal({ ...current, tutorial: null }, store.getAll()))
  }, [save])

  /** "How to play" can start the tutorial again in a running term. */
  const replayTutorial = useCallback(() => {
    const current = stateRef.current
    if (current && !current.over) save(restartTutorial(current))
  }, [save])

  /** A choice from a news pop-up: "newTerm", or "<event>:<a|b>". */
  const choose = (choice: string, storyId: string): MayorResult => {
    const current = stateRef.current
    if (!current) return null
    const problem = choiceProblem(current, active, choice, storyId)
    if (problem) return problem
    try {
      if (choice === 'newTerm') {
        const next = newTerm(store.getAll(), current)
        stage(next)
        update(next)
        emitCinema({ kind: 'term', term: next.term })
        return null
      }
      const [kind, option] = choice.split(':')
      if (!isEventKind(kind)) return 'choiceMade'
      const result = applyChoice(current, kind, option, places, randomFor(current, `choice:${choice}`))
      if (!result) return 'notEnoughMoney'
      if (result.add.length) {
        store.applyWeek({ fix: [], votes: {}, add: result.add }, () => stage(result.state))
      } else {
        stage(result.state)
      }
      update(result.state)
      emitCinema({ kind: 'choice', event: kind, option, district: current.pending?.district })
      return null
    } catch (error) {
      return storageMessage(error)
    }
  }

  /** From the menu: give up the current term and start week 1 again. Level and policies stay. */
  const restartTerm = useCallback((): MayorResult => {
    const current = stateRef.current
    if (!current) return null
    try {
      const next = newTerm(store.getAll(), current)
      stage(next)
      update(next)
      emitCinema({ kind: 'term', term: next.term })
      return null
    } catch (error) {
      return storageMessage(error)
    }
  }, [update])

  /**
   * The repeatable demo term: the sample reports and a fixed seed, so the same choices
   * bring the same new reports, votes and city events on every run. Starts from level 1
   * with the tutorial; the resident's own reports are not touched.
   */
  const startDemo = useCallback((): MayorResult => {
    const next = newTerm(SEED_ISSUES, null, DEMO_SEED)
    try {
      store.reset(SEED_ISSUES, () => stage(next))
    } catch (error) {
      return storageMessage(error)
    }
    update(next)
    return null
  }, [update])

  /** Developer mode: change the game directly (budget, mood, week…) and save it. */
  const devCheat = useCallback((change: (s: MayorState) => MayorState) => {
    const current = stateRef.current
    if (current) save(change(current))
  }, [save])

  /** Developer mode: start a city event now, with its pop-up. */
  const devEvent = useCallback((kind: EventKind) => {
    const current = stateRef.current
    if (!current || current.over) return
    const district = kind === 'protest' ? 'center' as const : undefined
    const story = eventNews(kind, null, store.getAll(), district)
    save({ ...current, pending: { kind, newsId: story.id, ...(district ? { district } : {}) } })
    push([story])
    emitCinema({ kind: 'event', event: kind, district })
  }, [push, save])

  const liveApproval = approval(issues, state ? moodOf(state) : 0)
  const approvalNow = state?.over ? state.history.at(-1) ?? liveApproval : liveApproval
  return {
    state,
    approval: approvalNow,
    nextIncome: weeklyIncome(approvalNow, state?.policies, state?.power),
    workFor: (id: string) => state?.works.find((w) => w.issueId === id) ?? null,
    weekBlocked,
    repair,
    endWeek,
    restartTerm,
    startDemo,
    choose,
    policy,
    act,
    tutorial,
    skipTutorial,
    replayTutorial,
    devCheat,
    devEvent,
    choiceReason: (choice: string, storyId: string) => choiceProblem(state, active, choice, storyId),
    openPending: () => {
      const pending = stateRef.current?.pending
      if (active && pending) open(pending.newsId, { ...eventNews(pending.kind, null, issues, pending.district), id: pending.newsId })
    },
  }
}

export type Mayor = ReturnType<typeof useMayor>
