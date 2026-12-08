import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'

const MIN_ZOOM = 15.3
const MAX_TREES = 1800
const REBUILD_DELAY = 60
const VIEW_PAD = 32
const SPACING = 13
// Keep the grid fixed in Dobrich, including when a polygon is clipped by a tile edge.
const METERS_PER_LON = 111_320 * Math.cos(43.57 * Math.PI / 180)
const METERS_PER_LAT = 111_130
const CELL_LON = SPACING / METERS_PER_LON
const CELL_LAT = SPACING / METERS_PER_LAT
const WORLD_COLUMNS = Math.ceil(360 / CELL_LON)
const EMPTY: FeatureCollection<Polygon> = { type: 'FeatureCollection', features: [] }

const GREENS = [
  ['#2f4a2c', '#365232', '#3d5a39'],
  ['#3a5a33', '#406039', '#496a40'],
  ['#45663a', '#4b6c3f', '#527447'],
  ['#2a3f2a', '#314831', '#394f37'],
]

const TRUNK = Array.from({ length: 8 }, (_, i) => {
  const angle = i * Math.PI / 4
  return [Math.cos(angle), Math.sin(angle)]
})
const CROWNS = Array.from({ length: 8 }, (_, shape) => Array.from({ length: 9 }, (_, i) => {
  const angle = (i / 9 + shape / 17) * 2 * Math.PI
  const edge = 0.88 + 0.16 * ((i * 3 + shape * 5) % 7) / 6
  return [Math.cos(angle) * edge, Math.sin(angle) * edge]
}))

interface Area {
  west: number
  south: number
  east: number
  north: number
}

interface Tree {
  lon: number
  lat: number
  seed: number
}

type Edge = [lon: number, south: number, north: number, slope: number]

function hash(x: number, y: number) {
  let value = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77)
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d)
  return (value ^ (value >>> 15)) >>> 0
}

function boundsOf(ring: Position[]): Area {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  for (const [lon, lat] of ring) {
    west = Math.min(west, lon)
    south = Math.min(south, lat)
    east = Math.max(east, lon)
    north = Math.max(north, lat)
  }
  return { west, south, east, north }
}

function edgesByRow(rings: Position[][], firstY: number, lastY: number) {
  const rows: Edge[][] = Array.from({ length: lastY - firstY + 1 }, () => [])
  // Each test only crosses edges near its latitude. Holes count as another boundary.
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i]
      const [prevX, prevY] = ring[i - 1]
      if (y === prevY) continue
      const south = Math.min(y, prevY), north = Math.max(y, prevY)
      const start = Math.max(firstY, Math.floor(south / CELL_LAT))
      const end = Math.min(lastY, Math.floor(north / CELL_LAT))
      if (start > end) continue
      const edge: Edge = [y === south ? x : prevX, south, north, (x - prevX) / (y - prevY)]
      for (let row = start; row <= end; row++) rows[row - firstY].push(edge)
    }
  }
  return rows
}

function insidePolygon(lon: number, lat: number, edges: Edge[]) {
  let inside = false
  for (const [x, south, north, slope] of edges) {
    if (lat >= south && lat < north && lon < x + slope * (lat - south)) inside = !inside
  }
  return inside
}

function keepTree(trees: Tree[], tree: Tree) {
  if (trees.length < MAX_TREES) {
    trees.push(tree)
    if (trees.length === MAX_TREES) trees.sort((a, b) => b.seed - a.seed)
    return
  }
  // Once full, keep the largest hash at the root of a heap for quick rejection.
  // Small hashes win regardless of the order in which the source returns tiles.
  let slot = 0
  let child = 1
  while (child < trees.length) {
    if (child + 1 < trees.length && trees[child + 1].seed > trees[child].seed) child++
    if (tree.seed >= trees[child].seed) break
    trees[slot] = trees[child]
    slot = child
    child = slot * 2 + 1
  }
  trees[slot] = tree
}

function plantTrees(rings: Position[][], view: Area, density: number, seen: Set<number>, trees: Tree[]) {
  const outer = rings[0]
  if (!outer || outer.length < 4) return
  const box = boundsOf(outer)
  const west = Math.max(box.west, view.west), east = Math.min(box.east, view.east)
  const south = Math.max(box.south, view.south), north = Math.min(box.north, view.north)
  if (west >= east || south >= north) return

  const firstX = Math.floor(west / CELL_LON), lastX = Math.floor(east / CELL_LON)
  const firstY = Math.floor(south / CELL_LAT), lastY = Math.floor(north / CELL_LAT)
  const rows = edgesByRow(rings, firstY, lastY)
  for (let y = firstY; y <= lastY; y++) {
    const edges = rows[y - firstY]
    if (!edges.length) continue
    for (let x = firstX; x <= lastX; x++) {
      const seed = hash(x, y)
      if ((seed & 255) >= density) continue
      if (trees.length === MAX_TREES && seed >= trees[0].seed) continue
      // Combining the cell coordinates also deduplicates overlapping parks and tile fragments.
      const key = y * WORLD_COLUMNS + x
      if (seen.has(key)) continue
      const lon = (x + 0.15 + ((seed >>> 8) & 255) * (0.7 / 255)) * CELL_LON
      const lat = (y + 0.15 + ((seed >>> 16) & 255) * (0.7 / 255)) * CELL_LAT
      if (lon < west || lon > east || lat < south || lat > north || !insidePolygon(lon, lat, edges)) continue
      seen.add(key)
      keepTree(trees, { lon, lat, seed })
    }
  }
}

function treePart(tree: Tree, shape: number[][], radius: number, base: number, top: number, color: string): Feature<Polygon> {
  const dx = radius / METERS_PER_LON, dy = radius / METERS_PER_LAT
  const ring = shape.map(([x, y]) => [tree.lon + x * dx, tree.lat + y * dy])
  ring.push(ring[0])
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { base, top, color } }
}

function buildTrees(map: MapLibreMap, view: Area): FeatureCollection<Polygon> {
  const seen = new Set<number>()
  const trees: Tree[] = []
  for (const sourceLayer of ['park', 'landcover']) {
    const filter: FilterSpecification | undefined = sourceLayer === 'landcover'
      ? ['match', ['get', 'class'], ['wood', 'grass'], true, false]
      : undefined
    for (const feature of map.querySourceFeatures('omt', { sourceLayer, filter })) {
      const kind = feature.properties?.class
      if (kind === 'farmland') continue
      const wood = kind === 'wood'
      // Landcover also labels meadows and other open ground as grass. Plant only the parks.
      const park = sourceLayer === 'park' || (kind === 'grass' && feature.properties?.subclass === 'park')
      if (!wood && !park) continue
      const geometry = feature.geometry
      const density = wood ? 232 : 94
      if (geometry.type === 'Polygon') plantTrees(geometry.coordinates, view, density, seen, trees)
      if (geometry.type === 'MultiPolygon') {
        for (const polygon of geometry.coordinates) plantTrees(polygon, view, density, seen, trees)
      }
    }
  }
  const features: Feature<Polygon>[] = []
  for (const tree of trees) {
    const seed = hash(Math.round(tree.lon * 1e6), Math.round(tree.lat * 1e6))
    const height = 6 + ((seed >>> 8) & 255) * (8 / 255)
    const radius = 2 + ((seed >>> 16) & 255) * (2.5 / 255)
    const colors = GREENS[seed & 3]
    const crown = CROWNS[(seed >>> 2) & 7]
    const lower = 2.45 + (height - 2.45) * 0.43
    features.push(treePart(tree, TRUNK, 0.4, 0, 2.5, '#3a3027'))
    features.push(treePart(tree, crown, radius, 2.45, lower, colors[0]))
    if (height < 8) {
      features.push(treePart(tree, crown, radius * 0.68, lower, height, colors[1]))
    } else {
      const middle = 2.45 + (height - 2.45) * 0.78
      features.push(treePart(tree, crown, radius * 0.77, lower, middle, colors[1]))
      features.push(treePart(tree, crown, radius * 0.46, middle, height, colors[2]))
    }
  }
  return { type: 'FeatureCollection', features }
}

/** Adds trees to a loaded style and returns a cleanup for updates and any pending rebuild. */
export function startTrees(map: MapLibreMap, before?: string): () => void {
  if (!map.getSource('trees')) map.addSource('trees', { type: 'geojson', data: EMPTY, tolerance: 0.15 })
  if (!map.getLayer('trees-3d')) {
    map.addLayer({
      id: 'trees-3d',
      type: 'fill-extrusion',
      source: 'trees',
      minzoom: MIN_ZOOM,
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'top'],
        'fill-extrusion-base': ['get', 'base'],
        'fill-extrusion-opacity': 1,
      },
    }, before)
  }

  let viewKey = ''
  let pending: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(pending)
  const onIdle = () => {
    cancel()
    const visible = map.getZoom() >= MIN_ZOOM
    const bounds = visible ? map.getBounds() : null
    const key = bounds ? bounds.toArray().flat().map((n) => n.toFixed(5)).join(',') : 'hidden'
    if (key === viewKey) return
    pending = setTimeout(() => {
      const source = map.getSource<GeoJSONSource>('trees')
      if (!source || map.isMoving() || (bounds && !map.getSource('omt'))) return
      viewKey = key
      const data = bounds ? buildTrees(map, {
        west: bounds.getWest() - VIEW_PAD / METERS_PER_LON,
        south: bounds.getSouth() - VIEW_PAD / METERS_PER_LAT,
        east: bounds.getEast() + VIEW_PAD / METERS_PER_LON,
        north: bounds.getNorth() + VIEW_PAD / METERS_PER_LAT,
      }) : EMPTY
      void source.setData(data)
    }, REBUILD_DELAY)
  }
  map.on('movestart', cancel)
  map.on('idle', onIdle)
  return () => {
    cancel()
    map.off('movestart', cancel)
    map.off('idle', onIdle)
  }
}
