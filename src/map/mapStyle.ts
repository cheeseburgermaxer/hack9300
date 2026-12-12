import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'
import type { InfoView, Lang } from '../types'
import { graphicsSettings, type GraphicsSettings } from './graphics'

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

/** The real aerial photo under the city: bright in the overview, dimmed in the data views. */
export function satellitePaint(view: InfoView, night = 0) {
  return {
    'raster-brightness-max': view === 'overview' ? 0.95 * (1 - 0.46 * night) : 0.4 * (1 - 0.15 * night),
    'raster-brightness-min': 0.045 * night,
    'raster-saturation': (view === 'overview' ? 0 : -0.5) - 0.33 * night,
    'raster-contrast': 0.05 + 0.12 * night,
  }
}

/** Over the aerial photo, roads are see-through guides that fade out up close, where the photo shows the real street. */
export function roadOpacity(satelliteOn: boolean): ExpressionSpecification | number {
  return satelliteOn ? ['interpolate', ['linear'], ['zoom'], 15, 0.45, 17.5, 0.18, 19, 0.06] : 1
}

function nameField(lang: Lang): ExpressionSpecification {
  return lang === 'en'
    ? ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']]
    : ['coalesce', ['get', 'name:bg'], ['get', 'name']]
}

export function createBaseStyle(view: InfoView, lang: Lang, satelliteOn: boolean, graphics: GraphicsSettings = graphicsSettings()): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      // The 3D city adds Microsoft's building footprints where OpenStreetMap has none (scripts/fetch-city3d.mjs).
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap · OpenFreeMap · Building footprints © Microsoft' },
      satellite: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: graphics.satelliteTileSize,
        // Over Dobrich the real photos stop at zoom 18; deeper tiles say "Map data not yet available".
        // Capped here, the map enlarges the zoom-18 photo instead.
        maxzoom: 18,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
      // One well-known building to find your bearings by: the town hall on bul. "Bulgaria"
      landmarks: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [27.827274, 43.568324] }, properties: { name: 'Община Добрич', 'name:en': 'Dobrich Town Hall' } }],
        },
      },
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
        paint: { ...satellitePaint(view), 'raster-resampling': 'linear', 'raster-fade-duration': 120 },
      },
      {
        id: 'night-tint',
        type: 'background',
        paint: { 'background-color': '#182b55', 'background-opacity': 0 },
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
        id: 'road-labels',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 14,
        // Names along a line are laid out again on the CPU every frame in a tilted view, the costliest
        // part of a frame there: small streets get theirs only once they are close enough to read.
        filter: ['any', ['>=', ['zoom'], 16], ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]]],
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': graphics.streetNameSpacing,
          'text-field': nameField(lang),
          'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 13],
        },
        paint: { 'text-color': '#aebfd2', 'text-halo-color': C.labelHalo, 'text-halo-width': 1.6 },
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
      {
        id: 'landmark-labels',
        type: 'symbol',
        source: 'landmarks',
        minzoom: 13.5,
        layout: {
          'text-field': landmarkField(lang),
          'text-font': FONT,
          'text-size': 13,
          'text-offset': [0, -1.4],
          'text-anchor': 'bottom',
        },
        paint: { 'text-color': '#f6ead2', 'text-halo-color': '#0d1219', 'text-halo-width': 2, 'text-halo-blur': 0.5 },
      },
      {
        id: 'landmark-dot',
        type: 'circle',
        source: 'landmarks',
        minzoom: 13.5,
        paint: { 'circle-radius': 4, 'circle-color': '#ffd27a', 'circle-stroke-color': '#0d1219', 'circle-stroke-width': 2 },
      },
    ],
  }
}

export function landmarkField(lang: Lang): ExpressionSpecification {
  return lang === 'en' ? ['get', 'name:en'] : ['get', 'name']
}

/** Label language changes without reloading the map. */
export function labelField(lang: Lang) {
  return nameField(lang)
}

/** Draw the local 3D city and report layers before asking services for the basemap. */
export function createLocalStyle(style: StyleSpecification): StyleSpecification {
  return { ...style, sources: {}, layers: style.layers.filter((layer) => !('source' in layer)) }
}
