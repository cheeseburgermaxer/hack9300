import type { Map as MapLibreMap } from 'maplibre-gl'
import { CITY3D_AREA } from '../config'

// The detailed 3D city (city3d/) covers CITY3D_AREA. A tilted view can see past it towards the
// horizon, where the aerial photo still shows villages: there every building of the base map's
// own tiles is raised as a simple block at its mapped height, so no building is left flat.

export const FAR_BUILDINGS = 'buildings-far'

const [west, south, east, north] = CITY3D_AREA
const AREA = {
  type: 'Polygon' as const,
  coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
}

/** Adds the blocks under `before` (the night tint, so evenings darken them with the photo). */
export function addFarBuildings(map: MapLibreMap, before: string) {
  if (map.getLayer(FAR_BUILDINGS)) return
  map.addLayer(
    {
      id: FAR_BUILDINGS,
      type: 'fill-extrusion',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 13,
      filter: ['!', ['within', AREA]],
      paint: {
        'fill-extrusion-color': '#cfc6b6',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.92,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    before,
  )
}

export function removeFarBuildings(map: MapLibreMap) {
  if (map.getLayer(FAR_BUILDINGS)) map.removeLayer(FAR_BUILDINGS)
}
