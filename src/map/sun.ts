import { CITY } from '../config'

// Solar position for Dobrich: the live lighting, the sun on the 3D city and the building shadows.

const RAD = Math.PI / 180
const DAY_MS = 86_400_000
const J1970 = 2_440_588
const J2000 = 2_451_545
const OBLIQUITY = RAD * 23.4397

/** Sun azimuth (degrees clockwise from north) and altitude (degrees above the horizon). */
export function sunPosition(date: Date, lat = CITY.center[1], lon = CITY.center[0]) {
  const d = date.getTime() / DAY_MS - 0.5 + J1970 - J2000
  const m = RAD * (357.5291 + 0.98560028 * d)
  const c = RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m))
  const l = m + c + RAD * 102.9372 + Math.PI
  const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(l))
  const ra = Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY), Math.cos(l))
  const h = RAD * (280.16 + 360.9856235 * d) + RAD * lon - ra
  const phi = RAD * lat
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h))
  // Measured from south towards west; turned into a compass bearing.
  const fromSouth = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi))
  return { azimuth: (fromSouth / RAD + 180 + 360) % 360, altitude: altitude / RAD }
}

export type Moment = 'dawn' | 'day' | 'dusk' | 'night'

/**
 * Today's moment for a fixed time of day: just after sunrise, solar noon, the last golden light
 * before sunset, or 21:00. Found by stepping through the day, so it follows the season.
 */
export function momentOf(moment: Moment, now = new Date()): Date {
  const at = (minutes: number) => {
    const d = new Date(now)
    d.setHours(0, minutes, 0, 0)
    return d
  }
  if (moment === 'night') return at(21 * 60)
  let best = at(12 * 60)
  let bestAlt = -90
  for (let m = 4 * 60; m <= 21 * 60; m += 5) {
    const d = at(m)
    const alt = sunPosition(d).altitude
    if (moment === 'day' && alt > bestAlt) {
      best = d
      bestAlt = alt
    }
    if (moment === 'dawn' && alt >= 4) return d
    if (moment === 'dusk' && m >= 12 * 60 && alt < 3) return d
  }
  return best
}
