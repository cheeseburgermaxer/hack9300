import type { FeatureCollection } from 'geojson'
import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from 'react'
import { Map as MapLibreMap, Popup, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CATEGORIES, CITY, PLACE_KINDS, STATUS_COLORS, WHEELCHAIR_COLORS } from '../config'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { InfoView, Issue, Lang, Place, PlaceKind } from '../types'
import { buildingColor, buildingOpacity, createBaseStyle, labelField } from './mapStyle'

// Vite needs the map's background worker file to be given explicitly.
setWorkerUrl(workerUrl)

export type MapStatus = 'loading' | 'ready' | 'error'

export interface CityMapProps {
  issues: Issue[]
  places: Place[]
  view: InfoView
  reportMode: boolean
  draftLocation: { lat: number; lon: number } | null
  /** A gold ring on the map: a search result or "my location" */
  highlight?: { lat: number; lon: number } | null
  selectedIssueId: string | null
  /** Change this number to fly the camera to `focus` (or back to the city view when focus is null). */
  cameraToken: number
  focus: { lat: number; lon: number } | null
  canvasRef?: RefObject<HTMLCanvasElement | null>
  onStatusChange: (status: MapStatus) => void
  onSelectIssue: (id: string | null) => void
  onPickLocation: (loc: { lat: number; lon: number }) => void
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const CLICKABLE_LAYERS = ['issues-dot', 'issues-columns', 'places-dot', 'places-label']

/** Layers shown in each info view. */
const VISIBLE: Record<string, InfoView[]> = {
  'issues-heat': ['issues'],
  'issues-columns': ['issues'],
  'issues-glow': ['overview', 'issues'],
  'issues-dot': ['overview', 'issues', 'buildings'],
  'issue-selected': ['overview', 'issues', 'buildings'],
  'places-dot': ['places', 'accessibility'],
  'places-label': ['places', 'accessibility'],
}

function issuesToGeoJSON(issues: Issue[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: issues.map((i) => ({
      type: 'Feature',
      id: i.id,
      geometry: { type: 'Point', coordinates: [i.lon, i.lat] },
      properties: {
        id: i.id,
        color: CATEGORIES[i.category].color,
        statusColor: STATUS_COLORS[i.status],
        votes: i.votes,
        open: i.status === 'fixed' ? 0 : 1,
      },
    })),
  }
}

/** A small square around each issue, extruded by its number of votes: the "data columns" of the Issues view. */
function issueColumns(issues: Issue[]): FeatureCollection {
  const d = 0.000045 // about 4-5 meters
  return {
    type: 'FeatureCollection',
    features: issues
      .filter((i) => i.status !== 'fixed')
      .map((i) => ({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [i.lon - d, i.lat - d * 0.73],
              [i.lon + d, i.lat - d * 0.73],
              [i.lon + d, i.lat + d * 0.73],
              [i.lon - d, i.lat + d * 0.73],
              [i.lon - d, i.lat - d * 0.73],
            ],
          ],
        },
        properties: { id: i.id, color: CATEGORIES[i.category].color, height: 25 + i.votes * 5 },
      })),
  }
}

function placesToGeoJSON(places: Place[], lang: Lang): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: places.map((p) => {
      const { wheelchair } = p
      const access = wheelchair === 'yes' || wheelchair === 'limited' || wheelchair === 'no' ? wheelchair : 'unknown'
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: {
          id: p.id,
          kind: p.kind,
          name: placeName(p, lang) ?? '',
          color: PLACE_KINDS[p.kind].color,
          access,
          wcColor: WHEELCHAIR_COLORS[access],
        },
      }
    }),
  }
}

function pointGeoJSON(loc: { lat: number; lon: number } | null): FeatureCollection {
  if (!loc) return EMPTY
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [loc.lon, loc.lat] }, properties: {} }] }
}

function moveCamera(map: MapLibreMap, focus: CityMapProps['focus']) {
  // MapLibre uses an instant move when the user prefers reduced motion.
  if (focus) {
    // On a phone, aim above the issue panel at the bottom of the map.
    const { clientWidth, clientHeight } = map.getContainer()
    const offsetY = clientWidth <= 760 ? Math.min(0, Math.max(118, clientHeight / 3) - clientHeight / 2) : 0
    map.flyTo({ center: [focus.lon, focus.lat], zoom: 17, pitch: 60, duration: 1400, offset: [0, offsetY] })
  } else {
    map.flyTo({ center: CITY.center, zoom: CITY.zoom, pitch: CITY.pitch, bearing: CITY.bearing, duration: 1400 })
  }
}

export function CityMap(props: CityMapProps) {
  const { lang, t } = useLang()
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const readyRef = useRef(false)
  const keyboardHintId = useId()
  // Latest props for the map's event handlers (registered once)
  const latest = useRef(props)
  const tRef = useRef(t)
  const langRef = useRef(lang)
  useLayoutEffect(() => {
    latest.current = props
    tRef.current = t
    langRef.current = lang
  })

  // Create the map once
  useEffect(() => {
    if (!container.current) return
    const mapContainer = container.current
    const { canvasRef, onStatusChange } = latest.current
    onStatusChange('loading')

    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: mapContainer,
        style: createBaseStyle(latest.current.view, langRef.current),
        center: CITY.center,
        zoom: CITY.zoom,
        pitch: CITY.pitch,
        bearing: CITY.bearing,
        maxBounds: CITY.bounds,
        maxPitch: 75,
        attributionControl: { compact: true },
        locale: {
          'Map.Title': tRef.current('mapCanvasLabel'),
          'AttributionControl.ToggleAttribution': tRef.current('mapToggleAttribution'),
        },
      })
    } catch (error) {
      // MapLibre can throw before a map exists, for example when WebGL is unavailable.
      mapContainer.replaceChildren()
      onStatusChange('error')
      if (import.meta.env.DEV) console.error(error)
      return
    }
    mapRef.current = map
    const canvas = map.getCanvas()
    canvas.tabIndex = -1
    if (canvasRef) canvasRef.current = canvas
    const debugWindow = window as Window & { __map?: MapLibreMap }
    if (import.meta.env.DEV) debugWindow.__map = map
    const popup = new Popup({ closeButton: false, className: 'city-popup', offset: 10 })
    popupRef.current = popup

    // MapLibre can emit "load" even when the tile requests finished with errors.
    let status: MapStatus = 'loading'
    let hasBaseTile = false
    let disposed = false
    const updateStatus = (next: MapStatus) => {
      if (disposed || next === status) return
      status = next
      clearTimeout(loadTimeout)
      canvas.tabIndex = next === 'ready' ? 0 : -1
      latest.current.onStatusChange(next)
    }
    const loadTimeout = setTimeout(() => updateStatus('error'), 20_000)
    map.on('sourcedata', (event) => {
      if (event.sourceId === 'omt' && event.tile?.state === 'loaded') hasBaseTile = true
    })
    map.on('error', (event) => {
      // An individual failed tile can coexist with a usable map.
      if (status === 'loading' && !('tile' in event)) updateStatus('error')
      if (import.meta.env.DEV) console.error(event.error)
    })
    map.on('webglcontextlost', () => {
      readyRef.current = false
      popup.remove()
      updateStatus('error')
    })

    map.once('load', () => {
      if (disposed) return
      if (!hasBaseTile) {
        updateStatus('error')
        return
      }
      map.addSource('issues', { type: 'geojson', data: EMPTY })
      map.addSource('issue-columns', { type: 'geojson', data: EMPTY })
      map.addSource('places', { type: 'geojson', data: EMPTY })
      map.addSource('draft', { type: 'geojson', data: EMPTY })
      map.addSource('highlight', { type: 'geojson', data: EMPTY })

      map.addLayer({
        id: 'issues-heat',
        type: 'heatmap',
        source: 'issues',
        filter: ['==', ['get', 'open'], 1],
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'votes'], 0, 0.2, 30, 1],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, 2.4],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 12, 25, 17, 70],
          'heatmap-opacity': 0.72,
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(0,0,0,0)', 0.2, '#235ca6', 0.45, '#1e9bdc', 0.7, '#ffb547', 1, '#ff4d1a',
          ],
        },
      }, 'road-labels')
      map.addLayer({
        id: 'issues-columns',
        type: 'fill-extrusion',
        source: 'issue-columns',
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.9,
        },
      })
      map.addLayer({
        id: 'issues-glow',
        type: 'circle',
        source: 'issues',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['interpolate', ['linear'], ['get', 'votes'], 0, 12, 40, 26],
          'circle-blur': 1,
          'circle-opacity': ['case', ['==', ['get', 'open'], 1], 0.45, 0.15],
          'circle-pitch-alignment': 'map',
        },
      })
      map.addLayer({
        id: 'issues-dot',
        type: 'circle',
        source: 'issues',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 9],
          'circle-stroke-color': ['get', 'statusColor'],
          'circle-stroke-width': 2.5,
          'circle-opacity': ['case', ['==', ['get', 'open'], 1], 1, 0.55],
        },
      })
      map.addLayer({
        id: 'issue-selected',
        type: 'circle',
        source: 'issues',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'circle-color': 'rgba(0,0,0,0)',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 10, 17, 18],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      })
      map.addLayer({
        id: 'places-dot',
        type: 'circle',
        source: 'places',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 17, 8],
          'circle-stroke-color': '#0d1219',
          'circle-stroke-width': 1.5,
        },
      })
      map.addLayer({
        id: 'places-label',
        type: 'symbol',
        source: 'places',
        minzoom: 15.5,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': '#dfe8f3', 'text-halo-color': '#0d1219', 'text-halo-width': 1.5 },
      })
      map.addLayer({
        id: 'highlight-ring',
        type: 'circle',
        source: 'highlight',
        paint: {
          'circle-color': 'rgba(255,201,107,0.18)',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 12, 18, 26],
          'circle-stroke-color': '#ffc96b',
          'circle-stroke-width': 3,
          'circle-pitch-alignment': 'viewport',
          'circle-pitch-scale': 'viewport',
        },
      })
      map.addLayer({
        id: 'draft-ring',
        type: 'circle',
        source: 'draft',
        paint: {
          'circle-color': 'rgba(58,180,230,0.25)',
          'circle-radius': 16,
          'circle-stroke-color': '#3ab4e6',
          'circle-stroke-width': 3,
        },
      })

      readyRef.current = true
      syncAll()
      if (latest.current.cameraToken) moveCamera(map, latest.current.focus)
      updateStatus('ready')
    })

    // Clicks: choose a place for a new report, open an issue, or show a place's name
    map.on('click', (e) => {
      if (!readyRef.current) return
      const p = latest.current
      if (p.reportMode) {
        p.onPickLocation({ lat: e.lngLat.lat, lon: e.lngLat.lng })
        return
      }
      const hit = map.queryRenderedFeatures(e.point, { layers: CLICKABLE_LAYERS })[0]
      if (!hit) {
        p.onSelectIssue(null)
        popup.remove()
        return
      }
      if (hit.layer.id === 'issues-dot' || hit.layer.id === 'issues-columns') {
        p.onSelectIssue(String(hit.properties.id))
        popup.remove()
      } else {
        p.onSelectIssue(null)
        const el = document.createElement('div')
        const title = document.createElement('strong')
        title.textContent = String(hit.properties.name || tRef.current('unnamed'))
        const kind = document.createElement('div')
        const placeKind = hit.properties.kind as PlaceKind
        kind.textContent = tRef.current(`place_${placeKind}`)
        el.append(title, kind)
        if (p.view === 'accessibility') {
          const access = document.createElement('div')
          const accessStatus = hit.properties.access as 'yes' | 'limited' | 'no' | 'unknown'
          access.textContent = tRef.current(`wc_${accessStatus}`)
          el.append(access)
        }
        popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map)
      }
    })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && popup.isOpen()) {
        event.stopPropagation()
        popup.remove()
      }
      if (event.key === 'Enter' && !event.repeat && readyRef.current && latest.current.reportMode) {
        event.preventDefault()
        const { lat, lng } = map.getCenter()
        latest.current.onPickLocation({ lat, lon: lng })
      }
    }
    canvas.addEventListener('keydown', onKeyDown)

    const pointer = (e: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = latest.current.reportMode ? 'crosshair' : e.type === 'mouseenter' ? 'pointer' : ''
    }
    map.on('mouseenter', CLICKABLE_LAYERS, pointer)
    map.on('mouseleave', CLICKABLE_LAYERS, pointer)

    return () => {
      disposed = true
      clearTimeout(loadTimeout)
      readyRef.current = false
      popup.remove()
      popupRef.current = null
      canvas.removeEventListener('keydown', onKeyDown)
      if (canvasRef) canvasRef.current = null
      map.remove()
      mapRef.current = null
      if (import.meta.env.DEV && debugWindow.__map === map) delete debugWindow.__map
    }
    // The map is created only once; later prop changes are applied by the effects below.
  }, [])

  /** Push current props into the map. Runs after load and whenever something changes. */
  function syncAll() {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    const p = latest.current
    const lang = langRef.current
    map.getSource<GeoJSONSource>('issues')?.setData(issuesToGeoJSON(p.issues))
    map.getSource<GeoJSONSource>('issue-columns')?.setData(issueColumns(p.issues))
    map.getSource<GeoJSONSource>('places')?.setData(placesToGeoJSON(p.places, lang))
    map.getSource<GeoJSONSource>('draft')?.setData(pointGeoJSON(p.draftLocation))
    map.getSource<GeoJSONSource>('highlight')?.setData(pointGeoJSON(p.highlight ?? null))
    map.setFilter('issue-selected', ['==', ['get', 'id'], p.selectedIssueId ?? ''])

    for (const [layer, views] of Object.entries(VISIBLE)) {
      map.setLayoutProperty(layer, 'visibility', views.includes(p.view) ? 'visible' : 'none')
    }
    map.setPaintProperty('places-dot', 'circle-color', p.view === 'accessibility' ? ['get', 'wcColor'] : ['get', 'color'])
    map.setPaintProperty('buildings-3d', 'fill-extrusion-color', buildingColor(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', buildingOpacity(p.view))
    for (const layer of ['road-labels', 'place-labels']) map.setLayoutProperty(layer, 'text-field', labelField(lang))
  }

  useEffect(syncAll, [props.issues, props.places, props.view, props.draftLocation, props.highlight, props.selectedIssueId, lang])

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas()
    if (canvas) canvas.style.cursor = props.reportMode ? 'crosshair' : ''
  }, [props.reportMode])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const canvas = map.getCanvas()
    canvas.setAttribute('aria-label', tRef.current('mapCanvasLabel'))
    if (props.reportMode) canvas.setAttribute('aria-describedby', keyboardHintId)
    else canvas.removeAttribute('aria-describedby')

    // MapLibre's locale option is read on creation, so update the existing control.
    const attribution = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib-button')
    const label = tRef.current('mapToggleAttribution')
    attribution?.setAttribute('aria-label', label)
    if (attribution) attribution.title = label
  }, [keyboardHintId, lang, props.reportMode])

  useEffect(() => {
    popupRef.current?.remove()
  }, [lang, props.view, props.reportMode])

  // Only react to a new camera request. Requests before load run once the map is ready.
  useEffect(() => {
    const map = mapRef.current
    if (map && readyRef.current && props.cameraToken) moveCamera(map, latest.current.focus)
  }, [props.cameraToken])

  return (
    <>
      <div ref={container} className="city-map" aria-label={t('mapLabel')} role="region" />
      {props.reportMode && <span id={keyboardHintId} hidden>{t('reportKeyboardHint')}</span>}
    </>
  )
}
