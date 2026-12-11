import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL) {
      const tsUrl = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(tsUrl)) return next(tsUrl.href, context)
    }
    return next(specifier, context)
  },
})

const {
  CACHE_MS, LiveTracker, LiveUnavailable, STALE_MS, decodeVehiclePositions, liveFeeds, vehiclesIn,
} = await import('../src/transit/liveVehicles.ts')

// A tiny protocol-buffer writer, enough for a GTFS-realtime feed.
const varint = (n) => {
  const out = []
  while (n >= 128) {
    out.push((n % 128) | 128)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return out
}
const key = (field, wire) => varint(field * 8 + wire)
const int = (field, n) => [...key(field, 0), ...varint(n)]
const bytes = (field, content) => [...key(field, 2), ...varint(content.length), ...content]
const str = (field, s) => bytes(field, [...new TextEncoder().encode(s)])
const f32 = (field, x) => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setFloat32(0, x, true)
  return [...key(field, 5), ...b]
}

function feed(entities, time = 1_765_000_000) {
  const header = bytes(1, [...str(1, '2.0'), ...int(3, time)])
  return new Uint8Array([...header, ...entities.flatMap((e) => bytes(2, e))])
}

function entity({ id, trip = '', route = '', lat, lon, bearing, speed, vehicle = '', label = '', stop = '', status, deleted }) {
  const position = [...f32(1, lat), ...f32(2, lon), ...(bearing === undefined ? [] : f32(3, bearing)), ...(speed === undefined ? [] : f32(5, speed))]
  const vp = [
    ...bytes(1, [...str(1, trip), ...str(5, route)]),
    ...bytes(2, position),
    ...(status === undefined ? [] : int(4, status)),
    ...int(5, 1_765_000_123),
    ...(stop ? str(7, stop) : []),
    ...bytes(8, [...str(1, vehicle), ...str(2, label)]),
  ]
  return [...str(1, id), ...(deleted ? int(2, 1) : []), ...bytes(4, vp)]
}

test('decodes vehicle positions and skips deleted or unplaced vehicles', () => {
  const data = feed([
    entity({ id: 'v1', trip: 'TM5-12-1', route: 'TM5', lat: 42.69, lon: 23.32, bearing: 90, speed: 22, vehicle: '5012', stop: 'S1', status: 2 }),
    entity({ id: 'v2', route: 'A94', lat: 42.7, lon: 23.3, deleted: true }),
    entity({ id: 'v3', route: 'A1', lat: 0, lon: 0 }),
  ])
  const { feedTime, vehicles } = decodeVehiclePositions(data)
  assert.equal(feedTime, 1_765_000_000)
  assert.equal(vehicles.length, 1)
  const [v] = vehicles
  assert.equal(v.entityId, 'v1')
  assert.equal(v.tripId, 'TM5-12-1')
  assert.equal(v.routeId, 'TM5')
  assert.equal(v.vehicleId, '5012')
  assert.equal(v.stopId, 'S1')
  assert.equal(v.status, 2)
  assert.equal(v.timestamp, 1_765_000_123)
  assert.ok(Math.abs(v.lat - 42.69) < 1e-5)
  assert.equal(v.bearing, 90)
})

test('names Sofia lines by kind and BDZ trains by number, in km/h', async () => {
  const [sofia, bdz] = liveFeeds('https://example.test')
  const data = {
    [sofia.url]: feed([entity({ id: 'a', route: 'TB9', lat: 42.7, lon: 23.3, speed: 30, vehicle: '1' })]),
    [bdz.url]: feed([entity({ id: 'b', trip: '19212-KPV-20261130', lat: 43.56, lon: 27.83, speed: 10, label: 'Train 19212' })]),
  }
  const tracker = new LiveTracker([sofia, bdz], async (url) => data[url])
  const answer = await tracker.snapshotMany()
  const [trolley, train] = answer.vehicles
  assert.deepEqual([trolley.kind, trolley.ref, trolley.speedKmh, trolley.id], ['trolleybus', '9', 30, 'sofia:1'])
  assert.deepEqual([train.kind, train.ref, train.speedKmh], ['train', '19212', 36])
  assert.deepEqual(answer.counts, { trolleybus: 1, train: 1 })
  assert.deepEqual(vehiclesIn(answer.vehicles, [27.7, 43.48, 27.97, 43.66]).map((v) => v.ref), ['19212'])
})

test('asks each feed at most once per 10 s, keeps the last answer for 2 minutes, then reports it unavailable', async () => {
  const [sofia] = liveFeeds()
  let now = 0
  let calls = 0
  let failing = false
  const tracker = new LiveTracker(
    [sofia],
    async () => {
      calls++
      if (failing) throw new Error('offline')
      return feed([entity({ id: 'a', route: 'A94', lat: 42.7, lon: 23.3 })])
    },
    () => now,
  )
  await Promise.all([tracker.snapshot('sofia'), tracker.snapshot('sofia')])
  assert.equal(calls, 1, 'two callers at once share one request')
  now = CACHE_MS - 1
  await tracker.snapshot('sofia')
  assert.equal(calls, 1, 'cached')

  failing = true
  now = CACHE_MS + 1
  const stale = await tracker.snapshot('sofia')
  assert.equal(calls, 2)
  assert.equal(stale.stale, true)
  assert.equal(stale.vehicles.length, 1)

  now = STALE_MS + 1
  await assert.rejects(tracker.snapshot('sofia'), LiveUnavailable)
  const answer = await tracker.snapshotMany(['sofia'])
  assert.equal(answer.feeds[0].available, false)
  assert.match(answer.feeds[0].error, /offline/)
})
