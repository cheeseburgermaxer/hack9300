import type { FeatureCollection } from 'geojson'
import { Compass, Minus, Plus, Rotate3d, RotateCcw, RotateCw, Satellite, SquareDashed } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Map as MapLibreMap, Popup, setWorkerUrl, type GeoJSONSource, type JumpToOptions, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CATEGORIES, CITY, PLACE_KINDS, STATUS_COLORS, WHEELCHAIR_COLORS } from '../config'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import { useMotion } from '../motion'
import type { InfoView, Issue, Lang, Place, PlaceKind } from '../types'
import { buildingTypeLabel, buildingUseLabel, findDetails, loadBuildingDetails, loadedBuildingDetails, type SelectedBuilding } from '../buildings'
import type { CityLayer, CityBuildingInfo } from './city3d/CityLayer'
import { nightForMapTime, sunForMapTime, type MapTime } from './mapTime'
import { IssueBeacons } from './IssueBeacons'
import { startAmbience, type Ambience } from './ambience'
import { addGround, redrawGround, setGroundVisible } from './ground'
import { addShadowLayer, SHADOW_LAYER, updateShadows } from './shadows'
import { graphicsSettings, subscribeGraphics, useGraphicsPreset } from './graphics'
import { createBaseStyle, createLocalStyle, labelField, landmarkField, roadOpacity, satellitePaint } from './mapStyle'

// Vite needs the map's background worker file to be given explicitly.
setWorkerUrl(workerUrl)

export type MapStatus = 'loading' | 'ready' | 'error'

/** Where the camera flies: a point, and optionally how close (street level, 17, by default). */
export type CameraFocus = { lat: number; lon: number; zoom?: number }

export interface CityMapProps {
  issues: Issue[]
  places: Place[]
  view: InfoView
  reportMode: boolean
  draftLocation: { lat: number; lon: number } | null
  /** A gold ring on the map: a search result or "my location" */
  highlight?: { lat: number; lon: number } | null
  selectedIssueId: string | null
  /** The report the tutorial suggests: its pin gets an amber ring */
  suggestedIssueId?: string | null
  /** Change this number to fly the camera to `focus` (or back to the city view when focus is null). */
  cameraToken: number
  focus: CameraFocus | null
  canvasRef?: RefObject<HTMLCanvasElement | null>
  onStatusChange: (status: MapStatus) => void
  onSelectIssue: (id: string | null) => void
  onPickLocation: (loc: { lat: number; lon: number }) => void
  /** The clicked building, drawn in gold */
  selectedBuilding?: SelectedBuilding | null
  onSelectBuilding?: (building: SelectedBuilding | null) => void
  onSelectPlace: (place: Place) => void
  detailed: boolean
  time: MapTime
  orbit: boolean
  mapHandle: RefObject<MapLibreMap | null>
  /** Something covers the map (a menu): stop the animations that redraw it */
  paused?: boolean
  /** Repairs underway (and the week now): each shows as a working site on the map */
  works?: { issueId: string; due: number }[]
  week?: number
}

/** How far along a repair is, from the weeks it still has (it finishes at the end of week `due`). */
function workProgress(due: number | undefined, week: number | undefined) {
  if (due === undefined || week === undefined) return 0.5
  const left = due - week
  return left <= 0 ? 0.85 : left === 1 ? 0.55 : left === 2 ? 0.3 : 0.12
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const CLICKABLE_LAYERS = ['issues-dot', 'issues-columns', 'places-dot', 'places-label']

function toSelected(b: CityBuildingInfo): SelectedBuilding {
  return { id: b.id, center: b.center, height: b.ridge, minHeight: b.base, areaM2: b.areaM2, rings: [b.ring] }
}

/** Views where report beacons stand on the map */
const BEACON_VIEWS: InfoView[] = ['overview', 'issues', 'buildings']

/** Layers shown in each info view. */
const VISIBLE: Record<string, InfoView[]> = {
  'issues-heat': ['issues'],
  // The old vote columns: MapLibre draws them apart from the 3D city, so they cut through
  // buildings. The beacons' beams show the votes instead.
  'issues-columns': [],
  // Reports stand on the map as beacons (IssueBeacons); the flat dots stay as a hidden fallback.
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
  const d = 0.00003 // about 3 meters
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
        properties: { id: i.id, color: CATEGORIES[i.category].color, height: Math.min(40, 10 + i.votes * 1.2) },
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

/**
 * Keys that move the camera while held, by physical key (so they work with the Bulgarian layout too):
 * screen direction to slide in (x right, y down) and zoom direction.
 */
const CAMERA_KEYS: Record<string, { x: number; y: number; zoom: number }> = {
  KeyW: { x: 0, y: -1, zoom: 0 },
  KeyA: { x: -1, y: 0, zoom: 0 },
  KeyS: { x: 0, y: 1, zoom: 0 },
  KeyD: { x: 1, y: 0, zoom: 0 },
  KeyQ: { x: 0, y: 0, zoom: 1 },
  KeyE: { x: 0, y: 0, zoom: -1 },
}
/** Pixels per second while a move key is held */
const KEY_PAN_SPEED = 800
/** Zoom levels per second while a zoom key is held */
const KEY_ZOOM_SPEED = 1.8
/** The least time one press moves the camera for, however short the tap */
const KEY_TAP_SECONDS = 0.2

function moveCamera(map: MapLibreMap, focus: CityMapProps['focus']) {
  // MapLibre uses an instant move when the user prefers reduced motion.
  if (focus) {
    // On a phone, aim above the issue panel at the bottom of the map.
    const { clientWidth, clientHeight } = map.getContainer()
    const offsetY = clientWidth <= 760 ? Math.min(0, Math.max(118, clientHeight / 3) - clientHeight / 2) : 0
    map.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom ?? 17, duration: 800, offset: [0, offsetY] })
  } else {
    map.flyTo({ center: CITY.center, zoom: CITY.zoom, bearing: 0, duration: 800 })
  }
}

export function CityMap(props: CityMapProps) {
  const { lang, t, issueTitle } = useLang()
  const motion = useMotion()
  const issueTitleRef = useRef(issueTitle)
  const [camera, setCamera] = useState({ pitch: 0, bearing: 0 })
  const [baseReady, setBaseReady] = useState(false)
  const [detailStatus, setDetailStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [satellite, setSatellite] = useState(readSatellite)
  // A new texture resolution (the Max graphics preset) rebuilds the 3D city.
  const [graphicsPreset] = useGraphicsPreset()
  const textureScale = graphicsSettings(graphicsPreset).textureScale
  const satelliteRef = useRef(satellite)
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const cityRef = useRef<CityLayer | null>(null)
  const popupRef = useRef<Popup | null>(null)
  const readyRef = useRef(false)
  const nightRef = useRef(0)
  const sunRef = useRef(sunForMapTime('live'))
  const ambienceRef = useRef<Ambience | null>(null)
  const synced = useRef<{ props: CityMapProps; lang: Lang; satellite: boolean; night: number } | null>(null)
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
    const { canvasRef, mapHandle, onStatusChange } = latest.current
    onStatusChange('loading')

    const baseStyle = createBaseStyle(latest.current.view, langRef.current, false)
    let map: MapLibreMap
    try {
      map = new MapLibreMap({
        container: mapContainer,
        style: createLocalStyle(baseStyle),
        center: CITY.center,
        zoom: CITY.zoom,
        pitch: 0,
        bearing: 0,
        maxBounds: CITY.bounds,
        maxPitch: 75,
        // The aerial photos over Dobrich stop at zoom 18; past ~19.5 they turn to mush.
        maxZoom: 19.5,
        pixelRatio: graphicsSettings().pixelRatio,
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
    // For the developer panel and debugging in the console
    if (/[?&]dev\b/.test(location.search) || localStorage.getItem('dobrich.dev') === '1') (window as unknown as { dobrichMap?: MapLibreMap }).dobrichMap = map
    mapHandle.current = map
    // A new graphics preset applies at once: canvas resolution, street names, ground patterns and
    // satellite photos. The building textures are repainted by the 3D city effect below.
    // Resolution governor: while the map animates, the canvas resolution drops in steps when
    // frames take too long (under ~45 fps) and climbs back after a few smooth seconds, so slow
    // graphics chips keep a fluid camera. A pause between frames is idle time, not a slow frame.
    let scale = 1
    let last = 0
    let frames = 0
    let spent = 0
    let smooth = 0
    let changedAt = 0
    const ratio = () => Math.max(0.5, graphicsSettings().pixelRatio * scale)
    map.on('render', () => {
      const now = performance.now()
      const dt = now - last
      last = now
      if (dt > 250) {
        frames = 0
        spent = 0
        return
      }
      frames += 1
      spent += dt
      if (frames < 40 || now - changedAt < 1500) return
      const average = spent / frames
      frames = 0
      spent = 0
      let next = scale
      if (average > 22) {
        next = Math.max(0.6, scale * 0.85)
        smooth = 0
      } else if (average < 18 && scale < 1 && ++smooth >= 3) {
        next = Math.min(1, scale * 1.1)
        smooth = 0
      }
      if (Math.abs(next - scale) < 0.01) return
      scale = next
      changedAt = now
      map.setPixelRatio(ratio())
    })
    const applyGraphics = () => {
      const graphics = graphicsSettings()
      // A new preset starts again from its own full resolution.
      scale = 1
      if (map.getPixelRatio() !== graphics.pixelRatio) map.setPixelRatio(graphics.pixelRatio)
      if (!readyRef.current) return
      if (map.getLayer('road-labels')) map.setLayoutProperty('road-labels', 'symbol-spacing', graphics.streetNameSpacing)
      redrawGround(map)
      const style = map.getStyle()
      const photos = style.sources.satellite
      const index = style.layers.findIndex((layer) => layer.id === 'satellite')
      if (photos?.type !== 'raster' || index < 0 || photos.tileSize === graphics.satelliteTileSize) return
      map.removeLayer('satellite')
      map.removeSource('satellite')
      map.addSource('satellite', { ...photos, tileSize: graphics.satelliteTileSize })
      map.addLayer(style.layers[index], style.layers[index + 1]?.id)
    }
    const unsubscribeGraphics = subscribeGraphics(applyGraphics)
    map.on('moveend', () => {
      // The camera moves every frame while it slides or zooms: re-render the buttons only when they change.
      const pitch = map.getPitch()
      const bearing = map.getBearing()
      setCamera((c) => (c.pitch === pitch && c.bearing === bearing ? c : { pitch, bearing }))
    })
    // On a phone the open credits line runs under the report list: fold it to its (i) button.
    map.once('idle', () => {
      if (!window.matchMedia('(max-width: 760px)').matches) return
      const credits = map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')
      credits?.classList.remove('maplibregl-compact-show')
      credits?.removeAttribute('open')
    })
    const canvas = map.getCanvas()
    canvas.tabIndex = -1
    if (canvasRef) canvasRef.current = canvas
    const debugWindow = window as Window & { __map?: MapLibreMap }
    if (import.meta.env.DEV) debugWindow.__map = map
    const popup = new Popup({ closeButton: false, className: 'city-popup', offset: 10 })
    popupRef.current = popup

    // The local style is ready without a tile response. Imagery and street tiles arrive independently.
    let status: MapStatus = 'loading'
    let disposed = false
    const updateStatus = (next: MapStatus) => {
      if (disposed || next === status) return
      status = next
      clearTimeout(loadTimeout)
      canvas.tabIndex = next === 'ready' ? 0 : -1
      latest.current.onStatusChange(next)
    }
    const loadTimeout = setTimeout(() => updateStatus('error'), 15_000)
    map.on('error', (event) => {
      if (import.meta.env.DEV) console.error(event.error)
    })
    map.on('webglcontextlost', () => {
      readyRef.current = false
      setBaseReady(false)
      popup.remove()
      updateStatus('error')
    })

    map.once('load', () => {
      if (disposed) return
      for (const [id, source] of Object.entries(baseStyle.sources)) map.addSource(id, source)
      baseStyle.layers.forEach((layer, index) => {
        if (map.getLayer(layer.id)) return
        const anchor = baseStyle.layers.slice(index + 1).find((next) => map.getLayer(next.id))
        map.addLayer(layer, anchor?.id)
      })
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
          'fill-extrusion-opacity': 0.4,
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

      // Life on the ground: street detail and building shadows under the night tint, then cars and
      // street lamps above it (they glow at night), all under the labels and the 3D city.
      addGround(map, 'night-tint')
      addShadowLayer(map, 'night-tint')
      ambienceRef.current = startAmbience(map, 'issues-heat')
      ambienceRef.current.setPaused(Boolean(latest.current.paused))
      readyRef.current = true
      syncAll()
      if (latest.current.cameraToken) moveCamera(map, latest.current.focus)
      setBaseReady(true)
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
      // Markers sit on top of buildings, so they win when both are under the mouse.
      const layers = CLICKABLE_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none')
      const hit = map.queryRenderedFeatures(e.point, { layers })[0]
      const cityHit = hit ? null : (cityRef.current?.info(cityRef.current.pick(e.point.x, e.point.y)) ?? null)
      if (!hit && !cityHit) {
        p.onSelectIssue(null)
        p.onSelectBuilding?.(null)
        popup.remove()
        return
      }
      if (cityHit) {
        popup.remove()
        const building = toSelected(cityHit)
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
          })
        }
      } else if (!hit) {
        return
      } else if (hit.layer.id === 'issues-dot' || hit.layer.id === 'issues-columns') {
        p.onSelectIssue(String(hit.properties.id))
        popup.remove()
      } else {
        p.onSelectIssue(null)
        p.onSelectBuilding?.(null)
        const place = p.places.find((item) => item.id === String(hit.properties.id))
        if (place) p.onSelectPlace(place)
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
    let hovered = ''
    const setHover = (building: SelectedBuilding | null) => {
      const key = building ? `${building.center.lat},${building.center.lon}` : ''
      if (key === hovered || !readyRef.current) return
      hovered = key
      cityRef.current?.setHover(building ? (cityRef.current.indexOf(building.id) ?? -1) : -1)
    }
    const hideHover = () => {
      setHover(null)
      tooltip.hidden = true
    }
    const updateHover = (point: { x: number; y: number }) => {
      if (!readyRef.current || latest.current.reportMode || map.isMoving()) return hideHover()
      const layers = CLICKABLE_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none')
      const hit = map.queryRenderedFeatures([point.x, point.y], { layers })[0]
      const cityHit = hit ? null : (cityRef.current?.info(cityRef.current.pick(point.x, point.y)) ?? null)
      if (!hit && !cityHit) return hideHover()
      let text = ''
      if (cityHit) {
        const building = toSelected(cityHit)
        setHover(building)
        if (building) text = buildingLabel(building)
      } else {
        setHover(null)
        if (!hit) {
          text = ''
        } else if (hit.layer.id.startsWith('issues')) {
          const issue = latest.current.issues.find((i) => i.id === String(hit.properties.id))
          text = issue ? issueTitleRef.current(issue) : ''
        } else {
          text = String(hit.properties.name || tRef.current(`place_${hit.properties.kind as PlaceKind}`))
        }
      }
      tooltip.textContent = text
      tooltip.hidden = !text
      tooltip.style.transform = `translate(${Math.round(point.x + 14)}px, ${Math.round(point.y + 16)}px)`
    }
    let frame = 0
    // Where the mouse is over the map, to keep its label right while the keys move the city under it
    let cursorAt: { x: number; y: number } | null = null
    map.on('mousemove', (e) => {
      cursorAt = { x: e.point.x, y: e.point.y }
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => updateHover(e.point))
    })
    const onMouseLeave = () => {
      cursorAt = null
      hideHover()
    }
    canvas.addEventListener('mouseleave', onMouseLeave)

    // Camera keys: W A S D slide the city, Q zooms in and E zooms out, smoothly while held (the wheel zooms
    // too). Each press, however short, moves at least a small step. A click opens what is under the mouse.
    const pressed = new Map<string, { done: number; released: boolean }>()
    let lastHover = 0
    let loop = 0
    let lastFrame = 0
    const step = (now: number) => {
      loop = 0
      const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0
      lastFrame = now
      if (!readyRef.current || latest.current.paused || pressed.size === 0) {
        lastFrame = 0
        return
      }
      let x = 0
      let y = 0
      let zoom = 0
      for (const [code, press] of pressed) {
        // A released key finishes its tap first.
        const time = press.released ? Math.max(0, Math.min(dt, KEY_TAP_SECONDS - press.done)) : dt
        press.done += time
        const key = CAMERA_KEYS[code]
        x += key.x * time
        y += key.y * time
        zoom += key.zoom * time
        if (press.released && press.done >= KEY_TAP_SECONDS - 1e-6) pressed.delete(code)
      }
      // Two keys at once (W + D) slide diagonally at the same speed as one.
      const length = Math.hypot(x, y) / (dt || 1)
      const scale = length > 1 ? 1 / length : 1
      // A camera flight (a clicked building, a search result), a wheel zoom or a drag wins over the keys.
      // The keys' own steps are instant jumps, so they never count as moving.
      if (dt && (x || y || zoom) && !map.isMoving()) {
        const to: JumpToOptions = {}
        if (zoom) to.zoom = map.getZoom() + zoom * KEY_ZOOM_SPEED
        if (x || y) {
          const c = map.project(map.getCenter())
          to.center = map.unproject([c.x + x * scale * KEY_PAN_SPEED, c.y + y * scale * KEY_PAN_SPEED])
        }
        map.jumpTo(to)
        // The city moves under a still mouse: keep its label on what is under it now.
        if (cursorAt && now - lastHover > 120) {
          lastHover = now
          updateHover(cursorAt)
        }
      }
      loop = requestAnimationFrame(step)
    }
    const onCameraKey = (e: KeyboardEvent) => {
      if (!CAMERA_KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return
      if (!readyRef.current || latest.current.paused || document.querySelector('[aria-modal="true"]')) return
      const target = e.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return
      e.preventDefault()
      e.stopPropagation()
      const press = pressed.get(e.code)
      if (!press || press.released) pressed.set(e.code, { done: 0, released: false })
      if (!loop) loop = requestAnimationFrame(step)
    }
    const onCameraKeyUp = (e: KeyboardEvent) => {
      const press = pressed.get(e.code)
      if (press) press.released = true
    }
    // A key let go in another window never sends its key-up here.
    const releaseKeys = () => pressed.clear()
    window.addEventListener('keydown', onCameraKey, true)
    window.addEventListener('keyup', onCameraKeyUp, true)
    window.addEventListener('blur', releaseKeys)
    const buildingLabel = (b: SelectedBuilding) => {
      const list = loadedBuildingDetails()
      if (!list) void loadBuildingDetails()
      const info = list ? findDetails(list, b) : null
      const l = langRef.current
      const name = info ? (l === 'en' ? info.nameEn || info.name : info.name || info.nameEn) : undefined
      const title = name || buildingUseLabel(info?.use, l) || buildingTypeLabel(info?.type, l) || tRef.current(b.height >= 12 ? 'buildingTall' : 'building')
      return `${title} · ${Math.round(b.height)} ${l === 'bg' ? 'м' : 'm'}`
    }

    // Shadows follow the buildings in view: rebuilt when the camera settles somewhere new.
    let shadowKey = ''
    map.on('idle', () => {
      if (!readyRef.current || !map.getLayer(SHADOW_LAYER)) return
      const c = map.getCenter()
      const key = `${c.lng.toFixed(4)},${c.lat.toFixed(4)},${map.getZoom().toFixed(1)},${sunRef.current.azimuth.toFixed(0)},${sunRef.current.altitude.toFixed(0)}`
      if (key === shadowKey) return
      shadowKey = key
      updateShadows(map, sunRef.current.azimuth, sunRef.current.altitude)
    })

    return () => {
      disposed = true
      unsubscribeGraphics()
      ambienceRef.current?.stop()
      ambienceRef.current = null
      clearTimeout(loadTimeout)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(loop)
      canvas.removeEventListener('mouseleave', onMouseLeave)
      window.removeEventListener('keydown', onCameraKey, true)
      window.removeEventListener('keyup', onCameraKeyUp, true)
      window.removeEventListener('blur', releaseKeys)
      readyRef.current = false
      popup.remove()
      popupRef.current = null
      canvas.removeEventListener('keydown', onKeyDown)
      if (canvasRef) canvasRef.current = null
      map.remove()
      mapRef.current = null
      if (mapHandle.current === map) mapHandle.current = null
      cityRef.current = null
      synced.current = null
      if (import.meta.env.DEV && debugWindow.__map === map) delete debugWindow.__map
    }
    // The map is created only once; later prop changes are applied by the effects below.
  }, [])

  /** Update only the sources that changed. Setting data sends it through the tile workers again. */
  function syncAll() {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    const p = latest.current
    const lang = langRef.current
    const night = nightRef.current
    const previous = synced.current
    const before = previous?.props
    if (before?.issues !== p.issues) {
      map.getSource<GeoJSONSource>('issues')?.setData(issuesToGeoJSON(p.issues))
      map.getSource<GeoJSONSource>('issue-columns')?.setData(issueColumns(p.issues))
    }
    if (before?.places !== p.places || previous?.lang !== lang) map.getSource<GeoJSONSource>('places')?.setData(placesToGeoJSON(p.places, lang))
    if (before?.draftLocation !== p.draftLocation) map.getSource<GeoJSONSource>('draft')?.setData(pointGeoJSON(p.draftLocation))
    if (before?.highlight !== p.highlight) map.getSource<GeoJSONSource>('highlight')?.setData(pointGeoJSON(p.highlight ?? null))
    if (before?.selectedIssueId !== p.selectedIssueId) map.setFilter('issue-selected', ['==', ['get', 'id'], p.selectedIssueId ?? ''])

    if (before?.view !== p.view) {
      for (const [layer, views] of Object.entries(VISIBLE)) {
        map.setLayoutProperty(layer, 'visibility', views.includes(p.view) ? 'visible' : 'none')
      }
      map.setPaintProperty('places-dot', 'circle-color', p.view === 'accessibility' ? ['get', 'wcColor'] : ['get', 'color'])
    }
    if (before?.view !== p.view || previous?.night !== night) {
      const paint = satellitePaint(p.view, night)
      for (const property of ['raster-brightness-max', 'raster-brightness-min', 'raster-saturation', 'raster-contrast'] as const) {
        map.setPaintProperty('satellite', property, paint[property])
      }
    }
    if (previous?.night !== night) {
      map.setPaintProperty('night-tint', 'background-opacity', 0.28 * night)
      map.setPaintProperty('road-centre', 'line-color', `rgba(255,214,140,${0.35 + night * 0.35})`)
      map.setPaintProperty('road-centre', 'line-blur', night * 0.5)
    }
    cityRef.current?.setMode(p.view === 'overview' ? 'real' : p.view === 'buildings' ? 'height' : 'muted')
    cityRef.current?.setNight(night)
    const sun = sunRef.current
    cityRef.current?.setSun(sun.azimuth, sun.altitude)
    ambienceRef.current?.setLook(night)
    const real = p.view === 'overview' && p.detailed
    const sat = Boolean(p.detailed && satelliteRef.current)
    if (before?.view !== p.view || before?.detailed !== p.detailed || previous?.satellite !== sat) {
      setGroundVisible(map, real && sat)
      map.setLayoutProperty(SHADOW_LAYER, 'visibility', real ? 'visible' : 'none')
    }
    if (previous?.night !== night || before?.time !== p.time) {
      map.setPaintProperty(SHADOW_LAYER, 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.1, 0.34 * (1 - night)])
      updateShadows(map, sun.azimuth, night < 0.9 ? sun.altitude : -1)
    }
    cityRef.current?.setSelected(p.selectedBuilding ? Number(p.selectedBuilding.id) : null)
    if (previous?.satellite !== sat) {
      map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none')
      for (const layer of ['roads-minor', 'roads-major-casing', 'roads-major', 'road-centre']) map.setPaintProperty(layer, 'line-opacity', roadOpacity(sat))
    }
    if (previous?.lang !== lang) {
      for (const layer of ['road-labels', 'place-labels']) map.setLayoutProperty(layer, 'text-field', labelField(lang))
      if (map.getLayer('landmark-labels')) map.setLayoutProperty('landmark-labels', 'text-field', landmarkField(lang))
    }
    synced.current = { props: p, lang, satellite: sat, night }
  }

  useEffect(() => {
    const updateLight = () => {
      nightRef.current = nightForMapTime(props.time)
      sunRef.current = sunForMapTime(props.time)
      syncAll()
    }
    updateLight()
    if (props.time !== 'live') return
    const timer = setInterval(updateLight, 60_000)
    return () => clearInterval(timer)
    // syncAll reads the latest values from refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [props.time])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !props.orbit || motion === 'calm' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => {
      if (!document.hidden && readyRef.current && !map.isMoving()) map.setBearing(map.getBearing() + 0.18)
    }, 40)
    return () => clearInterval(timer)
  }, [props.orbit, motion])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!props.detailed) {
      if (map.getPitch() !== 0) map.easeTo({ pitch: 0 })
      return
    }
    let active = true
    let failed = false
    let preparedLayer: CityLayer | null = null
    const fail = () => {
      failed = true
      if (active) setDetailStatus('error')
    }
    const attachCity = () => {
      if (!active || failed || !readyRef.current || !preparedLayer) return
      cityRef.current = preparedLayer
      try {
        // No extra block layer for buildings past the 3D city: MapLibre's `within` filter only
        // understands points and lines, so it could not keep those blocks out of the city, and they
        // were drawn as beige boxes through every detailed building.
        map.addLayer(preparedLayer, 'road-labels')
      } catch {
        fail()
        preparedLayer.cancelPreparation()
      }
    }
    void import('./city3d/CityLayer').then(({ CityLayer }) => {
      if (!active) return
      setDetailStatus('loading')
      try {
        preparedLayer = new CityLayer(() => {
          if (!active || !readyRef.current) return
          syncAll()
          setDetailStatus('ready')
          map.easeTo({ pitch: CITY.pitch, bearing: CITY.bearing, duration: 550 })
        }, fail)
      } catch {
        fail()
        return
      }
      if (readyRef.current) attachCity()
      else map.once('load', attachCity)
    }, fail)
    return () => {
      active = false
      preparedLayer?.cancelPreparation()
      if (mapRef.current === map) {
        map.off('load', attachCity)
        if (map.getLayer('city-3d')) map.removeLayer('city-3d')
      }
      cityRef.current = null
    }
    // syncAll reads the latest values from refs; CityLayer reads the texture scale from the graphics settings.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [props.detailed, textureScale])

  // Repairs underway work live on the map: a site with a crane and a crew at each one, and a ring
  // that fills up week after week. Drawn only with the 3D city.
  const sitesRef = useRef<{ set: (list: import('../cinema/three/mapProps').WorkSite[]) => void; remove: () => void; restore: () => void } | null>(null)
  const working = props.issues.filter((i) => i.status === 'in_progress')
  const sitesKey = working.map((i) => `${i.id}:${workProgress(props.works?.find((w) => w.issueId === i.id)?.due, props.week)}`).join('|')
  useEffect(() => {
    const map = mapRef.current
    if (!map || detailStatus !== 'ready' || !props.detailed) return
    let active = true
    const list = working.map((i) => ({ id: i.id, lng: i.lon, lat: i.lat, progress: workProgress(props.works?.find((w) => w.issueId === i.id)?.due, props.week), big: i.category === 'road' || i.category === 'water' }))
    void import('../cinema/three/mapProps').then(({ workSites }) => {
      if (!active || mapRef.current !== map) return
      if (!sitesRef.current) sitesRef.current = workSites(map, { animate: graphicsPreset !== 'low' })
      else sitesRef.current.restore()
      sitesRef.current.set(list)
    }, () => {})
    return () => {
      active = false
    }
    // `working` and the works are summed up in sitesKey.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [sitesKey, detailStatus, props.detailed, graphicsPreset])
  useEffect(() => () => {
    sitesRef.current?.remove()
    sitesRef.current = null
  }, [])
  useEffect(() => {
    if (!props.detailed) {
      sitesRef.current?.remove()
      sitesRef.current = null
    }
  }, [props.detailed])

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

  useEffect(syncAll, [props.issues, props.places, props.view, props.draftLocation, props.highlight, props.selectedIssueId, props.selectedBuilding, props.detailed, lang])

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas()
    if (canvas) canvas.style.cursor = props.reportMode ? 'crosshair' : ''
  }, [props.reportMode])

  useEffect(() => {
    ambienceRef.current?.setPaused(Boolean(props.paused))
  }, [props.paused])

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

  // When the tutorial points at a report, make sure its pin is in the clear part of the map, between the panels.
  // One gentle nudge, keeping zoom, pitch and bearing; nothing happens if it is already in view.
  useEffect(() => {
    const id = props.suggestedIssueId
    const map = mapRef.current
    if (!id || !map || !baseReady) return
    const issue = latest.current.issues.find((i) => i.id === id)
    if (!issue) return
    const timer = window.setTimeout(() => {
      const box = map.getContainer().getBoundingClientRect()
      const blockers = ['.left-column', '.right-column', '.map-controls', '.advisor', '.bottom-bar', '.top-left', '.view-menu']
        .map((sel) => document.querySelector(sel)?.getBoundingClientRect())
        .filter((r): r is DOMRect => Boolean(r && r.width && r.height))
      const phone = box.width <= 760
      // The open rectangle: right of the left panels, left of the right ones, under the header, above the advisor and bar
      const left = phone ? 0 : Math.max(0, ...blockers.filter((r) => r.right < box.width / 2).map((r) => r.right - box.left)) + 24
      const right = phone ? box.width : Math.min(box.width, ...blockers.filter((r) => r.left > box.width / 2).map((r) => r.left - box.left)) - 24
      const top = Math.max(0, ...blockers.filter((r) => r.bottom < box.height / 3).map((r) => r.bottom - box.top)) + 48
      const bottom = Math.min(box.height, ...blockers.filter((r) => r.top > box.height / 2).map((r) => r.top - box.top)) - 36
      if (right - left < 80 || bottom - top < 80) return
      const at = map.project([issue.lon, issue.lat])
      if (at.x >= left && at.x <= right && at.y >= top && at.y <= bottom) return
      const offset: [number, number] = [(left + right) / 2 - box.width / 2, (top + bottom) / 2 - box.height / 2]
      map.easeTo({ center: [issue.lon, issue.lat], offset, duration: 1200 })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [props.suggestedIssueId, baseReady])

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
        ready={baseReady}
        issues={props.issues}
        selectedId={props.selectedIssueId}
        suggestedId={props.suggestedIssueId ?? null}
        visible={BEACON_VIEWS.includes(props.view)}
        passive={props.reportMode}
        onSelect={(id) => latest.current.onSelectIssue(id)}
      />
      {baseReady && <MapControls map={mapRef} pitch={camera.pitch} bearing={camera.bearing} detailed={props.detailed} satellite={satellite} onSatellite={setSatellite} />}
      {baseReady && props.detailed && detailStatus !== 'ready' && (
        <p className="map-detail-notice" role="status">{t(detailStatus === 'loading' ? 'mapDetailLoading' : 'mapDetailError')}</p>
      )}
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

function MapControls({ map, pitch, bearing, detailed, satellite, onSatellite }: {
  map: RefObject<MapLibreMap | null>
  pitch: number
  bearing: number
  detailed: boolean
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
      {detailed && <>
      <span className="map-controls-gap" />
      <button
        type="button"
        className="map-controls-tilt"
        onClick={() => run((m) => m.easeTo({ pitch: flat ? CITY.pitch : 0 }))}
        aria-label={t(flat ? 'map3d' : 'mapTop')}
        title={t(flat ? 'map3d' : 'mapTop')}
      >
        {flat ? <Rotate3d size={17} aria-hidden /> : <SquareDashed size={17} aria-hidden />}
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
      </>}
    </div>
  )
}
