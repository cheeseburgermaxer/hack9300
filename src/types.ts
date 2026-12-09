export type Lang = 'bg' | 'en'

/** Who is using the app: a resident reports and votes; the mayor plays the city game (budget, repairs, weeks). */
export type Role = 'resident' | 'mayor'

/** The "info views": each one recolors the 3D city to show a different layer of data. */
export type InfoView = 'overview' | 'issues' | 'places' | 'buildings' | 'accessibility'

export type IssueCategory =
  | 'streetlight'
  | 'road'
  | 'trash'
  | 'greenery'
  | 'playground'
  | 'water'
  | 'traffic'
  | 'other'

export type IssueStatus = 'new' | 'in_progress' | 'fixed'

export interface Issue {
  id: string
  category: IssueCategory
  lat: number
  lon: number
  status: IssueStatus
  votes: number
  /** ISO date string */
  createdAt: string
  /** Small JPEG as a data URL, or null */
  photo: string | null
  /** The resident's own words about the problem (optional, at most NOTE_MAX characters) */
  note?: string
  /** True for the sample reports shipped with the app */
  demo?: boolean
}

export type NewIssue = Pick<Issue, 'category' | 'lat' | 'lon' | 'photo' | 'note'>

/** Longest description a resident can write. */
export const NOTE_MAX = 280

export type PlaceKind = 'playground' | 'park' | 'bus_stop' | 'school' | 'health' | 'culture' | 'sport'

/** A real place in Dobrich from OpenStreetMap (see scripts/fetch-places.mjs). */
export interface Place {
  id: string
  kind: PlaceKind
  name: string | null
  nameEn: string | null
  lat: number
  lon: number
  /** OpenStreetMap wheelchair tag: yes / limited / no, or null when unknown */
  wheelchair: string | null
}
