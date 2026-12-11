// Builds the 3D city of Dobrich from OpenStreetMap and saves it to public/data/city3d.json:
// every building's exact outline, floors, height, roof shape and colours, plus trees.
// Missing floor counts are taken from the nearest buildings of the same kind that have them,
// so a street of houses or a block estate keeps its real look even where the map is incomplete.
// Houses OpenStreetMap has not mapped yet (whole villa zones such as Лозята) come from
// Microsoft's building footprints, traced from aerial photos (ODbL, like OpenStreetMap; the map
// credits them). One is used only where no OpenStreetMap building overlaps it.
//
//   npm run fetch-city3d                       downloads fresh data (1-3 minutes)
//   npm run fetch-city3d -- --cache <folder>   reuses raw downloads saved there (and saves new ones)

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

// Everything the camera can show: CITY.bounds in src/config.ts (43.50–43.64 N, 27.73–27.94 E), plus
// about 2 km beyond it for the horizon of a tilted view. This takes in the whole town of Dobrich
// and the villages and villa zones around it (Бранище, Лозята, …): south, west, north, east.
// Must match CITY3D_AREA in src/config.ts.
const BBOX = '43.480,27.700,43.660,27.970'
// Must match CITY.center in src/config.ts: positions are stored in meters from here.
const ORIGIN = [27.8295, 43.5705]

const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

// Ways and nodes are asked for with "out tags geom" (no node lists, which we do not need), but
// relations need plain "out geom": "tags" would leave out their members, and so their shape.
const QUERIES = {
  buildings: `[out:json][timeout:240];
    (way[building](${BBOX});way["building:part"](${BBOX}););out tags geom;
    relation[building][type=multipolygon](${BBOX});out geom;`,
  context: `[out:json][timeout:240];(
    way[landuse~"^(industrial|commercial|retail|residential|garages|railway|farmyard|construction|grass|forest|cemetery|allotments|orchard)$"](${BBOX});
    way[leisure~"^(park|garden|pitch|playground|stadium|sports_centre|track|swimming_pool)$"](${BBOX});
    way[natural~"^(wood|scrub|tree_row|water)$"](${BBOX});
    node[natural=tree](${BBOX});
    node[shop](${BBOX});
    node[amenity~"^(restaurant|cafe|bar|pub|fast_food|bank|pharmacy|clinic|dentist|post_office|ice_cream|bureau_de_change)$"](${BBOX});
    node[office](${BBOX});
  );out tags geom;
  (
    relation[landuse~"^(industrial|commercial|retail|residential|garages|forest|grass|cemetery)$"](${BBOX});
    relation[leisure~"^(park|garden)$"](${BBOX});
    relation[natural~"^(wood|water)$"](${BBOX});
  );out geom;`,
  roads: `[out:json][timeout:240];way[highway](${BBOX});out tags geom;`,
}

/** How old a server's copy of OpenStreetMap is, if older than a few days (null when it is fresh). */
function staleness(json) {
  const base = Date.parse(json.osm3s?.timestamp_osm_base ?? '')
  if (!Number.isFinite(base)) return null
  const days = (Date.now() - base) / 86_400_000
  return days > 3 ? `from ${new Date(base).toISOString().slice(0, 10)}` : null
}

const args = process.argv.slice(2)
const cacheDir = args.includes('--cache') ? args[args.indexOf('--cache') + 1] : null

async function download(name) {
  const cached = cacheDir && path.join(cacheDir, `raw-${name}.json`)
  if (cached && existsSync(cached)) {
    console.log(`Using cached ${name} from ${cached}`)
    return JSON.parse(await readFile(cached, 'utf8'))
  }
  let wait = 5000
  for (let round = 1; round <= 8; round++) {
    for (const url of SERVERS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'hack9300-city-map/0.2' },
          body: 'data=' + encodeURIComponent(QUERIES[name]),
        })
        const text = await res.text()
        if (res.ok && text.startsWith('{')) {
          // Some public mirrors lag months behind OpenStreetMap: their answers miss whole new streets.
          const age = staleness(JSON.parse(text))
          if (age) {
            console.warn(`${new URL(url).host} has old data (${age}), trying the next server...`)
            continue
          }
          if (cached) {
            await mkdir(cacheDir, { recursive: true })
            await writeFile(cached, text)
          }
          console.log(`Downloaded ${name} (${Math.round(text.length / 1024)} KB) from ${new URL(url).host}`)
          return JSON.parse(text)
        }
        console.warn(`${new URL(url).host} answered ${res.status} for ${name}, trying the next server...`)
      } catch (err) {
        console.warn(`${new URL(url).host} failed (${err.message}), trying the next server...`)
      }
    }
    console.warn(`All servers busy, waiting ${wait / 1000}s (round ${round})...`)
    await new Promise((r) => setTimeout(r, wait))
    wait = Math.min(wait * 2, 30000)
  }
  throw new Error('Could not reach any Overpass server. Try again later; the existing city3d.json still works.')
}

// ---------- Microsoft building footprints ----------

const MS_INDEX = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv'

/** Bing Maps quadkey of the tile at zoom `z` that holds (lat, lon): the Microsoft files are split by these. */
function quadkey(lat, lon, z) {
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const s = Math.sin((lat * Math.PI) / 180)
  const y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)
  let key = ''
  for (let i = z; i > 0; i--) {
    const bit = 1 << (i - 1)
    key += ((x & bit) ? 1 : 0) + ((y & bit) ? 2 : 0)
  }
  return key
}

async function fetchCached(url, file, binary) {
  const cached = cacheDir && path.join(cacheDir, file)
  if (cached && existsSync(cached)) return binary ? readFile(cached) : readFile(cached, 'utf8')
  const res = await fetch(url, { headers: { 'User-Agent': 'hack9300-city-map/0.2' } })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  const data = binary ? Buffer.from(await res.arrayBuffer()) : await res.text()
  if (cached) {
    await mkdir(cacheDir, { recursive: true })
    await writeFile(cached, data)
  }
  return data
}

/** Outer rings ([lon, lat] lists) of every Microsoft footprint whose first corner is inside BBOX. */
async function downloadMicrosoft() {
  const [south, west, north, east] = BBOX.split(',').map(Number)
  const keys = new Set()
  for (let lat = south; lat <= north + 0.05; lat += 0.05) {
    for (let lon = west; lon <= east + 0.05; lon += 0.05) keys.add(quadkey(Math.min(lat, north), Math.min(lon, east), 9))
  }
  const index = await fetchCached(MS_INDEX, 'ms-index.csv', false)
  const rings = []
  for (const key of keys) {
    const row = index.split('\n').find((line) => line.split(',')[1] === key)
    if (!row) continue
    const url = row.split(',')[2]
    const lines = gunzipSync(await fetchCached(url, `ms-${key}.csv.gz`, true)).toString('utf8').split('\n')
    let n = 0
    for (const line of lines) {
      if (!line.trim()) continue
      const ring = JSON.parse(line).geometry?.coordinates?.[0]
      if (!ring?.length) continue
      const [lon, lat] = ring[0]
      if (lat < south || lat > north || lon < west || lon > east) continue
      rings.push(ring)
      n++
    }
    console.log(`Microsoft footprints: ${n} in the area from tile ${key}`)
  }
  return rings
}

// ---------- Projection: Web Mercator meters around ORIGIN, exactly as the map draws them ----------

const EARTH_CIRCUMFERENCE = 2 * Math.PI * 6371008.8
const mercX = (lon) => (180 + lon) / 360
const mercY = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360
const O = { x: mercX(ORIGIN[0]), y: mercY(ORIGIN[1]) }
const METER = 1 / EARTH_CIRCUMFERENCE / Math.cos((ORIGIN[1] * Math.PI) / 180) // mercator units per meter at the origin
const project = (lon, lat) => [(mercX(lon) - O.x) / METER, -(mercY(lat) - O.y) / METER]

// ---------- Geometry helpers (x east, y north, meters) ----------

function signedArea(ring) {
  let s = 0
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % n]
    s += x1 * y2 - x2 * y1
  }
  return s / 2
}

function insideRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function centroid(ring) {
  let a = 0, cx = 0, cy = 0
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % n]
    const f = x1 * y2 - x2 * y1
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f
  }
  if (Math.abs(a) < 1e-9) return ring[0]
  return [cx / (3 * a), cy / (3 * a)]
}

function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0
  t = Math.max(0, Math.min(1, t))
  const qx = ax + t * dx - px, qy = ay + t * dy - py
  return qx * qx + qy * qy
}

/** Open ring (no repeated last point), duplicates and nearly straight corners removed. */
function cleanRing(points) {
  let ring = points.map(([lon, lat]) => project(lon, lat))
  if (ring.length > 1) {
    const a = ring[0], b = ring[ring.length - 1]
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) ring.pop()
  }
  ring = ring.filter((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length]
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.15
  })
  // Drop corners that are almost straight (keeps triangles low without changing the shape).
  // Each corner is measured from the last corner kept, so a smooth curve (a silo, a tank, a
  // chimney) keeps a corner every few steps instead of losing all of them at once.
  for (let pass = 0; pass < 2 && ring.length > 4; pass++) {
    const kept = []
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]
      const a = kept.length ? kept[kept.length - 1] : ring[ring.length - 1]
      const b = ring[(i + 1) % ring.length]
      const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])
      const la = Math.hypot(p[0] - a[0], p[1] - a[1])
      const lb = Math.hypot(b[0] - p[0], b[1] - p[1])
      const deviation = Math.abs(cross) / Math.max(la + lb, 1e-6)
      // Never fewer than 4 corners: keep the rest once dropping more would go below that.
      if (deviation > 0.08 || kept.length + (ring.length - i) <= 4) kept.push(p)
    }
    ring = kept
  }
  return ring.length >= 3 ? ring : null
}

/** Joins the way pieces of a multipolygon into closed rings. */
function joinRings(ways) {
  const pieces = ways.map((w) => w.map((p) => [p.lon, p.lat]))
  const rings = []
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9
  while (pieces.length) {
    let ring = pieces.shift()
    let guard = 0
    while (!same(ring[0], ring[ring.length - 1]) && guard++ < 500) {
      const end = ring[ring.length - 1]
      const i = pieces.findIndex((p) => same(p[0], end) || same(p[p.length - 1], end))
      if (i < 0) break
      const next = pieces.splice(i, 1)[0]
      ring = ring.concat(same(next[0], end) ? next.slice(1) : next.reverse().slice(1))
    }
    if (ring.length >= 4) rings.push(ring)
  }
  return rings
}

/** Polygons of an OSM element as [outer, ...holes] lists in lon/lat. */
function polygonsOf(el) {
  if (el.type === 'way' && el.geometry) return [[el.geometry.map((p) => [p.lon, p.lat])]]
  if (el.type !== 'relation' || !el.members) return []
  const outers = joinRings(el.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry))
  const inners = joinRings(el.members.filter((m) => m.type === 'way' && m.role === 'inner' && m.geometry).map((m) => m.geometry))
  return outers.map((o) => [o, ...inners.filter((inner) => insideLonLat(inner[0], o))])
}

function insideLonLat(p, ring) {
  return insideRing(p, ring)
}

// ---------- A simple grid index ----------

class Grid {
  constructor(cell) { this.cell = cell; this.map = new Map() }
  key(ix, iy) { return ix * 100000 + iy }
  add(item, minX, minY, maxX, maxY) {
    const c = this.cell
    for (let ix = Math.floor(minX / c); ix <= Math.floor(maxX / c); ix++) {
      for (let iy = Math.floor(minY / c); iy <= Math.floor(maxY / c); iy++) {
        const k = this.key(ix, iy)
        let list = this.map.get(k)
        if (!list) this.map.set(k, (list = []))
        list.push(item)
      }
    }
  }
  near(x, y, r = 0) {
    const c = this.cell, out = new Set()
    for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++) {
      for (let iy = Math.floor((y - r) / c); iy <= Math.floor((y + r) / c); iy++) {
        const list = this.map.get(this.key(ix, iy))
        if (list) for (const it of list) out.add(it)
      }
    }
    return out
  }
}

const bboxOf = (ring) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of ring) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
  return [minX, minY, maxX, maxY]
}

// Same "random" number for the same building every run.
function hash(n) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ (n / 4294967296)) >>> 0
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

function parseMeters(v) {
  if (v == null) return null
  const m = /^\s*([\d.]+)\s*(m|ft)?/.exec(String(v))
  if (!m) return null
  const n = Number.parseFloat(m[1])
  if (!Number.isFinite(n)) return null
  return m[2] === 'ft' ? n * 0.3048 : n
}

function parseColour(v) {
  if (!v) return -1
  const named = {
    white: 0xf2f0ea, black: 0x2a2a2a, grey: 0x9a9a9a, gray: 0x9a9a9a, red: 0xa8483a, brown: 0x7a5238, yellow: 0xe8d38a,
    beige: 0xe0cfae, orange: 0xd98a4a, blue: 0x7f9fc0, green: 0x6f8f5a, pink: 0xe6b8b0, cream: 0xefe3c6, silver: 0xbfc3c6,
    lightgrey: 0xcfcfcf, darkgrey: 0x5a5a5a, maroon: 0x6e2c26, tan: 0xc9a77c, ivory: 0xf3eedc,
  }
  const s = String(v).trim().toLowerCase()
  if (named[s] != null) return named[s]
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(s)
  if (!m) return -1
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  return Number.parseInt(hex, 16)
}

// ---------- Download ----------

const raw = {
  buildings: await download('buildings'),
  context: await download('context'),
  roads: await download('roads'),
  microsoft: await downloadMicrosoft(),
}

// ---------- Context: land use, points of interest, roads ----------

const landuse = [] // { kind, ring, bbox }
const greens = [] // areas where trees grow: { kind, rings, bbox, area }
const blockers = [] // pitches, playgrounds, water: no trees
const pois = [] // [x, y, kind]
const osmTrees = []
const treeRows = []

for (const el of raw.context.elements) {
  const t = el.tags ?? {}
  if (el.type === 'node') {
    const [x, y] = project(el.lon, el.lat)
    if (t.natural === 'tree') osmTrees.push({ x, y, t })
    else pois.push([x, y, t.shop ? 'shop' : t.office ? 'office' : 'amenity'])
    continue
  }
  if (t.natural === 'tree_row' && el.geometry) {
    treeRows.push(el.geometry.map((p) => project(p.lon, p.lat)))
    continue
  }
  for (const poly of polygonsOf(el)) {
    const rings = poly.map(cleanRing).filter(Boolean)
    if (!rings.length) continue
    const bbox = bboxOf(rings[0])
    if (t.landuse && ['industrial', 'commercial', 'retail', 'residential', 'garages', 'railway', 'farmyard'].includes(t.landuse)) {
      landuse.push({ kind: t.landuse, ring: rings[0], bbox })
    }
    const green = t.leisure === 'park' ? 'park' : t.leisure === 'garden' ? 'garden' : t.landuse === 'forest' || t.natural === 'wood' ? 'forest'
      : t.landuse === 'cemetery' ? 'cemetery' : t.landuse === 'grass' ? 'grass' : t.natural === 'scrub' ? 'scrub' : t.landuse === 'orchard' ? 'orchard' : null
    if (green) greens.push({ kind: green, rings, bbox, area: Math.abs(signedArea(rings[0])) })
    if (['pitch', 'playground', 'stadium', 'track', 'swimming_pool'].includes(t.leisure) || t.natural === 'water') blockers.push({ rings, bbox })
  }
}

const landuseGrid = new Grid(200)
landuse.forEach((l) => landuseGrid.add(l, ...l.bbox))
const landuseAt = (p) => {
  // The smallest area wins (a factory yard inside a residential zone is still industrial).
  let best = null, bestArea = Infinity
  for (const l of landuseGrid.near(p[0], p[1])) {
    if (p[0] < l.bbox[0] || p[0] > l.bbox[2] || p[1] < l.bbox[1] || p[1] > l.bbox[3]) continue
    if (!insideRing(p, l.ring)) continue
    const a = Math.abs(signedArea(l.ring))
    if (a < bestArea) { best = l.kind; bestArea = a }
  }
  return best
}

const ROAD_WIDTH = {
  motorway: 14, trunk: 12, primary: 11, secondary: 10, tertiary: 8, unclassified: 6, residential: 6, living_street: 5,
  service: 4, pedestrian: 6, footway: 2.5, path: 2, cycleway: 2.5, track: 3.5, steps: 2.5,
}
const roadGrid = new Grid(40)
for (const el of raw.roads.elements) {
  const w = ROAD_WIDTH[el.tags?.highway]
  if (!w || !el.geometry) continue
  const pts = el.geometry.map((p) => project(p.lon, p.lat))
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1]
    roadGrid.add({ ax, ay, bx, by, half: w / 2 }, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))
  }
}

// ---------- Buildings ----------

const KIND_OF = {
  house: 'house', detached: 'house', semidetached_house: 'house', terrace: 'house', bungalow: 'house', farm: 'house',
  allotment_house: 'house', cabin: 'house', villa: 'house',
  apartments: 'apartments', dormitory: 'apartments', hotel: 'hotel',
  garage: 'garage', garages: 'garage', carport: 'roof',
  shed: 'shed', hut: 'shed', barn: 'shed', stable: 'shed', farm_auxiliary: 'shed', greenhouse: 'shed', kiosk: 'retail',
  storage_tank: 'tank', silo: 'tank',
  retail: 'retail', shop: 'retail', supermarket: 'retail',
  commercial: 'office', office: 'office',
  industrial: 'industrial', warehouse: 'industrial', manufacture: 'industrial', factory: 'industrial', hangar: 'industrial', service: 'shed',
  school: 'public', kindergarten: 'public', college: 'public', university: 'public', hospital: 'public', public: 'public',
  civic: 'public', government: 'public', public_building: 'public', train_station: 'public', sports_hall: 'public', transportation: 'public',
  church: 'church', chapel: 'church', cathedral: 'church', mosque: 'church', religious: 'church', temple: 'church', synagogue: 'church',
  roof: 'roof', construction: 'construction',
}

// Floor height in meters
const FLOOR = { house: 3.0, apartments: 2.85, hotel: 3.1, garage: 2.7, roof: 3, shed: 2.6, tank: 6, retail: 4.4, office: 3.4, industrial: 6, public: 3.8, church: 9, construction: 3 }

const parts = []
const buildings = []
for (const el of raw.buildings.elements) {
  const t = el.tags ?? {}
  const isPart = !t.building && t['building:part']
  for (const poly of polygonsOf(el)) {
    let rings = poly.map(cleanRing).filter(Boolean)
    if (!rings.length) continue
    // Outer ring counter-clockwise, holes clockwise.
    rings = rings.map((r, i) => ((signedArea(r) > 0) === (i === 0) ? r : r.reverse()))
    const area = Math.abs(signedArea(rings[0])) - rings.slice(1).reduce((s, r) => s + Math.abs(signedArea(r)), 0)
    if (area < 4) continue
    const b = { id: el.type === 'relation' ? -el.id : el.id, t, rings, area, bbox: bboxOf(rings[0]), c: centroid(rings[0]), part: isPart }
    ;(isPart ? parts : buildings).push(b)
  }
}

// Microsoft footprints fill the gaps: one is added only where no OpenStreetMap building or part
// overlaps it (neither holds the other's centre, and none of its corners is inside one).
const osmGrid = new Grid(60)
for (const b of [...buildings, ...parts]) osmGrid.add(b, ...b.bbox)
const MS_ID = 1e13 // far above any OpenStreetMap id, so the ids never meet
let fromMicrosoft = 0
for (const lonLat of raw.microsoft) {
  let ring = cleanRing(lonLat)
  if (!ring) continue
  if (signedArea(ring) < 0) ring = ring.reverse()
  const area = signedArea(ring)
  // Below 12 m² it is mostly noise (cars, sheds' shadows); a real shed is usually in OpenStreetMap.
  if (area < 12) continue
  const bbox = bboxOf(ring)
  const c = centroid(ring)
  let overlaps = false
  for (const o of osmGrid.near(c[0], c[1], 40)) {
    if (o.bbox[0] > bbox[2] || o.bbox[2] < bbox[0] || o.bbox[1] > bbox[3] || o.bbox[3] < bbox[1]) continue
    if (insideRing(c, o.rings[0]) || insideRing(o.c, ring) || ring.some((p) => insideRing(p, o.rings[0]))) {
      overlaps = true
      break
    }
  }
  if (overlaps) continue
  buildings.push({ id: MS_ID + fromMicrosoft, t: {}, rings: [ring], area, bbox, c, part: false })
  fromMicrosoft++
}
console.log(`Added ${fromMicrosoft} buildings from Microsoft's footprints where OpenStreetMap has none.`)

// An outline with 3D parts inside is drawn by its parts.
const partGrid = new Grid(100)
parts.forEach((p) => partGrid.add(p, ...p.bbox))
const visible = buildings.filter((b) => {
  for (const p of partGrid.near(b.c[0], b.c[1], 100)) {
    if (insideRing(p.c, b.rings[0])) return false
  }
  return true
}).concat(parts)

// Classify
const poiGrid = new Grid(60)
pois.forEach((p) => poiGrid.add(p, p[0], p[1], p[0], p[1]))
for (const b of visible) {
  const t = b.t
  const type = t.building && t.building !== 'yes' ? t.building : t['building:part'] && t['building:part'] !== 'yes' ? t['building:part'] : null
  let kind = KIND_OF[type] ?? null
  if (!kind) {
    if (t.amenity === 'place_of_worship') kind = 'church'
    else if (['school', 'kindergarten', 'hospital', 'clinic', 'townhall', 'library', 'theatre', 'college', 'university', 'courthouse', 'police', 'fire_station'].includes(t.amenity)) kind = 'public'
    else if (t.shop) kind = 'retail'
    else if (t.office) kind = 'office'
    else if (t.tourism === 'hotel') kind = 'hotel'
  }
  const lu = landuseAt(b.c)
  if (!kind) {
    if (b.area < 22) kind = 'shed'
    else if (lu === 'industrial' || lu === 'railway' || lu === 'farmyard') kind = b.area < 45 ? 'shed' : 'industrial'
    else if (lu === 'garages') kind = 'garage'
    else if ((lu === 'commercial' || lu === 'retail') && b.area > 120) kind = 'retail'
    else if (b.area >= 2500) kind = 'industrial'
    else if (b.area < 36) kind = 'shed'
    else kind = 'unknown' // decided below by the neighbours
  }
  b.kind = kind
  b.lu = lu
  // Shops, cafes and offices inside: a shop floor at street level.
  let shops = 0
  for (const p of poiGrid.near(b.c[0], b.c[1], 80)) {
    if (p[0] >= b.bbox[0] && p[0] <= b.bbox[2] && p[1] >= b.bbox[1] && p[1] <= b.bbox[3] && insideRing(p, b.rings[0])) shops++
  }
  b.shops = shops + (t.shop || (t.amenity && t.amenity !== 'parking') ? 1 : 0)
}

const tagged = visible.filter((b) => b.t['building:levels'] && Number.parseFloat(b.t['building:levels']) > 0)
const taggedGrid = new Grid(150)
tagged.forEach((b) => taggedGrid.add(b, b.c[0], b.c[1], b.c[0], b.c[1]))

/** Median floors of the nearest buildings like this one that have floors in the map. */
function neighbourLevels(b, test, radius = 220, need = 3) {
  const near = [...taggedGrid.near(b.c[0], b.c[1], radius)]
    .filter((o) => o !== b && test(o))
    .map((o) => ({ d: Math.hypot(o.c[0] - b.c[0], o.c[1] - b.c[1]), l: Number.parseFloat(o.t['building:levels']) }))
    .filter((o) => o.d <= radius)
    .sort((a, c) => a.d - c.d)
    .slice(0, 9)
  if (near.length < need) return null
  const ls = near.map((o) => o.l).sort((a, c) => a - c)
  return ls[Math.floor(ls.length / 2)]
}

// Unknown mid-size buildings: a block among blocks, a house among houses.
const blockGrid = new Grid(160)
visible.filter((b) => b.kind === 'apartments').forEach((b) => blockGrid.add(b, b.c[0], b.c[1], b.c[0], b.c[1]))
for (const b of visible) {
  if (b.kind !== 'unknown') continue
  const blocksNear = [...blockGrid.near(b.c[0], b.c[1], 160)]
    .filter((o) => Math.hypot(o.c[0] - b.c[0], o.c[1] - b.c[1]) < 160).length
  if (b.area >= 260 && (blocksNear >= 2 || b.lu === 'residential')) b.kind = 'apartments'
  else if (b.area >= 650) b.kind = 'industrial'
  else b.kind = 'house'
}

const ROOF = { flat: 0, hipped: 1, gabled: 2, pyramidal: 3, dome: 4, skillion: 5, onion: 4, round: 4, half_hipped: 1, mansard: 1, gambrel: 2 }
const KINDS = ['house', 'apartments', 'hotel', 'garage', 'roof', 'shed', 'tank', 'retail', 'office', 'industrial', 'public', 'church', 'construction']

const out = []
for (const b of visible) {
  const t = b.t
  const kind = b.kind
  let floorH = FLOOR[kind] ?? 3
  if (kind === 'industrial') floorH = b.area > 1500 ? 8.5 : b.area > 400 ? 6.5 : 4.6
  if (kind === 'retail' && b.area > 1500) floorH = 7
  if (kind === 'church') floorH = Math.min(14, 6 + Math.sqrt(b.area) * 0.25)
  if (kind === 'tank') floorH = Math.min(18, 3 + Math.sqrt(b.area) * 0.9)

  let levels = Number.parseFloat(t['building:levels'])
  let estimated = false
  if (!(levels > 0)) {
    estimated = true
    const sameKind = (o) => o.kind === kind && Math.abs(Math.log((o.area + 30) / (b.area + 30))) < 1.4
    if (kind === 'apartments') levels = neighbourLevels(b, sameKind, 300, 2) ?? (b.area < 250 ? 4 : 6)
    else if (kind === 'house') levels = neighbourLevels(b, sameKind, 200, 3) ?? (b.area > 140 ? 2 : 1)
    else if (kind === 'hotel') levels = 5
    else if (kind === 'office') levels = neighbourLevels(b, () => true, 150, 3) ?? 3
    else if (kind === 'public') levels = b.area > 500 ? 3 : 2
    else if (kind === 'construction') levels = 4
    else levels = 1
    // Small houses rarely have more than two floors.
    if (kind === 'house') levels = Math.min(levels, b.area < 70 ? 1 : 3)
  }
  levels = Math.max(1, Math.min(40, Math.round(levels)))

  let minH = parseMeters(t.min_height) ?? (t['building:min_level'] ? Number.parseFloat(t['building:min_level']) * floorH : 0)
  if (kind === 'roof') minH = Math.max(minH, 2.4)
  let height = parseMeters(t.height)
  let roofH = parseMeters(t['roof:height'])
  const shapeTag = t['roof:shape']
  let shape = shapeTag != null ? (ROOF[shapeTag] ?? 0) : null
  if (shape == null) {
    if (kind === 'house' || kind === 'shed') shape = b.area < 12 ? 0 : 1
    else if (kind === 'public' || kind === 'church' || kind === 'hotel') shape = b.area < 2500 ? 1 : 0
    else if (kind === 'industrial' || kind === 'retail') shape = b.area < 4000 && hash(b.id) < 0.55 ? 1 : 0
    else if (kind === 'apartments') shape = levels <= 4 && b.area < 700 ? 1 : 0
    else shape = 0
  }
  if (kind === 'roof' && (minH < 2.4)) minH = 2.4
  let wallTop
  if (height != null && height > minH) {
    wallTop = height - (roofH ?? 0)
    if (!t['building:levels']) levels = Math.max(1, Math.round((wallTop - minH) / floorH))
  } else {
    wallTop = minH + (kind === 'roof' ? 0.4 : levels * floorH)
  }
  if (wallTop <= minH) wallTop = minH + 2.5
  // Tall walls on houses (attics), slightly varied per house so a street is not uniform.
  if (kind === 'house' && estimated) wallTop += (hash(b.id * 7) - 0.5) * 0.6

  const flags = (b.shops > 0 ? 1 : 0) | (estimated ? 2 : 0)
  const rings = b.rings.map((ring) => {
    const flat = []
    let px = 0, py = 0
    ring.forEach(([x, y], i) => {
      const qx = Math.round(x * 10), qy = Math.round(y * 10)
      if (i === 0) flat.push(qx, qy)
      else flat.push(qx - px, qy - py)
      px = qx; py = qy
    })
    return flat
  })
  out.push([
    b.id,
    KINDS.indexOf(kind),
    Math.round(wallTop * 10),
    Math.round(minH * 10),
    levels,
    shape,
    roofH != null ? Math.round(roofH * 10) : -1,
    parseColour(t['building:colour']),
    parseColour(t['roof:colour']),
    flags,
    ...rings,
  ])
}

// ---------- Trees ----------

const buildingGrid = new Grid(40)
visible.forEach((b) => buildingGrid.add(b, b.bbox[0] - 3, b.bbox[1] - 3, b.bbox[2] + 3, b.bbox[3] + 3))
const blockerGrid = new Grid(100)
blockers.forEach((b) => blockerGrid.add(b, ...b.bbox))

function freeSpot(x, y, clearance) {
  for (const b of buildingGrid.near(x, y)) {
    if (x < b.bbox[0] - clearance || x > b.bbox[2] + clearance || y < b.bbox[1] - clearance || y > b.bbox[3] + clearance) continue
    if (insideRing([x, y], b.rings[0])) return false
    const r = b.rings[0]
    for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length]
      if (segDist2(x, y, ax, ay, bx, by) < clearance * clearance) return false
    }
  }
  for (const s of roadGrid.near(x, y)) {
    const d = s.half + 1.2
    if (segDist2(x, y, s.ax, s.ay, s.bx, s.by) < d * d) return false
  }
  for (const bl of blockerGrid.near(x, y)) {
    if (insideRing([x, y], bl.rings[0])) return false
  }
  return true
}

const trees = []
const addTree = (x, y, r, h, type) => trees.push(Math.round(x * 10), Math.round(y * 10), Math.round(r * 10), Math.round(h * 10), type)

let seed = 12345
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

for (const { x, y, t } of osmTrees) {
  const crown = parseMeters(t.diameter_crown)
  const h = parseMeters(t.height)
  const conifer = t.leaf_type === 'needleleaved' || /pinus|picea|abies|thuja|cedrus|juniperus/i.test(t.genus ?? t.species ?? '')
  addTree(x, y, crown ? crown / 2 : 2.6 + rand() * 1.8, h ?? 8 + rand() * 6, conifer ? 1 : 0)
}
for (const row of treeRows) {
  for (let i = 0; i < row.length - 1; i++) {
    const [ax, ay] = row[i], [bx, by] = row[i + 1]
    const len = Math.hypot(bx - ax, by - ay)
    for (let d = 0; d < len; d += 7) addTree(ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len, 2.5 + rand() * 1.5, 8 + rand() * 5, 0)
  }
}

// Value noise for clearings and denser groves
const noise = (x, y) => {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const h = (a, b) => hash(a * 73856093 ^ b * 19349663)
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const top = h(ix, iy) * (1 - sx) + h(ix + 1, iy) * sx
  const bottom = h(ix, iy + 1) * (1 - sx) + h(ix + 1, iy + 1) * sx
  return top * (1 - sy) + bottom * sy
}

const SCATTER = {
  forest: { spacing: 7.5, keep: 0.7, conifer: 0.18, r: [2.4, 4], h: [9, 16] },
  park: { spacing: 9.5, keep: 0.55, conifer: 0.22, r: [2.8, 4.6], h: [9, 17] },
  cemetery: { spacing: 9, keep: 0.5, conifer: 0.5, r: [2, 3.6], h: [7, 13] },
  garden: { spacing: 12, keep: 0.4, conifer: 0.25, r: [2.2, 3.6], h: [6, 11] },
  scrub: { spacing: 7, keep: 0.45, conifer: 0, r: [1.4, 2.4], h: [2.5, 5] },
  orchard: { spacing: 6, keep: 0.85, conifer: 0, r: [1.8, 2.6], h: [4, 6] },
  grass: { spacing: 16, keep: 0.18, conifer: 0.2, r: [2.4, 3.8], h: [7, 13] },
}
const MAX_DIST = 5500 // meters from the centre
for (const g of greens) {
  const s = SCATTER[g.kind]
  if (!s || (g.kind === 'grass' && g.area < 500)) continue
  const [minX, minY, maxX, maxY] = g.bbox
  if (Math.hypot((minX + maxX) / 2, (minY + maxY) / 2) > MAX_DIST) continue
  const far = Math.hypot((minX + maxX) / 2, (minY + maxY) / 2) > 3500
  for (let x = minX; x <= maxX; x += s.spacing) {
    for (let y = minY; y <= maxY; y += s.spacing) {
      const px = x + (rand() - 0.5) * s.spacing * 0.8
      const py = y + (rand() - 0.5) * s.spacing * 0.8
      if (!insideRing([px, py], g.rings[0]) || g.rings.slice(1).some((h) => insideRing([px, py], h))) continue
      const n = noise(px / 45, py / 45)
      if (rand() > s.keep * (0.45 + n) * (far ? 0.35 : 1)) continue
      if (!freeSpot(px, py, 2.2)) continue
      const big = 0.75 + n * 0.5
      addTree(px, py, (s.r[0] + rand() * (s.r[1] - s.r[0])) * big, (s.h[0] + rand() * (s.h[1] - s.h[0])) * big, rand() < s.conifer ? 1 : 0)
    }
  }
}

const result = { o: ORIGIN, kinds: KINDS, b: out, t: trees }
const file = new URL('../public/data/city3d.json', import.meta.url)
await mkdir(new URL('../public/data/', import.meta.url), { recursive: true })
await writeFile(file, JSON.stringify(result))
const byKind = {}
for (const b of out) byKind[KINDS[b[1]]] = (byKind[KINDS[b[1]]] ?? 0) + 1
console.log(`Saved ${out.length} buildings and ${trees.length / 5} trees.`, byKind)
