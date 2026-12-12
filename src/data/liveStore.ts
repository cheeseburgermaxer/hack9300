import { useSyncExternalStore } from 'react'
import { loadAdmin } from '../multiplayer/client'
import type { Issue, IssueStatus, NewIssue } from '../types'
import type { IssueStore } from './issueStore'

// The live city ("Реален Добрич"): the same map as always, but the reports are real ones from the
// server, from residents' phones, and everyone sees new reports and repairs within seconds. Staff
// (the mayor's office, unlocked in #admin) also see photos waiting for approval and set statuses.

const POLL_MS = 5000
const VOTED_KEY = 'dobrich.live.voted'
const VOTER_KEY = 'dobrich.live.voter'

export interface LiveIssue extends Issue {
  /** The municipality's message to residents ("The repair starts on Monday") */
  message?: string
  /** Staff only: the photo and note wait for approval */
  review?: 'pending' | 'approved' | 'redacted'
  hidden?: boolean
  hasPhoto?: boolean
}

function voterId() {
  try {
    let id = localStorage.getItem(VOTER_KEY)
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(VOTER_KEY, id)
    }
    return id
  } catch {
    return 'anonymous-device-0000'
  }
}

function readVoted(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(VOTED_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

const auth = (): Record<string, string> => {
  const admin = loadAdmin()
  return admin ? { Authorization: `Bearer ${admin.token}` } : {}
}

class LiveIssueStore implements IssueStore {
  private issues: LiveIssue[] = []
  private voted = new Set(readVoted())
  private listeners = new Set<() => void>()
  private timer = 0
  private pending: LiveIssue[] = []
  staff = false
  /** Set when the server cannot be reached; the map keeps the last reports it had */
  offline = false

  private emit() {
    this.listeners.forEach((l) => l())
  }

  private async poll() {
    try {
      const response = await fetch('/api/real/reports', { headers: auth(), cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      const data = (await response.json()) as { reports: LiveIssue[]; staff: boolean }
      const ids = new Set(data.reports.map((r) => r.id))
      // Reports sent from this phone that the server has not listed yet stay on the map
      this.pending = this.pending.filter((p) => !ids.has(p.id))
      this.issues = [...this.pending, ...data.reports]
      this.staff = data.staff
      this.offline = false
    } catch {
      this.offline = true
    }
    this.emit()
  }

  private start() {
    if (this.timer) return
    void this.poll()
    this.timer = window.setInterval(() => {
      if (!document.hidden) void this.poll()
    }, POLL_MS)
  }

  private stop() {
    window.clearInterval(this.timer)
    this.timer = 0
  }

  getAll = () => this.issues

  hasVoted = (id: string) => this.voted.has(id)

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    this.start()
    return () => {
      this.listeners.delete(listener)
      if (!this.listeners.size) this.stop()
    }
  }

  /** Shown at once on this phone, sent to the server in the background. */
  add(input: NewIssue): Issue {
    const local: LiveIssue = {
      ...input,
      id: `local-${Date.now().toString(36)}`,
      status: 'new',
      votes: 1,
      createdAt: new Date().toISOString(),
    }
    this.pending = [local, ...this.pending]
    this.issues = [local, ...this.issues]
    this.emit()
    void (async () => {
      try {
        const response = await fetch('/api/real/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category: input.category, lat: input.lat, lon: input.lon, note: input.note ?? '', photo: input.photo, voter: voterId() }),
        })
        if (!response.ok) throw new Error(String(response.status))
        const { report } = (await response.json()) as { report: LiveIssue }
        this.remember(report.id)
        // The server's copy: the photo and note wait for approval, but the sender keeps seeing theirs
        const mine = { ...report, photo: input.photo, ...(input.note ? { note: input.note } : {}) }
        this.pending = [mine, ...this.pending.filter((p) => p.id !== local.id)]
        this.issues = this.issues.map((i) => (i.id === local.id ? mine : i))
      } catch {
        this.pending = this.pending.filter((p) => p.id !== local.id)
        this.issues = this.issues.filter((i) => i.id !== local.id)
        window.dispatchEvent(new CustomEvent('dobrich-live-error'))
      }
      this.emit()
    })()
    return local
  }

  private remember(id: string) {
    this.voted.add(id)
    try {
      localStorage.setItem(VOTED_KEY, JSON.stringify([...this.voted].slice(-500)))
    } catch {
      // Remembered for this visit only.
    }
  }

  vote(id: string) {
    if (this.voted.has(id) || id.startsWith('local-')) return
    this.remember(id)
    this.issues = this.issues.map((i) => (i.id === id ? { ...i, votes: i.votes + 1 } : i))
    this.emit()
    void fetch('/api/real/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, voter: voterId() }) }).catch(() => {})
  }

  /** The mayor's office: status, a message for residents, photo approval, hiding. */
  async update(id: string, change: { status?: IssueStatus; message?: string; review?: 'approved' | 'redacted'; hidden?: boolean }) {
    const response = await fetch('/api/real/status', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ id, ...change }) })
    if (!response.ok) throw new Error(String(response.status))
    await this.poll()
  }
}

export const liveIssueStore = new LiveIssueStore()

// ---------- Live mode on or off ----------

const listeners = new Set<() => void>()
let live = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('real')

/** Live mode is part of the address (?real), so the link can be shared and opened on a phone. */
export function setLiveMode(on: boolean) {
  live = on
  const url = new URL(window.location.href)
  if (on) url.searchParams.set('real', '')
  else url.searchParams.delete('real')
  window.history.replaceState(null, '', url.href.replace('real=&', 'real&').replace(/real=$/, 'real'))
  listeners.forEach((l) => l())
}

export function useLiveMode() {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => live, () => false)
}
