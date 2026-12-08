import type { Feature, FeatureCollection, Position } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { buildingHeight } from './heights'

// Building shadows on the ground. MapLibre cannot cast shadows, so for every building in view we
// draw its shadow ourselves: the outline of the footprint swept along the sunlight, as far as the
// building's height throws it (long in the low winter sun, short at noon in summer).
// Rebuilt when the camera settles or the sun moves; drawn under the buildings, over the streets.

const KX = 111_320 * Math.cos((43.57 * Math.PI) / 180)
const KY = 110_540
const MAX_BUILDINGS = 3500
const MIN_ZOOM = 14.6
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

export const SHADOW_LAYER = 'building-shadows'

export function addShadowLayer(map: MapLibreMap, before?: string) {
  if (map.getLayer(SHADOW_LAYER)) return
  map.addSource(SHADOW_LAYER, { type: 'geojson', data: EMPTY })
  map.addLayer({
    id: SHADOW_LAYER,
    type: 'fill',
    source: SHADOW_LAYER,
    minzoom: MIN_ZOOM,
    paint: {
      'fill-color': '#05070d',
      'fill-opacity': ['interpolate', ['linear'], ['zoom'], MIN_ZOOM, 0, MIN_ZOOM + 0.5, 0.34],
      'fill-antialias': true,
    },
  }, before)
}

/** Shadows for the buildings in view, for a sun at `azimuth` (compass degrees) and `altitude` (degrees). */
export function shadowData(map: MapLibreMap, azimuth: number, altitude: number): FeatureCollection {
  if (map.getZoom() < MIN_ZOOM || altitude < 3) return EMPTY
  // A shadow falls away from the sun. Below ~10° it would cross half the city, so it is capped.
  const length = 1 / Math.tan(Math.max(10, altitude) * (Math.PI / 180))
  const away = ((azimuth + 180) * Math.PI) / 180
  const ux = Math.sin(away) / KX
  const uy = Math.cos(away) / KY
  const b = map.getBounds()
  const pad = 0.004
  const seen = new Set<string>()
  const features: Feature[] = []
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'building' })) {
    if (features.length >= MAX_BUILDINGS) break
    const height = buildingHeight(f.properties, f.id)
    const base = Number(f.properties?.render_min_height) || 0
    if (height - base < 2.5 || base > 0) continue
    const g = f.geometry
    const rings: Position[][] = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : []
    for (const ring of rings) {
      if (!ring || ring.length < 4) continue
      const [x0, y0] = ring[0]
      if (x0 < b.getWest() - pad || x0 > b.getEast() + pad || y0 < b.getSouth() - pad || y0 > b.getNorth() + pad) continue
      // The same building comes from more than one tile; keep it once.
      const key = `${x0.toFixed(6)},${y0.toFixed(6)},${ring.length}`
      if (seen.has(key)) continue
      seen.add(key)
      // Houses get pitched roofs about 3 m tall (houseRoofs.ts): their shadow reaches a little further.
      const h = height + (height >= 4 && height < 9 ? 2 : 0)
      const dx = ux * h * length
      const dy = uy * h * length
      const pts = ring.slice(0, -1)
      const hull = convexHull([...pts, ...pts.map(([x, y]) => [x + dx, y + dy])])
      if (hull.length < 3) continue
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...hull, hull[0]]] }, properties: {} })
    }
  }
  return { type: 'FeatureCollection', features }
}

export function updateShadows(map: MapLibreMap, azimuth: number, altitude: number) {
  map.getSource<GeoJSONSource>(SHADOW_LAYER)?.setData(shadowData(map, azimuth, altitude))
}

/** Andrew's monotone chain: the convex outline around a set of points. */
function convexHull(points: Position[]): Position[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: Position, a: Position, b: Position) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: Position[] = []
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop()
    lower.push(pt)
  }
  const upper: Position[] = []
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop()
    upper.push(pt)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}
