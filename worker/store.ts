// Storage on ChatGPT Sites D1: the shared city is one JSON row guarded by a revision number.
// Every write reads the row, runs a game function on it, and saves it with
// "WHERE revision = <the one we read>" in one atomic batch with its decision and outcome
// records. A write that lost the race reruns on the fresh state; an operation id makes
// a retried request return the first answer instead of acting twice.

import { GameError, initialState, upgradeState, type Change, type MpState, type NewDecision, type NewOutcome } from './game'
import { SCHEMA } from './schema'

export interface D1Result<T = Record<string, unknown>> {
  results: T[]
  meta: { changes?: number; last_row_id?: number }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>
}

export interface Env {
  DB?: D1Database
  ASSETS?: { fetch(request: Request): Promise<Response> }
  /** Hosted secret: the owner's admin key */
  ADMIN_KEY?: string
  /** Hosted secret: a Gemini API key from a billing-enabled Google project */
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
  HACKATHON_AI_API_KEY?: string
  /** Optional secret salt for hashing IP addresses */
  HASH_SALT?: string
  [key: string]: unknown
}

export const DAY = 86_400_000
export const RETENTION_MS = 30 * DAY

const ready = new WeakSet<D1Database>()

/** Creates the tables on first use (the packaged migration does the same; both are idempotent). */
export async function ensureSchema(db: D1Database) {
  if (ready.has(db)) return
  const statements = SCHEMA.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)
  await db.batch(statements.map((sql) => db.prepare(sql)))
  ready.add(db)
}

export interface City {
  state: MpState
  revision: number
}

export async function loadCity(db: D1Database, now: number): Promise<City> {
  const row = await db.prepare('SELECT revision, state FROM mp_city WHERE id = 1').first<{ revision: number; state: string }>()
  if (row) return { state: upgradeState(JSON.parse(row.state) as MpState), revision: row.revision }
  await db.prepare('INSERT OR IGNORE INTO mp_city (id, revision, state, op, updated_at) VALUES (1, 0, ?, ?, ?)')
    .bind(JSON.stringify(initialState(now)), 'init', now)
    .run()
  const fresh = await db.prepare('SELECT revision, state FROM mp_city WHERE id = 1').first<{ revision: number; state: string }>()
  return { state: upgradeState(JSON.parse(fresh!.state) as MpState), revision: fresh!.revision }
}

export interface Mutation {
  state: MpState
  revision: number
  change: Change | null
  /** The same operation had already been applied: this is its stored answer */
  replayed?: Record<string, unknown>
}

const randomId = () => crypto.randomUUID()

/**
 * Runs `run` on the latest city and saves the result atomically. `run` may throw a GameError
 * (nothing is saved) or return null (nothing to save).
 */
export async function mutate(
  db: D1Database,
  now: () => number,
  run: (state: MpState, revision: number) => Change | null,
  opts: { opId?: string; playerId?: string } = {},
): Promise<Mutation> {
  for (let attempt = 0; attempt < 12; attempt++) {
    if (opts.opId) {
      const done = await db.prepare('SELECT result FROM mp_ops WHERE op_id = ?').bind(opts.opId).first<{ result: string }>()
      if (done) {
        const city = await loadCity(db, now())
        return { ...city, change: null, replayed: JSON.parse(done.result) }
      }
    }
    const city = await loadCity(db, now())
    const state = structuredClone(city.state)
    const change = run(state, city.revision)
    if (!change) return { ...city, change: null }
    const token = randomId()
    const at = now()
    const guard = 'WHERE EXISTS (SELECT 1 FROM mp_city WHERE id = 1 AND op = ?)'
    const revision = city.revision + 1
    const statements = [
      db.prepare('UPDATE mp_city SET state = ?, revision = revision + 1, op = ?, updated_at = ? WHERE id = 1 AND revision = ?')
        .bind(JSON.stringify(state), token, at, city.revision),
      ...change.decisions.map((d: NewDecision) =>
        db.prepare(`INSERT INTO mp_decisions (ref, revision, term, week, at, kind, role, payload, reverses) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? ${guard}`)
          .bind(d.ref, revision, d.term, d.week, d.at, d.kind, d.role, JSON.stringify(d.payload), d.reverses ?? null, token)),
      ...(change.outcome ? [outcomeStatement(db, change.outcome, revision, guard, token)] : []),
      ...(opts.opId
        ? [db.prepare(`INSERT INTO mp_ops (op_id, player_id, result, at) SELECT ?, ?, ?, ? ${guard}`)
            .bind(opts.opId, opts.playerId ?? null, JSON.stringify({ ok: true, revision, ...(change.result ?? {}) }), at, token)]
        : []),
    ]
    let saved = false
    try {
      const results = await db.batch(statements)
      saved = (results[0].meta.changes ?? 0) === 1
    } catch (error) {
      // A concurrent retry of the same operation won the race (duplicate op id): replay its answer.
      if (!opts.opId) throw error
    }
    if (saved) return { state, revision, change }
    await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20 * (attempt + 1)))
  }
  throw new GameError('busy')
}

function outcomeStatement(db: D1Database, o: NewOutcome, revision: number, guard: string, token: string) {
  const { ref, term, week, at, budget, approval, ...data } = o
  return db.prepare(`INSERT INTO mp_outcomes (ref, revision, term, week, at, budget, approval, data) SELECT ?, ?, ?, ?, ?, ?, ?, ? ${guard}`)
    .bind(ref, revision, term, week, at, budget, approval, JSON.stringify(data), token)
}

/** Deletes records past the 30-day retention (decisions, outcomes, operations, logs, cached briefings). */
export async function prune(db: D1Database, now: number) {
  const cutoff = now - RETENTION_MS
  await db.batch([
    db.prepare('DELETE FROM mp_decisions WHERE at < ?').bind(cutoff),
    db.prepare('DELETE FROM mp_outcomes WHERE at < ?').bind(cutoff),
    db.prepare('DELETE FROM mp_moderation WHERE at < ?').bind(cutoff),
    db.prepare('DELETE FROM mp_briefings WHERE at < ?').bind(cutoff),
    db.prepare('DELETE FROM mp_chat WHERE at < ?').bind(cutoff),
    db.prepare('DELETE FROM mp_chat_flags WHERE seq NOT IN (SELECT seq FROM mp_chat)'),
    db.prepare('DELETE FROM mp_ops WHERE at < ?').bind(now - DAY),
    db.prepare('DELETE FROM rate_events WHERE at < ?').bind(now - DAY),
    db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now),
  ])
}

/** Counts recent events for a key and records one more. True when over the limit. */
export async function rateLimited(db: D1Database, key: string, max: number, windowMs: number, now: number, record = true) {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM rate_events WHERE key = ? AND at > ?').bind(key, now - windowMs).first<{ n: number }>()
  if ((row?.n ?? 0) >= max) return true
  if (record) await db.prepare('INSERT INTO rate_events (key, at) VALUES (?, ?)').bind(key, now).run()
  return false
}

export async function recordRate(db: D1Database, key: string, now: number) {
  await db.prepare('INSERT INTO rate_events (key, at) VALUES (?, ?)').bind(key, now).run()
}

// ---------- Hashing and tokens ----------

const encoder = new TextEncoder()

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomToken(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Compares two strings in constant time (for equal lengths). */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function ipHash(request: Request, env: Env) {
  const ip = request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ?? 'local'
  return sha256(`${env.HASH_SALT ?? 'dobrich-9300'}|${ip}`)
}
