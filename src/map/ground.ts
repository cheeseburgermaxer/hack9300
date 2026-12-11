import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { graphicsSettings } from './graphics'

// The ground up close. The aerial photo of Dobrich stops at zoom 18 and turns soft beyond it,
// so in the 3D overview the map lays fine detail over it: asphalt streets with pavements and
// centre lines, paved footpaths, grass texture in parks, and a soft dark seam where walls meet
// the ground. These layers sit under the night tint, so the evening darkens them with the photo.

export const GROUND_LAYERS = ['ground-grass', 'ground-park', 'road-sidewalk', 'road-paving', 'road-asphalt', 'road-markings', 'building-ao']

// Widths in metres on the ground (Dobrich is at 43.6° N: 0.4326 m per pixel at zoom 18).
const M_PER_PX_18 = 0.4326
function metres(m: ExpressionSpecification | number): ExpressionSpecification {
  return ['interpolate', ['exponential', 2], ['zoom'], 14, ['*', m, 1 / M_PER_PX_18 / 16], 22, ['*', m, 16 / M_PER_PX_18]]
}
const ROAD_WIDTH: ExpressionSpecification = ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 15, 'secondary', 12.5, 'tertiary', 10, 'minor', 7.5, 'service', 4.5, 4.5]
const STREETS: ExpressionSpecification = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]]
const fadeIn = (max: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16, max]

export function groundLayers(): LayerSpecification[] {
  const layout = { visibility: 'none' as const }
  return [
    {
      id: 'ground-grass',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landcover',
      minzoom: 15,
      filter: ['==', ['get', 'class'], 'grass'],
      layout,
      paint: { 'fill-pattern': 'ground-grass', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.38] },
    },
    {
      id: 'ground-park',
      type: 'fill',
      source: 'omt',
      'source-layer': 'park',
      minzoom: 15,
      layout,
      paint: { 'fill-pattern': 'ground-grass', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.3] },
    },
    {
      id: 'road-sidewalk',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', STREETS, ['!=', ['get', 'class'], 'service']],
      layout: { ...layout, 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#a29c90', 'line-width': metres(['+', ROAD_WIDTH, 4.5]), 'line-opacity': fadeIn(0.85) },
    },
    {
      id: 'road-paving',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', ['==', ['get', 'class'], 'path'], ['in', ['get', 'subclass'], ['literal', ['pedestrian', 'footway', 'steps']]]],
      layout: { ...layout, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-pattern': 'ground-paving', 'line-width': metres(['match', ['get', 'subclass'], 'pedestrian', 6, 2.4]), 'line-opacity': fadeIn(0.9) },
    },
    {
      id: 'road-asphalt',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: STREETS,
      layout: { ...layout, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-pattern': 'ground-asphalt', 'line-width': metres(ROAD_WIDTH), 'line-opacity': fadeIn(0.94) },
    },
    {
      id: 'road-markings',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 16,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      layout: { ...layout, 'line-join': 'round' },
      paint: {
        'line-color': '#ece8dc',
        'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 0.6, 19, 2.4, 21, 6],
        'line-dasharray': [4, 5],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 16, 0, 16.6, 0.85],
      },
    },
    {
      // A soft dark seam where walls meet the ground, so buildings stand on it instead of floating.
      id: 'building-ao',
      type: 'line',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 15,
      layout: { ...layout, 'line-join': 'round' },
      paint: {
        'line-color': '#050608',
        'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 14, 20, 48],
        'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 12, 20, 40],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 0.42],
      },
    },
  ]
}

const GROUND_IMAGES = ['ground-grass', 'ground-asphalt', 'ground-paving']

/** Adds the ground layers under `before` (the night tint) and draws their textures on demand. */
export function addGround(map: MapLibreMap, before: string) {
  map.setMissingStyleImageResolver((id) => {
    if (!id.startsWith('ground-') || map.hasImage(id)) return
    const scale = graphicsSettings().groundScale
    const image = drawGround(id, scale)
    if (image) map.addImage(id, image, { pixelRatio: scale })
  })
  for (const layer of groundLayers()) if (!map.getLayer(layer.id)) map.addLayer(layer, before)
}

/** Redraws the ground textures already in use, after the graphics preset changed their resolution. */
export function redrawGround(map: MapLibreMap) {
  const scale = graphicsSettings().groundScale
  for (const id of GROUND_IMAGES) {
    if (!map.hasImage(id)) continue
    const image = drawGround(id, scale)
    if (!image) continue
    map.removeImage(id)
    map.addImage(id, image, { pixelRatio: scale })
  }
}

export function setGroundVisible(map: MapLibreMap, visible: boolean) {
  for (const id of GROUND_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}

function randomFor(name: string) {
  let seed = 2_166_136_261
  for (const ch of name) seed = Math.imul(seed ^ ch.charCodeAt(0), 16_777_619)
  return () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
    return seed / 4_294_967_296
  }
}

/** Draws a ground pattern: `scale` sharpens it without changing how big it looks on the map. */
function drawGround(name: string, scale: number) {
  const kind = name.slice('ground-'.length)
  if (kind !== 'grass' && kind !== 'asphalt' && kind !== 'paving') return null
  const size = kind === 'grass' ? 64 : 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size * scale
  const g = canvas.getContext('2d')
  if (!g) return null
  g.scale(scale, scale)
  const rand = randomFor(kind)
  if (kind === 'grass') {
    g.fillStyle = '#4f6b35'
    g.fillRect(0, 0, size, size)
    // Patches of lusher and drier grass, then single blades.
    for (let i = 0; i < 18; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(90, 120, 50, 0.35)' : 'rgba(140, 135, 70, 0.25)'
      g.beginPath()
      g.arc(rand() * size, rand() * size, 3 + rand() * 7, 0, Math.PI * 2)
      g.fill()
    }
    for (let i = 0; i < 900; i++) {
      const r = rand()
      g.fillStyle = r < 0.4 ? '#3d5a29' : r < 0.75 ? '#62823f' : r < 0.95 ? '#7a9a4c' : '#a5a865'
      g.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1 + Math.floor(rand() * 2))
    }
  } else if (kind === 'asphalt') {
    g.fillStyle = '#4a4c4f'
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < 500; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(20, 20, 22, 0.3)' : 'rgba(160, 160, 155, 0.22)'
      g.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1)
    }
    // A patched repair and a few cracks.
    g.fillStyle = 'rgba(25, 26, 28, 0.25)'
    g.fillRect(rand() * 20, rand() * 20, 8 + rand() * 6, 5 + rand() * 6)
    g.fillStyle = 'rgba(15, 15, 15, 0.35)'
    for (let i = 0; i < 3; i++) g.fillRect(rand() * size, rand() * size, 0.6, 3 + rand() * 6)
  } else {
    // Concrete pavers in a running bond.
    g.fillStyle = '#a59f93'
    g.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 4) {
      g.fillStyle = 'rgba(70, 66, 60, 0.45)'
      g.fillRect(0, y, size, 0.6)
      for (let x = (y / 4) % 2 ? 0 : 4; x < size; x += 8) g.fillRect(x, y, 0.6, 4)
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.12)'
      g.fillRect(rand() * size, rand() * size, 1, 1)
    }
  }
  return g.getImageData(0, 0, size * scale, size * scale)
}
