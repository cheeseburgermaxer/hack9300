import type { Feature, Point, Position } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap, MapSourceDataEvent } from 'maplibre-gl'

// Traffic and lamp styling adapted from the living-city-map branch.
const ROADS = new Set(['primary', 'secondary', 'tertiary', 'trunk', 'minor'])
const MIN_ZOOM = 14
const TRAFFIC_INTERVAL = 100
const LAMP_SPACING = 34
const KX = 111_320 * Math.cos(43.57 * Math.PI / 180)
const KY = 110_540
const CAR_COLOR: ['get', string] = ['get', 'color']
const LAYERS = ['cars-glow', 'lamps-glow', 'lamps', 'cars']

interface Road {
  points: Position[]
  metres: number[]
  length: number
  major: boolean
}

interface Car {
  road: Road
  distance: number
  speed: number
}

function roadFrom(points: Position[], major: boolean): Road | null {
  const metres = [0]
  for (let i = 1; i < points.length; i++) {
    const dx = (points[i][0] - points[i - 1][0]) * KX
    const dy = (points[i][1] - points[i - 1][1]) * KY
    metres.push(metres[i - 1] + Math.hypot(dx, dy))
  }
  const length = metres[metres.length - 1]
  return length > 50 ? { points, metres, length, major } : null
}

function pointAt(road: Road, distance: number, lane: number): Position {
  let i = 1
  while (i < road.metres.length - 1 && road.metres[i] < distance) i++
  const a = road.points[i - 1], b = road.points[i]
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const length = road.metres[i] - road.metres[i - 1] || 1
  const along = (distance - road.metres[i - 1]) / length
  return [a[0] + dx * along + dy * KY * lane / (length * KX), a[1] + dy * along - dx * KX * lane / (length * KY)]
}

function point(coordinates: Position, properties = {}): Feature<Point> {
  return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties }
}

function addLayers(map: MapLibreMap) {
  for (const id of ['cars', 'street-lamps']) map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const before = map.getLayer('city-3d') ? 'city-3d' : 'road-labels'
  map.addLayer({
    id: 'cars-glow', type: 'circle', source: 'cars', minzoom: MIN_ZOOM,
    paint: {
      'circle-color': CAR_COLOR,
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 5, 17, 15, 19, 34],
      'circle-blur': 1, 'circle-opacity': 0, 'circle-pitch-alignment': 'map',
    },
  }, before)
  map.addLayer({
    id: 'lamps-glow', type: 'circle', source: 'street-lamps', minzoom: MIN_ZOOM,
    paint: {
      'circle-color': '#ffb259',
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 6, 17, 22, 19, 60],
      'circle-blur': 1, 'circle-opacity': 0, 'circle-pitch-alignment': 'map',
    },
  }, before)
  map.addLayer({
    id: 'lamps', type: 'circle', source: 'street-lamps', minzoom: MIN_ZOOM + 0.6,
    paint: {
      'circle-color': '#fff1cf',
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM + 0.6, 0.8, 17, 1.8, 19, 4],
      'circle-blur': 0.4, 'circle-opacity': 0,
    },
  }, before)
  map.addLayer({
    id: 'cars', type: 'circle', source: 'cars', minzoom: MIN_ZOOM,
    paint: {
      'circle-color': CAR_COLOR,
      'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'], MIN_ZOOM, 1.8, 17, 3.8, 19, 8],
      'circle-blur': 0.2, 'circle-opacity': 0, 'circle-pitch-alignment': 'map',
    },
  }, before)
}

function collectRoads(map: MapLibreMap) {
  if (map.getZoom() < MIN_ZOOM) return []
  const roads: Road[] = []
  const seen = new Set<string>()
  for (const feature of map.queryRenderedFeatures({ layers: ['roads-major', 'roads-minor'] })) {
    const kind = String(feature.properties.class)
    if (!ROADS.has(kind)) continue
    const geometry = feature.geometry
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []
    for (const line of lines) {
      if (line.length < 2) continue
      const a = line[0].join(','), b = line[line.length - 1].join(',')
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      if (seen.has(key)) continue
      seen.add(key)
      const road = roadFrom(line, kind !== 'minor')
      if (road) roads.push(road)
    }
  }
  return roads.sort((a, b) => Number(b.major) - Number(a.major) || b.length - a.length).slice(0, 600)
}

export function startNightAmbience(map: MapLibreMap, night: number, animate: boolean) {
  addLayers(map)
  const carsSource = map.getSource<GeoJSONSource>('cars')!
  const lampsSource = map.getSource<GeoJSONSource>('street-lamps')!
  let roads: Road[] = []
  let cars: Car[] = []
  let collectTimer: ReturnType<typeof setTimeout> | undefined
  let trafficTimer: ReturnType<typeof setInterval> | undefined
  let lastFrame = 0
  let light = -1

  const newCar = (): Car => {
    const road = roads[Math.floor(Math.random() ** 1.6 * roads.length)]
    const speed = (road.major ? 9 : 5) + Math.random() * (road.major ? 7 : 3)
    return { road, distance: Math.random() * road.length, speed: Math.random() < 0.5 ? speed : -speed }
  }

  const drawCars = (seconds: number) => {
    const features = cars.map((car, index) => {
      car.distance += car.speed * seconds
      if (car.distance < 0 || car.distance > car.road.length) car = cars[index] = newCar()
      const forward = car.speed > 0
      const lane = (car.road.major ? 2.6 : 1.2) * (forward ? 1 : -1)
      return point(pointAt(car.road, car.distance, lane), { color: forward ? '#fff0c8' : '#ff3b2a' })
    })
    carsSource.setData({ type: 'FeatureCollection', features })
  }

  const pause = () => {
    clearInterval(trafficTimer)
    clearTimeout(collectTimer)
  }

  const collect = () => {
    if (document.hidden || map.isMoving()) return
    roads = collectRoads(map)
    const lamps: Feature<Point>[] = []
    for (const road of roads) {
      const side = road.major ? 7 : 4.5
      for (let d = LAMP_SPACING / 2, i = 0; d < road.length && lamps.length < 2600; d += LAMP_SPACING, i++) {
        lamps.push(point(pointAt(road, d, i % 2 ? side : -side)))
      }
    }
    lampsSource.setData({ type: 'FeatureCollection', features: lamps })
    cars = Array.from({ length: Math.min(170, Math.ceil(roads.length * 0.55)) }, newCar)
    drawCars(0)
    if (!animate || !cars.length) return
    lastFrame = performance.now()
    trafficTimer = setInterval(() => {
      if (!carsSource.loaded()) return
      const now = performance.now()
      drawCars(Math.min(0.2, (now - lastFrame) / 1000))
      lastFrame = now
    }, TRAFFIC_INTERVAL)
  }

  const scheduleCollect = () => {
    pause()
    if (!document.hidden) collectTimer = setTimeout(collect, 180)
  }
  const onSourceData = (event: MapSourceDataEvent) => {
    if (event.sourceId === 'omt' && event.sourceDataType === 'content' && !map.isMoving()) scheduleCollect()
  }
  const setLook = (value: number) => {
    const level = Math.round(value * 20) / 20
    if (level === light) return
    light = level
    map.setPaintProperty('lamps-glow', 'circle-opacity', 0.55 * level)
    map.setPaintProperty('lamps', 'circle-opacity', level)
    map.setPaintProperty('cars-glow', 'circle-opacity', ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, 0.7 * level])
    map.setPaintProperty('cars', 'circle-opacity', ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, level])
  }
  setLook(night)
  map.on('movestart', pause)
  map.on('moveend', scheduleCollect)
  map.on('sourcedata', onSourceData)
  document.addEventListener('visibilitychange', scheduleCollect)
  scheduleCollect()

  return {
    setLook,
    stop(removeLayers: boolean) {
      pause()
      map.off('movestart', pause)
      map.off('moveend', scheduleCollect)
      map.off('sourcedata', onSourceData)
      document.removeEventListener('visibilitychange', scheduleCollect)
      if (!removeLayers) return
      for (const id of LAYERS) map.removeLayer(id)
      map.removeSource('cars')
      map.removeSource('street-lamps')
    },
  }
}
