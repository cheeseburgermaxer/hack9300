import type { LightSpecification, SkySpecification } from 'maplibre-gl'
import { CITY } from '../config'

// The real sky over Dobrich. The sun's position is computed for the current moment (the classic
// low-precision astronomy formulas, good to a fraction of a degree), and the map's sky, light,
// photo grade, street lamps and shadows follow it: bright winter noon, golden hour, blue hour, night.
//
// For demos, "?hour=21" (or "?hour=7.5") in the address shows that hour of today instead.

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

/** The moment the map shows: now, or the "?hour=" override for demos. */
export function lookDate(now = new Date()) {
  try {
    const raw = new URLSearchParams(window.location.search).get('hour')
    const hour = raw === null ? Number.NaN : Number(raw)
    if (Number.isFinite(hour) && hour >= 0 && hour < 24) {
      const d = new Date(now)
      d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0)
      return d
    }
  } catch {
    // No override.
  }
  return now
}

export type Moment = 'dawn' | 'day' | 'dusk' | 'night'

/**
 * Today's moment for a photo: just after sunrise, solar noon, the last golden light before
 * sunset, or 21:00. Found by stepping through the day, so it follows the season.
 */
export function photoMoment(moment: Moment, now = new Date()): Date {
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

interface Key {
  alt: number
  sky: string
  horizon: string
  fog: string
  light: string
  intensity: number
  /** Brightest the aerial photo may be (overview) */
  photo: number
  /** Photo saturation */
  saturation: number
  /** How much the street lamps and car lights glow, 0–1 */
  lamps: number
  /** How dark the building shadows are, 0–1 */
  shadow: number
}

// Looks at key sun heights; everything in between is blended.
const KEYS: Key[] = [
  { alt: -18, sky: '#060912', horizon: '#141b2c', fog: '#0a0d16', light: '#d3d9e8', intensity: 0.3, photo: 0.3, saturation: -0.55, lamps: 1, shadow: 0 },
  { alt: -7, sky: '#121b33', horizon: '#3b3552', fog: '#1a1a2a', light: '#dcd6e2', intensity: 0.32, photo: 0.42, saturation: -0.45, lamps: 1, shadow: 0 },
  { alt: -1, sky: '#2a3a66', horizon: '#d9845a', fog: '#3b2d38', light: '#e8a07a', intensity: 0.45, photo: 0.6, saturation: -0.3, lamps: 0.75, shadow: 0.35 },
  { alt: 7, sky: '#5a7db6', horizon: '#f0bf8c', fog: '#8d8793', light: '#ffd5a0', intensity: 0.52, photo: 0.84, saturation: -0.12, lamps: 0.12, shadow: 0.8 },
  { alt: 22, sky: '#6c9cd6', horizon: '#d6e4f0', fog: '#bccbd9', light: '#fff5e6', intensity: 0.6, photo: 0.98, saturation: -0.03, lamps: 0, shadow: 1 },
]

export type Phase = 'night' | 'twilight' | 'golden' | 'day'

export interface SkyLook {
  phase: Phase
  azimuth: number
  altitude: number
  sky: SkySpecification
  light: LightSpecification
  photo: number
  saturation: number
  lamps: number
  shadow: number
  /** Overcast: flat light, grey sky, faint shadows */
  overcast: boolean
  /** Dark enough for lit windows and night colours (the sun more than 3° below the horizon) */
  night: boolean
}

export function skyLook(date: Date, overcast = false): SkyLook {
  const { azimuth, altitude } = sunPosition(date)
  const k = blend(altitude)
  const grey = overcast ? 0.55 : 0
  const sky = mix(k.sky, '#7d8794', grey * (k.lamps < 0.5 ? 1 : 0.4))
  const horizon = mix(k.horizon, '#a9b0b8', grey * (k.lamps < 0.5 ? 1 : 0.4))
  const fog = mix(k.fog, '#8e959e', grey * (k.lamps < 0.5 ? 1 : 0.4))
  // At night the light comes from a high, cool "moon"; by day from the real sun (never flat on the ground).
  const night = altitude < -4
  const lightAz = night ? 200 : azimuth
  const polar = night ? 45 : 90 - Math.max(12, Math.min(70, altitude))
  return {
    phase: altitude < -6 ? 'night' : altitude < 2 ? 'twilight' : altitude < 12 ? 'golden' : 'day',
    azimuth,
    altitude,
    sky: {
      'sky-color': sky,
      'horizon-color': horizon,
      'fog-color': fog,
      'sky-horizon-blend': overcast ? 0.8 : 0.5,
      'horizon-fog-blend': 0.55,
      'fog-ground-blend': overcast ? 0.6 : 0.8,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 0.6],
    },
    light: {
      anchor: 'map',
      color: overcast ? mix(k.light, '#e4e8ee', 0.6) : k.light,
      intensity: k.intensity * (overcast ? 0.75 : 1),
      position: [1.5, lightAz, polar],
    },
    photo: k.photo * (overcast ? 0.9 : 1),
    saturation: k.saturation - (overcast ? 0.15 : 0),
    lamps: overcast ? Math.min(1, k.lamps + 0.1) : k.lamps,
    shadow: k.shadow * (overcast ? 0.25 : 1),
    overcast,
    night: altitude < -3,
  }
}

function blend(alt: number): Key {
  if (alt <= KEYS[0].alt) return KEYS[0]
  const last = KEYS[KEYS.length - 1]
  if (alt >= last.alt) return last
  const i = KEYS.findIndex((k) => k.alt > alt)
  const a = KEYS[i - 1]
  const b = KEYS[i]
  const t = (alt - a.alt) / (b.alt - a.alt)
  const n = (x: number, y: number) => x + (y - x) * t
  return {
    alt,
    sky: mix(a.sky, b.sky, t),
    horizon: mix(a.horizon, b.horizon, t),
    fog: mix(a.fog, b.fog, t),
    light: mix(a.light, b.light, t),
    intensity: n(a.intensity, b.intensity),
    photo: n(a.photo, b.photo),
    saturation: n(a.saturation, b.saturation),
    lamps: n(a.lamps, b.lamps),
    shadow: n(a.shadow, b.shadow),
  }
}

/** Blends two "#rrggbb" colours. */
function mix(a: string, b: string, t: number) {
  const pa = Number.parseInt(a.slice(1), 16)
  const pb = Number.parseInt(b.slice(1), 16)
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) + ((((pb >> shift) & 255) - ((pa >> shift) & 255)) * t))
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`
}
