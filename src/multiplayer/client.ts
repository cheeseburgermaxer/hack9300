import { useCallback, useEffect, useRef, useState } from 'react'
import type { Briefing, ChatMessage, CityReport, CityView, MpAction, MpErrorCode } from './protocol'

// The multiplayer client: the player's device token (kept in this browser so the same device
// reconnects), polling of the shared city, and actions with an operation id so a retry never
// acts twice.

const KEY = 'dobrich.mp.player.v1'

/** Back to the title menu (the solo game). */
export const leaveToMenu = () => window.location.assign('#')
const ADMIN_KEY = 'dobrich.mp.admin.v1'

export interface Identity {
  id: string
  nick: string
  token: string
}

export function loadIdentity(): Identity | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Identity> | null
    return raw && typeof raw.id === 'string' && typeof raw.nick === 'string' && typeof raw.token === 'string' ? (raw as Identity) : null
  } catch {
    return null
  }
}

export function saveIdentity(identity: Identity | null) {
  try {
    if (identity) localStorage.setItem(KEY, JSON.stringify(identity))
    else localStorage.removeItem(KEY)
  } catch {
    // Without site storage the player stays signed in for this visit only.
  }
}

export class ApiError extends Error {
  readonly code: MpErrorCode | 'network' | 'server'
  readonly status: number
  constructor(code: ApiError['code'], status: number) {
    super(code)
    this.code = code
    this.status = status
  }
}

export async function api<T>(method: string, path: string, opts: { token?: string | null; body?: unknown; retries?: number } = {}): Promise<T> {
  const retries = opts.retries ?? 0
  for (let attempt = 0; ; attempt++) {
    let response: Response
    try {
      response = await fetch(path, {
        method,
        headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        cache: 'no-store',
      })
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
        continue
      }
      throw new ApiError('network', 0)
    }
    const data = (await response.json().catch(() => ({}))) as { error?: MpErrorCode }
    if (response.ok) return data as T
    // Busy or a server hiccup: the same operation id makes a retry safe.
    if ((response.status >= 500 || data.error === 'busy') && attempt < retries) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
      continue
    }
    throw new ApiError(data.error ?? (response.status >= 500 ? 'server' : 'badRequest'), response.status)
  }
}

const opId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '')

/** The shared city for this player: polls every few seconds and after every action. */
export function useCity(identity: Identity | null, onSignedOut: () => void) {
  const [view, setView] = useState<CityView | null>(null)
  const [offline, setOffline] = useState(false)
  const revision = useRef<number | null>(null)
  const token = identity?.token ?? null
  const signedOut = useRef(onSignedOut)
  signedOut.current = onSignedOut

  const refresh = useCallback(async () => {
    try {
      const since = revision.current === null ? '' : `?since=${revision.current}`
      const data = await api<CityView | { unchanged: true; revision: number; now: number; online: number; chatSeq: number }>('GET', `/api/mp/state${since}`, { token })
      setOffline(false)
      if ('unchanged' in data) {
        // Same city; only the clock, the online count and the chat move.
        setView((v) => (v ? { ...v, now: data.now, online: data.online, chatSeq: data.chatSeq ?? v.chatSeq } : v))
        return
      }
      revision.current = data.revision
      setView(data)
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'unauthorized' || e.code === 'banned')) {
        signedOut.current()
        return
      }
      setOffline(true)
    }
  }, [token])

  // Live updates: the server's event stream says when the city or the chat changed; a slow poll
  // keeps the player counted as online and covers browsers or networks where the stream fails.
  useEffect(() => {
    revision.current = null
    void refresh()
    let streaming = false
    let source: EventSource | null = null
    if (typeof EventSource !== 'undefined') {
      source = new EventSource('/api/mp/stream')
      source.addEventListener('open', () => { streaming = true })
      source.addEventListener('error', () => { streaming = false })
      source.addEventListener('rev', (event) => {
        streaming = true
        try {
          const data = JSON.parse((event as MessageEvent<string>).data) as { revision: number; chatSeq: number }
          if (data.revision !== revision.current) void refresh()
          else setView((v) => (v && v.chatSeq !== data.chatSeq ? { ...v, chatSeq: data.chatSeq } : v))
        } catch {
          void refresh()
        }
      })
    }
    let ticks = 0
    const timer = setInterval(() => {
      ticks += 1
      // Every 10 s with a working stream (presence), every 3 s without one.
      if (document.visibilityState === 'visible' && (!streaming || ticks % 10 === 0)) void refresh()
    }, 1000 * (typeof EventSource !== 'undefined' ? 1 : 3))
    const wake = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearInterval(timer)
      source?.close()
      document.removeEventListener('visibilitychange', wake)
    }
  }, [refresh])

  const act = useCallback(async (action: MpAction) => {
    const result = await api<{ ok: true; view: CityView; result: Record<string, unknown> }>('POST', '/api/mp/action', {
      token,
      body: { opId: opId(), action },
      retries: 2,
    })
    revision.current = result.view.revision
    setView(result.view)
    return result.result
  }, [token])

  return { view, offline, act, refresh }
}

/** The city chat: fetches new messages when the city's chat number moves. */
export function useChat(token: string | null, chatSeq: number) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const last = useRef(0)
  const load = useCallback(async () => {
    try {
      const data = await api<{ messages: ChatMessage[]; chatSeq: number }>('GET', `/api/mp/chat?after=${last.current}`, { token })
      if (!data.messages.length) return
      last.current = Math.max(last.current, ...data.messages.map((m) => m.seq))
      setMessages((list) => [...list, ...data.messages.filter((m) => !list.some((x) => x.seq === m.seq))].slice(-100))
    } catch {
      // The next change tries again.
    }
  }, [token])
  useEffect(() => {
    if (chatSeq > last.current || last.current === 0) void load()
  }, [chatSeq, load])
  const send = useCallback(async (text: string) => {
    await api('POST', '/api/mp/chat', { token, body: { text } })
    await load()
  }, [token, load])
  const flag = useCallback(async (seq: number) => {
    await api('POST', '/api/mp/chat/flag', { token, body: { seq } })
    setMessages((list) => list.map((m) => (m.seq === seq ? { ...m, flagged: true } : m)))
  }, [token])
  return { messages: messages as (ChatMessage & { flagged?: boolean })[], send, flag }
}

export async function joinCity(nick: string): Promise<Identity> {
  return api<Identity>('POST', '/api/mp/join', { body: { nick } })
}

export async function requestBriefing(token: string, lang: 'bg' | 'en') {
  return api<Briefing>('POST', '/api/mp/briefing', { token, body: { lang } })
}

export async function requestReport(token: string, lang: 'bg' | 'en') {
  return api<CityReport>('POST', '/api/mp/report', { token, body: { lang } })
}

// ---------- Staff ----------

export interface AdminSession {
  token: string
  role: 'owner' | 'staff'
  expiresAt: number
}

export function loadAdmin(): AdminSession | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(ADMIN_KEY) ?? 'null') as AdminSession | null
    return raw && typeof raw.token === 'string' && raw.expiresAt > Date.now() ? raw : null
  } catch {
    return null
  }
}

export function saveAdmin(session: AdminSession | null) {
  try {
    if (session) sessionStorage.setItem(ADMIN_KEY, JSON.stringify(session))
    else sessionStorage.removeItem(ADMIN_KEY)
  } catch {
    // The session then lasts until the page is closed.
  }
}
