// Player endpoints under /api/mp/: join, the city view, actions and the mayor's briefing.

import type { MpAction, PublicDecision } from '../src/multiplayer/protocol'
import { getBriefing } from './briefing'
import { apply, configOf, GameError, ONLINE_MS, tick, viewFor, type Change, type Ctx, type MpState } from './game'
import { bearer, body, error, guarded, json } from './http'
import { ensureSchema, ipHash, loadCity, mutate, prune, randomToken, rateLimited, sha256, type D1Database, type Env } from './store'
import { cleanNick, nickKey } from './text'

export interface Player {
  id: string
  nick: string
  status: 'active' | 'muted' | 'removed' | 'banned'
}

/** Decisions everyone may see in the city log (no resident votes, no moderation). */
const PUBLIC_KINDS = [
  'mayor.%', 'week.%', 'term.%', 'election.opened', 'election.closed', 'election.runoff', 'election.nominations_opened',
  'handover.%', 'ballot.closed', 'survey.closed', 'event.%',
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

export function ctxFor(state: MpState | null, env: Env, player: Player | null, online: Set<string>, t: number): Ctx {
  if (player) online.add(player.id)
  return {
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
  if (since === city.revision) return json({ unchanged: true, revision: city.revision, now: t, online: city.online.size })
  const players = await db.prepare("SELECT COUNT(*) AS n FROM mp_players WHERE status IN ('active', 'muted') AND last_seen > ?").bind(t - 30 * 86_400_000).first<{ n: number }>()
  const log = await publicLog(db, city.state.game.term)
  return json(viewFor(city.state, city.ctx, players?.n ?? 0, log, city.revision))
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
  const result = await mutate(db, now, (s) => {
    const ctx = ctxFor(s, env, player, new Set(online), now())
    const timers = tick(s, ctx)
    const change = apply(s, input.action!, ctx)
    return merge(timers, change)
  }, { opId: input.opId ? `${player.id}:${input.opId}` : undefined, playerId: player.id })
  const ctx = ctxFor(result.state, env, player, online, now())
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
