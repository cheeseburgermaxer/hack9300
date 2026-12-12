// Multiplayer rules shared by the Worker and the client: the budget debate's areas, seasons and
// real-weather effects, and the players' badges. Plain data and functions, easy to tweak.

import type { IssueCategory } from '../types'

// ---------- Budget debate ----------

/** Areas residents can put first in the term's budget debate. */
export type BudgetArea = 'roads' | 'parks' | 'lights' | 'water' | 'clean'
export const BUDGET_AREAS: Record<BudgetArea, IssueCategory[]> = {
  roads: ['road', 'traffic'],
  parks: ['greenery', 'playground'],
  lights: ['streetlight'],
  water: ['water'],
  clean: ['trash', 'other'],
}
export const isBudgetArea = (value: unknown): value is BudgetArea => typeof value === 'string' && Object.hasOwn(BUDGET_AREAS, value)
/** The debate closes when the mayor ends this week of the term. */
export const DEBATE_WEEKS = 2
/** Repairs in the winning area cost this much less for the rest of the term. */
export const DEBATE_DISCOUNT = 0.25
export const areaOf = (category: IssueCategory): BudgetArea =>
  (Object.keys(BUDGET_AREAS) as BudgetArea[]).find((area) => BUDGET_AREAS[area].includes(category)) ?? 'clean'

// ---------- Seasons and weather ----------

export type Season = 'winter' | 'spring' | 'summer' | 'autumn'

/** The season in Dobrich on a given day (by the month in Bulgaria). */
export function seasonAt(time: number): Season {
  const month = Number(new Intl.DateTimeFormat('en-GB', { month: 'numeric', timeZone: 'Europe/Sofia' }).format(time))
  return month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn'
}

/** Reports a season brings on top of the usual ones, every week. */
export const SEASON_REPORTS: Record<Season, IssueCategory[]> = {
  winter: ['road', 'streetlight'],
  spring: ['greenery', 'water'],
  summer: ['trash', 'playground'],
  autumn: ['greenery', 'water'],
}

export type WeatherKind = 'snow' | 'ice' | 'storm' | 'rain' | 'heat' | 'calm'

export interface WeatherNow {
  at: number
  temperature: number
  code: number
  wind: number
}

/** Turns Open-Meteo's weather code and temperature into what matters for the city. */
export function weatherKind(w: Pick<WeatherNow, 'code' | 'temperature' | 'wind'>): WeatherKind {
  const { code, temperature, wind } = w
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code === 56 || code === 57 || code === 66 || code === 67 || temperature <= -2) return 'ice'
  if (code >= 95 || wind >= 60) return 'storm'
  if (code === 63 || code === 65 || code === 81 || code === 82) return 'rain'
  if (temperature >= 32) return 'heat'
  return 'calm'
}

/** What a week of this weather does to the city: extra reports and a cost for the crews. */
export const WEATHER_EFFECTS: Record<WeatherKind, { reports: IssueCategory[]; cost: number }> = {
  snow: { reports: ['road', 'road'], cost: 600 },
  ice: { reports: ['road', 'water'], cost: 300 },
  storm: { reports: ['greenery', 'streetlight'], cost: 400 },
  rain: { reports: ['water', 'water'], cost: 0 },
  heat: { reports: ['greenery', 'water'], cost: 0 },
  calm: { reports: [], cost: 0 },
}

// ---------- Badges ----------

export type BadgeId = 'firstVote' | 'streak5' | 'reporter' | 'reportFixed' | 'priorityWon' | 'kingmaker' | 'elected' | 'fullTerm' | 'surveyor' | 'debater'
export const BADGES: BadgeId[] = ['firstVote', 'streak5', 'reporter', 'reportFixed', 'priorityWon', 'kingmaker', 'elected', 'fullTerm', 'surveyor', 'debater']
export const BADGE_ICONS: Record<BadgeId, string> = {
  firstVote: '🗳️',
  streak5: '🔥',
  reporter: '📣',
  reportFixed: '🛠️',
  priorityWon: '🎯',
  kingmaker: '👑',
  elected: '🏛️',
  fullTerm: '🎖️',
  surveyor: '📋',
  debater: '💶',
}

/** A repair's price after the budget debate's discount (the same rounding as the server). */
export const debatePrice = (cost: number, category: IssueCategory, result: BudgetArea | null) =>
  cost - (result && areaOf(category) === result ? Math.round(cost * DEBATE_DISCOUNT) : 0)
