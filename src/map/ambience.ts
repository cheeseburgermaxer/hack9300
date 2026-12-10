import type { Feature, FeatureCollection, Position } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { isCalm, subscribeMotion } from '../motion'

// The city breathes: little cars drive along the real roads in view. Warm headlights one way,
// red tail lights the other. Roads come from the base map's own vector tiles; the cars are a
// small GeoJSON source moved 15 times a second. Every move redraws the whole map (about 1.6
// redraws per move, as the data comes back from MapLibre's worker), so the rate stays low, the cars
// wait while the camera moves (the map is redrawn then anyway) and stop while a menu covers the map.

const ROADS = ['primary', 'secondary', 'tertiary', 'trunk', 'minor']
const FPS = 15
const MIN_ZOOM = 14
const MAX_CARS = 170
const KX = 111_320 * Math.cos((43.57 * Math.PI) / 180)
const KY = 110_540

interface Road {
  pts: Position[]
  /** Distance from the start to each point, in metres */
  at: number[]
  length: number
  major: boolean
}

interface Car {
  road: Road
  d: number
  /** Metres per second; negative drives the road backwards */
  v: number
  /** Sideways shift in metres, so the two directions use their own lane */
  lane: number
  /** Paint colour, seen by day */
  body: string
}

// What Bulgarian traffic looks like from above: mostly white, silver, grey and black.
const BODIES = ['#e4e6e9', '#d9dde2', '#1d2026', '#8a9099', '#5b6470', '#b9bec5', '#7a1f1f', '#23345a', '#e6e2d6', '#2d3a2f']
const LAMP_EVERY = 34

function toRoad(pts: Position[], major: boolean): Road | null {
  if (pts.length < 2) return null
  const at = [0]
  for (let i = 1; i < pts.length; i++) {
    const dx = (pts[i][0] - pts[i - 1][0]) * KX
    const dy = (pts[i][1] - pts[i - 1][1]) * KY
    at.push(at[i - 1] + Math.hypot(dx, dy))
  }
  const length = at[at.length - 1]
  return length > 50 ? { pts, at, length, major } : null
}

/** A point `d` metres along the road, moved `lane` metres to its right. */
function pointAt(r: Road, d: number, lane: number): Position {
  let first = 1, last = r.at.length - 1
  while (first < last) {
    const middle = (first + last) >>> 1
    if (r.at[middle] < d) first = middle + 1
    else last = middle
  }
  const i = first
  const a = r.pts[i - 1]
  const b = r.pts[i]
  const seg = r.at[i] - r.at[i - 1] || 1
  const t = Math.min(1, Math.max(0, (d - r.at[i - 1]) / seg))
  const dx = (b[0] - a[0]) * KX
  const dy = (b[1] - a[1]) * KY
  const len = Math.hypot(dx, dy) || 1
  // Right-hand normal of the segment, in degrees
  const nx = (dy / len) * lane / KX
  const ny = (-dx / len) * lane / KY
  return [a[0] + (b[0] - a[0]) * t + nx, a[1] + (b[1] - a[1]) * t + ny]
}

export interface Ambience {
  stop: () => void
  /** Freeze the traffic while something covers the map */
  setPaused: (paused: boolean) => void
  /** 0 by day … 1 at night: street lamps and car lights glow, cars show their paint by day */
  setLook: (lamps: number) => void
}

/** `before`: the layer the cars and lamps go under (labels and the 3D city stay on top). */
export function startAmbience(map: MapLibreMap, before?: string): Ambience {
  if (!map.getSource('cars')) map.addSource('cars', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const color: ['get', string] = ['get', 'color']
  // A soft pool of light under each car, then the light itself.
  map.addLayer({
    id: 'cars-glow',
    type: 'circle',
    source: 'cars',
    minzoom: MIN_ZOOM,
    paint: {
      'circle-color': color,
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 5, 17, 15, 19, 34],
      'circle-blur': 1,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, 0.7],
      'circle-pitch-alignment': 'map',
    },
  }, before)
  // Street lamps along the roads, lit from dusk to dawn: a warm pool on the ground and a bright point.
  if (!map.getSource('street-lamps')) map.addSource('street-lamps', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  map.addLayer({
    id: 'lamps-glow',
    type: 'circle',
    source: 'street-lamps',
    minzoom: MIN_ZOOM,
    layout: { visibility: 'none' },
    paint: {
      'circle-color': '#ffb259',
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 4.5, 17, 16, 19, 44],
      'circle-blur': 1,
      'circle-opacity': 0,
      'circle-pitch-alignment': 'map',
    },
  }, before)
  map.addLayer({
    id: 'lamps',
    type: 'circle',
    source: 'street-lamps',
    minzoom: MIN_ZOOM + 0.6,
    layout: { visibility: 'none' },
    paint: {
      'circle-color': '#fff1cf',
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM + 0.6, 0.8, 17, 1.8, 19, 4],
      'circle-blur': 0.4,
      'circle-opacity': 0,
    },
  }, before)
  map.addLayer({
    id: 'cars',
    type: 'circle',
    source: 'cars',
    minzoom: MIN_ZOOM,
    paint: {
      'circle-color': color,
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 1.8, 17, 3.8, 19, 8],
      'circle-blur': 0.2,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, 1],
      'circle-pitch-alignment': 'map',
    },
  }, before)

  let roads: Road[] = []
  let cars: Car[] = []
  const source = map.getSource<GeoJSONSource>('cars')
  let frame = 0
  let last = 0
  let paused = false
  const canAnimate = () => cars.length > 0 && !paused && !isCalm() && !document.hidden
  const syncAnimation = () => {
    if (!canAnimate()) {
      cancelAnimationFrame(frame)
      frame = 0
    } else if (!frame) {
      last = performance.now()
      frame = requestAnimationFrame(run)
    }
  }

  const spawn = (): Car | null => {
    if (!roads.length) return null
    // Main roads get most of the traffic.
    const road = roads[Math.floor(Math.random() ** 1.6 * roads.length)]
    const forward = Math.random() < 0.5
    const speed = (road.major ? 9 : 5) + Math.random() * (road.major ? 7 : 3)
    const body = BODIES[Math.floor(Math.random() * BODIES.length)]
    return { road, d: Math.random() * road.length, v: forward ? speed : -speed, lane: road.major ? 2.6 : 1.2, body }
  }

  /** A lamp every LAMP_EVERY metres, on alternating sides of the road. */
  const placeLamps = () => {
    const lamps: Feature[] = []
    for (const road of roads) {
      const side = road.major ? 7 : 4.5
      for (let d = LAMP_EVERY / 2, i = 0; d < road.length && lamps.length < 2600; d += LAMP_EVERY, i++) {
        lamps.push({ type: 'Feature', geometry: { type: 'Point', coordinates: pointAt(road, d, i % 2 ? side : -side) }, properties: {} })
      }
    }
    map.getSource<GeoJSONSource>('street-lamps')?.setData({ type: 'FeatureCollection', features: lamps })
  }

  /** Reads the roads in view from the loaded tiles and puts cars on them. */
  const collect = () => {
    if (map.getZoom() < MIN_ZOOM - 0.3) {
      if (!roads.length) return
      roads = []
      cars = []
      source?.setData({ type: 'FeatureCollection', features: [] })
      syncAnimation()
      return
    }
    const found: Road[] = []
    const features = map.querySourceFeatures('omt', {
      sourceLayer: 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ROADS]],
    })
    for (const f of features) {
      const major = f.properties?.class !== 'minor'
      const g = f.geometry
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
      for (const line of lines) {
        const road = toRoad(line, major)
        if (road) found.push(road)
      }
    }
    // Longest and main roads first: spawn() favours the start of this list.
    if (!found.length && !roads.length) return
    found.sort((a, b) => Number(b.major) - Number(a.major) || b.length - a.length)
    roads = found.slice(0, 600)
    placeLamps()
    const wanted = Math.min(MAX_CARS, Math.round(roads.length * 0.55))
    cars = []
    for (let i = 0; i < wanted; i++) {
      const car = spawn()
      if (car) cars.push(car)
    }
    if (!cars.length) source?.setData({ type: 'FeatureCollection', features: [] })
    syncAnimation()
  }

  let collectTimer = 0
  const scheduleCollect = () => {
    clearTimeout(collectTimer)
    collectTimer = window.setTimeout(collect, 250)
  }
  map.on('moveend', scheduleCollect)
  const collectWhenTilesArrive = () => {
    if (!roads.length && map.getZoom() >= MIN_ZOOM - 0.3) scheduleCollect()
  }
  map.on('idle', collectWhenTilesArrive)
  scheduleCollect()

  function run(now: number) {
    if (!canAnimate()) {
      frame = 0
      return
    }
    frame = requestAnimationFrame(run)
    const dt = (now - last) / 1000
    if (dt < 1 / FPS - 0.004) return
    last = now
    // While the camera moves the map redraws every frame already; new car data would only add
    // work for MapLibre's worker. The cars pick up where they were once it settles.
    if (map.isMoving()) return
    const step = Math.min(dt, 0.2)
    const features: Feature[] = []
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i]
      car.d += car.v * step
      if (car.d < 0 || car.d > car.road.length) {
        // Off the end of its road: a new car appears somewhere else.
        const next = spawn()
        if (next) cars[i] = next
        continue
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: pointAt(car.road, car.d, car.v > 0 ? car.lane : -car.lane) },
        properties: { color: car.v > 0 ? '#fff0c8' : '#ff3b2a', body: car.body },
      })
    }
    source?.setData({ type: 'FeatureCollection', features } satisfies FeatureCollection)
  }
  const unsubscribeMotion = subscribeMotion(syncAnimation)
  document.addEventListener('visibilitychange', syncAnimation)

  let lit = -1
  const setLook = (lamps: number) => {
    const level = Math.round(lamps * 20) / 20
    if (level === lit) return
    lit = level
    const on = level > 0.05
    for (const id of ['lamps-glow', 'lamps']) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    map.setPaintProperty('lamps-glow', 'circle-opacity', 0.3 * level)
    map.setPaintProperty('lamps', 'circle-opacity', level)
    // By night: headlights and tail lights with a glow. By day: just the cars, in their own colours.
    const night = level >= 0.4
    map.setPaintProperty('cars-glow', 'circle-opacity', night ? ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, 0.7 * level] : 0)
    map.setPaintProperty('cars', 'circle-color', night ? color : ['get', 'body'])
    map.setPaintProperty('cars', 'circle-blur', night ? 0.2 : 0.05)
    map.setPaintProperty('cars', 'circle-stroke-color', 'rgba(0, 0, 0, 0.45)')
    map.setPaintProperty('cars', 'circle-stroke-width', night ? 0 : 0.6)
  }

  return {
    setPaused: (value: boolean) => {
      if (paused === value) return
      paused = value
      syncAnimation()
    },
    stop: () => {
      cancelAnimationFrame(frame)
      clearTimeout(collectTimer)
      unsubscribeMotion()
      document.removeEventListener('visibilitychange', syncAnimation)
      map.off('moveend', scheduleCollect)
      map.off('idle', collectWhenTilesArrive)
    },
    setLook,
  }
}
