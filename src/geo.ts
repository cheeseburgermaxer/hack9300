import { CITY } from './config'
import { toLatin } from './searchText'
import type { Issue, IssueCategory, Lang, Place } from './types'

export interface LatLon {
  lat: number
  lon: number
}

/** Distance in meters between two points (haversine formula). */
export function distanceMeters(a: LatLon, b: LatLon) {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}

export function placeName(place: Place, lang: Lang): string | undefined {
  const name = place.name?.trim()
  const englishName = place.nameEn?.trim()
  return (lang === 'en' ? englishName || (name && toLatin(name)) : name || englishName) || undefined
}

/** The closest named place (bus stop, school, park…), used as a landmark: "near Bus stop X". */
export function nearestNamedPlace(point: LatLon, places: Place[], maxMeters = 400) {
  let best: { place: Place; meters: number } | null = null
  for (const place of places) {
    if (!placeName(place, 'bg')) continue
    const meters = distanceMeters(point, place)
    if (meters <= maxMeters && (!best || meters < best.meters)) best = { place, meters }
  }
  return best
}

/** Open issues of the same category close to a point: probably the same problem. */
export function similarOpenIssues(point: LatLon, category: IssueCategory, issues: Issue[], maxMeters = 80) {
  return issues
    .filter((i) => i.status !== 'fixed' && i.category === category)
    .map((issue) => ({ issue, meters: distanceMeters(point, issue) }))
    .filter((x) => x.meters <= maxMeters)
    .sort((a, b) => a.meters - b.meters)
}

export function isInsideCity(point: LatLon) {
  const [[west, south], [east, north]] = CITY.bounds
  return point.lon >= west && point.lon <= east && point.lat >= south && point.lat <= north
}

/** Rounds to a friendly number: 7 m, 40 m, 350 m. */
export function roundMeters(m: number) {
  if (m < 20) return Math.round(m)
  if (m < 200) return Math.round(m / 10) * 10
  return Math.round(m / 50) * 50
}
