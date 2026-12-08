import type { FeatureCollection, Position } from 'geojson'
import { Compass, Minus, Plus, RotateCcw, RotateCw, Satellite } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Map as MapLibreMap, Popup, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CATEGORIES, CITY, PLACE_KINDS, STATUS_COLORS, WHEELCHAIR_COLORS } from '../config'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import { isCalm } from '../motion'
import type { InfoView, Issue, Lang, Place, PlaceKind } from '../types'
import { buildingFromFeature, buildingTypeLabel, buildingUseLabel, findDetails, loadBuildingDetails, loadedBuildingDetails, type SelectedBuilding } from '../buildings'
import { provideTextures } from './buildingTextures'
import { bodyBase, bodyTop, buildingColor, buildingOpacity, buildingPattern, createBaseStyle, GROUND_LAYERS, groundPaint, groundVisible, labelField, nightColor, roadOpacity, roofVisible, satellitePaint } from './mapStyle'
import { plinthPattern, roofPattern } from './buildingTextures'
import { houseRoofs } from './houseRoofs'
import { IssueBeacons } from './IssueBeacons'
import { startAmbience, type Ambience } from './ambience'
import { addShadowLayer, SHADOW_LAYER, updateShadows } from './shadows'
import { lookDate, skyLook, type SkyLook } from './sun'
import { startTrees } from './trees'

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
  /** The clicked building, drawn in gold */
  selectedBuilding?: SelectedBuilding | null
  onSelectBuilding?: (building: SelectedBuilding | null) => void
  /** Slowly turn the camera around the city (behind the main menu, or photo mode's orbit) */
  spin?: boolean
  /** Filled with the map once it exists, for photo mode */
  mapHandle?: RefObject<MapLibreMap | null>
  /** Grey sky over Dobrich right now: flat light, faint shadows */
  overcast?: boolean
  /** Show the light of this moment (ms) instead of now: photo mode's time of day */
  lookAt?: number
}

/** Views where report beacons stand on the map */
const BEACON_VIEWS: InfoView[] = ['overview', 'issues', 'buildings']

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
/** A building is drawn in parts: ground floor, walls, cornice. A click on any of them is a click on the building. */
const BUILDING_LAYERS = ['buildings-3d', 'buildings-plinth', 'buildings-cornice']
const CLICKABLE_LAYERS = ['issues-dot', 'issues-columns', 'places-dot', 'places-label', ...BUILDING_LAYERS]

/** Layers shown in each info view. */
const VISIBLE: Record<string, InfoView[]> = {
  'issues-heat': ['issues'],
  'issues-columns': ['issues'],
  // Reports are drawn as beacons (IssueBeacons); these flat dots stay only as a fallback layer.
  'issues-glow': [],
  'issues-dot': [],
  'issue-selected': [],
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

/**
 * A glowing shell around one building. It is a little wider and taller than the building itself:
 * a copy of exactly the same shape would sit in the same place as the walls and roof, and the map
 * would hide it behind them (that was the "hover does nothing / flickers" bug).
 */
function buildingGeoJSON(b: SelectedBuilding | null, pad: number): FeatureCollection {
  if (!b) return EMPTY
  // Houses get pitched roofs up to ~3 m above their walls (see houseRoofs.ts); cover them too.
  const roof = b.height >= 4 && b.height < 9 && b.minHeight === 0 ? 3.2 : 0
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'MultiPolygon', coordinates: b.rings.map((ring) => [grow(ring, pad)]) },
      properties: { height: b.height + roof + pad, base: Math.max(0, b.minHeight - 0.2) },
    }],
  }
}

/** Moves every corner of a ring `meters` away from its centre. */
function grow(ring: Position[], meters: number): Position[] {
  const pts = ring.slice(0, -1)
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const kx = 111_320 * Math.cos((cy * Math.PI) / 180)
  const ky = 110_540
  return ring.map(([x, y]) => {
    const dx = (x - cx) * kx
    const dy = (y - cy) * ky
    const d = Math.hypot(dx, dy) || 1
    const f = 1 + meters / d
    return [cx + (x - cx) * f, cy + (y - cy) * f]
  })
}

/** Same rise as the city's buildings, so a shell never towers over a building that is still growing in. */
const SHELL_HEIGHT: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['get', 'height']]
const SHELL_BASE: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['get', 'base']]
const HOVER_PAD = 0.9
const SELECTED_PAD = 0.6

function pointGeoJSON(loc: { lat: number; lon: number } | null): FeatureCollection {
  if (!loc) return EMPTY
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [loc.lon, loc.lat] }, properties: {} }] }
}

function moveCamera(map: MapLibreMap, focus: CityMapProps['focus']) {
  // "essential" keeps the flight even when the system asks for reduced motion; the app's own
  // Calm setting (Settings → Animations) turns it into an instant move instead.
  if (focus) {
    // On a phone, aim above the issue panel at the bottom of the map.
    const { clientWidth, clientHeight } = map.getContainer()
    const offsetY = clientWidth <= 760 ? Math.min(0, Math.max(118, clientHeight / 3) - clientHeight / 2) : 0
    map.flyTo({ center: [focus.lon, focus.lat], zoom: 17, pitch: 60, duration: 1400, offset: [0, offsetY], essential: !isCalm() })
  } else {
    map.flyTo({ center: CITY.center, zoom: CITY.zoom, pitch: CITY.pitch, bearing: CITY.bearing, duration: 1400, essential: !isCalm() })
  }
}

export function CityMap(props: CityMapProps) {
  const { lang, t, issueTitle } = useLang()
  const issueTitleRef = useRef(issueTitle)
  const [camera, setCamera] = useState({ pitch: CITY.pitch, bearing: CITY.bearing })
  const [satellite, setSatellite] = useState(readSatellite)
  const satelliteRef = useRef(satellite)
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const readyRef = useRef(false)
  const [mapReady, setMapReady] = useState(false)
  /** The real light over Dobrich (sun.ts), refreshed every minute */
  const lookRef = useRef<SkyLook>(skyLook(props.lookAt ? new Date(props.lookAt) : lookDate(), props.overcast))
  const ambienceRef = useRef<Ambience | null>(null)
  const stopTreesRef = useRef<(() => void) | null>(null)
  /** Which building the hover shell is drawn around ("" for none) */
  const hoverKey = useRef('')
  const keyboardHintId = useId()
  // Latest props for the map's event handlers (registered once)
  const latest = useRef(props)
  const tRef = useRef(t)
  const langRef = useRef(lang)
  useLayoutEffect(() => {
    latest.current = props
    tRef.current = t
    langRef.current = lang
    issueTitleRef.current = issueTitle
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
        style: createBaseStyle(latest.current.view, langRef.current, satelliteRef.current, lookRef.current),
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
    const handle = latest.current.mapHandle
    if (handle) handle.current = map
    provideTextures(map)
    map.on('moveend', () => setCamera({ pitch: map.getPitch(), bearing: map.getBearing() }))

    // Shadows for the buildings in view, rebuilt when the camera settles somewhere new.
    let shadowsKey = ''
    map.on('idle', () => {
      if (!readyRef.current) return
      const look = lookRef.current
      const c = map.getCenter()
      const key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${map.getZoom().toFixed(1)},${look.azimuth.toFixed(0)},${look.altitude.toFixed(0)}`
      if (key === shadowsKey) return
      shadowsKey = key
      updateShadows(map, look.azimuth, look.shadow > 0.02 ? look.altitude : -1)
    })

    // Pitched roofs for the houses in view, rebuilt when the view or the loaded tiles change.
    let roofsKey = ''
    map.on('idle', () => {
      if (!readyRef.current || latest.current.view !== 'overview') return
      const c = map.getCenter()
      const key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${map.getZoom().toFixed(1)},${map.getBearing().toFixed(0)},${map.getPitch().toFixed(0)}`
      if (key === roofsKey) return
      roofsKey = key
      map.getSource<GeoJSONSource>('house-roofs')?.setData(houseRoofs(map))
    })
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
    const loadTimeout = setTimeout(() => updateStatus('error'), 35_000)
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
      setMapReady(false)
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
      map.addSource('building-hover', { type: 'geojson', data: EMPTY })
      map.addSource('building-selected', { type: 'geojson', data: EMPTY })
      // See-through shells: the building stays visible inside, tinted by the glow.
      for (const [id, color, opacity] of [['building-hover', '#9fe3ff', 0.42], ['building-selected', '#ffc561', 0.6]] as const) {
        map.addLayer({
          id,
          type: 'fill-extrusion',
          source: id,
          paint: {
            'fill-extrusion-color': color,
            'fill-extrusion-height': SHELL_HEIGHT,
            'fill-extrusion-base': SHELL_BASE,
            'fill-extrusion-opacity': opacity,
            'fill-extrusion-vertical-gradient': false,
          },
        }, 'road-labels')
      }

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
      setMapReady(true)
      ambienceRef.current = startAmbience(map)
      addShadowLayer(map, map.getLayer('lamps-glow') ? 'lamps-glow' : 'buildings-3d')
      stopTreesRef.current = startTrees(map, 'buildings-3d')
      applyLook(map, lookRef.current)
      syncAll()
      if (latest.current.cameraToken) moveCamera(map, latest.current.focus)
      updateStatus('ready')
    })

    // Clicks: choose a place for a new report, open an issue, or show a place's name
    const onBeacon = (event: Event) => event.target instanceof Element && Boolean(event.target.closest('.beacon'))
    map.on('click', (e) => {
      if (!readyRef.current || onBeacon(e.originalEvent)) return
      const p = latest.current
      // A small ripple where the city was touched
      if (!isCalm()) {
        const ping = document.createElement('div')
        ping.className = p.reportMode ? 'map-ping map-ping-report' : 'map-ping'
        ping.style.left = `${e.point.x}px`
        ping.style.top = `${e.point.y}px`
        mapContainer.append(ping)
        setTimeout(() => ping.remove(), 900)
      }
      if (p.reportMode) {
        p.onPickLocation({ lat: e.lngLat.lat, lon: e.lngLat.lng })
        return
      }
      // Markers sit on top of buildings, so they win when both are under the mouse.
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE_LAYERS })
      const hit = hits.find((h) => !BUILDING_LAYERS.includes(h.layer.id)) ?? hits[0]
      if (!hit) {
        p.onSelectIssue(null)
        p.onSelectBuilding?.(null)
        popup.remove()
        return
      }
      if (BUILDING_LAYERS.includes(hit.layer.id)) {
        popup.remove()
        const building = hit.id === undefined ? null : buildingFromFeature(hit.id, hit.geometry, hit.properties, { lat: e.lngLat.lat, lon: e.lngLat.lng })
        p.onSelectIssue(null)
        p.onSelectBuilding?.(building)
        if (building) {
          // Bring the building into view beside the details panel (right on a computer, bottom on a phone).
          const { clientWidth, clientHeight } = map.getContainer()
          const phone = clientWidth <= 760
          map.easeTo({
            center: [building.center.lon, building.center.lat],
            zoom: Math.max(map.getZoom(), 16.6),
            offset: phone ? [0, -clientHeight * 0.22] : [-180, 0],
            duration: 900,
            essential: !isCalm(),
          })
        }
      } else if (hit.layer.id === 'issues-dot' || hit.layer.id === 'issues-columns') {
        p.onSelectIssue(String(hit.properties.id))
        popup.remove()
      } else {
        p.onSelectIssue(null)
        p.onSelectBuilding?.(null)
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

    // Hover: light up the building under the mouse and show a small label with what is there.
    const tooltip = document.createElement('div')
    tooltip.className = 'map-tooltip'
    tooltip.hidden = true
    mapContainer.append(tooltip)
    const keyOf = (b: SelectedBuilding | null | undefined) => (b ? `${b.center.lat.toFixed(7)},${b.center.lon.toFixed(7)}` : '')
    const setHover = (building: SelectedBuilding | null) => {
      // The selected building already glows; a second shell on it would fight with the first.
      const shown = building && keyOf(building) !== keyOf(latest.current.selectedBuilding) ? building : null
      const key = keyOf(shown)
      if (key === hoverKey.current || !readyRef.current) return
      hoverKey.current = key
      map.getSource<GeoJSONSource>('building-hover')?.setData(buildingGeoJSON(shown, HOVER_PAD))
    }
    const hideHover = () => {
      cancelAnimationFrame(frame)
      setHover(null)
      tooltip.hidden = true
    }
    let frame = 0
    let dragging = false
    map.on('dragstart', () => {
      dragging = true
      hideHover()
    })
    map.on('dragend', () => { dragging = false })
    map.on('mousemove', (e) => {
      cancelAnimationFrame(frame)
      if (onBeacon(e.originalEvent)) return hideHover()
      frame = requestAnimationFrame(() => {
        if (!readyRef.current || latest.current.reportMode || dragging) return hideHover()
        const layers = CLICKABLE_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none')
        const hits = map.queryRenderedFeatures(e.point, { layers })
        const hit = hits.find((h) => !BUILDING_LAYERS.includes(h.layer.id)) ?? hits[0]
        if (!hit) return hideHover()
        const at = { lat: e.lngLat.lat, lon: e.lngLat.lng }
        let text = ''
        if (BUILDING_LAYERS.includes(hit.layer.id)) {
          const building = buildingFromFeature(hit.id ?? 0, hit.geometry, hit.properties, at)
          setHover(building)
          if (building) text = buildingLabel(building)
        } else {
          setHover(null)
          if (hit.layer.id.startsWith('issues')) {
            const issue = latest.current.issues.find((i) => i.id === String(hit.properties.id))
            text = issue ? issueTitleRef.current(issue) : ''
          } else {
            text = String(hit.properties.name || tRef.current(`place_${hit.properties.kind as PlaceKind}`))
          }
        }
        tooltip.textContent = text
        tooltip.hidden = !text
        if (!text) return
        // Keep the label inside the map: flip it to the other side of the pointer near the edges.
        const { clientWidth, clientHeight } = mapContainer
        const w = tooltip.offsetWidth
        const h = tooltip.offsetHeight
        const x = e.point.x + 16 + w > clientWidth - 8 ? e.point.x - 16 - w : e.point.x + 16
        const y = e.point.y + 18 + h > clientHeight - 8 ? e.point.y - 14 - h : e.point.y + 18
        tooltip.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(Math.max(8, y))}px)`
      })
    })
    map.getCanvas().addEventListener('mouseleave', hideHover)
    const buildingLabel = (b: SelectedBuilding) => {
      const list = loadedBuildingDetails()
      if (!list) void loadBuildingDetails()
      const info = list ? findDetails(list, b) : null
      const l = langRef.current
      const name = info ? (l === 'en' ? info.nameEn || info.name : info.name || info.nameEn) : undefined
      const title = name || buildingUseLabel(info?.use, l) || buildingTypeLabel(info?.type, l) || tRef.current(b.height >= 12 ? 'buildingTall' : 'building')
      const floors = info?.levels ?? Math.max(1, Math.round((b.height - b.minHeight) / 3))
      return `${title} · ${floors} ${l === 'bg' ? (floors === 1 ? 'етаж' : 'етажа') : (floors === 1 ? 'floor' : 'floors')} · ${Math.round(b.height)} ${l === 'bg' ? 'м' : 'm'}`
    }

    return () => {
      disposed = true
      ambienceRef.current?.stop()
      ambienceRef.current = null
      stopTreesRef.current?.()
      stopTreesRef.current = null
      clearTimeout(loadTimeout)
      readyRef.current = false
      popup.remove()
      popupRef.current = null
      canvas.removeEventListener('keydown', onKeyDown)
      if (canvasRef) canvasRef.current = null
      map.remove()
      mapRef.current = null
      if (handle?.current === map) handle.current = null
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
    map.getSource<GeoJSONSource>('building-selected')?.setData(buildingGeoJSON(p.selectedBuilding ?? null, SELECTED_PAD))
    if (p.selectedBuilding && hoverKey.current) {
      // The clicked building now has its gold shell: drop the blue one, the next mouse move redraws it if needed.
      map.getSource<GeoJSONSource>('building-hover')?.setData(EMPTY)
      hoverKey.current = ''
    }
    map.setFilter('issue-selected', ['==', ['get', 'id'], p.selectedIssueId ?? ''])

    for (const [layer, views] of Object.entries(VISIBLE)) {
      map.setLayoutProperty(layer, 'visibility', views.includes(p.view) ? 'visible' : 'none')
    }
    map.setPaintProperty('places-dot', 'circle-color', p.view === 'accessibility' ? ['get', 'wcColor'] : ['get', 'color'])
    map.setPaintProperty('buildings-3d', 'fill-extrusion-color', buildingColor(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', buildingOpacity(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-pattern', buildingPattern(p.view, lookRef.current.night))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-base', bodyBase(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-height', bodyTop(p.view))
    for (const layer of ['buildings-roof', 'buildings-plinth', 'buildings-cornice']) map.setLayoutProperty(layer, 'visibility', roofVisible(p.view))
    for (const layer of GROUND_LAYERS) map.setLayoutProperty(layer, 'visibility', groundVisible(p.view, satelliteRef.current))
    map.setLayoutProperty('house-roofs', 'visibility', roofVisible(p.view))
    if (map.getLayer('trees-3d')) map.setLayoutProperty('trees-3d', 'visibility', roofVisible(p.view))
    const sat = satelliteRef.current
    map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none')
    for (const [key, value] of Object.entries(satellitePaint(p.view, lookRef.current))) map.setPaintProperty('satellite', key as 'raster-saturation', value)
    for (const layer of ['roads-minor', 'roads-major-casing', 'roads-major', 'road-centre']) map.setPaintProperty(layer, 'line-opacity', roadOpacity(sat, p.view))
    for (const layer of ['road-labels', 'place-labels']) map.setLayoutProperty(layer, 'text-field', labelField(lang))
  }

  /** Puts the sky, the light, the lamps and the shadows in line with a new look. */
  function applyLook(map: MapLibreMap, look: SkyLook) {
    map.setSky(look.sky)
    map.setLight(look.light)
    ambienceRef.current?.setLook(look.lamps)
    // Lit windows and night roofs; plain colours (pitched roofs, trees) darken into the night.
    map.setPaintProperty('buildings-roof', 'fill-extrusion-pattern', roofPattern(look.night))
    map.setPaintProperty('buildings-plinth', 'fill-extrusion-pattern', plinthPattern(look.night))
    const ground = groundPaint(look.night)
    map.setPaintProperty('buildings-cornice', 'fill-extrusion-color', ground.cornice)
    for (const layer of ['ground-grass', 'ground-park']) map.setPaintProperty(layer, 'fill-pattern', ground.grass)
    map.setPaintProperty('road-asphalt', 'line-pattern', ground.asphalt)
    map.setPaintProperty('road-paving', 'line-pattern', ground.paving)
    map.setPaintProperty('road-sidewalk', 'line-color', ground.sidewalk)
    map.setPaintProperty('road-markings', 'line-color', ground.markings)
    map.setPaintProperty('building-ao', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 15, 0, 16, ground.ao])
    map.setPaintProperty('house-roofs', 'fill-extrusion-color', nightColor(['get', 'color'], look.night))
    if (map.getLayer('trees-3d')) map.setPaintProperty('trees-3d', 'fill-extrusion-color', nightColor(['get', 'color'], look.night))
    if (map.getLayer(SHADOW_LAYER)) {
      map.setPaintProperty(SHADOW_LAYER, 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.1, 0.36 * look.shadow])
      updateShadows(map, look.azimuth, look.shadow > 0.02 ? look.altitude : -1)
    }
  }

  // The real sun moves: refresh the light every minute (and at once when the weather turns grey).
  useEffect(() => {
    const refresh = () => {
      const map = mapRef.current
      lookRef.current = skyLook(props.lookAt ? new Date(props.lookAt) : lookDate(), props.overcast)
      if (!map || !readyRef.current) return
      applyLook(map, lookRef.current)
      syncAll()
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    return () => clearInterval(timer)
    // applyLook and syncAll read the latest values from refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [props.overcast, props.lookAt, mapReady])

  // A slow turn around the city behind the main menu.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !props.spin || isCalm()) return
    let frame = 0
    let last = performance.now()
    const turn = (now: number) => {
      if (readyRef.current && !map.isMoving()) map.setBearing(map.getBearing() + (now - last) * 0.003)
      last = now
      frame = requestAnimationFrame(turn)
    }
    frame = requestAnimationFrame(turn)
    return () => cancelAnimationFrame(frame)
  }, [props.spin])

  useEffect(() => {
    satelliteRef.current = satellite
    try {
      localStorage.setItem('satellite', satellite ? 'on' : 'off')
    } catch {
      // Still works for this visit.
    }
    syncAll()
    // syncAll reads the latest values from refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [satellite])

  useEffect(syncAll, [props.issues, props.places, props.view, props.draftLocation, props.highlight, props.selectedIssueId, props.selectedBuilding, lang])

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
      <IssueBeacons
        map={mapRef}
        ready={mapReady}
        issues={props.issues}
        selectedId={props.selectedIssueId}
        visible={BEACON_VIEWS.includes(props.view)}
        passive={props.reportMode}
        onSelect={(id) => {
          popupRef.current?.remove()
          props.onSelectBuilding?.(null)
          props.onSelectIssue(id)
        }}
      />
      <MapControls map={mapRef} pitch={camera.pitch} bearing={camera.bearing} satellite={satellite} onSatellite={setSatellite} />
      {props.reportMode && <span id={keyboardHintId} hidden>{t('reportKeyboardHint')}</span>}
    </>
  )
}

/** Zoom, turn and tilt buttons, for people who don't know the mouse and touch gestures. */
function readSatellite() {
  try {
    return localStorage.getItem('satellite') !== 'off'
  } catch {
    return true
  }
}

function MapControls({ map, pitch, bearing, satellite, onSatellite }: {
  map: RefObject<MapLibreMap | null>
  pitch: number
  bearing: number
  satellite: boolean
  onSatellite: (on: boolean) => void
}) {
  const { t } = useLang()
  const flat = pitch < 10
  const run = (fn: (m: MapLibreMap) => void) => {
    if (map.current) fn(map.current)
  }
  return (
    <div className="map-controls" role="group" aria-label={t('mapControls')}>
      <button type="button" onClick={() => run((m) => m.zoomIn())} aria-label={t('mapZoomIn')} title={t('mapZoomIn')}><Plus size={18} aria-hidden /></button>
      <button type="button" onClick={() => run((m) => m.zoomOut())} aria-label={t('mapZoomOut')} title={t('mapZoomOut')}><Minus size={18} aria-hidden /></button>
      <span className="map-controls-gap" />
      <button type="button" onClick={() => run((m) => m.easeTo({ bearing: m.getBearing() - 45 }))} aria-label={t('mapRotateLeft')} title={t('mapRotateLeft')}><RotateCcw size={17} aria-hidden /></button>
      <button type="button" onClick={() => run((m) => m.easeTo({ bearing: 0, pitch: m.getPitch() }))} aria-label={t('mapNorth')} title={t('mapNorth')}>
        <Compass size={18} aria-hidden style={{ transform: `rotate(${-bearing - 45}deg)` }} />
      </button>
      <button type="button" onClick={() => run((m) => m.easeTo({ bearing: m.getBearing() + 45 }))} aria-label={t('mapRotateRight')} title={t('mapRotateRight')}><RotateCw size={17} aria-hidden /></button>
      <span className="map-controls-gap" />
      <button
        type="button"
        className="map-controls-tilt"
        onClick={() => run((m) => m.easeTo({ pitch: flat ? CITY.pitch : 0 }))}
        aria-label={t(flat ? 'map3d' : 'mapTop')}
        title={t(flat ? 'map3d' : 'mapTop')}
      >
        <span>{flat ? '3D' : '2D'}</span>
      </button>
      <button
        type="button"
        className={satellite ? 'active' : ''}
        onClick={() => onSatellite(!satellite)}
        aria-pressed={satellite}
        aria-label={t('mapSatellite')}
        title={t('mapSatellite')}
      >
        <Satellite size={17} aria-hidden />
      </button>
    </div>
  )
}
