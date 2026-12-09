// Turns the city data (public/data/city3d.json) into 3D meshes off the main thread:
// walls with windows that line up with the real floors, hipped roofs built like a real
// carpenter would (every roof plane at the same pitch, meeting in ridges and hips),
// flat roofs with parapets, and trees grouped in blocks so far-away ones can be skipped.

import earcut from 'earcut'
import { BAY, F, KINDS, R, ROOF_SIZE, type Kind } from './styles'
import { drawTextures, type TextureImages } from './textures'

interface CityFile {
  o: [number, number]
  kinds: string[]
  /** [id, kind, top(dm), base(dm), levels, roofShape, roofHeight(dm|-1), wallColour, roofColour, flags, ...rings (delta-coded dm)] */
  b: (number | number[])[][]
  /** x, y, crown radius, height (dm), type: 5 numbers per tree */
  t: number[]
}

function finished<T extends Float32Array | Uint8Array | Uint32Array>(buffer: T, count: number) {
  // Avoid copying a large buffer that is already mostly full. The GPU receives only the used view.
  return buffer.length <= count * 1.25 ? buffer.subarray(0, count) : buffer.slice(0, count)
}

export interface MeshData {
  /** x y z  nx ny  u v  uGround  building  top */
  wallFloats: Float32Array
  /** r g b -  layer groundLayer levels flags */
  wallBytes: Uint8Array
  wallIndex: Uint32Array
  /** x y z  nx ny nz  u v  building  top */
  roofFloats: Float32Array
  /** r g b layer */
  roofBytes: Uint8Array
  roofIndex: Uint32Array
  buildingChunks: BuildingChunk[]
  /** per tree: x y radius height, sorted by chunk; deciduous then conifers */
  trees: Float32Array
  /** per chunk: start count minX minY maxX maxY maxH */
  treeChunks: Float32Array
  conifersFrom: number
  /** per building: minX minY maxX maxY base top ridge area */
  meta: Float32Array
  ids: Float64Array
  /** Original building order, used by the shaders to keep lighting and weathering seeds stable. */
  renderIds: Uint32Array
  kinds: Uint8Array
  levels: Uint8Array
  /** outer rings of all buildings, x y pairs */
  rings: Float32Array
  /** per building: first point and number of points in `rings` */
  ringStart: Uint32Array
  ringCount: Uint32Array
  origin: [number, number]
}

export interface BuildingChunk {
  first: number
  end: number
  wallStart: number
  wallEnd: number
  roofStart: number
  roofEnd: number
  bounds: [number, number, number, number, number, number]
}

// ---------- Growable typed buffers ----------

class Floats {
  a: Float32Array
  n = 0
  constructor(size: number) { this.a = new Float32Array(size) }
  push(...v: number[]) {
    if (this.n + v.length > this.a.length) {
      const b = new Float32Array(Math.max(this.a.length * 2, this.n + v.length))
      b.set(this.a)
      this.a = b
    }
    for (const x of v) this.a[this.n++] = x
  }
  done() { return finished(this.a, this.n) as Float32Array }
}
class Bytes {
  a: Uint8Array
  n = 0
  constructor(size: number) { this.a = new Uint8Array(size) }
  push(...v: number[]) {
    if (this.n + v.length > this.a.length) {
      const b = new Uint8Array(Math.max(this.a.length * 2, this.n + v.length))
      b.set(this.a)
      this.a = b
    }
    for (const x of v) this.a[this.n++] = x
  }
  done() { return finished(this.a, this.n) as Uint8Array }
}
class Indices {
  a: Uint32Array
  n = 0
  constructor(size: number) { this.a = new Uint32Array(size) }
  push(...v: number[]) {
    if (this.n + v.length > this.a.length) {
      const b = new Uint32Array(Math.max(this.a.length * 2, this.n + v.length))
      b.set(this.a)
      this.a = b
    }
    for (const x of v) this.a[this.n++] = x
  }
  done() { return finished(this.a, this.n) as Uint32Array }
}

// ---------- Small helpers ----------

function hash(n: number) {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ Math.floor(n / 4294967296)) >>> 0
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16
  return (x >>> 0) / 4294967296
}
const pick = <T>(list: readonly T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))]
const rgb = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

function ringArea(xs: number[]) {
  let s = 0
  const n = xs.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    s += xs[2 * i] * xs[2 * j + 1] - xs[2 * j] * xs[2 * i + 1]
  }
  return s / 2
}

function segmentsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx)
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx)
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

function selfIntersects(xs: number[]) {
  const n = xs.length / 2
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n
    for (let j = i + 2; j < n; j++) {
      const j2 = (j + 1) % n
      if (j2 === i) continue
      if (segmentsCross(xs[2 * i], xs[2 * i + 1], xs[2 * i2], xs[2 * i2 + 1], xs[2 * j], xs[2 * j + 1], xs[2 * j2], xs[2 * j2 + 1])) return true
    }
  }
  return false
}

/** Moves every edge of a counter-clockwise ring inwards by `d` (outwards when negative). */
function offsetRing(xs: number[], d: number): number[] | null {
  const n = xs.length / 2
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = (i + 1) % n
    let ex = xs[2 * i] - xs[2 * p], ey = xs[2 * i + 1] - xs[2 * p + 1]
    let l = Math.hypot(ex, ey)
    const n1x = -ey / l, n1y = ex / l
    ex = xs[2 * q] - xs[2 * i]; ey = xs[2 * q + 1] - xs[2 * i + 1]
    l = Math.hypot(ex, ey)
    const n2x = -ey / l, n2y = ex / l
    const denom = 1 + n1x * n2x + n1y * n2y
    if (denom < 0.2) return null
    out.push(xs[2 * i] + ((n1x + n2x) / denom) * d, xs[2 * i + 1] + ((n1y + n2y) / denom) * d)
  }
  if (selfIntersects(out) || ringArea(out) <= 0) return null
  return out
}

// ---------- Looks: which texture and colour each building gets ----------

const WALLS = {
  house: [0xe9dcc0, 0xdcc6a0, 0xd4b483, 0xefebe2, 0xe8c4a8, 0xeadb9c, 0xe7cfc4, 0xc4bcae, 0xdba98c, 0xd3d8b8, 0xf1e6cf, 0xe3d2b4],
  panel: [0xc3c0b8, 0xb5b2aa, 0xcfcac0, 0xd8d2c4, 0xaeada7, 0xc9c2b2],
  panelNew: [0xefe3c2, 0xf0d7b8, 0xdfe6ea, 0xe4ecd9, 0xf2e9da, 0xe9d1c9, 0xd7dde6, 0xf3eac9, 0xead2a6],
  brick: [0xd9c9a8, 0xcdb89a, 0xe2d6c0, 0xd4b49a, 0xd8cfc2, 0xe6d9b8],
  modern: [0xecebe7, 0xd9d6d0, 0xcfc7bb, 0xe6ddd0, 0xc4c7c8, 0xe9e1cf],
  industrial: [0xc9cccc, 0xb9bcbf, 0xd6d2c8, 0xaab6c0, 0xc8c0ad, 0xa3a9ab, 0xdedbd2],
  public: [0xead9b0, 0xe5c9a8, 0xf0ebe0, 0xe6d3c6, 0xd8c49a, 0xf2e2c4],
  church: [0xf1ede4, 0xe8dcc4, 0xf3e9d2],
  garage: [0xbdb9b0, 0xcfcbc2, 0xaaa79f, 0xd8cdb4, 0xc7c2b6],
}
// Roof textures are already in colour: these nudge each roof a little lighter, darker or redder.
const ROOF_TINTS = {
  clay: [0xffffff, 0xfff4e6, 0xebe5df, 0xffe9d8, 0xd9d2cc, 0xf2e8e0],
  flat: [0xffffff, 0xe8e8e8, 0xf6f4ef, 0xd8d8d6],
  metal: [0xffffff, 0xdfe3e6, 0xc9d2d6, 0xe6dccf],
}
/** Average colour of each roof texture, to turn an OpenStreetMap roof:colour into a tint */
const ROOF_AVG = [[0.69, 0.36, 0.26], [0.55, 0.33, 0.25], [0.6, 0.62, 0.63], [0.66, 0.66, 0.65], [0.3, 0.3, 0.31], [0.55, 0.54, 0.52], [0.62, 0.64, 0.65]]

interface Look {
  facade: number
  ground: number
  wall: number[]
  roof: number
  roofTint: number[]
  parapet: number
  pitch: number
  maxRise: number
  overhang: number
}

function lookOf(kind: Kind, id: number, levels: number, area: number, shops: boolean, pitched: boolean, wallColour: number, roofColour: number): Look {
  const r1 = hash(id), r2 = hash(id * 3 + 1), r3 = hash(id * 7 + 2), r4 = hash(id * 13 + 5)
  let facade: number = F.house, wallList = WALLS.house, ground = -1
  let roof: number = pitched ? (r3 < 0.65 ? R.clay : R.clayOld) : r3 < 0.5 ? R.membrane : r3 < 0.85 ? R.bitumen : R.gravel
  let parapet = 0, pitch = 30, maxRise = 3.6, overhang = 0.45
  switch (kind) {
    case 'house':
      facade = area > 180 || r1 < 0.62 ? F.house : F.houseOld
      wallList = WALLS.house
      if (r4 < 0.08) wallList = WALLS.brick
      break
    case 'apartments':
    case 'construction':
      if (levels <= 2) { facade = F.house; wallList = WALLS.house; break }
      if (levels >= 6) {
        facade = r1 < 0.5 ? F.panel : r1 < 0.84 ? F.panelNew : F.brick
      } else {
        facade = r1 < 0.32 ? F.brick : r1 < 0.6 ? F.panelNew : r1 < 0.8 ? F.modern : F.panel
      }
      wallList = facade === F.panel ? WALLS.panel : facade === F.panelNew ? WALLS.panelNew : facade === F.modern ? WALLS.modern : WALLS.brick
      ground = facade === F.modern ? F.modern : F.blockGround
      parapet = 0.7
      pitch = 26; maxRise = 4.5; overhang = 0.4
      break
    case 'hotel':
      facade = r1 < 0.5 ? F.modern : F.office
      wallList = WALLS.modern
      ground = F.shop
      parapet = 0.7
      pitch = 26; maxRise = 4.5
      break
    case 'garage':
      facade = F.garage; wallList = WALLS.garage
      roof = r3 < 0.7 ? R.bitumen : R.membrane
      pitch = 15; maxRise = 1; overhang = 0.15
      break
    case 'roof':
      facade = F.shed; wallList = WALLS.garage
      roof = r3 < 0.6 ? R.metal : R.corrugated
      overhang = 0
      break
    case 'shed':
      facade = F.shed; wallList = r1 < 0.5 ? WALLS.house : WALLS.garage
      if (pitched) roof = r3 < 0.6 ? R.clayOld : r3 < 0.85 ? R.clay : R.corrugated
      pitch = 24; maxRise = 1.9; overhang = 0.25
      break
    case 'tank':
      facade = F.metal; wallList = WALLS.industrial
      roof = R.metal
      break
    case 'retail':
      facade = levels <= 1 ? F.shop : r1 < 0.5 ? F.modern : F.office
      if (levels <= 1 && area > 1500) facade = r1 < 0.5 ? F.metal : F.industrial
      wallList = area > 1500 ? WALLS.industrial : WALLS.modern
      ground = F.shop
      roof = pitched ? (r3 < 0.6 ? R.corrugated : R.metal) : r3 < 0.6 ? R.membrane : R.bitumen
      parapet = area > 150 ? 0.6 : 0
      pitch = 10; maxRise = 3; overhang = 0.3
      break
    case 'office':
      facade = levels >= 4 && r1 < 0.45 ? F.glass : F.office
      wallList = WALLS.modern
      ground = shops ? F.shop : facade
      parapet = 0.7
      pitch = 22
      break
    case 'industrial':
      facade = r1 < 0.5 ? F.metal : F.industrial
      wallList = WALLS.industrial
      roof = pitched ? (r3 < 0.7 ? R.corrugated : R.metal) : r3 < 0.6 ? R.bitumen : R.membrane
      parapet = pitched ? 0 : 0.5
      pitch = 10; maxRise = 3.2; overhang = 0.3
      break
    case 'public':
      facade = F.public; wallList = WALLS.public
      ground = shops ? F.shop : F.public
      if (pitched) roof = r3 < 0.75 ? R.clay : R.metal
      parapet = pitched ? 0 : 0.7
      pitch = 28; maxRise = 5.5; overhang = 0.55
      break
    case 'church':
      facade = F.church; wallList = WALLS.church
      roof = r3 < 0.6 ? R.metal : R.clay
      pitch = 36; maxRise = 8; overhang = 0.4
      break
  }
  if (ground < 0) ground = shops && levels > 1 ? F.shop : facade
  const wall = wallColour >= 0 ? rgb(wallColour) : rgb(pick(wallList, r2))
  let roofTint: number[]
  if (roofColour >= 0) {
    const c = rgb(roofColour)
    const avg = ROOF_AVG[roof]
    roofTint = c.map((v, i) => Math.min(255, Math.round((v / 255 / avg[i]) * 160)))
  } else {
    const list = roof === R.clay || roof === R.clayOld ? ROOF_TINTS.clay : roof === R.metal || roof === R.corrugated ? ROOF_TINTS.metal : ROOF_TINTS.flat
    // 160 = no change (the shader scales by 255/160), so tints can also brighten.
    roofTint = rgb(pick(list, r4)).map((v) => Math.round(v * (160 / 255)))
  }
  return { facade, ground, wall, roof, roofTint, parapet, pitch, maxRise, overhang }
}

// ---------- Roof shapes ----------

interface RoofOut {
  floats: Floats
  bytes: Bytes
  index: Indices
}

function emitTriangles(out: RoofOut, pts: number[], tris: number[], normal: number[], uv: (x: number, y: number, z: number) => [number, number], bid: number, top: number, tint: number[], layer: number) {
  const first = out.floats.n / 10
  for (let i = 0; i < pts.length; i += 3) {
    const [u, v] = uv(pts[i], pts[i + 1], pts[i + 2])
    out.floats.push(pts[i], pts[i + 1], pts[i + 2], normal[0], normal[1], normal[2], u, v, bid, top)
    out.bytes.push(tint[0], tint[1], tint[2], layer)
  }
  for (const t of tris) out.index.push(first + t)
}

function flatRoof(out: RoofOut, rings: number[][], z: number, bid: number, top: number, tint: number[], layer: number) {
  const flat: number[] = []
  const holes: number[] = []
  rings.forEach((r, i) => {
    if (i > 0) holes.push(flat.length / 2)
    flat.push(...r)
  })
  const tris = earcut(flat, holes, 2)
  const pts: number[] = []
  for (let i = 0; i < flat.length; i += 2) pts.push(flat[i], flat[i + 1], z)
  const size = ROOF_SIZE[layer]
  emitTriangles(out, pts, tris, [0, 0, 1], (x, y) => [x / size, y / size], bid, top, tint, layer)
}

interface Edge { ax: number; ay: number; ex: number; ey: number; nx: number; ny: number }

/**
 * A hipped roof: every eave rises inwards at the same pitch until the planes meet (a straight skeleton).
 * Returns the height of the ridge above the eaves.
 */
function hippedRoof(out: RoofOut, ring: number[], top: number, look: Look, fixedRise: number | null, bid: number): number {
  let base = offsetRing(ring, -look.overhang)
  let overhang = look.overhang
  if (!base) { base = ring; overhang = 0 }
  const n0 = base.length / 2
  const edges: Edge[] = []
  for (let i = 0; i < n0; i++) {
    const j = (i + 1) % n0
    const ex = base[2 * j] - base[2 * i], ey = base[2 * j + 1] - base[2 * i + 1]
    const l = Math.hypot(ex, ey)
    edges.push({ ax: base[2 * i], ay: base[2 * i + 1], ex: ex / l, ey: ey / l, nx: -ey / l, ny: ex / l })
  }

  // Bands of roof between successive shrinking outlines: [x0 y0 x1 y1 x2 y2 x3 y3 d0 d1 edge]
  const bands: number[][] = []
  let poly = base.slice()
  let ids = edges.map((_, i) => i)
  let d = 0
  let cap: number[] | null = null
  for (let iter = 0; iter < 24; iter++) {
    const m = poly.length / 2
    if (m < 3) break
    const vx: number[] = [], vy: number[] = []
    let hairpin = false
    for (let i = 0; i < m; i++) {
      const a = edges[ids[(i + m - 1) % m]], b = edges[ids[i]]
      const denom = 1 + a.nx * b.nx + a.ny * b.ny
      if (denom < 0.03) { hairpin = true; break }
      vx.push((a.nx + b.nx) / denom)
      vy.push((a.ny + b.ny) / denom)
    }
    if (hairpin) { cap = poly; break }
    let step = Infinity
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const e = edges[ids[i]]
      const len = (poly[2 * j] - poly[2 * i]) * e.ex + (poly[2 * j + 1] - poly[2 * i + 1]) * e.ey
      const rate = (vx[j] - vx[i]) * e.ex + (vy[j] - vy[i]) * e.ey
      if (rate < -1e-9) step = Math.min(step, -len / rate)
    }
    if (!Number.isFinite(step)) { cap = poly; break }
    step = Math.max(0, step)
    const moved = (s: number) => poly.map((v, k) => v + (k % 2 ? vy[k >> 1] : vx[k >> 1]) * s)
    let s = step
    let next = moved(s)
    let final = false
    // A concave corner reached another edge first: stop just before and finish with a flat top.
    const collapsedOk = (xs: number[]) => {
      const keep: number[] = []
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m
        if (Math.hypot(xs[2 * j] - xs[2 * i], xs[2 * j + 1] - xs[2 * i + 1]) > 1e-3) keep.push(xs[2 * i], xs[2 * i + 1])
      }
      return keep.length < 6 || (!selfIntersects(keep) && ringArea(keep) > -1e-6)
    }
    if (!collapsedOk(next)) {
      let lo = 0, hi = s
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2
        if (collapsedOk(moved(mid))) lo = mid
        else hi = mid
      }
      s = lo * 0.98
      next = moved(s)
      final = true
    }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      bands.push([poly[2 * i], poly[2 * i + 1], poly[2 * j], poly[2 * j + 1], next[2 * j], next[2 * j + 1], next[2 * i], next[2 * i + 1], d, d + s, ids[i]])
    }
    d += s
    if (final) { cap = next; break }
    const keep: number[] = []
    const keepIds: number[] = []
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      if (Math.hypot(next[2 * j] - next[2 * i], next[2 * j + 1] - next[2 * i + 1]) > 1e-3) {
        keep.push(next[2 * i], next[2 * i + 1])
        keepIds.push(ids[i])
      }
    }
    if (keep.length < 6 || Math.abs(ringArea(keep)) < 0.02) break
    poly = keep
    ids = keepIds
    if (iter === 23) cap = poly
  }

  const run = Math.max(d - overhang, 0.05)
  const tan = Math.tan((look.pitch * Math.PI) / 180)
  const k = fixedRise != null ? fixedRise / run : Math.min(tan, look.maxRise / run)
  const z = (dd: number) => top + (dd - overhang) * k
  const slope = Math.sqrt(1 + k * k)
  const size = ROOF_SIZE[look.roof]
  const tint = look.roofTint
  for (const [x0, y0, x1, y1, x2, y2, x3, y3, d0, d1, id] of bands) {
    const e = edges[id]
    const nl = Math.sqrt(k * k + 1)
    const normal = [(-k * e.nx) / nl, (-k * e.ny) / nl, 1 / nl]
    const pts = [x0, y0, z(d0), x1, y1, z(d0), x2, y2, z(d1), x3, y3, z(d1)]
    emitTriangles(out, pts, [0, 1, 2, 0, 2, 3], normal, (x, y) => [
      ((x - e.ax) * e.ex + (y - e.ay) * e.ey) / size,
      (((x - e.ax) * e.nx + (y - e.ay) * e.ny) * slope) / size,
    ], bid, top, tint, look.roof)
  }
  if (cap && cap.length >= 6 && Math.abs(ringArea(cap)) > 0.02) flatRoof(out, [cap], z(d), bid, top, tint, look.roof)
  return Math.max(0, z(d) - top)
}

// ---------- Trees ----------

const CHUNK = 250

function treeData(t: number[]) {
  const all: { x: number; y: number; r: number; h: number; c: number; key: number }[] = []
  for (let i = 0; i < t.length; i += 5) {
    const x = t[i] / 10, y = t[i + 1] / 10
    all.push({ x, y, r: t[i + 2] / 10, h: t[i + 3] / 10, c: t[i + 4], key: Math.floor(x / CHUNK) * 10000 + Math.floor(y / CHUNK) })
  }
  all.sort((a, b) => a.c - b.c || a.key - b.key)
  const trees = new Float32Array(all.length * 4)
  const chunks: number[] = []
  let conifersFrom = all.length
  let start = 0
  for (let i = 0; i <= all.length; i++) {
    const end = i === all.length || (i > 0 && (all[i].key !== all[i - 1].key || all[i].c !== all[i - 1].c))
    if (end && i > start) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxH = 0
      for (let k = start; k < i; k++) {
        const tr = all[k]
        minX = Math.min(minX, tr.x - tr.r); maxX = Math.max(maxX, tr.x + tr.r)
        minY = Math.min(minY, tr.y - tr.r); maxY = Math.max(maxY, tr.y + tr.r)
        maxH = Math.max(maxH, tr.h)
      }
      chunks.push(start, i - start, minX, minY, maxX, maxY, maxH)
      start = i
    }
    if (i < all.length) {
      if (all[i].c === 1 && conifersFrom === all.length) conifersFrom = i
      trees.set([all[i].x, all[i].y, all[i].r, all[i].h], i * 4)
    }
  }
  return { trees, treeChunks: new Float32Array(chunks), conifersFrom }
}

// ---------- Build everything ----------

function build(file: CityFile): MeshData {
  const walls = { floats: new Floats(1 << 22), bytes: new Bytes(1 << 21), index: new Indices(1 << 21) }
  const roofs: RoofOut = { floats: new Floats(1 << 21), bytes: new Bytes(1 << 19), index: new Indices(1 << 20) }
  const count = file.b.length
  const meta = new Float32Array(count * 8)
  const ids = new Float64Array(count)
  const renderIds = new Uint32Array(count)
  const kinds = new Uint8Array(count)
  const levelsOut = new Uint8Array(count)
  const ringStart = new Uint32Array(count)
  const ringCount = new Uint32Array(count)
  const ringPts = new Floats(1 << 18)
  const buildingChunks: BuildingChunk[] = []
  const ordered = file.b.map((row, renderId) => {
    const [x, y] = row[10] as number[]
    const key = Math.floor(x / (CHUNK * 10)) * 10000 + Math.floor(y / (CHUNK * 10))
    return { row, key, renderId }
  }).sort((a, b) => a.key - b.key)
  let first = 0
  let wallStart = 0, roofStart = 0
  let wallVertex = 0, roofVertex = 0

  ordered.forEach(({ row, key, renderId }, bid) => {
    const [id, kindIdx, topDm, baseDm, levels, shape, roofHDm, wallColour, roofColour, flags] = row as number[]
    const kind = KINDS[kindIdx] ?? 'house'
    const top = topDm / 10
    const base = baseDm / 10
    const rings = (row.slice(10) as number[][]).map((d) => {
      const out: number[] = []
      let x = 0, y = 0
      for (let i = 0; i < d.length; i += 2) {
        x += d[i]; y += d[i + 1]
        out.push(x / 10, y / 10)
      }
      return out
    })
    const outer = rings[0]
    const area = Math.abs(ringArea(outer)) - rings.slice(1).reduce((s, r) => s + Math.abs(ringArea(r)), 0)
    const pitched = shape !== 0 && rings.length === 1 && area >= 9
    const look = lookOf(kind, id, levels, area, (flags & 1) !== 0, pitched, wallColour, roofColour)
    const parapet = pitched ? 0 : kind === 'house' || area < 120 ? 0 : look.parapet

    // Walls: one quad per edge. u counts bays (windows fit each wall exactly), v counts floors.
    const height = top - base
    const floorH = height / Math.max(1, levels)
    const wallTop = top + parapet
    const rng = hash(id * 17 + 3)
    for (const ring of rings) {
      const n = ring.length / 2
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        const ax = ring[2 * i], ay = ring[2 * i + 1], bx = ring[2 * j], by = ring[2 * j + 1]
        const len = Math.hypot(bx - ax, by - ay)
        if (len < 0.05) continue
        const nx = (by - ay) / len, ny = -(bx - ax) / len
        const bay = BAY[look.facade], gbay = BAY[look.ground]
        const plain = len < bay * 0.55
        const bays = plain ? 0 : Math.max(1, Math.round(len / bay))
        const gbays = len < gbay * 0.55 ? Math.max(1, Math.round(len / bay)) : Math.max(1, Math.round(len / gbay))
        const shift = Math.floor(hash(id * 31 + i * 7) * 4 + rng * 4)
        const u0 = plain ? 0.04 : shift, u1 = plain ? 0.04 : shift + bays
        const g0 = shift, g1 = shift + gbays
        const v1 = (wallTop - base) / floorH
        const first = walls.floats.n / 10
        const corners: [number, number, number, number, number, number][] = [
          [ax, ay, base, u0, 0, g0],
          [bx, by, base, u1, 0, g1],
          [bx, by, wallTop, u1, v1, g1],
          [ax, ay, wallTop, u0, v1, g0],
        ]
        for (const [x, y, z, u, v, g] of corners) {
          walls.floats.push(x, y, z, nx, ny, u, v, g, renderId, top)
          walls.bytes.push(look.wall[0], look.wall[1], look.wall[2], 255, look.facade, look.ground, Math.min(255, levels), plain ? 1 : 0)
        }
        walls.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
      }
    }

    // Roof
    let ridge = wallTop
    if (pitched) {
      const rise = hippedRoof(roofs, outer, top, look, roofHDm > 0 ? roofHDm / 10 : null, renderId)
      ridge = top + rise
    } else {
      flatRoof(roofs, rings, top + (parapet ? 0.08 : 0), renderId, top, look.roofTint, look.roof)
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (let i = 0; i < outer.length; i += 2) {
      minX = Math.min(minX, outer[i]); maxX = Math.max(maxX, outer[i])
      minY = Math.min(minY, outer[i + 1]); maxY = Math.max(maxY, outer[i + 1])
    }
    const o = look.overhang
    meta.set([minX - o, minY - o, maxX + o, maxY + o, base, top, ridge, area], bid * 8)
    ids[bid] = id
    renderIds[bid] = renderId
    kinds[bid] = kindIdx
    levelsOut[bid] = Math.min(255, levels)
    ringStart[bid] = ringPts.n / 2
    ringCount[bid] = outer.length / 2
    ringPts.push(...outer)

    if (ordered[bid + 1]?.key !== key) {
      const bounds: BuildingChunk['bounds'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
      const extend = (vertices: Floats, start: number) => {
        for (let i = start; i < vertices.n; i += 10) {
          for (let axis = 0; axis < 3; axis++) {
            const value = vertices.a[i + axis]
            bounds[axis] = Math.min(bounds[axis], value)
            bounds[axis + 3] = Math.max(bounds[axis + 3], value)
          }
        }
      }
      extend(walls.floats, wallVertex)
      extend(roofs.floats, roofVertex)
      buildingChunks.push({ first, end: bid + 1, wallStart, wallEnd: walls.index.n, roofStart, roofEnd: roofs.index.n, bounds })
      first = bid + 1
      wallStart = walls.index.n
      roofStart = roofs.index.n
      wallVertex = walls.floats.n
      roofVertex = roofs.floats.n
    }
  })

  return {
    wallFloats: walls.floats.done(),
    wallBytes: walls.bytes.done(),
    wallIndex: walls.index.done(),
    roofFloats: roofs.floats.done(),
    roofBytes: roofs.bytes.done(),
    roofIndex: roofs.index.done(),
    buildingChunks,
    ...treeData(file.t),
    meta,
    ids,
    renderIds,
    kinds,
    levels: levelsOut,
    rings: ringPts.done(),
    ringStart,
    ringCount,
    origin: file.o,
  }
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<{ url: string }>) => void) | null
  postMessage: (message: unknown, transfer: Transferable[]) => void
}

ctx.onmessage = async (event) => {
  try {
    // The local atlas can be painted while the city data downloads.
    const download = fetch(event.data.url)
    let images: TextureImages | undefined
    if (typeof OffscreenCanvas !== 'undefined') {
      try {
        images = drawTextures()
      } catch {
        // The main thread can create textures if 2D contexts are unavailable in this worker.
      }
    }
    const res = await download
    if (!res.ok) throw new Error(`city data: ${res.status}`)
    const mesh = build((await res.json()) as CityFile)
    const transfer = Object.values(mesh).filter((v): v is ArrayBufferView & { buffer: ArrayBuffer } => ArrayBuffer.isView(v)).map((v) => v.buffer)
    if (images) transfer.push(images.facades.buffer as ArrayBuffer, images.roofs.buffer as ArrayBuffer)
    ctx.postMessage({ mesh, images }, transfer)
  } catch (error) {
    ctx.postMessage({ error: String(error) }, [])
  }
}
