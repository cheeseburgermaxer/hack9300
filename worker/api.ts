// Player endpoints under /api/mp/: join, the city view, actions and the mayor's briefing.

import type { ChatMessage, MpAction, PublicDecision } from '../src/multiplayer/protocol'
import type { WeatherNow } from '../src/multiplayer/rules'
import { getBriefing } from './briefing'
import { getReport } from './report'
import { cachedEdition, writeEdition } from './paper'
import { understandCommand } from './voice'
import { AI_ID, apply, configOf, GameError, ONLINE_MS, tick, viewFor, type Change, type Ctx, type MpState } from './game'
import { bearer, body, error, guarded, json } from './http'
import { ensureSchema, ipHash, loadCity, mutate, prune, randomToken, rateLimited, sha256, type D1Database, type Env } from './store'
import { cleanNick, nickKey, scrub } from './text'

export interface Player {
  id: string
  nick: string
  status: 'active' | 'muted' | 'removed' | 'banned'
}

/** Decisions everyone may see in the city log (no resident votes, no moderation). */
const PUBLIC_KINDS = [
  'mayor.%', 'week.%', 'term.%', 'election.opened', 'election.closed', 'election.runoff', 'election.nominations_opened',
  'handover.%', 'ballot.closed', 'survey.closed', 'event.%', 'budget.%', 'weather.%',
]

const now = () => Date.now()

export async function handlePlayer(request: Request, env: Env, path: string): Promise<Response> {
  return guarded(async () => {
    const db = env.DB
    if (!db) return error('notConfigured')
    await ensureSchema(db)
    if (path === '/join' && request.method === 'POST') return join(request, env, db)
    if (path === '/state' && request.method === 'GET') return state(request, env, db)
    if (path === '/action' && request.method === 'POST') return action(request, env, db)
    if (path === '/briefing' && request.method === 'POST') return briefing(request, env, db)
    if (path === '/report' && request.method === 'POST') return report(request, env, db)
    if (path === '/stream' && request.method === 'GET') return stream(request, env, db)
    if (path === '/paper' && request.method === 'GET') return paperGet(request, db)
    if (path === '/paper' && request.method === 'POST') return paperWrite(request, env, db)
    if (path === '/voice' && request.method === 'POST') return voice(request, env, db)
    if (path === '/chat' && request.method === 'GET') return chatList(request, db)
    if (path === '/chat' && request.method === 'POST') return chatPost(request, db)
    if (path === '/chat/flag' && request.method === 'POST') return chatFlag(request, db)
    return error('notFound')
  })
}

async function playerOf(request: Request, db: D1Database, required: true): Promise<Player>
async function playerOf(request: Request, db: D1Database, required: false): Promise<Player | null>
async function playerOf(request: Request, db: D1Database, required: boolean): Promise<Player | null> {
  const token = bearer(request)
  if (!token) {
    if (required) throw new GameError('unauthorized')
    return null
  }
  const row = await db.prepare('SELECT id, nick, status, last_seen FROM mp_players WHERE token_hash = ?').bind(await sha256(token)).first<Player & { last_seen: number }>()
  if (!row) throw new GameError('unauthorized')
  if (row.status === 'banned' || row.status === 'removed') throw new GameError('banned')
  const t = now()
  // Presence: at most one write every 15 seconds per player.
  if (t - row.last_seen > 15_000) await db.prepare('UPDATE mp_players SET last_seen = ? WHERE id = ?').bind(t, row.id).run()
  return { id: row.id, nick: row.nick, status: row.status }
}

export async function onlinePlayers(db: D1Database, t: number) {
  const rows = await db.prepare("SELECT id FROM mp_players WHERE last_seen > ? AND status IN ('active', 'muted')").bind(t - ONLINE_MS).all<{ id: string }>()
  return new Set(rows.results.map((r) => r.id))
}

async function chatSeq(db: D1Database) {
  const row = await db.prepare('SELECT MAX(seq) AS n FROM mp_chat').first<{ n: number | null }>()
  return row?.n ?? 0
}

export function ctxFor(state: MpState | null, env: Env, player: Player | null, online: Set<string>, t: number, extra: Partial<Ctx> = {}): Ctx {
  if (player) online.add(player.id)
  return {
    ...extra,
    now: t,
    player: player ? { id: player.id, nick: player.nick, muted: player.status === 'muted' } : null,
    online,
    config: configOf(state, env),
    random: Math.random,
  }
}

async function join(request: Request, env: Env, db: D1Database) {
  const input = await body<{ nick?: string }>(request)
  const nick = cleanNick(input.nick)
  if (!nick) return error('nickInvalid')
  const t = now()
  const ip = await ipHash(request, env)
  if (await db.prepare('SELECT 1 AS x FROM mp_bans WHERE ip_hash = ?').bind(ip).first()) return error('banned')
  if (await rateLimited(db, `join:${ip}`, 12, 3_600_000, t)) return error('rateLimited')
  const key = nickKey(nick)
  const taken = await db.prepare("SELECT 1 AS x FROM mp_players WHERE nick_key = ? AND status NOT IN ('removed') AND last_seen > ?")
    .bind(key, t - 30 * 86_400_000).first()
  if (taken) return error('nickTaken')
  const id = crypto.randomUUID()
  const token = randomToken()
  await db.prepare('INSERT INTO mp_players (id, token_hash, nick, nick_key, status, strikes, created_at, last_seen, ip_hash) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)')
    .bind(id, await sha256(token), nick, key, 'active', t, t, ip)
    .run()
  // Keep the record within its 30-day retention now and then.
  if (Math.random() < 0.1) await prune(db, t)
  return json({ id, nick, token })
}

async function publicLog(db: D1Database, term: number): Promise<PublicDecision[]> {
  const where = PUBLIC_KINDS.map(() => 'kind LIKE ?').join(' OR ')
  const rows = await db.prepare(`SELECT ref, at, term, week, kind, role, payload FROM mp_decisions WHERE term >= ? AND (${where}) ORDER BY seq DESC LIMIT 25`)
    .bind(Math.max(1, term - 1), ...PUBLIC_KINDS)
    .all<{ ref: string; at: number; term: number; week: number; kind: string; role: PublicDecision['role']; payload: string }>()
  return rows.results.map((r) => ({ ref: r.ref, at: r.at, term: r.term, week: r.week, kind: r.kind, role: r.role, summary: JSON.parse(r.payload) }))
}

/** Runs any timer that is due (elections closing, an idle mayor), as an idempotent system write. */
async function catchUp(db: D1Database, env: Env, player: Player | null, t: number) {
  const city = await loadCity(db, t)
  const online = await onlinePlayers(db, t)
  const ctx = ctxFor(city.state, env, player, online, t)
  const probe = structuredClone(city.state)
  if (!tick(probe, ctx)) return { ...city, online, ctx }
  const result = await mutate(db, now, (s) => tick(s, { ...ctx, now: now() }), { opId: `tick:${city.revision}` })
  return { state: result.state, revision: result.revision, online, ctx }
}

async function state(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, false)
  const t = now()
  const city = await catchUp(db, env, player, t)
  const sinceText = new URL(request.url).searchParams.get('since')
  const since = sinceText === null || sinceText === '' ? NaN : Number(sinceText)
  const seq = await chatSeq(db)
  if (since === city.revision) return json({ unchanged: true, revision: city.revision, now: t, online: city.online.size, chatSeq: seq })
  const players = await db.prepare("SELECT COUNT(*) AS n FROM mp_players WHERE status IN ('active', 'muted') AND last_seen > ?").bind(t - 30 * 86_400_000).first<{ n: number }>()
  const log = await publicLog(db, city.state.game.term)
  return json(viewFor(city.state, { ...city.ctx, chatSeq: seq }, players?.n ?? 0, log, city.revision))
}

const OP_ID = /^[A-Za-z0-9_-]{8,64}$/

async function action(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ opId?: string; action?: MpAction }>(request)
  if (!input.action || typeof input.action !== 'object' || typeof input.action.type !== 'string') return error('badRequest')
  if (input.opId !== undefined && (typeof input.opId !== 'string' || !OP_ID.test(input.opId))) return error('badRequest')
  const t = now()
  // 90 actions a minute is far above real play and stops a script from flooding the record.
  if (await rateLimited(db, `act:${player.id}`, 90, 60_000, t)) return error('rateLimited')
  const online = await onlinePlayers(db, t)
  // The real weather shapes the end of the week; read it before the write (it may be slow or down).
  const weather = input.action.type === 'advanceWeek' ? await readWeather() : null
  const result = await mutate(db, now, (s) => {
    const ctx = ctxFor(s, env, player, new Set(online), now(), { weather })
    const timers = tick(s, ctx)
    const change = apply(s, input.action!, ctx)
    return merge(timers, change)
  }, { opId: input.opId ? `${player.id}:${input.opId}` : undefined, playerId: player.id })
  const ctx = ctxFor(result.state, env, player, online, now(), { chatSeq: await chatSeq(db) })
  const players = await db.prepare("SELECT COUNT(*) AS n FROM mp_players WHERE status IN ('active', 'muted') AND last_seen > ?").bind(t - 30 * 86_400_000).first<{ n: number }>()
  const log = await publicLog(db, result.state.game.term)
  return json({
    ok: true,
    replayed: Boolean(result.replayed),
    result: result.replayed ?? result.change?.result ?? {},
    view: viewFor(result.state, ctx, players?.n ?? 0, log, result.revision),
  })
}

export function merge(a: Change | null, b: Change): Change {
  if (!a) return b
  return { decisions: [...a.decisions, ...b.decisions], outcome: b.outcome ?? a.outcome, result: b.result }
}

async function briefing(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ lang?: string }>(request)
  const lang = input.lang === 'en' ? 'en' : 'bg'
  const city = await loadCity(db, now())
  if (city.state.phase !== 'governing' || city.state.mayor?.id !== player.id) return error('notMayor')
  return json(await getBriefing(env, db, city.state, city.revision, 'public', lang))
}

/** The council report on the shared city: for the elected mayor only (the public, anonymous totals). */
async function report(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ lang?: string }>(request)
  const city = await loadCity(db, now())
  if (city.state.phase !== 'governing' || city.state.mayor?.id !== player.id) return error('notMayor')
  return json(await getReport(env, db, city.state, city.revision, 'public', input.lang === 'en' ? 'en' : 'bg'))
}

/** Current weather in Dobrich from Open-Meteo (free, no key), or null when it does not answer. */
export async function readWeather(): Promise<WeatherNow | null> {
  try {
    const response = await fetch('https://api.open-meteo.com/v1/forecast?latitude=43.57&longitude=27.83&current=temperature_2m,weather_code,wind_speed_10m&timezone=Europe%2FSofia', {
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) return null
    const data = (await response.json()) as { current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number } }
    const c = data.current
    if (!c || typeof c.temperature_2m !== 'number' || typeof c.weather_code !== 'number') return null
    return { at: Date.now(), temperature: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m ?? 0 }
  } catch {
    return null
  }
}

// ---------- Live updates ----------

/**
 * Server-sent events: one small "rev" message whenever the city or the chat changes, so players
 * fetch only when something happened. Anonymous (no token in the URL); the browser reconnects by
 * itself after the stream ends. It also runs due timers, so elections close on time without polling.
 */
async function stream(request: Request, env: Env, db: D1Database) {
  const encoder = new TextEncoder()
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const send = (text: string) => writer.write(encoder.encode(text))
  const run = async () => {
    let last = ''
    const end = now() + 50_000
    let beat = now()
    try {
      await send('retry: 2000\n\n')
      while (now() < end && !request.signal.aborted) {
        const city = await catchUp(db, env, null, now())
        const seq = await chatSeq(db)
        const key = `${city.revision}:${seq}`
        if (key !== last) {
          last = key
          await send(`event: rev\ndata: ${JSON.stringify({ revision: city.revision, chatSeq: seq })}\n\n`)
        } else if (now() - beat > 15_000) {
          beat = now()
          await send(': keep-alive\n\n')
        }
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    } catch {
      // The visitor left; nothing to clean up.
    } finally {
      await writer.close().catch(() => {})
    }
  }
  void run()
  return new Response(readable, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  })
}

// ---------- Chat ----------

const CHAT_MAX = 200

async function chatList(request: Request, db: D1Database) {
  const player = await playerOf(request, db, false)
  const after = Number(new URL(request.url).searchParams.get('after')) || 0
  const rows = await db.prepare('SELECT seq, at, player_id, nick, text FROM mp_chat WHERE hidden = 0 AND seq > ? AND at > ? ORDER BY seq DESC LIMIT 40')
    .bind(after, now() - 30 * 86_400_000)
    .all<{ seq: number; at: number; player_id: string; nick: string; text: string }>()
  const messages: ChatMessage[] = rows.results.reverse().map((r) => ({ seq: r.seq, at: r.at, nick: r.nick, text: r.text, mine: r.player_id === player?.id }))
  return json({ messages, chatSeq: await chatSeq(db) })
}

async function chatPost(request: Request, db: D1Database) {
  const player = await playerOf(request, db, true)
  if (player.status === 'muted') return error('muted')
  const input = await body<{ text?: string }>(request, 4096)
  const text = scrub(input.text, CHAT_MAX)
  if (!text) return error('badRequest')
  const t = now()
  if (await rateLimited(db, `chat:${player.id}`, 5, 60_000, t)) return error('rateLimited')
  await db.prepare('INSERT INTO mp_chat (at, player_id, nick, text) VALUES (?, ?, ?, ?)').bind(t, player.id, player.nick, text).run()
  return json({ ok: true, chatSeq: await chatSeq(db) })
}

/** Three flags from different players hide a message until a moderator looks at it. */
async function chatFlag(request: Request, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ seq?: number }>(request)
  if (!Number.isInteger(input.seq)) return error('badRequest')
  const message = await db.prepare('SELECT player_id FROM mp_chat WHERE seq = ?').bind(input.seq).first<{ player_id: string }>()
  if (!message) return error('notFound')
  if (message.player_id === player.id) return error('badRequest')
  const added = await db.prepare('INSERT OR IGNORE INTO mp_chat_flags (seq, player_id) VALUES (?, ?)').bind(input.seq, player.id).run()
  if (added.meta.changes) {
    await db.prepare('UPDATE mp_chat SET flags = flags + 1, hidden = CASE WHEN flags + 1 >= 3 THEN 1 ELSE hidden END WHERE seq = ?').bind(input.seq).run()
  }
  return json({ ok: true })
}

// ---------- The newspaper's Gemini edition ----------

/** Anyone (the room screen too) can read an edition once it is written. */
async function paperGet(request: Request, db: D1Database) {
  const q = new URL(request.url).searchParams
  const id = q.get('id') ?? ''
  if (!/^P-\d{1,4}-\d{1,2}$/.test(id)) return error('badRequest')
  return json({ edition: await cachedEdition(db, id, q.get('lang') === 'en' ? 'en' : 'bg') })
}

/** The mayor asks for it (anyone may while the AI governs); it is written once per page and language. */
async function paperWrite(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ id?: string; lang?: string }>(request)
  const lang = input.lang === 'en' ? 'en' : 'bg'
  const { state } = await loadCity(db, now())
  const paper = state.papers.find((p) => p.id === input.id)
  if (!paper) return error('notFound')
  const allowed = state.mayor?.id === player.id || state.mayor?.id === AI_ID
  if (!allowed && !(await cachedEdition(db, paper.id, lang))) return error('notMayor')
  if (!env.GEMINI_API_KEY) return error('notConfigured')
  const edition = await writeEdition(env, db, state, paper, lang)
  return edition ? json({ edition }) : json({ error: 'upstream' }, 502)
}

/** The voice mayor's free-form command, turned into proposed actions (the mayor confirms them). */
async function voice(request: Request, env: Env, db: D1Database) {
  const player = await playerOf(request, db, true)
  const input = await body<{ text?: string; lang?: string }>(request, 4096)
  const { state } = await loadCity(db, now())
  if (state.phase !== 'governing' || state.mayor?.id !== player.id) return error('notMayor')
  if (await rateLimited(db, `voice:${player.id}`, 20, 600_000, now())) return error('rateLimited')
  return json({ actions: await understandCommand(env, state, typeof input.text === 'string' ? input.text : '', input.lang === 'en' ? 'en' : 'bg') })
}
