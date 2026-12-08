import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import type { InfoView, Lang } from '../types'
import { roofColor, textureExpression } from './buildingTextures'

// A dark, city-builder style base map made from free OpenFreeMap vector tiles
// (OpenStreetMap data, no API key needed).

const FONT = ['Noto Sans Regular']

const C = {
  background: '#0d1219',
  land: '#111821',
  park: '#1f4a32',
  water: '#13466b',
  waterLine: '#2a6f9c',
  road: '#263241',
  roadMajor: '#34465c',
  rail: '#2b3340',
  label: '#8b9bb0',
  labelHalo: '#0d1219',
}

/** Building colors in every info view. In "buildings" view, color shows height (blue = low, orange = high). */
export function buildingColor(view: InfoView): ExpressionSpecification | string {
  return viewColor(view)
}

function viewColor(view: InfoView): ExpressionSpecification | string {
  const h: ExpressionSpecification = ['coalesce', ['get', 'render_height'], 6]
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
export function buildingPattern(view: InfoView): ExpressionSpecification | undefined {
  return view === 'overview' ? textureExpression : undefined
}

/** The real aerial photo under the city: bright in the overview, dimmed in the data views. */
export function satellitePaint(view: InfoView) {
  return {
    'raster-brightness-max': view === 'overview' ? 0.95 : 0.4,
    'raster-saturation': view === 'overview' ? 0 : -0.5,
    'raster-contrast': 0.05,
  }
}

/** Over the aerial photo, roads become thin see-through guides. */
export function roadOpacity(satelliteOn: boolean) {
  return satelliteOn ? 0.45 : 1
}

/** A thin slab on top of each textured building, so roofs are not covered in windows. */
export function roofVisible(view: InfoView) {
  return view === 'overview' ? 'visible' : 'none'
}

const BUILDING_HEIGHT: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]]

export function buildingOpacity(view: InfoView) {
  return view === 'buildings' || view === 'overview' ? 0.95 : 0.88
}

function nameField(lang: Lang): ExpressionSpecification {
  return lang === 'en'
    ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]
    : ['coalesce', ['get', 'name:bg'], ['get', 'name']]
}

export function createBaseStyle(view: InfoView, lang: Lang, satelliteOn: boolean): StyleSpecification {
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
    light: { anchor: 'map', color: '#fff4e0', intensity: 0.5, position: [1.5, 210, 40] },
    sky: {
      'sky-color': '#0b1a2c',
      'horizon-color': '#1d3550',
      'fog-color': '#0d1219',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.85,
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
        paint: satellitePaint(view),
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
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': buildingColor(view),
          'fill-extrusion-height': BUILDING_HEIGHT,
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': buildingOpacity(view),
          'fill-extrusion-vertical-gradient': true,
          ...(buildingPattern(view) ? { 'fill-extrusion-pattern': buildingPattern(view) } : {}),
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
          'fill-extrusion-color': roofColor,
          // Shown from zoom 14.5, where buildings have their full height.
          'fill-extrusion-base': ['coalesce', ['get', 'render_height'], 6],
          'fill-extrusion-height': ['+', ['coalesce', ['get', 'render_height'], 6], 0.3],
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
