// Staff endpoints under /api/admin/. The owner unlocks with ADMIN_KEY (a hosted secret); approved
// municipal staff get their own keys from the owner. Unlocking is rate-limited and gives an expiring
// session token; every read, export and moderation step checks that session on the server.
// Staff see anonymous decisions: no nicknames and no per-player history (moderation is the one
// place that names players, because muting or banning needs to know who).

import type { MpConfig } from '../src/multiplayer/protocol'
import { ctxFor, merge, onlinePlayers } from './api'
import { getBriefing } from './briefing'
import { dobriProvider } from './dobri-provider'
import { geminiModels, parseGeminiModel } from './gemini'
import { getReport } from './report'
import { approvedNotes, moderate, moderationQueue, publicSurveyTotals, setConfig, tick, type ModAction } from './game'
import { bearer, body, error, guarded, json } from './http'
import { ensureSchema, ipHash, loadCity, mutate, prune, randomToken, rateLimited, RETENTION_MS, sameText, sha256, type D1Database, type Env } from './store'
import { scrub } from './text'

interface Session {
  staffId: string
  role: 'owner' | 'staff'
}

const SESSION_HOURS = 8
const FAILS_PER_IP = 5
const FAILS_GLOBAL = 50
const FAIL_WINDOW = 15 * 60_000
const now = () => Date.now()

export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  return guarded(async () => {
    const db = env.DB
    if (!db) return error('notConfigured')
    await ensureSchema(db)
    if (path === '/unlock' && request.method === 'POST') return unlock(request, env, db)
    const session = await sessionOf(request, db)
    if (!session) return error('unauthorized')
    if (path === '/logout' && request.method === 'POST') {
      await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(await sha256(bearer(request)!)).run()
      return json({ ok: true })
    }
    if (path === '/overview' && request.method === 'GET') return overview(env, db, session)
    if (path === '/decisions' && request.method === 'GET') return decisions(request, db)
    if (path.startsWith('/decisions/') && request.method === 'GET') return decision(db, decodeURIComponent(path.slice('/decisions/'.length)))
    if (path === '/outcomes' && request.method === 'GET') return outcomes(request, db)
    if (path === '/moderation' && request.method === 'GET') return moderation(db)
    if (path === '/moderate' && request.method === 'POST') return moderateStep(request, env, db, session)
    if (path === '/export' && request.method === 'GET') return exportRecap(request, db)
    if (path === '/briefing' && request.method === 'POST') return briefing(request, env, db)
    if (path === '/report' && request.method === 'POST') return report(request, env, db)
    if (path === '/staff' && request.method === 'GET') return session.role === 'owner' ? listStaff(db) : error('forbidden')
    if (path === '/staff' && request.method === 'POST') return session.role === 'owner' ? changeStaff(request, db, session) : error('forbidden')
    if (path === '/gemini-model' && request.method === 'POST') {
      if (session.role !== 'owner') return error('forbidden')
      const input = await body<{ model?: unknown }>(request, 1024)
      const model = parseGeminiModel(input.model)
      if (model === null) return error('badRequest')
      await db.prepare('INSERT INTO gemini_settings (id, model) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET model = excluded.model').bind(model).run()
      return json(await geminiModels(env, db))
    }
    if (path === '/dobri-provider' && request.method === 'POST') {
      if (session.role !== 'owner') return error('forbidden')
      const input = await body<{ provider?: unknown }>(request, 1024)
      const { provider } = input
      if (provider !== 'auto' && provider !== 'haiku' && provider !== 'deepseek') return error('badRequest')
      if (provider !== 'auto' && !env.HACKATHON_AI_API_KEY) return error('notConfigured')
      await db.prepare('INSERT INTO dobri_settings (id, provider) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET provider = excluded.provider').bind(provider).run()
      return json({ provider })
    }
    if (path === '/config' && request.method === 'POST') return session.role === 'owner' ? config(request, env, db, session) : error('forbidden')
    return error('notFound')
  })
}

async function unlock(request: Request, env: Env, db: D1Database) {
  const t = now()
  const ip = await ipHash(request, env)
  // Count failures only; a locked-out address stays locked even with the right key.
  if (await rateLimited(db, `adminfail:${ip}`, FAILS_PER_IP, FAIL_WINDOW, t, false)) return error('rateLimited')
  if (await rateLimited(db, 'adminfail:*', FAILS_GLOBAL, FAIL_WINDOW, t, false)) return error('rateLimited')
  const input = await body<{ key?: string }>(request, 1024)
  const key = typeof input.key === 'string' ? input.key.trim() : ''
  let session: Session | null = null
  if (key.length >= 12) {
    const given = await sha256(key)
    if (env.ADMIN_KEY && env.ADMIN_KEY.length >= 12 && sameText(given, await sha256(env.ADMIN_KEY))) {
      session = { staffId: 'owner', role: 'owner' }
    } else {
      const staff = await db.prepare('SELECT id, role FROM admin_staff WHERE key_hash = ? AND disabled = 0').bind(given).first<{ id: string; role: 'staff' }>()
      if (staff) session = { staffId: staff.id, role: 'staff' }
    }
  }
  if (!session) {
    await db.batch([
      db.prepare('INSERT INTO rate_events (key, at) VALUES (?, ?)').bind(`adminfail:${ip}`, t),
      db.prepare('INSERT INTO rate_events (key, at) VALUES (?, ?)').bind('adminfail:*', t),
    ])
    const anyKey = env.ADMIN_KEY || (await db.prepare('SELECT 1 AS x FROM admin_staff WHERE disabled = 0 LIMIT 1').first())
    return anyKey ? error('unauthorized') : error('notConfigured')
  }
  const token = randomToken()
  const expiresAt = t + SESSION_HOURS * 3_600_000
  await db.prepare('INSERT INTO admin_sessions (token_hash, staff_id, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), session.staffId, session.role, expiresAt, t)
    .run()
  await log(db, session, 'unlock', null, null)
  return json({ token, role: session.role, expiresAt })
}

export async function sessionOf(request: Request, db: D1Database): Promise<Session | null> {
  const token = bearer(request)
  if (!token) return null
  const row = await db.prepare('SELECT staff_id, role FROM admin_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sha256(token), now())
    .first<{ staff_id: string; role: Session['role'] }>()
  if (!row) return null
  if (row.role === 'staff') {
    const staff = await db.prepare('SELECT disabled FROM admin_staff WHERE id = ?').bind(row.staff_id).first<{ disabled: number }>()
    if (!staff || staff.disabled) return null
  }
  return { staffId: row.staff_id, role: row.role }
}

async function log(db: D1Database, session: Session, action: string, target: string | null, reason: string | null) {
  await db.prepare('INSERT INTO mp_moderation (at, staff_id, action, target, reason) VALUES (?, ?, ?, ?, ?)')
    .bind(now(), session.staffId, action, target, reason)
    .run()
}

const LABEL = {
  simulation: true,
  note: 'Simulation data from the multiplayer game. Player preferences (votes, surveys) are kept apart from outcomes calculated by the game (budget, approval, district mood, repairs).',
}

async function overview(env: Env, db: D1Database, session: Session) {
  const t = now()
  if (Math.random() < 0.2) await prune(db, t)
  const { state, revision } = await loadCity(db, t)
  const term = state.game.term
  const online = await onlinePlayers(db, t)
  const counts = await db.prepare('SELECT kind, COUNT(*) AS n FROM mp_decisions WHERE term = ? GROUP BY kind ORDER BY n DESC').bind(term).all<{ kind: string; n: number }>()
  const edits = await db.prepare('SELECT COUNT(*) AS n FROM mp_decisions WHERE term = ? AND reverses IS NOT NULL').bind(term).first<{ n: number }>()
  const series = await db.prepare('SELECT ref, week, at, budget, approval, data FROM mp_outcomes WHERE term = ? ORDER BY seq ASC').bind(term).all<{ ref: string; week: number; at: number; budget: number; approval: number; data: string }>()
  const players = await db.prepare("SELECT status, COUNT(*) AS n FROM mp_players WHERE last_seen > ? GROUP BY status").bind(t - RETENTION_MS).all<{ status: string; n: number }>()
  const priority = new Map<string, number>()
  for (const v of Object.values(state.ballot.priority)) priority.set(v.c, (priority.get(v.c) ?? 0) + 1)
  const queue = moderationQueue(state)
  const live = state.issues.filter((i) => !i.hidden)
  const [{ override, models }, provider] = await Promise.all([geminiModels(env, db), dobriProvider(db)])
  return json({
    ...LABEL,
    role: session.role,
    revision,
    term,
    week: state.game.week,
    phase: state.phase,
    hasMayor: Boolean(state.mayor),
    players: { online: online.size, byStatus: Object.fromEntries(players.results.map((r) => [r.status, r.n])) },
    preferences: {
      ballot: { id: state.ballot.id, voters: Object.keys(state.ballot.priority).length, priority: [...priority.entries()].map(([issueId, votes]) => {
        const i = state.issues.find((x) => x.id === issueId)
        return { issueId, votes, category: i?.category, district: i?.district }
      }).sort((a, b) => b.votes - a.votes) },
      mostSupported: live.filter((i) => i.status === 'new').sort((a, b) => b.votes - a.votes).slice(0, 10)
        .map((i) => ({ issueId: i.id, category: i.category, district: i.district, votes: i.votes })),
      closedBallots: state.closedBallots.slice(0, 12),
    },
    outcomes: {
      approvalByWeek: state.game.history,
      budget: state.game.budget,
      level: state.game.level,
      policies: state.game.policies,
      repairsThisTerm: state.game.fixedThisTerm,
      series: series.results.map((o) => ({ ref: o.ref, week: o.week, at: o.at, budget: o.budget, approval: o.approval, ...JSON.parse(o.data) })),
    },
    surveys: {
      open: state.surveys.map((s) => ({ id: s.id, kind: s.kind, term: s.term, week: s.week, responses: Object.keys(s.answers).length, totals: publicSurveyTotals(s) })),
      closed: state.closedSurveys.slice(0, 20),
    },
    recaps: state.recaps,
    decisionCounts: counts.results,
    edits: edits?.n ?? 0,
    moderation: { flaggedReports: queue.reports.filter((r) => r.flags > 0).length, hiddenReports: queue.reports.filter((r) => r.hidden).length, pendingComments: queue.reports.filter((r) => r.noteReview === 'pending').length + queue.comments.filter((c) => c.review === 'pending').length },
    gemini: { configured: Boolean(env.GEMINI_API_KEY), model: models[0], override, models },
    dobri: { provider, openRouterConfigured: Boolean(env.HACKATHON_AI_API_KEY) },
    config: ctxFor(state, env, null, online, t).config,
    retentionDays: 30,
  })
}

interface Row {
  seq: number
  ref: string
  term: number
  week: number
  at: number
  kind: string
  role: string
  payload: string
  reverses: string | null
}

const rowOut = (r: Row) => ({ ref: r.ref, term: r.term, week: r.week, at: r.at, kind: r.kind, role: r.role, detail: JSON.parse(r.payload), reverses: r.reverses, seq: r.seq })

async function decisions(request: Request, db: D1Database) {
  const q = new URL(request.url).searchParams
  const where: string[] = ['at > ?']
  const args: unknown[] = [now() - RETENTION_MS]
  const term = Number(q.get('term'))
  if (Number.isInteger(term) && term > 0) {
    where.push('term = ?')
    args.push(term)
  }
  const kind = q.get('kind')
  if (kind && /^[a-z_.]{1,40}$/.test(kind)) {
    where.push('kind LIKE ?')
    args.push(`${kind}%`)
  }
  const role = q.get('role')
  if (role && ['resident', 'mayor', 'system', 'admin'].includes(role)) {
    where.push('role = ?')
    args.push(role)
  }
  const before = Number(q.get('before'))
  if (Number.isInteger(before) && before > 0) {
    where.push('seq < ?')
    args.push(before)
  }
  const limit = Math.min(200, Math.max(1, Number(q.get('limit')) || 50))
  const rows = await db.prepare(`SELECT seq, ref, term, week, at, kind, role, payload, reverses FROM mp_decisions WHERE ${where.join(' AND ')} ORDER BY seq DESC LIMIT ?`)
    .bind(...args, limit)
    .all<Row>()
  const { state } = await loadCity(db, now())
  return json({
    ...LABEL,
    decisions: rows.results.map((r) => ({ ...rowOut(r), ...(state.reasons[r.ref] ? { reason: state.reasons[r.ref] } : {}) })),
    next: rows.results.length === limit ? rows.results.at(-1)!.seq : null,
  })
}

async function decision(db: D1Database, ref: string) {
  if (!/^D-\d{1,10}$/.test(ref)) return error('badRequest')
  const row = await db.prepare('SELECT seq, ref, term, week, at, kind, role, payload, reverses FROM mp_decisions WHERE ref = ?').bind(ref).first<Row>()
  if (!row) return error('notFound')
  const reversedBy = await db.prepare('SELECT seq, ref, term, week, at, kind, role, payload, reverses FROM mp_decisions WHERE reverses = ? ORDER BY seq').bind(ref).all<Row>()
  const replaces = row.reverses
    ? await db.prepare('SELECT seq, ref, term, week, at, kind, role, payload, reverses FROM mp_decisions WHERE ref = ?').bind(row.reverses).first<Row>()
    : null
  const outcomeAfter = await db.prepare('SELECT ref, week, at, budget, approval FROM mp_outcomes WHERE at >= ? AND term = ? ORDER BY seq ASC LIMIT 1').bind(row.at, row.term).first()
  const { state } = await loadCity(db, now())
  return json({
    ...LABEL,
    decision: { ...rowOut(row), ...(state.reasons[row.ref] ? { reason: state.reasons[row.ref] } : {}) },
    replaces: replaces ? rowOut(replaces) : null,
    reversedBy: reversedBy.results.map(rowOut),
    outcomeAfter,
  })
}

async function outcomes(request: Request, db: D1Database) {
  const term = Number(new URL(request.url).searchParams.get('term'))
  const rows = await db.prepare('SELECT ref, term, week, at, budget, approval, data FROM mp_outcomes WHERE term = ? AND at > ? ORDER BY seq ASC')
    .bind(Number.isInteger(term) && term > 0 ? term : (await loadCity(db, now())).state.game.term, now() - RETENTION_MS)
    .all<{ ref: string; term: number; week: number; at: number; budget: number; approval: number; data: string }>()
  return json({ ...LABEL, outcomes: rows.results.map((o) => ({ ...o, data: undefined, ...JSON.parse(o.data) })) })
}

async function moderation(db: D1Database) {
  const t = now()
  const { state } = await loadCity(db, t)
  const queue = moderationQueue(state)
  const players = await db.prepare('SELECT id, nick, status, strikes, created_at, last_seen FROM mp_players WHERE last_seen > ? ORDER BY last_seen DESC LIMIT 300')
    .bind(t - RETENTION_MS)
    .all<{ id: string; nick: string; status: string; strikes: number; created_at: number; last_seen: number }>()
  const nick = new Map(players.results.map((p) => [p.id, p.nick]))
  const history = await db.prepare('SELECT at, staff_id, action, target, reason FROM mp_moderation ORDER BY seq DESC LIMIT 60').all()
  const chat = await db.prepare('SELECT seq, at, player_id, nick, text, hidden, flags FROM mp_chat WHERE at > ? ORDER BY flags DESC, seq DESC LIMIT 80')
    .bind(t - RETENTION_MS)
    .all<{ seq: number; at: number; player_id: string; nick: string; text: string; hidden: number; flags: number }>()
  return json({
    reports: queue.reports.map(({ authorId, ...r }) => ({ ...r, author: authorId ? { id: authorId, nick: nick.get(authorId) ?? '—' } : null })),
    comments: queue.comments,
    players: players.results.map((p) => ({ ...p, online: t - p.last_seen < 45_000 })),
    chat: chat.results.map(({ player_id, ...m }) => ({ ...m, hidden: Boolean(m.hidden), author: { id: player_id, nick: m.nick } })),
    log: history.results,
  })
}

const STATE_STEPS = ['hideReport', 'unhideReport', 'clearFlags', 'approveNote', 'redactNote', 'approveComment', 'redactComment'] as const
const PLAYER_STEPS = ['mute', 'unmute', 'remove', 'ban', 'unban'] as const

async function moderateStep(request: Request, env: Env, db: D1Database, session: Session) {
  const input = await body<{ action?: string; issueId?: string; surveyId?: string; index?: number; playerId?: string; seq?: number; reason?: string }>(request)
  const reason = scrub(input.reason, 200) || null
  const t = now()
  if ((STATE_STEPS as readonly string[]).includes(input.action ?? '')) {
    const step = { action: input.action, issueId: input.issueId, surveyId: input.surveyId, index: input.index } as ModAction
    await mutate(db, now, (s) => {
      const ctx = ctxFor(s, env, null, new Set(), now())
      return merge(tick(s, ctx), moderate(s, step, ctx))
    })
    await log(db, session, input.action!, input.issueId ?? input.surveyId ?? null, reason)
    return json({ ok: true })
  }
  if (input.action === 'hideChat' || input.action === 'unhideChat') {
    if (!Number.isInteger(input.seq)) return error('badRequest')
    await db.prepare('UPDATE mp_chat SET hidden = ?, flags = CASE WHEN ? = 0 THEN 0 ELSE flags END WHERE seq = ?').bind(input.action === 'hideChat' ? 1 : 0, input.action === 'hideChat' ? 1 : 0, input.seq).run()
    await log(db, session, input.action, `chat:${input.seq}`, reason)
    return json({ ok: true })
  }
  if (!(PLAYER_STEPS as readonly string[]).includes(input.action ?? '') || typeof input.playerId !== 'string') return error('badRequest')
  const player = await db.prepare('SELECT id, status, ip_hash FROM mp_players WHERE id = ?').bind(input.playerId).first<{ id: string; status: string; ip_hash: string | null }>()
  if (!player) return error('notFound')
  const status = { mute: 'muted', unmute: 'active', remove: 'removed', ban: 'banned', unban: 'active' }[input.action as (typeof PLAYER_STEPS)[number]]
  const strike = input.action === 'mute' || input.action === 'remove' || input.action === 'ban' ? 1 : 0
  await db.prepare('UPDATE mp_players SET status = ?, strikes = strikes + ? WHERE id = ?').bind(status, strike, player.id).run()
  if (input.action === 'ban' && player.ip_hash) await db.prepare('INSERT OR REPLACE INTO mp_bans (ip_hash, at) VALUES (?, ?)').bind(player.ip_hash, t).run()
  if (input.action === 'unban' && player.ip_hash) await db.prepare('DELETE FROM mp_bans WHERE ip_hash = ?').bind(player.ip_hash).run()
  if (input.action === 'remove' || input.action === 'ban') {
    const online = await onlinePlayers(db, t)
    await mutate(db, now, (s) => {
      const ctx = ctxFor(s, env, null, online, now())
      return merge(tick(s, ctx), moderate(s, { action: 'playerRemoved', playerId: player.id }, ctx))
    })
  }
  await log(db, session, input.action!, player.id, reason)
  return json({ ok: true })
}

async function exportRecap(request: Request, db: D1Database) {
  const t = now()
  const { state } = await loadCity(db, t)
  const term = Number(new URL(request.url).searchParams.get('term'))
  const filter = Number.isInteger(term) && term > 0 ? term : null
  const rows = await db.prepare(`SELECT seq, ref, term, week, at, kind, role, payload, reverses FROM mp_decisions WHERE at > ? ${filter ? 'AND term = ?' : ''} ORDER BY seq ASC LIMIT 20000`)
    .bind(...(filter ? [t - RETENTION_MS, filter] : [t - RETENTION_MS]))
    .all<Row>()
  const outs = await db.prepare(`SELECT ref, term, week, at, budget, approval, data FROM mp_outcomes WHERE at > ? ${filter ? 'AND term = ?' : ''} ORDER BY seq ASC LIMIT 5000`)
    .bind(...(filter ? [t - RETENTION_MS, filter] : [t - RETENTION_MS]))
    .all<{ ref: string; term: number; week: number; at: number; budget: number; approval: number; data: string }>()
  const exportData = {
    ...LABEL,
    title: 'Your Dobrich multiplayer: anonymous recap',
    generatedAt: new Date(t).toISOString(),
    retentionDays: 30,
    term: filter ?? 'all retained',
    privacy: 'No nicknames, player ids, credentials or per-player histories. Comments appear only after a moderator approved them; contact details are removed automatically.',
    recaps: state.recaps.filter((r) => !filter || r.term === filter),
    current: { term: state.game.term, week: state.game.week, phase: state.phase, approvalByWeek: state.game.history, budget: state.game.budget },
    playerPreferences: {
      closedBallots: state.closedBallots.filter((b) => !filter || b.term === filter),
      surveys: state.closedSurveys.filter((s) => !filter || s.term === filter),
      approvedComments: approvedNotes(state).map(({ category, district, note }) => ({ category, district, note })),
    },
    gameOutcomes: outs.results.map((o) => ({ ...o, data: undefined, ...JSON.parse(o.data) })),
    decisions: rows.results.map((r) => {
      const { seq: _seq, ...rest } = rowOut(r)
      return { ...rest, ...(state.reasons[r.ref] ? { reason: state.reasons[r.ref] } : {}) }
    }),
    totals: {
      decisions: rows.results.length,
      editsAndReversals: rows.results.filter((r) => r.reverses).length,
      byKind: rows.results.reduce<Record<string, number>>((acc, r) => ((acc[r.kind] = (acc[r.kind] ?? 0) + 1), acc), {}),
      surveyResponses: state.closedSurveys.filter((s) => !filter || s.term === filter).reduce((s, x) => s + x.responses, 0),
    },
  }
  return json(exportData, 200, { 'Content-Disposition': `attachment; filename="dobrich-recap-${filter ?? 'all'}-${new Date(t).toISOString().slice(0, 10)}.json"` })
}

async function briefing(request: Request, env: Env, db: D1Database) {
  const input = await body<{ lang?: string }>(request)
  const { state, revision } = await loadCity(db, now())
  return json(await getBriefing(env, db, state, revision, 'full', input.lang === 'en' ? 'en' : 'bg'))
}

/** The council report with the complete anonymous recap (moderated comments, all activity). */
async function report(request: Request, env: Env, db: D1Database) {
  const input = await body<{ lang?: string }>(request)
  const { state, revision } = await loadCity(db, now())
  return json(await getReport(env, db, state, revision, 'full', input.lang === 'en' ? 'en' : 'bg'))
}

async function listStaff(db: D1Database) {
  const rows = await db.prepare('SELECT id, label, role, created_at, disabled FROM admin_staff ORDER BY created_at DESC').all()
  return json({ staff: rows.results })
}

async function changeStaff(request: Request, db: D1Database, session: Session) {
  const input = await body<{ action?: string; label?: string; id?: string }>(request)
  if (input.action === 'create') {
    const label = scrub(input.label, 60)
    if (!label) return error('badRequest')
    const id = crypto.randomUUID()
    const key = `dstaff_${randomToken(24)}`
    await db.prepare('INSERT INTO admin_staff (id, label, key_hash, role, created_at, disabled) VALUES (?, ?, ?, ?, ?, 0)')
      .bind(id, label, await sha256(key), 'staff', now())
      .run()
    await log(db, session, 'staff.create', id, label)
    // The key is shown once; only its hash is stored.
    return json({ id, label, key })
  }
  if ((input.action === 'disable' || input.action === 'enable') && typeof input.id === 'string') {
    await db.prepare('UPDATE admin_staff SET disabled = ? WHERE id = ?').bind(input.action === 'disable' ? 1 : 0, input.id).run()
    if (input.action === 'disable') await db.prepare('DELETE FROM admin_sessions WHERE staff_id = ?').bind(input.id).run()
    await log(db, session, `staff.${input.action}`, input.id, null)
    return json({ ok: true })
  }
  return error('badRequest')
}

async function config(request: Request, env: Env, db: D1Database, session: Session) {
  const input = await body<Partial<MpConfig>>(request)
  await mutate(db, now, (s) => setConfig(s, input, ctxFor(s, env, null, new Set(), now())))
  await log(db, session, 'config', null, JSON.stringify(input).slice(0, 200))
  return json({ ok: true })
}

