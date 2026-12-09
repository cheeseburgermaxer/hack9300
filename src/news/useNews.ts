import { useCallback, useEffect, useRef, useState } from 'react'
import { CATEGORIES } from '../config'
import { MAYOR_KINDS } from '../game/mayor'
import type { Weather } from '../hooks/useWeather'
import type { Issue } from '../types'
import { briefingNews, changeNews, snapshot, TITLE_KEYS, today, weatherNews, welcomeNews, type NewsAction, type NewsItem, type VisitSnapshot } from './news'

// Runs the city news: creates stories, keeps the inbox in localStorage
// and decides which story pops up next.

const LEGACY_KEY = 'dobrich.news.v1'
const MAX_ITEMS = 40

interface Saved {
  items: NewsItem[]
  popups: boolean
  welcomed: boolean
  lastVisit: VisitSnapshot | null
  /** Weather warning kind -> day it was last shown, so each one appears once a day */
  alerts: Record<string, string>
}

interface NewsState {
  saved: Saved
  queue: string[]
  shownInGroup: number
}

function isSavedAction(action: NewsAction | undefined): boolean {
  switch (action?.type) {
    case 'close': return true
    case 'report': return action.category === undefined || Object.hasOwn(CATEGORIES, action.category)
    case 'view': return ['overview', 'issues', 'places', 'buildings', 'accessibility'].includes(action.view)
    case 'issue': return typeof action.issueId === 'string'
    case 'mayor': return typeof action.choice === 'string'
    default: return false
  }
}

function isSavedItem(value: unknown): value is NewsItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<NewsItem>
  return (
    typeof item.id === 'string' &&
    typeof item.kind === 'string' && Object.hasOwn(TITLE_KEYS, item.kind) &&
    typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt)) &&
    typeof item.read === 'boolean' &&
    (item.extra === undefined || typeof item.extra === 'string') &&
    Boolean(item.vars && typeof item.vars === 'object' && !Array.isArray(item.vars) &&
      Object.values(item.vars).every((v) => typeof v === 'string' || typeof v === 'number')) &&
    Array.isArray(item.effects) && item.effects.every((e) => e && typeof e.label === 'string' && typeof e.value === 'string') &&
    Array.isArray(item.options) && item.options.every((o) => o && typeof o.label === 'string' &&
      (o.hint === undefined || typeof o.hint === 'string') && isSavedAction(o.action))
  )
}

function load(key: string, simulation: boolean): Saved {
  try {
    const stored = localStorage.getItem(key)
    const raw = JSON.parse(stored ?? localStorage.getItem(LEGACY_KEY) ?? 'null') as Partial<Saved> | null
    if (raw && Array.isArray(raw.items)) {
      const lastVisit = raw.lastVisit
      return {
        items: raw.items.filter(isSavedItem).filter((item) => stored !== null || MAYOR_KINDS.includes(item.kind) === simulation).slice(0, MAX_ITEMS),
        popups: raw.popups !== false,
        welcomed: raw.welcomed === true,
        lastVisit: stored !== null && lastVisit && typeof lastVisit.day === 'string' && Number.isFinite(lastVisit.total) && Number.isFinite(lastVisit.fixed) ? lastVisit : null,
        alerts: raw.alerts && typeof raw.alerts === 'object' ? raw.alerts : {},
      }
    }
  } catch {
    // Broken or blocked storage: start fresh
  }
  return { items: [], popups: true, welcomed: false, lastVisit: null, alerts: {} }
}

function save(key: string, state: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // News still works for this visit without storage
  }
}

/** Adds stories to the inbox, and to the pop-up queue when pop-ups are on (or `force`, for game events). */
function publish(state: NewsState, stories: NewsItem[], force = false, first = false): NewsState {
  if (!stories.length) return state
  const items = [...stories, ...state.saved.items].slice(0, MAX_ITEMS)
  const retained = new Set(items.map((item) => item.id))
  const added = state.saved.popups || force ? stories.map((item) => item.id) : []
  const queue = (first ? [...added, ...state.queue] : [...state.queue, ...added]).filter((id) => retained.has(id))
  return { saved: { ...state.saved, items }, queue, shownInGroup: queue.length ? state.shownInGroup : 0 }
}

/**
 * The city news. With `quiet` on (Mayor mode), changes to single reports make no stories:
 * the game's weekly report tells them instead. Milestones still appear.
 */
export function useNews(issues: Issue[], weather: Weather | null, quiet = false) {
  const key = quiet ? 'dobrich.news.mayor.v2' : 'dobrich.news.resident.v2'
  const [{ saved, queue, shownInGroup }, setState] = useState<NewsState>(() => ({ saved: load(key, quiet), queue: [], shownInGroup: 0 }))
  const started = useRef(false)
  const previousIssues = useRef<Issue[] | null>(null)
  useEffect(() => save(key, saved), [key, saved])

  // Once per visit: a welcome for new visitors, or a daily briefing for returning ones.
  useEffect(() => {
    if (quiet || started.current) return
    started.current = true
    const day = today()
    let story: NewsItem | null = null
    if (!saved.welcomed) story = welcomeNews()
    else if (saved.lastVisit && saved.lastVisit.day !== day) story = briefingNews(issues, saved.lastVisit)
    const lastVisit = snapshot(issues, day)
    setState((s) => publish({ ...s, saved: { ...s.saved, welcomed: true, lastVisit } }, story ? [story] : []))
  }, [issues, quiet, saved.welcomed, saved.lastVisit])

  // Weather warnings, at most once a day each.
  useEffect(() => {
    if (!weather) return
    const story = weatherNews(weather)
    if (!story) return
    const day = today()
    // This effect records an incoming weather event in persistent news history.
    // oxlint-disable-next-line react/set-state-in-effect
    setState((s) => {
      if (s.saved.alerts[story.kind] === day) return s
      const alerts = { ...s.saved.alerts, [story.kind]: day }
      return publish({ ...s, saved: { ...s.saved, alerts } }, [story])
    })
  }, [weather])

  // Stories from changes to the issues (fixed, in progress, many votes, milestones).
  useEffect(() => {
    const before = previousIssues.current
    previousIssues.current = issues
    if (!before || before === issues) return
    const stories = changeNews(before, issues).filter((story) => !quiet || story.kind === 'milestone')
    const lastVisit = snapshot(issues, today())
    setState((s) => publish({ ...s, saved: { ...s.saved, lastVisit } }, stories))
  }, [issues, quiet])

  const currentId = queue[0]
  const current = saved.items.find((item) => item.id === currentId) ?? null

  /** Close the story on screen and mark it as read. */
  const dismiss = useCallback(() => {
    setState((s) => {
      const [first, ...remaining] = s.queue
      if (!first || first !== currentId) return s
      const items = s.saved.items.map((item) => item.id === first ? { ...item, read: true } : item)
      return { saved: { ...s.saved, items }, queue: remaining, shownInGroup: remaining.length ? s.shownInGroup + 1 : 0 }
    })
  }, [currentId])

  /** Close every waiting story; they stay in the inbox as read. */
  const dismissAll = useCallback(() => {
    setState((s) => {
      const ids = new Set(s.queue)
      const items = s.saved.items.map((item) => ids.has(item.id) ? { ...item, read: true } : item)
      return { saved: { ...s.saved, items }, queue: [], shownInGroup: 0 }
    })
  }, [])

  /** Show a story from the inbox again, right now (even with pop-ups off). */
  const open = useCallback((id: string, fallback?: NewsItem) => {
    setState((s) => {
      if (!s.saved.items.some((item) => item.id === id)) return fallback ? publish(s, [fallback], true, true) : s
      return { ...s, queue: [id, ...s.queue.filter((queuedId) => queuedId !== id)] }
    })
  }, [])

  const markAllRead = useCallback(() => {
    setState((s) => ({ ...s, saved: { ...s.saved, items: s.saved.items.map((item) => ({ ...item, read: true })) } }))
  }, [])

  const setPopups = useCallback((popups: boolean) => {
    setState((s) => ({
      saved: { ...s.saved, popups },
      queue: popups ? s.queue : [],
      shownInGroup: popups ? s.shownInGroup : 0,
    }))
  }, [])

  /** Game stories (Mayor mode) answer what the player just did: they pop up first, even when pop-ups are off. */
  const push = useCallback((stories: NewsItem[], inboxOnly = false) => {
    setState((s) => {
      if (!inboxOnly) return publish(s, stories, true, true)
      // While time runs on its own, routine stories go straight to the inbox, unread.
      if (!stories.length) return s
      return { ...s, saved: { ...s.saved, items: [...stories, ...s.saved.items].slice(0, MAX_ITEMS) } }
    })
  }, [])

  /** Empties the inbox and the pop-up queue (a fresh demo term starts with no old stories). */
  const clear = useCallback(() => {
    setState((s) => ({ saved: { ...s.saved, items: [] }, queue: [], shownInGroup: 0 }))
  }, [])

  return {
    push,
    clear,
    items: saved.items,
    unread: saved.items.filter((item) => !item.read).length,
    popupsEnabled: saved.popups,
    setPopups,
    current,
    position: { index: shownInGroup + 1, total: shownInGroup + queue.length },
    dismiss,
    dismissAll,
    open,
    markAllRead,
  }
}
