import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import type { InfoView, Lang } from '../types'
import { plinthPattern, roofPattern, wallPattern } from './buildingTextures'
import { BODY_BASE, BODY_TOP, CORNICE_FILTER, HEIGHT, PLINTH_FILTER, PLINTH_TOP } from './heights'
import type { SkyLook } from './sun'

// A dark, city-builder style base map made from free OpenFreeMap vector tiles
// (OpenStreetMap data, no API key needed).

const FONT = ['Noto Sans Regular']

const C = {
  background: '#05060b',
  land: '#0b0c12',
  park: '#1f4a32',
  water: '#13466b',
  waterLine: '#2a6f9c',
  road: '#263241',
  roadMajor: '#34465c',
  rail: '#2b3340',
  label: '#8b9bb0',
  labelHalo: '#05060b',
}

/** Building colors in every info view. In "buildings" view, color shows height (blue = low, orange = high). */
export function buildingColor(view: InfoView): ExpressionSpecification | string {
  return viewColor(view)
}

function viewColor(view: InfoView): ExpressionSpecification | string {
  const h = HEIGHT
  switch (view) {
    case 'buildings':
      return ['interpolate', ['linear'], h, 3, '#1556c9', 8, '#1e9bdc', 14, '#3fd0d4', 20, '#ffb547', 32, '#ff7a1a', 50, '#ff4d1a']
    case 'overview':
      return ['interpolate', ['linear'], h, 3, '#2c3d52', 12, '#3d5675', 25, '#55779f', 45, '#7096c2']
    default:
      // Keep rooflines visible against the ground while the data layers stand out.
      return ['interpolate', ['linear'], h, 3, '#2b394b', 30, '#42546a']
  }
}

/** Facade textures (windows) in the overview; plain colors in the data views so the data stands out. */
export function buildingPattern(view: InfoView, night = false): ExpressionSpecification | undefined {
  return view === 'overview' ? wallPattern(night) : undefined
}

// At night the map's light stays nearly white (a dark light only washes colours out), so plain
// colours are darkened here instead, into the same blue shadow as the night textures.
const NIGHT_RGB = [0.29, 0.33, 0.44]

/** A colour, or a colour expression, as it looks at night. */
export function nightColor(color: ExpressionSpecification | string, night: boolean): ExpressionSpecification | string {
  if (!night) return color
  const rgba: ExpressionSpecification = ['to-rgba', color]
  return ['rgba', ['*', ['at', 0, rgba], NIGHT_RGB[0]], ['*', ['at', 1, rgba], NIGHT_RGB[1]], ['*', ['at', 2, rgba], NIGHT_RGB[2]], 1]
}

/** The real aerial photo under the city: bright in the overview, dimmed in the data views. */
export function satellitePaint(view: InfoView, look?: Pick<SkyLook, 'photo' | 'saturation' | 'lamps'>) {
  const overview = view === 'overview'
  // The photo follows the real light (sun.ts): bright and true at noon, warm at golden hour, dim at night.
  // In the data views it stays a quiet backdrop so the colours of the data read first.
  const photo = look?.photo ?? 0.74
  const saturation = look?.saturation ?? -0.32
  const night = look?.lamps ?? 0.5
  return {
    'raster-brightness-min': overview ? 0.02 + 0.03 * night : 0.03,
    'raster-brightness-max': overview ? photo : Math.min(0.4, photo * 0.5),
    'raster-saturation': overview ? saturation : -0.62,
    'raster-contrast': overview ? 0.04 - 0.08 * night : -0.1,
    'raster-hue-rotate': overview ? -6 * night : 0,
  }
}

/** Over the aerial photo, roads become thin see-through guides. */
export function roadOpacity(satelliteOn: boolean, view: InfoView = 'overview'): ExpressionSpecification | number {
  if (!satelliteOn) return 1
  // Close up in the overview, the real-looking streets (groundLayers) take over from the guides.
  return view === 'overview' ? ['interpolate', ['linear'], ['zoom'], 15.2, 0.45, 16, 0] : 0.45
}

/** The detailed ground (grass, asphalt, pavements, contact shadows): overview over the photo only. */
export function groundVisible(view: InfoView, satelliteOn: boolean) {
  return view === 'overview' && satelliteOn ? 'visible' : 'none'
}

export const GROUND_LAYERS = ['ground-grass', 'ground-park', 'road-sidewalk', 'road-asphalt', 'road-paving', 'road-markings', 'building-ao']

// Widths in metres on the ground (Dobrich is at 43.6° N: 0.4326 m per pixel at zoom 18).
const M_PER_PX_18 = 0.4326
function metres(m: ExpressionSpecification | number): ExpressionSpecification {
  return ['interpolate', ['exponential', 2], ['zoom'], 14, ['*', m, 1 / M_PER_PX_18 / 16], 22, ['*', m, 16 / M_PER_PX_18]]
}
const ROAD_WIDTH: ExpressionSpecification = ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 15, 'secondary', 12.5, 'tertiary', 10, 'minor', 7.5, 'service', 4.5, 4.5]
const STREETS: ExpressionSpecification = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]]
const fadeIn = (max: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16, max]

/** Everything that changes after dark on the ground: textures swap, colours darken. */
export function groundPaint(night: boolean) {
  const n = night ? '-n' : ''
  return {
    grass: `ground-grass${n}`,
    asphalt: `ground-asphalt${n}`,
    paving: `ground-paving${n}`,
    sidewalk: nightColor('#a29c90', night),
    markings: nightColor('#ece8dc', night),
    cornice: nightColor(['step', HEIGHT, '#d2ccbf', 26, '#737b84'], night),
    ao: night ? 0.3 : 0.42,
  }
}

function groundLayers(view: InfoView, satelliteOn: boolean, night: boolean): StyleSpecification['layers'] {
  const visibility = groundVisible(view, satelliteOn)
  const p = groundPaint(night)
  return [
    {
      id: 'ground-grass',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landcover',
      minzoom: 15,
      filter: ['==', ['get', 'class'], 'grass'],
      layout: { visibility },
      paint: { 'fill-pattern': p.grass, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.38] },
    },
    {
      id: 'ground-park',
      type: 'fill',
      source: 'omt',
      'source-layer': 'park',
      minzoom: 15,
      layout: { visibility },
      paint: { 'fill-pattern': p.grass, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16.5, 0.3] },
    },
    {
      id: 'road-sidewalk',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', STREETS, ['!=', ['get', 'class'], 'service']],
      layout: { visibility, 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': p.sidewalk, 'line-width': metres(['+', ROAD_WIDTH, 4.5]), 'line-opacity': fadeIn(0.85) },
    },
    {
      id: 'road-paving',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: ['all', ['==', ['get', 'class'], 'path'], ['in', ['get', 'subclass'], ['literal', ['pedestrian', 'footway', 'steps']]]],
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-pattern': p.paving, 'line-width': metres(['match', ['get', 'subclass'], 'pedestrian', 6, 2.4]), 'line-opacity': fadeIn(0.9) },
    },
    {
      id: 'road-asphalt',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 15,
      filter: STREETS,
      layout: { visibility, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-pattern': p.asphalt, 'line-width': metres(ROAD_WIDTH), 'line-opacity': fadeIn(0.94) },
    },
    {
      id: 'road-markings',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      minzoom: 16,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      layout: { visibility, 'line-join': 'round' },
      paint: {
        'line-color': p.markings,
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
      layout: { visibility, 'line-join': 'round' },
      paint: {
        'line-color': '#050608',
        'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 14, 20, 48],
        'line-blur': ['interpolate', ['exponential', 2], ['zoom'], 15, 2, 18, 12, 20, 40],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, p.ao],
      },
    },
  ]
}

/** The walls start above the ground floor in the overview; whole buildings in the data views. */
export function bodyBase(view: InfoView): ExpressionSpecification {
  const min: ExpressionSpecification = ['coalesce', ['get', 'render_min_height'], 0]
  return view === 'overview' ? ['step', ['zoom'], min, 14.5, BODY_BASE] : min
}

export function bodyTop(view: InfoView): ExpressionSpecification {
  return ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, view === 'overview' ? BODY_TOP : HEIGHT]
}

/** A thin slab on top of each textured building, so roofs are not covered in windows. */
export function roofVisible(view: InfoView) {
  return view === 'overview' ? 'visible' : 'none'
}


export function buildingOpacity(view: InfoView) {
  return view === 'buildings' || view === 'overview' ? 0.95 : 0.88
}

function nameField(lang: Lang): ExpressionSpecification {
  return lang === 'en'
    ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]
    : ['coalesce', ['get', 'name:bg'], ['get', 'name']]
}

export function createBaseStyle(view: InfoView, lang: Lang, satelliteOn: boolean, look?: SkyLook): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap · OpenFreeMap' },
      satellite: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        // Over Dobrich the real photos stop at zoom 18; deeper tiles say "Map data not yet available".
        // Capped here, the map enlarges the zoom-18 photo instead.
        maxzoom: 18,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
      'house-roofs': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    // Light fixed to the map, like a low sun from the south-west: walls facing it are brighter as the camera turns.
    light: look?.light ?? { anchor: 'map', color: '#ffe2bc', intensity: 0.62, position: [1.5, 210, 62] },
    sky: look?.sky ?? {
      // Blue hour above, the last warm light of dusk glowing on the horizon.
      'sky-color': '#16213a',
      'horizon-color': '#c48a6a',
      'fog-color': '#2a2231',
      'sky-horizon-blend': 0.5,
      'horizon-fog-blend': 0.55,
      'fog-ground-blend': 0.8,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 0.6],
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': C.land } },
      {
        id: 'landcover',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]],
        paint: { 'fill-color': C.park, 'fill-opacity': 0.5 },
      },
      {
        id: 'park',
        type: 'fill',
        source: 'omt',
        'source-layer': 'park',
        paint: { 'fill-color': C.park, 'fill-opacity': 0.9 },
      },
      {
        id: 'landuse',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial', 'school', 'hospital']]],
        paint: { 'fill-color': '#151e29', 'fill-opacity': 0.7 },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
      {
        id: 'waterway',
        type: 'line',
        source: 'omt',
        'source-layer': 'waterway',
        paint: { 'line-color': C.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 17, 3] },
      },
      {
        id: 'satellite',
        type: 'raster',
        source: 'satellite',
        layout: { visibility: satelliteOn ? 'visible' : 'none' },
        paint: satellitePaint(view, look),
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': C.road,
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 0.5, 18, 10],
        },
      },
      {
        id: 'roads-major-casing',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'motorway']]],
        minzoom: 14,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#45586f',
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 14, 4, 18, 26],
        },
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'motorway']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': C.roadMajor,
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 1, 18, 22],
        },
      },
      {
        id: 'road-centre',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'trunk']]],
        minzoom: 16,
        paint: { 'line-color': 'rgba(255, 214, 140, 0.35)', 'line-width': 1, 'line-dasharray': [6, 6] },
      },
      {
        id: 'rail',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'rail'],
        paint: { 'line-color': C.rail, 'line-width': 1.5, 'line-dasharray': [3, 3] },
      },
      ...groundLayers(view, satelliteOn, look?.night ?? false),
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': buildingColor(view),
          'fill-extrusion-height': bodyTop(view),
          'fill-extrusion-base': bodyBase(view),
          'fill-extrusion-opacity': buildingOpacity(view),
          'fill-extrusion-vertical-gradient': true,
          ...(view === 'overview' ? { 'fill-extrusion-pattern': wallPattern(look?.night ?? false) } : {}),
        },
      },
      {
        // The ground floor: shopfronts under blocks and towers, a stone socle under houses.
        id: 'buildings-plinth',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 14.5,
        filter: PLINTH_FILTER,
        layout: { visibility: roofVisible(view) },
        paint: {
          'fill-extrusion-pattern': plinthPattern(look?.night ?? false),
          'fill-extrusion-base': 0,
          'fill-extrusion-height': PLINTH_TOP,
          'fill-extrusion-opacity': 0.95,
        },
      },
      {
        // A cornice band finishing the top of blocks and towers.
        id: 'buildings-cornice',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 14.5,
        filter: CORNICE_FILTER,
        layout: { visibility: roofVisible(view) },
        paint: {
          'fill-extrusion-color': groundPaint(look?.night ?? false).cornice,
          'fill-extrusion-base': BODY_TOP,
          'fill-extrusion-height': HEIGHT,
          'fill-extrusion-opacity': 0.95,
        },
      },
      {
        id: 'buildings-roof',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 14.5,
        layout: { visibility: roofVisible(view) },
        paint: {
          'fill-extrusion-color': '#8e8f8c',
          'fill-extrusion-pattern': roofPattern(look?.night ?? false),
          // Shown from zoom 14.5, where buildings have their full height.
          'fill-extrusion-base': HEIGHT,
          'fill-extrusion-height': ['+', HEIGHT, 0.3],
          'fill-extrusion-opacity': 0.95,
        },
      },
      {
        id: 'house-roofs',
        type: 'fill-extrusion',
        source: 'house-roofs',
        layout: { visibility: roofVisible(view) },
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 1,
        },
      },
      {
        id: 'road-labels',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': nameField(lang),
          'text-font': FONT,
          'text-size': 11,
        },
        paint: { 'text-color': C.label, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.5 },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'village', 'town']]],
        layout: {
          'text-field': nameField(lang),
          'text-font': FONT,
          'text-size': 13,
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.15,
        },
        paint: { 'text-color': '#c9d6e6', 'text-halo-color': C.labelHalo, 'text-halo-width': 2 },
      },
    ],
  }
}

/** Label language changes without reloading the map. */
export function labelField(lang: Lang) {
  return nameField(lang)
}
