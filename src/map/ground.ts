import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { graphicsSettings } from './graphics'
import { GROUND_DETAIL, GroundDetailLayer } from './groundDetail'

// The ground up close. The aerial photo of Dobrich stops at zoom 18 and turns soft beyond it,
// so in the 3D overview the map lays the street layout over it (asphalt with pavements and centre
// lines, paved footpaths, greener grass, a soft dark seam where walls meet the ground) as plain
// tints, and then GroundDetailLayer relights all of it from a world-space relief: lit bumps, ruts
// and grit that stay put as the camera moves, instead of small repeating pattern pictures.
// These layers sit under the night tint, so the evening darkens them with the photo.

export const GROUND_LAYERS = ['ground-grass', 'ground-park', 'road-sidewalk', 'road-paving', 'road-asphalt', 'road-markings', 'building-ao', GROUND_DETAIL]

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
      paint: { 'fill-color': '#4f7232', 'fill-antialias': false, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.26] },
    },
    {
      id: 'ground-park',
      type: 'fill',
      source: 'omt',
      'source-layer': 'park',
      minzoom: 15,
      layout,
      paint: { 'fill-color': '#4f7232', 'fill-antialias': false, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.2] },
    },
    {
      id: 'road-sidewalk',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', STREETS, ['!=', ['get', 'class'], 'service']],
      layout: { ...layout, 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#a29c90', 'line-width': metres(['+', ROAD_WIDTH, 4.5]), 'line-opacity': fadeIn(0.8) },
    },
    {
      id: 'road-paving',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', ['==', ['get', 'class'], 'path'], ['in', ['get', 'subclass'], ['literal', ['pedestrian', 'footway', 'steps']]]],
      layout: { ...layout, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#a59f93', 'line-width': metres(['match', ['get', 'subclass'], 'pedestrian', 6, 2.4]), 'line-opacity': fadeIn(0.78) },
    },
    {
      id: 'road-asphalt',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: STREETS,
      layout: { ...layout, 'line-cap': 'round', 'line-join': 'round' },
      // Not quite opaque: the photo's own patches, manholes and wear still show through.
      paint: { 'line-color': '#46484b', 'line-width': metres(ROAD_WIDTH), 'line-opacity': fadeIn(0.84) },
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
        'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 14, 20, 40],
        'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 12, 20, 34],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 0.42],
      },
    },
  ]
}

const layers = new WeakMap<MapLibreMap, GroundDetailLayer>()

/** Adds the ground layers and the relief pass under `before` (the night tint). */
export function addGround(map: MapLibreMap, before: string) {
  for (const layer of groundLayers()) if (!map.getLayer(layer.id)) map.addLayer(layer, before)
  if (map.getLayer(GROUND_DETAIL)) return
  const detail = new GroundDetailLayer(graphicsSettings().groundQuality)
  layers.set(map, detail)
  map.addLayer(detail, before)
  map.setLayoutProperty(GROUND_DETAIL, 'visibility', 'none')
}

/** Applies a new graphics preset to the relief pass. */
export function redrawGround(map: MapLibreMap) {
  layers.get(map)?.setQuality(graphicsSettings().groundQuality)
}

/** Lights the ground relief from the real sun (compass azimuth and altitude, degrees). */
export function setGroundLight(map: MapLibreMap, azimuth: number, altitude: number, night: number) {
  layers.get(map)?.setLight(azimuth, altitude, night)
}

export function setGroundVisible(map: MapLibreMap, visible: boolean) {
  for (const id of GROUND_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}
