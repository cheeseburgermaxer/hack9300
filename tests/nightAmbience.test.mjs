import assert from 'node:assert/strict'
import { test } from 'node:test'

test('night lights and cars share real road data and moving traffic stops during a pan', async (t) => {
  const { startNightAmbience } = await import('../src/map/nightAmbience.ts')
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: new EventTarget(), configurable: true })
  const layers = new Set(['city-3d', 'roads-major', 'roads-minor'])
  const sources = new Map()
  const handlers = new Map()
  const map = {
    addSource(id) {
      sources.set(id, { features: [], writes: 0, busy: false, loaded() { return !this.busy }, setData(data) {
        this.features = data.features
        this.writes++
      } })
    },
    getSource: (id) => sources.get(id),
    removeSource: (id) => sources.delete(id),
    addLayer: ({ id }) => layers.add(id),
    getLayer: (id) => layers.has(id),
    removeLayer: (id) => layers.delete(id),
    setPaintProperty() {},
    getZoom: () => 16,
    isMoving: () => false,
    on: (name, handler) => handlers.set(name, handler),
    off: (name) => handlers.delete(name),
    queryRenderedFeatures: () => [{
      properties: { class: 'primary' },
      geometry: { type: 'LineString', coordinates: [[27.819, 43.57], [27.829, 43.57]] },
    }],
  }
  try {
    const ambience = startNightAmbience(map, 1, true)
    t.mock.timers.tick(250)
    assert.ok(sources.get('street-lamps').features.length > 10)
    const cars = sources.get('cars')
    assert.ok(cars.features.length > 0)
    const writes = cars.writes
    t.mock.timers.tick(150)
    assert.ok(cars.writes > writes)

    cars.busy = true
    const pending = cars.writes
    t.mock.timers.tick(200)
    assert.equal(cars.writes, pending)
    cars.busy = false

    handlers.get('movestart')()
    const stoppedAt = cars.writes
    t.mock.timers.tick(500)
    assert.equal(cars.writes, stoppedAt)
    ambience.stop(true)
    assert.equal(sources.size, 0)
    assert.equal(handlers.size, 0)
    assert.deepEqual([...layers], ['city-3d', 'roads-major', 'roads-minor'])
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
    else delete globalThis.document
  }
})
