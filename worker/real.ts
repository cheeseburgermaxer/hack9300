// The live city: real problems reported by Dobrich's residents from their phones (photo, place,
// category, a short note), seen by everyone on the map within seconds. Staff (the real mayor's
// office) see everything at once and set the status: a repair started, fixed, or hidden. The
// public sees a new report's place and category at once; its photo and note after staff approve
// them, because photos can show faces and number plates.

import { districtOf } from '../src/game/districts'
import { sessionOf } from './admin'
import { body, error, guarded, json } from './http'
import { ensureSchema, ipHash, rateLimited, sha256, type Env } from './store'
import { scrub } from './text'

const CATEGORIES = new Set(['streetlight', 'road', 'trash', 'greenery', 'playground', 'water', 'traffic', 'other'])
const STATUSES = new Set(['new', 'in_progress', 'fixed'])
// The town of Dobrich and its edges (the same box as the map's camera bounds)
const BOX = { west: 27.73, south: 43.5, east: 27.94, north: 43.64 }
const PHOTO_MAX = 600_000

interface Row {
  id: string
  category: string
  lat: number
  lon: number
  district: string
  note: string | null
  photo: string | null
  status: string
  votes: number
  review: string
  hidden: number
  message: string | null
  created_at: number
  updated_at: number
}

/** What a report looks like on the map: the public see the photo and note once approved. */
function shown(r: Row, staff: string | null) {
  const visible = staff !== null || r.review === 'approved'
  return {
    id: r.id,
    category: r.category,
    lat: r.lat,
    lon: r.lon,
    district: r.district,
    status: r.status,
    votes: r.votes,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: r.updated_at,
    photo: r.photo && visible ? `/api/real/photo/${encodeURIComponent(r.id)}${staff ? `?s=${staff}` : ''}` : null,
    ...(r.note && visible ? { note: r.note } : {}),
    ...(r.message ? { message: r.message } : {}),
    ...(staff ? { review: r.review, hidden: Boolean(r.hidden), hasPhoto: Boolean(r.photo) } : {}),
  }
}

const voterOk = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{12,64}$/.test(v)

export async function handleReal(request: Request, env: Env, path: string): Promise<Response> {
  return guarded(async () => {
    const db = env.DB
    if (!db) return error('notConfigured')
    await ensureSchema(db)
    const now = Date.now()
    const session = await sessionOf(request, db)

    if (path === '/reports' && request.method === 'GET') {
      // Staff get a short-lived key for the photos (an <img> cannot send a header)
      const key = session ? (await sha256(`photo:${session.staffId}:${Math.floor(now / 3_600_000)}`)).slice(0, 24) : null
      const rows = await db.prepare(`SELECT * FROM real_reports ${session ? '' : 'WHERE hidden = 0'} ORDER BY created_at DESC LIMIT 2000`).all<Row>()
      return json({ reports: rows.results.map((r) => shown(r, key)), staff: Boolean(session), now })
    }

    const photo = /^\/photo\/([A-Za-z0-9_-]{6,64})$/.exec(path)
    if (photo && request.method === 'GET') {
      const row = await db.prepare('SELECT photo, review, hidden FROM real_reports WHERE id = ?').bind(photo[1]).first<{ photo: string | null; review: string; hidden: number }>()
      if (!row?.photo) return error('notFound')
      const s = new URL(request.url).searchParams.get('s')
      let staff = false
      if (s) {
        // The key is valid for the hour it was made in (or the one before) for any staff member
        const sessions = await db.prepare('SELECT staff_id FROM admin_sessions WHERE expires_at > ?').bind(now).all<{ staff_id: string }>()
        for (const { staff_id } of sessions.results) {
          for (const hour of [Math.floor(now / 3_600_000), Math.floor(now / 3_600_000) - 1]) {
            if ((await sha256(`photo:${staff_id}:${hour}`)).slice(0, 24) === s) staff = true
          }
        }
      }
      if (!staff && (row.review !== 'approved' || row.hidden)) return error('forbidden')
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(row.photo)
      if (!m) return error('notFound')
      const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))
      return new Response(bytes, { headers: { 'Content-Type': m[1], 'Cache-Control': staff ? 'private, max-age=600' : 'public, max-age=86400' } })
    }

    if (path === '/reports' && request.method === 'POST') {
      const input = await body<{ category?: unknown; lat?: unknown; lon?: unknown; note?: unknown; photo?: unknown; voter?: unknown }>(request, PHOTO_MAX + 4096)
      const lat = Number(input.lat)
      const lon = Number(input.lon)
      if (typeof input.category !== 'string' || !CATEGORIES.has(input.category)) return error('badRequest')
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < BOX.south || lat > BOX.north || lon < BOX.west || lon > BOX.east) return error('badRequest')
      const photo = typeof input.photo === 'string' && input.photo ? input.photo : null
      if (photo && (photo.length > PHOTO_MAX || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))) return error('badRequest')
      const ip = await ipHash(request, env)
      if (await rateLimited(db, `real:report:${ip}`, 8, 3_600_000, now)) return error('rateLimited')
      const id = `r-${now.toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`
      const note = scrub(input.note) || null
      const district = districtOf({ lat, lon })
      await db.batch([
        db.prepare('INSERT INTO real_reports (id, category, lat, lon, district, note, photo, status, votes, review, hidden, message, ip_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, \'new\', 1, ?, 0, NULL, ?, ?, ?)')
          .bind(id, input.category, Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6, district, note, photo, note || photo ? 'pending' : 'approved', ip, now, now),
        ...(voterOk(input.voter) ? [db.prepare('INSERT OR IGNORE INTO real_votes (report_id, voter) VALUES (?, ?)').bind(id, input.voter)] : []),
      ])
      const row = await db.prepare('SELECT * FROM real_reports WHERE id = ?').bind(id).first<Row>()
      return json({ report: shown(row!, null) })
    }

    if (path === '/vote' && request.method === 'POST') {
      const input = await body<{ id?: unknown; voter?: unknown }>(request)
      if (typeof input.id !== 'string' || !voterOk(input.voter)) return error('badRequest')
      const ip = await ipHash(request, env)
      if (await rateLimited(db, `real:vote:${ip}`, 120, 3_600_000, now)) return error('rateLimited')
      const added = await db.prepare('INSERT OR IGNORE INTO real_votes (report_id, voter) SELECT id, ? FROM real_reports WHERE id = ? AND hidden = 0').bind(input.voter, input.id).run()
      if (added.meta.changes) await db.prepare('UPDATE real_reports SET votes = votes + 1, updated_at = ? WHERE id = ?').bind(now, input.id).run()
      return json({ ok: true })
    }

    if (path === '/status' && request.method === 'POST') {
      // The mayor's office: status, a message residents can read, photo approval, hiding
      if (!session) return error('unauthorized')
      const input = await body<{ id?: unknown; status?: unknown; message?: unknown; review?: unknown; hidden?: unknown }>(request)
      if (typeof input.id !== 'string') return error('badRequest')
      const sets: string[] = []
      const args: unknown[] = []
      if (input.status !== undefined) {
        if (typeof input.status !== 'string' || !STATUSES.has(input.status)) return error('badRequest')
        sets.push('status = ?')
        args.push(input.status)
      }
      if (input.message !== undefined) {
        sets.push('message = ?')
        args.push(scrub(input.message, 200) || null)
      }
      if (input.review !== undefined) {
        if (input.review !== 'approved' && input.review !== 'redacted') return error('badRequest')
        // Redacting removes the photo and the note for good
        sets.push(input.review === 'redacted' ? "review = 'redacted', photo = NULL, note = NULL" : "review = 'approved'")
      }
      if (input.hidden !== undefined) {
        sets.push('hidden = ?')
        args.push(input.hidden ? 1 : 0)
      }
      if (!sets.length) return error('badRequest')
      const done = await db.prepare(`UPDATE real_reports SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...args, now, input.id).run()
      if (!done.meta.changes) return error('notFound')
      await db.prepare('INSERT INTO mp_moderation (at, staff_id, action, target, reason) VALUES (?, ?, ?, ?, ?)')
        .bind(now, session.staffId, 'real.status', input.id, JSON.stringify({ status: input.status, review: input.review, hidden: input.hidden }))
        .run()
      const row = await db.prepare('SELECT * FROM real_reports WHERE id = ?').bind(input.id).first<Row>()
      return json({ report: shown(row!, null) })
    }

    return error('notFound')
  })
}
