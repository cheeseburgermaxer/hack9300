import type { Feature, FeatureCollection, Position } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'

// Pitched roofs for houses. The map tiles only have flat outlines and a height, so for every
// small, low building in view we stack four shrinking slabs on top: from a distance this reads
// as a hipped roof of weathered terracotta tiles, as on the satellite photo.
// They are made from the tile shapes, so they sit exactly on the walls.

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const STEPS = [
  { scale: 0.92, rise: 0.7, color: '#a85a44' },
  { scale: 0.7, rise: 0.7, color: '#9c513c' },
  { scale: 0.46, rise: 0.6, color: '#8f4835' },
  { scale: 0.22, rise: 0.5, color: '#834130' },
]
const MAX_HOUSES = 2500

export function houseRoofs(map: MapLibreMap): FeatureCollection {
  if (map.getZoom() < 15.5) return EMPTY
  const bounds = map.getBounds()
  const seen = new Set<string>()
  const features: Feature[] = []
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'building' })) {
    const height = Number(f.properties?.render_height) || 6
    // Houses only: low buildings, but not garages and sheds.
    if (height < 4 || height >= 9 || Number(f.properties?.render_min_height) > 0) continue
    const g = f.geometry
    const polygons: Position[][] = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : []
    for (const ring of polygons) {
      if (!ring || ring.length < 4) continue
      const [lon, lat] = ring[0]
      if (!bounds.contains([lon, lat])) continue
      // The same building can come from two tiles.
      const key = `${lon.toFixed(6)},${lat.toFixed(6)}`
      if (seen.has(key)) continue
      seen.add(key)
      const area = ringArea(ring)
      if (area < 25 || area > 400) continue
      const pts = ring.slice(0, -1)
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
      const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
      let base = height + 0.3
      for (const step of STEPS) {
        const scaled = ring.map(([x, y]) => [cx + (x - cx) * step.scale, cy + (y - cy) * step.scale])
        features.push({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [scaled] },
          properties: { base, top: base + step.rise, color: step.color },
        })
        base += step.rise
      }
      if (seen.size >= MAX_HOUSES) return { type: 'FeatureCollection', features }
    }
  }
  return { type: 'FeatureCollection', features }
}

function ringArea(ring: Position[]) {
  const mx = 111_320 * Math.cos((ring[0][1] * Math.PI) / 180)
  const my = 110_540
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * mx * ring[i + 1][1] * my - ring[i + 1][0] * mx * ring[i][1] * my
  }
  return Math.abs(sum / 2)
}
