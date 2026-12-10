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

test('street traffic schedules frames only while it can move and resumes with the same visible cars', async (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const callbacks = new Map()
  const sources = new Map()
  const events = new Map()
  const canvasDocument = Object.assign(new EventTarget(), { hidden: false, documentElement: { dataset: {} } })
  const storage = new Map([['dobrich.motion', 'calm']])
  let nextFrame = 0
  let collect
  let roads = []
  let moving = false
  Object.assign(globalThis, {
    document: canvasDocument,
    window: { setTimeout: (callback) => { collect = callback; return 0 } },
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    requestAnimationFrame: (callback) => { callbacks.set(++nextFrame, callback); return nextFrame },
    cancelAnimationFrame: (id) => callbacks.delete(id),
  })
  const { startAmbience } = await import('../src/map/ambience.ts')
  const { setMotion } = await import('../src/motion.ts')
  const map = {
    getSource: (id) => sources.get(id),
    addSource: (id, { data }) => sources.set(id, { data, setData(next) { this.data = next } }),
    addLayer() {},
    getZoom: () => 16,
    isMoving: () => moving,
    querySourceFeatures: () => roads,
    on: (event, listener) => events.set(event, listener),
    off: (event) => events.delete(event),
  }
  const traffic = startAmbience(map)
  try {
    collect()
    assert.equal(callbacks.size, 0, 'Calm mode keeps the animation loop idle')
    setMotion('full')
    assert.equal(callbacks.size, 0, 'No roads means no animation work')
    roads = [{ geometry: { type: 'LineString', coordinates: [[27.82, 43.56], [27.85, 43.56]] }, properties: { class: 'primary' } }]
    events.get('idle')()
    collect()
    assert.equal(callbacks.size, 1, 'Traffic starts as soon as the roads arrive')
    const [frame, draw] = callbacks.entries().next().value
    callbacks.delete(frame)
    draw(performance.now() + 100)
    const visibleCars = sources.get('cars').data
    assert.ok(visibleCars.features.length > 0)
    setMotion('calm')
    assert.equal(callbacks.size, 0)
    assert.equal(sources.get('cars').data, visibleCars)
    setMotion('full')
    canvasDocument.hidden = true
    canvasDocument.dispatchEvent(new Event('visibilitychange'))
    assert.equal(callbacks.size, 0)
    canvasDocument.hidden = false
    canvasDocument.dispatchEvent(new Event('visibilitychange'))
    assert.equal(callbacks.size, 1)
    // While the camera moves the cars wait instead of sending new data.
    moving = true
    const [movingFrame, drawMoving] = callbacks.entries().next().value
    callbacks.delete(movingFrame)
    drawMoving(performance.now() + 1000)
    assert.equal(sources.get('cars').data, visibleCars, 'No new car data while the camera moves')
    moving = false
    // A menu over the map stops the loop; closing it starts it again.
    traffic.setPaused(true)
    assert.equal(callbacks.size, 0, 'Paused traffic schedules no frames')
    traffic.setPaused(false)
    assert.equal(callbacks.size, 1)
  } finally {
    traffic.stop()
  }
  setMotion('full')
  assert.equal(callbacks.size, 0, 'Unmounted traffic stays stopped')
  assert.equal(events.size, 0)
})
