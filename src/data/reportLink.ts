import { CATEGORIES, STATUS_COLORS } from '../config'
import { isInsideCity } from '../geo'
import { NOTE_MAX, type Issue } from '../types'

/** Portable report links contain a compact, read-only snapshot. */
export function reportLinkHash(issue: Issue) {
  const { id, category, lat, lon, status, votes, createdAt, demo, note } = issue
  const report = JSON.stringify({ category, lat, lon, status, votes, createdAt, demo, note })
  return `#issue=${encodeURIComponent(id)}&report=${encodeURIComponent(report)}`
}

export function readReportLink(hash: string): { id: string; snapshot: Issue | null } | null {
  if (!hash.startsWith('#issue=') || hash.length > 5000) return null
  const params = new URLSearchParams(hash.slice(1))
  const id = params.get('issue')
  if (!id || id.length > 128) return null
  const report = params.get('report')
  if (!report) return { id, snapshot: null }
  try {
    const data = JSON.parse(report) as Partial<Issue> | null
    if (data && typeof data.category === 'string' && Object.hasOwn(CATEGORIES, data.category) &&
      typeof data.lat === 'number' && typeof data.lon === 'number' && isInsideCity({ lat: data.lat, lon: data.lon }) &&
      typeof data.status === 'string' && Object.hasOwn(STATUS_COLORS, data.status) &&
      typeof data.votes === 'number' && Number.isSafeInteger(data.votes) && data.votes >= 0 &&
      typeof data.createdAt === 'string' && Number.isFinite(Date.parse(data.createdAt))) {
      const { category, lat, lon, status, votes, createdAt } = data
      const note = typeof data.note === 'string' && data.note.trim() ? data.note.trim().slice(0, NOTE_MAX) : undefined
      return {
        id,
        snapshot: { id, category, lat, lon, status, votes, createdAt, photo: null, ...(data.demo === true ? { demo: true } : {}), ...(note ? { note } : {}) },
      }
    }
  } catch {
    // A malformed snapshot can still open a matching local report.
  }
  return { id, snapshot: null }
}
