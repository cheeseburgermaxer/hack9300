/**
 * Live positions of Bulgaria's public transport, from GTFS-realtime "vehicle positions" feeds.
 * A port of Path Finder's backend/app/services/transit_live.py to the browser.
 *
 * Who publishes live positions (checked 2026-12-11 on sipbg.gov.bg, Bulgaria's National Access Point):
 * Sofia (buses, trams, trolleybuses), BDZ (every train in the country), Stara Zagora, Blagoevgrad and
 * Samokov. Dobrich publishes only a timetable, so in Dobrich the vehicles that can be tracked live are
 * BDZ's trains.
 *
 * Sofia's feed allows browser requests. The portal's feeds do not (no CORS header), so they are asked
 * through /bgnap-api, which the Vite dev and preview servers forward to the portal (vite.config.ts). A
 * static build without such a proxy gets Sofia only, and the other feeds report themselves unavailable.
 *
 * The feeds are protocol buffers; the few messages needed are decoded by hand, so no protobuf package
 * is needed. Each feed is asked at most once per CACHE_MS, whoever is asking, and its last answer is
 * kept for STALE_MS when it stops answering.
 */

export const CACHE_MS = 10_000
export const STALE_MS = 120_000
export const TIMEOUT_MS = 8_000
const MAX_FEED_BYTES = 8 * 2 ** 20

/** [west, south, east, north], as CITY3D_AREA in config.ts. */
export type Box = [number, number, number, number]

export type VehicleKind = 'bus' | 'tram' | 'trolleybus' | 'metro' | 'train'

export interface LiveFeed {
  id: string
  name: string
  nameBg: string
  url: string
  /** What the feed's speeds are in. The standard says m/s; Sofia sends km/h. */
  speedUnit: 'm/s' | 'km/h'
  /** One line per train number (BDZ). */
  railway: boolean
  attribution: string
  /** Where its vehicles run. */
  bbox: Box
}

const BGNAP_ATTRIBUTION = "BGNAP, Bulgaria's National Access Point for transport data (sipbg.gov.bg)"

/** The live feeds. `bgnapBase` is where the portal's catalog API is reached (the proxy, by default). */
export function liveFeeds(bgnapBase = '/bgnap-api'): LiveFeed[] {
  const portal = (subset: string) => `${bgnapBase}/subsets/${subset}/realtime-download`
  return [
    {
      id: 'sofia', name: 'Sofia', nameBg: 'София',
      url: 'https://gtfs.sofiatraffic.bg/api/v1/vehicle-positions',
      speedUnit: 'km/h', railway: false,
      attribution: 'Sofia Urban Mobility Center (Център за градска мобилност), sofiatraffic.bg',
      bbox: [23.05, 42.55, 23.6, 42.85],
    },
    {
      id: 'bdz', name: 'BDZ trains', nameBg: 'Влаковете на БДЖ',
      url: portal('cddd12ef-5ae8-46a6-9afc-faeaafbc552d'),
      speedUnit: 'm/s', railway: true,
      attribution: 'БДЖ – Пътнически превози, through BGNAP (sipbg.gov.bg)',
      bbox: [22.36, 41.23, 28.61, 44.22],
    },
    {
      id: 'stara-zagora', name: 'Stara Zagora', nameBg: 'Стара Загора',
      url: portal('2903167d-48d9-497e-b8ce-18efb07946bf'),
      speedUnit: 'm/s', railway: false, attribution: BGNAP_ATTRIBUTION,
      bbox: [25.5, 42.35, 25.75, 42.5],
    },
    {
      id: 'blagoevgrad', name: 'Blagoevgrad', nameBg: 'Благоевград',
      url: portal('7effef39-63d3-4240-a99a-cd83d2eea1b3'),
      speedUnit: 'm/s', railway: false, attribution: BGNAP_ATTRIBUTION,
      bbox: [22.98, 41.95, 23.2, 42.1],
    },
    {
      id: 'samokov', name: 'Samokov', nameBg: 'Самоков',
      url: portal('3f92f836-5958-4735-ae6e-d23a22f49467'),
      speedUnit: 'm/s', railway: false, attribution: BGNAP_ATTRIBUTION,
      bbox: [23.45, 42.27, 23.62, 42.4],
    },
  ]
}

export const LIVE_FEEDS: LiveFeed[] = liveFeeds()

// Protocol buffers, the parts GTFS-realtime uses.

type Field = [number: number, wire: number, value: number | Uint8Array]

function varint(buf: Uint8Array, start: number): [number, number] {
  let i = start
  let result = 0
  let scale = 1 // numbers, not bit shifts: JavaScript's bit operators are 32-bit
  for (let n = 0; n < 10; n++) {
    if (i >= buf.length) throw new Error('truncated varint')
    const b = buf[i++]
    result += (b & 0x7f) * scale
    if (!(b & 0x80)) return [result, i]
    scale *= 128
  }
  throw new Error('varint too long')
}

/** (field number, wire type, value) for each field of one message. */
function* fields(buf: Uint8Array): Generator<Field> {
  let i = 0
  while (i < buf.length) {
    const [key, next] = varint(buf, i)
    i = next
    const number = Math.floor(key / 8)
    const wire = key % 8
    if (number < 1 || number >= 2 ** 29) throw new Error('invalid field number')
    let value: number | Uint8Array
    if (wire === 0) {
      ;[value, i] = varint(buf, i)
    } else if (wire === 1 || wire === 5) {
      const size = wire === 1 ? 8 : 4
      value = buf.subarray(i, i + size)
      i += size
    } else if (wire === 2) {
      const [size, at] = varint(buf, i)
      value = buf.subarray(at, at + size)
      i = at + size
    } else {
      throw new Error(`unsupported wire type ${wire}`)
    }
    if (i > buf.length) throw new Error('truncated message')
    yield [number, wire, value]
  }
}

const utf8 = new TextDecoder('utf-8')
const text = (value: number | Uint8Array) => (value instanceof Uint8Array ? utf8.decode(value) : '')
const float32 = (value: Uint8Array) => new DataView(value.buffer, value.byteOffset, 4).getFloat32(0, true)

/** One vehicle as the feed says it. */
export interface VehiclePosition {
  entityId: string
  lat: number
  lon: number
  tripId: string
  routeId: string
  vehicleId: string
  label: string
  bearing: number | null
  /** In the feed's own unit (LiveFeed.speedUnit). */
  speed: number | null
  timestamp: number | null
  stopId: string
  /** 0 arriving, 1 stopped at the stop, 2 on the way to it. */
  status: number | null
  occupancy: number | null
}

function decodeVehicle(entityId: string, buf: Uint8Array): VehiclePosition | null {
  const v: VehiclePosition = {
    entityId, lat: NaN, lon: NaN, tripId: '', routeId: '', vehicleId: '', label: '',
    bearing: null, speed: null, timestamp: null, stopId: '', status: null, occupancy: null,
  }
  for (const [number, wire, value] of fields(buf)) {
    if (number === 1 && wire === 2) {
      // TripDescriptor
      for (const [n, w, x] of fields(value as Uint8Array)) {
        if (n === 1 && w === 2) v.tripId = text(x)
        else if (n === 5 && w === 2) v.routeId = text(x)
      }
    } else if (number === 2 && wire === 2) {
      // Position
      for (const [n, w, x] of fields(value as Uint8Array)) {
        if (w !== 5) continue
        const reading = float32(x as Uint8Array)
        if (n === 1) v.lat = reading
        else if (n === 2) v.lon = reading
        else if (n === 3 && Number.isFinite(reading)) v.bearing = reading
        else if (n === 5 && Number.isFinite(reading)) v.speed = reading
      }
    } else if (number === 4 && wire === 0) {
      v.status = value as number
    } else if (number === 5 && wire === 0) {
      v.timestamp = value as number
    } else if (number === 7 && wire === 2) {
      v.stopId = text(value)
    } else if (number === 8 && wire === 2) {
      // VehicleDescriptor
      for (const [n, w, x] of fields(value as Uint8Array)) {
        if (n === 1 && w === 2) v.vehicleId = text(x)
        else if (n === 2 && w === 2) v.label = text(x)
      }
    } else if (number === 9 && wire === 0) {
      v.occupancy = value as number
    }
  }
  if (!(v.lat >= -90 && v.lat <= 90 && v.lon >= -180 && v.lon <= 180)) return null // also drops NaN
  if (v.lat === 0 && v.lon === 0) return null
  return v
}

/** The feed's time and its vehicles with a position. Deleted entities and other messages are skipped. */
export function decodeVehiclePositions(data: Uint8Array): { feedTime: number | null; vehicles: VehiclePosition[] } {
  if (data.length > MAX_FEED_BYTES) throw new Error('the feed is larger than expected')
  let feedTime: number | null = null
  const vehicles: VehiclePosition[] = []
  for (const [number, wire, value] of fields(data)) {
    if (number === 1 && wire === 2) {
      // FeedHeader
      for (const [n, w, x] of fields(value as Uint8Array)) if (n === 3 && w === 0) feedTime = x as number
    } else if (number === 2 && wire === 2) {
      // FeedEntity
      let entityId = ''
      let deleted = false
      let vehicle: Uint8Array | null = null
      for (const [n, w, x] of fields(value as Uint8Array)) {
        if (n === 1 && w === 2) entityId = text(x)
        else if (n === 2 && w === 0) deleted = Boolean(x)
        else if (n === 4 && w === 2) vehicle = x as Uint8Array
      }
      if (vehicle && !deleted) {
        const decoded = decodeVehicle(entityId, vehicle)
        if (decoded) vehicles.push(decoded)
      }
    }
  }
  return { feedTime, vehicles }
}

// Naming the vehicles.

/** A vehicle as the map shows it. */
export interface LiveVehicle {
  /** `<feed>:<vehicle>`, the same across refreshes. */
  id: string
  feed: string
  kind: VehicleKind
  /** The line number people know (12, 94, a train number). */
  ref: string
  routeId: string
  tripId: string
  label: string
  lat: number
  lon: number
  bearing: number | null
  speedKmh: number | null
  stopId: string
  status: 'arriving' | 'at_stop' | 'on_the_way' | null
  /** Seconds since 1970, when the vehicle last reported. */
  updated: number | null
}

const SOFIA_PREFIXES: [string, VehicleKind][] = [['TM', 'tram'], ['TB', 'trolleybus'], ['A', 'bus'], ['M', 'metro']]

/** Sofia's route ids start with the kind: A12 bus, TM5 tram, TB9 trolleybus, M1 metro. */
function sofiaRoute(routeId: string): { kind: VehicleKind; ref: string } | null {
  for (const [prefix, kind] of SOFIA_PREFIXES) {
    const rest = routeId.slice(prefix.length)
    if (routeId.startsWith(prefix) && /^\d+$/.test(rest)) return { kind, ref: rest }
  }
  return null
}

/** BDZ says "Train 19212" (label), 19212 (vehicle id) and 19212-KPV-20261130 (trip id). */
function trainNumber(v: VehiclePosition): string {
  for (const candidate of [v.tripId.split('-', 1)[0], v.vehicleId, v.label]) {
    const found = /^(?:Train\s+)?(\d{1,6})$/i.exec(candidate.trim())
    if (found) return found[1]
  }
  return ''
}

const STATUS = { 0: 'arriving', 1: 'at_stop', 2: 'on_the_way' } as const

export function describe(feed: LiveFeed, v: VehiclePosition): LiveVehicle {
  let kind: VehicleKind = 'bus'
  let ref = v.routeId || v.label || '?'
  if (feed.railway) {
    kind = 'train'
    ref = trainNumber(v) || ref
  } else {
    const sofia = sofiaRoute(v.routeId)
    if (sofia) ({ kind, ref } = sofia)
  }
  const speedKmh = v.speed === null ? null : Math.round((feed.speedUnit === 'm/s' ? v.speed * 3.6 : v.speed) * 10) / 10
  return {
    id: `${feed.id}:${v.vehicleId || v.entityId}`,
    feed: feed.id,
    kind,
    ref,
    routeId: v.routeId,
    tripId: v.tripId,
    label: v.label,
    lat: Math.round(v.lat * 1e6) / 1e6,
    lon: Math.round(v.lon * 1e6) / 1e6,
    bearing: v.bearing === null ? null : Math.round(v.bearing),
    speedKmh,
    stopId: v.stopId,
    status: v.status === null ? null : (STATUS[v.status as keyof typeof STATUS] ?? null),
    updated: v.timestamp,
  }
}

/** The vehicles inside a box (for example CITY3D_AREA). */
export function vehiclesIn(vehicles: readonly LiveVehicle[], [west, south, east, north]: Box): LiveVehicle[] {
  return vehicles.filter((v) => v.lon >= west && v.lon <= east && v.lat >= south && v.lat <= north)
}

// Asking the feeds and keeping the last answer.

export class LiveUnavailable extends Error {
  override name = 'LiveUnavailable'
}

export interface FeedSnapshot {
  feed: string
  name: string
  nameBg: string
  attribution: string
  feedTime: number | null
  /** Milliseconds since 1970, when it was asked. */
  fetchedAt: number
  counts: Partial<Record<VehicleKind, number>>
  vehicles: LiveVehicle[]
  bbox: Box
  /** True when the feed stopped answering and this is its last answer (at most STALE_MS old). */
  stale: boolean
}

export interface FeedState {
  id: string
  name: string
  nameBg: string
  attribution: string
  bbox: Box
  available: boolean
  stale: boolean
  error: string
  vehicles: number
  feedTime: number | null
  fetchedAt: number | null
}

export interface LiveAnswer {
  feeds: FeedState[]
  vehicles: LiveVehicle[]
  counts: Partial<Record<VehicleKind, number>>
  fetchedAt: number
}

export async function fetchFeedBytes(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const res = await fetch(url, {
    headers: { Accept: 'application/x-protobuf' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = new Uint8Array(await res.arrayBuffer())
  if (data.length > MAX_FEED_BYTES) throw new Error('the feed is larger than expected')
  return data
}

interface Kept {
  good: { at: number; snapshot: FeedSnapshot } | null
  tried: number
  error: string
  inflight: Promise<FeedSnapshot> | null
}

/** The latest vehicles of each feed, asked for at most every CACHE_MS. */
export class LiveTracker {
  readonly feeds: ReadonlyMap<string, LiveFeed>
  private readonly kept = new Map<string, Kept>()
  private readonly fetchBytes: (url: string) => Promise<Uint8Array>
  private readonly clock: () => number

  constructor(
    feeds: readonly LiveFeed[] = LIVE_FEEDS,
    fetchBytes: (url: string) => Promise<Uint8Array> = (url) => fetchFeedBytes(url),
    clock: () => number = Date.now,
  ) {
    this.feeds = new Map(feeds.map((f) => [f.id, f]))
    for (const f of feeds) this.kept.set(f.id, { good: null, tried: -Infinity, error: '', inflight: null })
    this.fetchBytes = fetchBytes
    this.clock = clock
  }

  /** One feed's vehicles. Callers asking while a request is out share its answer. */
  async snapshot(feedId: string): Promise<FeedSnapshot> {
    const feed = this.feeds.get(feedId)
    const kept = this.kept.get(feedId)
    if (!feed || !kept) throw new Error(`unknown live feed: ${feedId}`)
    const now = this.clock()
    if (kept.good && now - kept.good.at < CACHE_MS) return { ...kept.good.snapshot, stale: false }
    if (kept.inflight) return kept.inflight
    if (now - kept.tried < CACHE_MS) return this.lastGood(kept)
    // Set before anything is awaited, so callers asking at the same moment share this request.
    kept.inflight = this.refresh(feed, kept).finally(() => {
      kept.inflight = null
    })
    return kept.inflight
  }

  private async refresh(feed: LiveFeed, kept: Kept): Promise<FeedSnapshot> {
    try {
      const { feedTime, vehicles } = decodeVehiclePositions(await this.fetchBytes(feed.url))
      const described = vehicles.map((v) => describe(feed, v))
      const counts: Partial<Record<VehicleKind, number>> = {}
      for (const v of described) counts[v.kind] = (counts[v.kind] ?? 0) + 1
      const snapshot: FeedSnapshot = {
        feed: feed.id, name: feed.name, nameBg: feed.nameBg, attribution: feed.attribution,
        feedTime, fetchedAt: this.clock(), counts, vehicles: described, bbox: feed.bbox, stale: false,
      }
      kept.good = { at: this.clock(), snapshot }
      kept.error = ''
      return snapshot
    } catch (error) {
      kept.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      return this.lastGood(kept)
    } finally {
      kept.tried = this.clock()
    }
  }

  private lastGood(kept: Kept): FeedSnapshot {
    if (kept.good && this.clock() - kept.good.at < STALE_MS) return { ...kept.good.snapshot, stale: true }
    throw new LiveUnavailable(kept.error || 'the live feed is not answering')
  }

  /** Several feeds at once (asked in parallel; all of them by default): every vehicle, and each feed's state. */
  async snapshotMany(feedIds: Iterable<string> = this.feeds.keys()): Promise<LiveAnswer> {
    const chosen = [...new Set(feedIds)].filter((id) => this.feeds.has(id))
    const results = await Promise.allSettled(chosen.map((id) => this.snapshot(id)))
    const feeds: FeedState[] = []
    const vehicles: LiveVehicle[] = []
    const counts: Partial<Record<VehicleKind, number>> = {}
    chosen.forEach((id, i) => {
      const feed = this.feeds.get(id)!
      const result = results[i]
      const snapshot = result.status === 'fulfilled' ? result.value : null
      feeds.push({
        id, name: feed.name, nameBg: feed.nameBg, attribution: feed.attribution, bbox: feed.bbox,
        available: snapshot !== null,
        stale: snapshot?.stale ?? false,
        error: result.status === 'rejected' ? String((result.reason as Error)?.message ?? result.reason) : '',
        vehicles: snapshot?.vehicles.length ?? 0,
        feedTime: snapshot?.feedTime ?? null,
        fetchedAt: snapshot?.fetchedAt ?? null,
      })
      if (snapshot) {
        vehicles.push(...snapshot.vehicles)
        for (const [kind, n] of Object.entries(snapshot.counts)) {
          counts[kind as VehicleKind] = (counts[kind as VehicleKind] ?? 0) + (n ?? 0)
        }
      }
    })
    return { feeds, vehicles, counts, fetchedAt: this.clock() }
  }
}

/** The app's one tracker, so every part of the page shares the same requests. */
export const liveTracker = new LiveTracker()

/** Where every public transport vehicle with a live feed is now (or only the chosen feeds'). */
export function trackLiveVehicles(feedIds?: Iterable<string>): Promise<LiveAnswer> {
  return liveTracker.snapshotMany(feedIds)
}
