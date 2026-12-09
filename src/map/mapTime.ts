import { momentOf, sunPosition } from './sun'

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night'
export type MapTime = 'live' | TimeOfDay

const PREVIEW_NIGHT: Record<TimeOfDay, number> = { dawn: 0.32, day: 0, dusk: 0.63, night: 1 }

/** Match Dobrich's solar altitude in live mode and use fixed lighting for previews. */
export function nightForMapTime(time: MapTime, date = new Date()) {
  if (time !== 'live') return PREVIEW_NIGHT[time]
  const { altitude } = sunPosition(date)
  const night = Math.min(1, Math.max(0, (6 - altitude) / 18))
  return Math.round(night * 100) / 100
}

/** Where the sun stands for the map's time: now in live mode, a typical moment of today for previews. */
export function sunForMapTime(time: MapTime, date = new Date()) {
  return sunPosition(time === 'live' ? date : momentOf(time, date))
}
