import { useCallback, useSyncExternalStore } from 'react'
import { CATEGORIES, STATUS_COLORS } from '../config'
import { NOTE_MAX, type Issue, type IssueStatus, type NewIssue } from '../types'
import { SEED_ISSUES } from './seedIssues'

export interface IssueStore {
  getAll(): Issue[]
  hasVoted(id: string): boolean
  add(issue: NewIssue): Issue
  vote(id: string): void
  subscribe(listener: () => void): () => void
}

interface MayorIssueStore extends IssueStore {
  setStatus(id: string, status: IssueStatus, prepare?: PrepareWeek, expected?: IssueStatus): boolean
  /** Mayor mode: everything that happens at the end of a week, saved in one write. Returns the new reports. */
  applyWeek(changes: WeekChanges, prepare?: PrepareWeek): Issue[]
  /** Mayor mode: starts over from these reports (the repeatable demo term). */
  reset(issues: Issue[], prepare?: PrepareWeek): void
}

/** Stages the Mayor save and returns a rollback for a failed issue write. */
type PrepareWeek = (issues: Issue[], created: Issue[]) => () => void

/** What the city game changes at the end of a week. */
export interface WeekChanges {
  /** Reports whose repair is finished */
  fix: string[]
  /** Extra votes from residents (by report id) */
  votes: Record<string, number>
  /** New simulated reports; they are marked as demo reports */
  add: (NewIssue & { votes: number })[]
  /** Waiting reports whose repair starts now (the residents' choice of the participatory budget) */
  start?: string[]
}

const LEGACY_ISSUES_KEY = 'dobrich.issues.v1'
const LEGACY_VOTED_KEY = 'dobrich.voted.v1'
const LEGACY_MAYOR_KEY = 'dobrich.mayor.v1'
const SEED_IDS = new Set(SEED_ISSUES.map((issue) => issue.id))

interface SavedIssues {
  issues: Issue[]
  votedIds: string[]
}

/** A failed write leaves the current issues and votes unchanged. */
export class IssueStorageError extends Error {
  readonly reason: 'quota' | 'unavailable'

  constructor(reason: IssueStorageError['reason']) {
    super(reason)
    this.name = 'IssueStorageError'
    this.reason = reason
  }
}

function parseJson(raw: string | null): unknown {
  try {
    return raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}

function isIssue(value: unknown): value is Issue {
  if (!value || typeof value !== 'object') return false
  const issue = value as Partial<Issue>
  return (
    typeof issue.id === 'string' &&
    typeof issue.category === 'string' && Object.hasOwn(CATEGORIES, issue.category) &&
    Number.isFinite(issue.lat) && Number.isFinite(issue.lon) &&
    typeof issue.status === 'string' && Object.hasOwn(STATUS_COLORS, issue.status) &&
    typeof issue.votes === 'number' && Number.isSafeInteger(issue.votes) && issue.votes >= 0 &&
    typeof issue.createdAt === 'string' && Number.isFinite(Date.parse(issue.createdAt)) &&
    (issue.photo === null || typeof issue.photo === 'string') &&
    (issue.note === undefined || (typeof issue.note === 'string' && issue.note.length <= NOTE_MAX))
  )
}

function parseState(issues: unknown, votedIds: unknown): SavedIssues {
  return {
    issues: Array.isArray(issues) ? issues.filter(isIssue) : [...SEED_ISSUES],
    votedIds: Array.isArray(votedIds) ? votedIds.filter((id) => typeof id === 'string') : [],
  }
}

function makeIssueId() {
  // randomUUID is unavailable on an HTTP preview opened from another device.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const randomParts = crypto.getRandomValues(new Uint32Array(4))
  return Array.from(randomParts, (part) => part.toString(16).padStart(8, '0')).join('')
}

class LocalIssueStore implements IssueStore {
  private state = parseState(null, null)
  private listeners = new Set<() => void>()
  private readonly key: string
  private readonly simulation: boolean

  constructor(key: string, simulation: boolean) {
    this.key = key
    this.simulation = simulation
    this.state = this.load()
    // Keep several open tabs in sync
    window.addEventListener('storage', (e) => {
      if (e.key === this.key || e.key === null) {
        this.state = this.load()
        this.emit()
      }
    })
  }

  private load(): SavedIssues {
    try {
      const saved = localStorage.getItem(this.key)
      if (saved !== null) return readIssues(parseJson(saved))
      if (this.simulation && !localStorage.getItem(LEGACY_MAYOR_KEY)) return parseState(null, null)
      const legacy = readIssues(parseJson(localStorage.getItem(LEGACY_ISSUES_KEY)), parseJson(localStorage.getItem(LEGACY_VOTED_KEY)))
      if (this.simulation) return { ...legacy, issues: legacy.issues.map((issue) => ({ ...issue, demo: true })) }
      // Older saves can identify generated reports but cannot attribute their changes to votes or status.
      const issues = legacy.issues.filter((issue) => !issue.demo || SEED_IDS.has(issue.id))
      const ids = new Set(issues.map((issue) => issue.id))
      return { issues, votedIds: legacy.votedIds.filter((id) => ids.has(id)) }
    } catch {
      return this.state
    }
  }

  private update(next: SavedIssues, prepare?: PrepareWeek, created: Issue[] = []) {
    const rollback = prepare?.(next.issues, created)
    try {
      // One write keeps each issue and its vote marker in sync if storage fills up.
      localStorage.setItem(this.key, JSON.stringify(next))
    } catch (error) {
      rollback?.()
      throw issueStorageError(error)
    }
    this.state = next
    this.emit()
  }

  private emit() {
    this.listeners.forEach((l) => l())
  }

  getAll = () => this.state.issues

  hasVoted = (id: string) => this.state.votedIds.includes(id)

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  add({ note, ...input }: NewIssue): Issue {
    const { issues, votedIds } = this.load()
    const text = note?.trim().slice(0, NOTE_MAX)
    const issue: Issue = {
      ...input,
      ...(text ? { note: text } : {}),
      id: makeIssueId(),
      status: 'new',
      votes: 1,
      createdAt: new Date().toISOString(),
      ...(this.simulation ? { demo: true } : {}),
    }
    this.update({ issues: [issue, ...issues], votedIds: [...votedIds, issue.id] })
    return issue
  }

  vote(id: string) {
    const { issues, votedIds } = this.load()
    if (votedIds.includes(id) || !issues.some((issue) => issue.id === id)) return
    this.update({
      issues: issues.map((issue) => issue.id === id ? { ...issue, votes: issue.votes + 1 } : issue),
      votedIds: [...votedIds, id],
    })
  }

  applyWeek({ fix, votes, add, start = [] }: WeekChanges, prepare?: PrepareWeek): Issue[] {
    const { issues, votedIds } = this.load()
    const fixed = new Set(fix)
    const started = new Set(start)
    const created: Issue[] = add.map((input) => ({ ...input, id: makeIssueId(), status: 'new', createdAt: new Date().toISOString(), demo: true }))
    const changed = issues.map((issue) => {
      const extra = Object.hasOwn(votes, issue.id) ? votes[issue.id] : 0
      const status = fixed.has(issue.id) && issue.status === 'in_progress' ? 'fixed'
        : started.has(issue.id) && issue.status === 'new' ? 'in_progress'
        : issue.status
      return extra || status !== issue.status ? { ...issue, status, votes: issue.votes + extra } : issue
    })
    this.update({ issues: [...created, ...changed], votedIds }, prepare, created)
    return created
  }

  reset(issues: Issue[], prepare?: PrepareWeek) {
    this.update({ issues: issues.map((issue) => ({ ...issue })), votedIds: [] }, prepare)
  }

  setStatus(id: string, status: IssueStatus, prepare?: PrepareWeek, expected?: IssueStatus) {
    const { issues, votedIds } = this.load()
    const issue = issues.find((item) => item.id === id)
    if (!issue || issue.status === status || (expected && issue.status !== expected)) return false
    this.update({
      issues: issues.map((issue) => issue.id === id ? { ...issue, status } : issue),
      votedIds,
    }, prepare)
    return true
  }
}

export function issueStorageError(error: unknown) {
  const quota = error instanceof DOMException && error.name === 'QuotaExceededError'
  return new IssueStorageError(quota ? 'quota' : 'unavailable')
}

function readIssues(saved: unknown, legacyVotes?: unknown) {
  if (saved && typeof saved === 'object' && 'issues' in saved && 'votedIds' in saved) {
    return parseState(saved.issues, saved.votedIds)
  }
  return parseState(saved, legacyVotes)
}

export const residentIssueStore: IssueStore = new LocalIssueStore('dobrich.issues.resident.v2', false)
export const mayorIssueStore: MayorIssueStore = new LocalIssueStore('dobrich.issues.mayor.v2', true)

/** React hook: the current list of issues, re-rendering when it changes. */
export function useIssues(store: IssueStore) {
  const issues = useSyncExternalStore(store.subscribe, store.getAll)
  return {
    issues,
    addIssue: useCallback((i: NewIssue) => store.add(i), [store]),
    vote: useCallback((id: string) => store.vote(id), [store]),
  }
}
