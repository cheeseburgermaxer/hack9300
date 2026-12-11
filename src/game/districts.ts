import type { TKey } from '../i18n'
import type { Issue } from '../types'

// The neighbourhoods of Dobrich, so the mayor sees *where* the city is unhappy.
//
// Each district is a few anchor points: the label positions of the real neighbourhoods
// on OpenStreetMap (OpenFreeMap "place" layer). A report belongs to the district of its
// nearest anchor. Plain data, easy to tweak.

export type DistrictId = 'center' | 'sever' | 'iglika' | 'zapad' | 'stroitel' | 'balik' | 'druzhba' | 'dobrotitsa'

const ANCHORS: Record<DistrictId, [number, number][]> = {
  // ЦГЧ
  center: [[43.5697, 27.8293], [43.5660, 27.8330]],
  // ж.к. Север 1, 2, 3
  sever: [[43.5759, 27.8308], [43.5735, 27.8204], [43.5743, 27.8136]],
  // ж.к. Иглика, Промишлена зона Север, кв. Петър Сарийски, Авиоград
  iglika: [[43.5803, 27.8347], [43.5857, 27.8283], [43.5898, 27.8373], [43.5891, 27.8180]],
  // ж.к. Запад, Промишлена зона Запад, Лозята, кв. Рилци
  zapad: [[43.5716, 27.8100], [43.5620, 27.8064], [43.5550, 27.8155], [43.5925, 27.7799]],
  // ж.к. Строител, кв. Изгрев
  stroitel: [[43.5796, 27.8418], [43.5830, 27.8483]],
  // ж.к. Балик, ж.к. Христо Ботев, Обслужваща зона Изток
  balik: [[43.5752, 27.8488], [43.5739, 27.8415], [43.5660, 27.8546]],
  // ж.к. Дружба 1–4, ж.к. Югоизток
  druzhba: [[43.5673, 27.8451], [43.5643, 27.8464], [43.5597, 27.8414], [43.5609, 27.8473], [43.5636, 27.8395]],
  // ж.к. Добротица
  dobrotitsa: [[43.5526, 27.8307], [43.5530, 27.8355]],
}

export const DISTRICT_IDS = Object.keys(ANCHORS) as DistrictId[]

/**
 * Names people use for each district and the neighbourhoods inside it, for search.
 * Bulgarian names also match when typed in Latin letters (see searchText.ts).
 */
export const DISTRICT_ALIASES: Record<DistrictId, string[]> = {
  center: ['Център', 'Центъра', 'ЦГЧ', 'Centre', 'Center', 'Downtown'],
  sever: ['Север', 'Север 1', 'Север 2', 'Север 3', 'North'],
  iglika: ['Иглика', 'Промишлена зона Север', 'Петър Сарийски', 'Авиоград'],
  zapad: ['Запад', 'Промишлена зона Запад', 'Лозята', 'Рилци', 'West'],
  stroitel: ['Строител', 'Изгрев'],
  balik: ['Балик', 'Христо Ботев', 'Обслужваща зона Изток'],
  druzhba: ['Дружба', 'Дружба 1', 'Дружба 2', 'Дружба 3', 'Дружба 4', 'Югоизток'],
  dobrotitsa: ['Добротица'],
}

/**
 * Where the camera looks when a district is picked: its first anchor, the main neighbourhood
 * (an average would drift towards outlying parts such as Рилци in Запад).
 */
export function districtCentre(id: DistrictId): { lat: number; lon: number } {
  const [lat, lon] = ANCHORS[id][0]
  return { lat, lon }
}

export const districtName = (id: DistrictId) => `district_${id}` as TKey

export function isDistrictId(id: unknown): id is DistrictId {
  return typeof id === 'string' && Object.hasOwn(ANCHORS, id)
}

/** The district of a point: the one with the nearest anchor. */
export function districtOf(point: { lat: number; lon: number }): DistrictId {
  // At Dobrich's latitude a degree of longitude is about 0.725 of a degree of latitude.
  const k = Math.cos((point.lat * Math.PI) / 180)
  let best: DistrictId = 'center'
  let bestDistance = Infinity
  for (const id of DISTRICT_IDS) {
    for (const [lat, lon] of ANCHORS[id]) {
      const d = (lat - point.lat) ** 2 + ((lon - point.lon) * k) ** 2
      if (d < bestDistance) {
        bestDistance = d
        best = id
      }
    }
  }
  return best
}

export interface DistrictMood {
  id: DistrictId
  /** 0–100: like the city's approval, but only for the problems in this district */
  mood: number
  /** Problems still waiting for a repair */
  open: number
  /** Repairs underway */
  working: number
  /** Votes on the waiting problems */
  votes: number
  /** The waiting problem with the most votes */
  loudest: Issue | null
}

/** How each district feels about its own problems, the unhappiest first. */
export function districtMoods(issues: Issue[]): DistrictMood[] {
  const rows = new Map<DistrictId, DistrictMood & { pressure: number }>(
    DISTRICT_IDS.map((id) => [id, { id, mood: 100, open: 0, working: 0, votes: 0, loudest: null, pressure: 0 }]),
  )
  for (const issue of issues) {
    if (issue.status === 'fixed') continue
    const row = rows.get(districtOf(issue))!
    const weight = 1 + issue.votes / 12
    if (issue.status === 'in_progress') {
      row.working += 1
      row.pressure += weight / 2
    } else {
      row.open += 1
      row.votes += issue.votes
      row.pressure += weight
      if (!row.loudest || issue.votes > row.loudest.votes) row.loudest = issue
    }
  }
  return [...rows.values()]
    // A district carries a smaller share of the city's problems, so each one weighs more.
    .map(({ pressure, ...row }) => ({ ...row, mood: Math.max(0, Math.min(100, Math.round(100 - pressure * 6))) }))
    .sort((a, b) => a.mood - b.mood || b.votes - a.votes)
}

/** A district angry enough to take to the streets, or null. */
export function angriestDistrict(issues: Issue[]): DistrictMood | null {
  const worst = districtMoods(issues)[0]
  return worst && worst.mood <= PROTEST_MOOD && worst.open >= 3 ? worst : null
}

/** District mood at or below which residents may protest. */
export const PROTEST_MOOD = 30
