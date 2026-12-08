import type { Feature, FeatureCollection, Position } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { buildingHeight } from './heights'

// The tiles give us the walls and their height. A few shallow slabs with a ridge along
// the footprint's long direction give small buildings the silhouette of a hipped roof.

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const MAX_HOUSES = 700
const METERS_PER_LATITUDE = 110_540
const TILE_COLORS = ['#7f5244', '#8a5a4d', '#6f4a3e', '#93604f']
const TILE_STEPS = [
  { inset: 0, top: 0.29, shade: 0.92 },
  { inset: 0.15, top: 0.56, shade: 0.96 },
  { inset: 0.3, top: 0.81, shade: 0.98 },
  { inset: 0.45, top: 1, shade: 1 },
]
const METAL_STEPS = [
  { inset: 0, top: 0.36, shade: 0.93 },
  { inset: 0.21, top: 0.72, shade: 0.97 },
  { inset: 0.42, top: 1, shade: 1 },
]

export function houseRoofs(map: MapLibreMap): FeatureCollection {
  if (map.getZoom() < 15.5) return EMPTY
  const bounds = map.getBounds()
  const seen = new Set<string>()
  const features: Feature[] = []
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'building' })) {
    const height = buildingHeight(f.properties, f.id)
    // Houses only: low buildings, but not garages and sheds.
    if (height < 4 || height >= 9 || Number(f.properties?.render_min_height) > 0) continue
    const g = f.geometry
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
    for (const polygon of polygons) {
      const ring = polygon[0]
      if (!ring || ring.length < 4) continue
      const [lon, lat] = ring[0]
      if (!bounds.contains([lon, lat])) continue
      // The same building can come from two tiles.
      const key = `${lon.toFixed(6)},${lat.toFixed(6)}`
      if (seen.has(key)) continue
      if (!addRoof(features, polygon, height + 0.3, String(f.id ?? key))) continue
      seen.add(key)
      if (seen.size >= MAX_HOUSES) return { type: 'FeatureCollection', features }
    }
  }
  return { type: 'FeatureCollection', features }
}

function addRoof(features: Feature[], polygon: Position[][], eave: number, key: string) {
  const [lon, lat] = polygon[0][0]
  const mx = 111_320 * Math.cos(lat * Math.PI / 180)
  let area = 0
  let prevX = 0
  let prevY = 0
  let longest = 0
  let dx = 0
  let dy = 0
  for (const [lng, latitude] of polygon[0]) {
    const x = (lng - lon) * mx
    const y = (latitude - lat) * METERS_PER_LATITUDE
    area += prevX * y - x * prevY
    const edgeX = x - prevX
    const edgeY = y - prevY
    const distance = edgeX * edgeX + edgeY * edgeY
    if (distance > longest) {
      longest = distance
      dx = edgeX
      dy = edgeY
    }
    prevX = x
    prevY = y
  }
  area = Math.abs(area) / 2
  if (area < 25 || area > 400) return false

  // Measure along the longest wall so rotated houses get the same pitch as aligned ones.
  const cos = dx / Math.sqrt(longest)
  const sin = dy / Math.sqrt(longest)
  const projected = polygon.map((ring) => ring.map(([lng, latitude]) => {
    const x = (lng - lon) * mx
    const y = (latitude - lat) * METERS_PER_LATITUDE
    return [x * cos + y * sin, y * cos - x * sin]
  }))
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const [u, v] of projected[0]) {
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minV = Math.min(minV, v)
    maxV = Math.max(maxV, v)
  }
  const spanU = maxU - minU
  const spanV = maxV - minV
  const centerU = (minU + maxU) / 2
  const centerV = (minV + maxV) / 2
  const width = Math.min(spanU, spanV)

  let hash = 2166136261
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619)
  hash = (hash ^ (hash >>> 16)) >>> 0
  const metal = hash % 13 === 0
  const color = metal ? '#5d5a55' : TILE_COLORS[hash % TILE_COLORS.length]
  const rise = Math.min(2.8, width * (metal ? 0.18 : 0.25))
  let base = eave
  for (const step of metal ? METAL_STEPS : TILE_STEPS) {
    // The same inset in meters on all sides leaves a long, narrow ridge on longer homes.
    const scaleU = 1 - 2 * step.inset * width / spanU
    const scaleV = 1 - 2 * step.inset * width / spanV
    const coordinates = step.inset === 0 ? polygon : projected.map((ring) => ring.map(([u, v]) => {
      const x = centerU + (u - centerU) * scaleU
      const y = centerV + (v - centerV) * scaleV
      return [lon + (x * cos - y * sin) / mx, lat + (x * sin + y * cos) / METERS_PER_LATITUDE]
    }))
    const top = eave + rise * step.top
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates },
      properties: { base, top, color: shade(color, step.shade) },
    })
    base = top
  }
  return true
}

function shade(color: string, factor: number) {
  if (factor === 1) return color
  const rgb = Number.parseInt(color.slice(1), 16)
  const r = Math.round((rgb >> 16) * factor)
  const g = Math.round(((rgb >> 8) & 255) * factor)
  const b = Math.round((rgb & 255) * factor)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}
