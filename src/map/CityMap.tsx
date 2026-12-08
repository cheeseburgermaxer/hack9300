import type { FeatureCollection } from 'geojson'
import { Compass, Minus, Plus, RotateCcw, RotateCw, Satellite } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Map as MapLibreMap, Popup, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CATEGORIES, CITY, PLACE_KINDS, STATUS_COLORS, WHEELCHAIR_COLORS } from '../config'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { InfoView, Issue, Lang, Place, PlaceKind } from '../types'
import { buildingFromFeature, buildingTypeLabel, buildingUseLabel, findDetails, loadBuildingDetails, loadedBuildingDetails, type SelectedBuilding } from '../buildings'
import { provideTextures } from './buildingTextures'
import { buildingColor, buildingOpacity, buildingPattern, createBaseStyle, labelField, roadOpacity, roofVisible, satellitePaint } from './mapStyle'
import { houseRoofs } from './houseRoofs'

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
  /** Slowly turn the camera around the city (behind the main menu) */
  spin?: boolean
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const CLICKABLE_LAYERS = ['issues-dot', 'issues-columns', 'places-dot', 'places-label', 'buildings-3d']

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

/** One building shape, raised a little above the city so it covers the original. */
function buildingGeoJSON(b: SelectedBuilding | null): FeatureCollection {
  if (!b) return EMPTY
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'MultiPolygon', coordinates: b.rings.map((ring) => [ring]) },
      properties: { height: b.height + 0.3, base: b.minHeight },
    }],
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
  const { lang, t, issueTitle } = useLang()
  const issueTitleRef = useRef(issueTitle)
  const [camera, setCamera] = useState({ pitch: CITY.pitch, bearing: CITY.bearing })
  const [satellite, setSatellite] = useState(readSatellite)
  const satelliteRef = useRef(satellite)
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
        style: createBaseStyle(latest.current.view, langRef.current, satelliteRef.current),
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
    provideTextures(map)
    map.on('moveend', () => setCamera({ pitch: map.getPitch(), bearing: map.getBearing() }))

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
      for (const [id, color] of [['building-hover', '#8fb4dc'], ['building-selected', '#ffc94d']]) {
        map.addLayer({
          id,
          type: 'fill-extrusion',
          source: id,
          paint: {
            'fill-extrusion-color': color,
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-base': ['get', 'base'],
            'fill-extrusion-opacity': 0.95,
            'fill-extrusion-vertical-gradient': true,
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
      // Markers sit on top of buildings, so they win when both are under the mouse.
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE_LAYERS })
      const hit = hits.find((h) => h.layer.id !== 'buildings-3d') ?? hits[0]
      if (!hit) {
        p.onSelectIssue(null)
        p.onSelectBuilding?.(null)
        popup.remove()
        return
      }
      if (hit.layer.id === 'buildings-3d') {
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
    let hovered = ''
    const setHover = (building: SelectedBuilding | null) => {
      const key = building ? `${building.center.lat},${building.center.lon}` : ''
      if (key === hovered || !readyRef.current) return
      hovered = key
      map.getSource<GeoJSONSource>('building-hover')?.setData(buildingGeoJSON(building))
    }
    const hideHover = () => {
      setHover(null)
      tooltip.hidden = true
    }
    let frame = 0
    map.on('mousemove', (e) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!readyRef.current || latest.current.reportMode) return hideHover()
        const layers = CLICKABLE_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none')
        const hits = map.queryRenderedFeatures(e.point, { layers })
        const hit = hits.find((h) => h.layer.id !== 'buildings-3d') ?? hits[0]
        if (!hit) return hideHover()
        const at = { lat: e.lngLat.lat, lon: e.lngLat.lng }
        let text = ''
        if (hit.layer.id === 'buildings-3d') {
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
        tooltip.style.transform = `translate(${Math.round(e.point.x + 14)}px, ${Math.round(e.point.y + 16)}px)`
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
      return `${title} · ${Math.round(b.height)} ${l === 'bg' ? 'м' : 'm'}`
    }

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
    map.getSource<GeoJSONSource>('building-selected')?.setData(buildingGeoJSON(p.selectedBuilding ?? null))
    map.setFilter('issue-selected', ['==', ['get', 'id'], p.selectedIssueId ?? ''])

    for (const [layer, views] of Object.entries(VISIBLE)) {
      map.setLayoutProperty(layer, 'visibility', views.includes(p.view) ? 'visible' : 'none')
    }
    map.setPaintProperty('places-dot', 'circle-color', p.view === 'accessibility' ? ['get', 'wcColor'] : ['get', 'color'])
    map.setPaintProperty('buildings-3d', 'fill-extrusion-color', buildingColor(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-opacity', buildingOpacity(p.view))
    map.setPaintProperty('buildings-3d', 'fill-extrusion-pattern', buildingPattern(p.view))
    map.setLayoutProperty('buildings-roof', 'visibility', roofVisible(p.view))
    map.setLayoutProperty('house-roofs', 'visibility', roofVisible(p.view))
    const sat = satelliteRef.current
    map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none')
    const satPaint = satellitePaint(p.view)
    map.setPaintProperty('satellite', 'raster-brightness-max', satPaint['raster-brightness-max'])
    map.setPaintProperty('satellite', 'raster-saturation', satPaint['raster-saturation'])
    for (const layer of ['roads-minor', 'roads-major-casing', 'roads-major', 'road-centre']) map.setPaintProperty(layer, 'line-opacity', roadOpacity(sat))
    for (const layer of ['road-labels', 'place-labels']) map.setLayoutProperty(layer, 'text-field', labelField(lang))
  }

  // A slow turn around the city behind the main menu.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !props.spin || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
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
