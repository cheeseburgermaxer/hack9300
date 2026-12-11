import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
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

const data = new Map()
const localStorage = {
  getItem: (key) => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
}
Object.defineProperties(globalThis, {
  localStorage: { value: localStorage },
  window: { value: new EventTarget() },
})

const report = { id: 'legacy-resident', category: 'road', lat: 43.57, lon: 27.83, photo: null, votes: 1, status: 'new', createdAt: '2026-12-01T10:00:00Z' }
const simulated = { ...report, id: 'legacy-simulated', demo: true }

test('city draw ranges merge adjacent geometry without submitting any culled indices', async () => {
  const { collectDrawRanges } = await import('../src/map/city3d/visibility.ts')
  const chunks = [
    { wallStart: 0, wallEnd: 6, roofStart: 0, roofEnd: 3 },
    { wallStart: 6, wallEnd: 18, roofStart: 3, roofEnd: 3 },
    { wallStart: 36, wallEnd: 42, roofStart: 12, roofEnd: 18 },
  ]
  const counts = new Int32Array(chunks.length)
  const offsets = new Int32Array(chunks.length)
  assert.equal(collectDrawRanges(chunks, 'wall', counts, offsets), 2)
  assert.deepEqual([...counts.slice(0, 2)], [18, 6])
  assert.deepEqual([...offsets.slice(0, 2)], [0, 144])
  assert.equal(collectDrawRanges(chunks, 'roof', counts, offsets), 2)
  assert.deepEqual([...counts.slice(0, 2)], [3, 6])
  assert.deepEqual([...offsets.slice(0, 2)], [0, 48])
  assert.equal(collectDrawRanges([], 'roof', counts, offsets), 0)
})

test('ray bounds keep the nearest positive hit, including rays parallel to box faces', async () => {
  const { rayIntersectsBox } = await import('../src/map/city3d/visibility.ts')
  const bounds = [1, 2, 3, 4, 5, 6]
  assert.equal(rayIntersectsBox([0, 2, 6], [1, Infinity, Infinity], ...bounds, 10), true)
  assert.equal(rayIntersectsBox([0, 1, 6], [1, Infinity, Infinity], ...bounds, 10), false)
  assert.equal(rayIntersectsBox([8, 3, 4], [-1, Infinity, Infinity], ...bounds, 3), false)
  assert.equal(rayIntersectsBox([8, 3, 4], [-1, Infinity, Infinity], ...bounds, 4), true)
  assert.equal(rayIntersectsBox([8, 3, 4], [1, Infinity, Infinity], ...bounds, Infinity), false)
})
localStorage.setItem('dobrich.issues.v1', JSON.stringify({ issues: [report, simulated], votedIds: [report.id] }))
localStorage.setItem('dobrich.mayor.v1', JSON.stringify({ week: 2, budget: 6000 }))

test('existing games retain their reports, and playing cannot change resident reports or votes', async () => {
  const { residentIssueStore, mayorIssueStore } = await import('../src/data/issueStore.ts')
  assert.deepEqual(residentIssueStore.getAll(), [report])
  assert.deepEqual(mayorIssueStore.getAll(), [{ ...report, demo: true }, simulated])
  assert.equal(residentIssueStore.hasVoted(report.id), true)
  const currentResident = residentIssueStore.add({ ...report })
  assert.equal(mayorIssueStore.getAll().some((issue) => issue.id === currentResident.id), false)
  mayorIssueStore.setStatus(report.id, 'in_progress')
  mayorIssueStore.applyWeek({ fix: [report.id], votes: { [report.id]: 4 }, add: [report] })
  assert.equal(mayorIssueStore.getAll().find((issue) => issue.id === report.id)?.status, 'fixed')
  assert.deepEqual(residentIssueStore.getAll().find((issue) => issue.id === report.id), report)
  assert.equal(residentIssueStore.getAll().length, 2)
})

test('share links carry a valid report snapshot without including its photo', async () => {
  const { reportLinkHash, readReportLink } = await import('../src/data/reportLink.ts')
  const hash = reportLinkHash({ ...report, photo: 'data:image/jpeg;base64,private' })
  assert.deepEqual(readReportLink(hash), { id: report.id, snapshot: report })
  assert.deepEqual(readReportLink('#issue=demo-2'), { id: 'demo-2', snapshot: null })
  assert.equal(readReportLink(reportLinkHash({ ...report, lat: 0 }))?.snapshot, null)
  assert.equal(readReportLink('#issue=x&report=%7B%7D')?.snapshot, null)
})

test("a report's description travels with its share link, trimmed and limited in length", async () => {
  const { reportLinkHash, readReportLink } = await import('../src/data/reportLink.ts')
  const note = 'Дупка пред входа на училището, колите я заобикалят.'
  assert.equal(readReportLink(reportLinkHash({ ...report, note }))?.snapshot?.note, note)
  assert.equal(readReportLink(reportLinkHash({ ...report, note: '   ' }))?.snapshot?.note, undefined)
  assert.equal(readReportLink(reportLinkHash({ ...report, note: 'x'.repeat(900) }))?.snapshot?.note?.length, 280)
})

test('an accessibility correction is saved separately and replaces the previous suggestion for that place', async () => {
  const { readAccessibilitySuggestions, saveAccessibilitySuggestion } = await import('../src/data/accessibility.ts')
  const placeId = 'node/123'
  saveAccessibilitySuggestion({ placeId, access: 'yes', note: ' Ramp at the side. ' })
  saveAccessibilitySuggestion({ placeId, access: 'limited', note: ' Ramp at the side, heavy door. ' })
  const suggestions = readAccessibilitySuggestions()
  assert.equal(suggestions.length, 1)
  assert.equal(suggestions[0].placeId, placeId)
  assert.equal(suggestions[0].access, 'limited')
  assert.equal(suggestions[0].note, 'Ramp at the side, heavy door.')
})

test('frustum culling keeps geometry crossing a view edge and rejects fully offscreen geometry', async () => {
  const { clipPlanes, boxInFrustum } = await import('../src/map/city3d/visibility.ts')
  const identity = clipPlanes([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  assert.equal(boxInFrustum(identity, -0.5, -0.5, 0, 0.5, 0.5, 0.5), true)
  assert.equal(boxInFrustum(identity, 0.9, -1.5, -0.5, 2, 0.3, 0.5), true)
  assert.equal(boxInFrustum(identity, 1, 0, 0, 2, 1, 1), true)
  assert.equal(boxInFrustum(identity, 1.01, 0, 0, 2, 1, 1), false)
  assert.equal(boxInFrustum(identity, 0, 0, 1.01, 1, 1, 2), false)
  const perspective = clipPlanes([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.02, -1, 0, 0, -2.02, 0])
  assert.equal(boxInFrustum(perspective, 0, 0, -5, 1, 1, -3), true)
  assert.equal(boxInFrustum(perspective, 0, 0, 2, 1, 1, 3), false)
})

test('the first map frame uses an inline style with no remote tile sources', async () => {
  const { createBaseStyle, createLocalStyle } = await import('../src/map/mapStyle.ts')
  const full = createBaseStyle('overview', 'bg', false)
  const local = createLocalStyle(full)
  assert.deepEqual(Object.keys(local.sources), [])
  assert.deepEqual(local.layers.map((layer) => layer.id), ['background', 'night-tint'])
  assert.ok(full.sources.omt && full.sources.satellite)
})

test('visible trees keep their original coordinates and detail when combined into three draw batches', async () => {
  const { VisibleTreeBatches } = await import('../src/map/city3d/treeBatches.ts')
  const { clipPlanes } = await import('../src/map/city3d/visibility.ts')
  const trees = new Float32Array([10, 0, 2, 8, 800, 0, 3, 10, 300, 0, 2, 15, 1500, 0, 2, 4])
  const chunks = new Float32Array([
    0, 1, 8, -2, 12, 2, 8,
    1, 1, 797, -3, 803, 3, 10,
    2, 1, 298, -2, 302, 2, 15,
    3, 1, 1498, -2, 1502, 2, 4,
  ])
  const planes = clipPlanes([0.001, 0, 0, 0, 0, 0.001, 0, 0, 0, 0, 0.001, 0, 0, 0, 0, 1])
  const batches = new VisibleTreeBatches(trees, chunks, 2)
  assert.equal(batches.update(planes, [0, 0, 0]), true)
  assert.deepEqual(batches.counts, [1, 1, 1])
  assert.deepEqual([...batches.data.slice(0, 12)], [...trees.slice(0, 12)])
  assert.equal(batches.update(planes, [0, 0, 0]), false)
  assert.equal(batches.update(planes, [800, 0, 0]), true)
  assert.deepEqual([...batches.data.slice(0, 8)], [...trees.slice(4, 8), ...trees.slice(0, 4)])
})

test('map time previews and the Dobrich clock use the same night lighting scale', async () => {
  const { nightForMapTime } = await import('../src/map/mapTime.ts')
  assert.equal(nightForMapTime('day'), 0)
  assert.equal(nightForMapTime('night'), 1)
  assert.ok(nightForMapTime('dusk') > 0 && nightForMapTime('dusk') < 1)
  assert.ok(nightForMapTime('dawn') > 0 && nightForMapTime('dawn') < 1)
  assert.equal(nightForMapTime('live', new Date('2026-12-08T20:00:00Z')), 1)
  assert.equal(nightForMapTime('live', new Date('2026-12-08T10:00:00Z')), 0)
  const twilight = nightForMapTime('live', new Date('2026-12-08T15:00:00Z'))
  assert.ok(twilight > 0 && twilight < 1)
})

test('the 3D worker retains the entire geometry and original material IDs in its spatial chunks', async () => {
  const city = readFileSync(new URL('../public/data/city3d.json', import.meta.url), 'utf8')
  const file = JSON.parse(city)
  let posted
  const worker = { postMessage: (message) => { posted = message } }
  Object.defineProperty(globalThis, 'self', { value: worker, configurable: true })
  const url = URL.createObjectURL(new Blob([city], { type: 'application/json' }))
  try {
    await import('../src/map/city3d/city.worker.ts')
    await worker.onmessage({ data: { url } })
    assert.ok(posted.mesh, posted.error)
    const mesh = posted.mesh
    assert.equal(mesh.ids.length, file.b.length)
    assert.equal(mesh.trees.length / 4, file.t.length / 5)
    assert.ok(mesh.buildingChunks.length > 10)
    for (let i = 0; i < mesh.ids.length; i++) assert.equal(mesh.ids[i], file.b[mesh.renderIds[i]][0])
    let building = 0, wall = 0, roof = 0
    for (const chunk of mesh.buildingChunks) {
      assert.deepEqual([chunk.first, chunk.wallStart, chunk.roofStart], [building, wall, roof])
      assert.ok(chunk.bounds.every(Number.isFinite))
      building = chunk.end
      wall = chunk.wallEnd
      roof = chunk.roofEnd
    }
    assert.deepEqual([building, wall, roof], [mesh.ids.length, mesh.wallIndex.length, mesh.roofIndex.length])
  } finally {
    URL.revokeObjectURL(url)
    delete globalThis.self
  }
})

test('search finds Bulgarian names typed in Latin letters, with or without accents', async () => {
  const { searchKey } = await import('../src/searchText.ts')
  const finds = (name, query) => searchKey(name).includes(searchKey(query))
  assert.ok(finds('Добрич', 'Dobrich'))
  assert.ok(finds('пл. Стария орех', 'stariya orekh'))
  assert.ok(finds('Стария орех', 'Stariq oreh'))
  assert.ok(finds('ОУ „Йордан Йовков“', 'jordan jovkov'))
  assert.ok(finds('Училище', 'uchilishte'))
  assert.ok(finds('Детска площадка', 'ДЕТСКА'))
  assert.ok(!finds('Добрич', 'Варна'))
})

test('in English, places without an English name are shown in official Latin transliteration', async () => {
  const { toLatin } = await import('../src/searchText.ts')
  const { placeName } = await import('../src/geo.ts')
  assert.equal(toLatin('Дружба 1'), 'Druzhba 1')
  assert.equal(toLatin('Стария орех'), 'Staria oreh')
  assert.equal(toLatin('ДКС'), 'DKS')
  assert.equal(toLatin('Щастие'), 'Shtastie')
  const place = { id: 'n1', kind: 'park', name: 'Градски парк', nameEn: null, lat: 43.57, lon: 27.83, wheelchair: null }
  assert.equal(placeName(place, 'en'), 'Gradski park')
  assert.equal(placeName({ ...place, nameEn: 'City Park' }, 'en'), 'City Park')
  assert.equal(placeName(place, 'bg'), 'Градски парк')
})

test('search finds districts by their neighbourhoods, in Cyrillic or Latin letters', async () => {
  const D = await import('../src/game/districts.ts')
  const { searchKey } = await import('../src/searchText.ts')
  const find = (query) => D.DISTRICT_IDS.filter((id) => D.DISTRICT_ALIASES[id].some((name) => searchKey(name).includes(searchKey(query))))
  assert.deepEqual(find('Дружба 3'), ['druzhba'])
  assert.deepEqual(find('druzhba'), ['druzhba'])
  assert.deepEqual(find('izgrev'), ['stroitel'])
  assert.deepEqual(find('hristo botev'), ['balik'])
  // A district's camera point lies inside that district.
  for (const id of D.DISTRICT_IDS) assert.equal(D.districtOf(D.districtCentre(id)), id)
})

test('a finished term gives a plain-text recap with the weekly approval', async () => {
  const { termRecap } = await import('../src/game/electionText.ts')
  const recap = termRecap({ lang: 'en', term: 2, history: [41.2, 55, 67.8], fixed: 14, goals: 5, result: 'Dobrich re-elected you', impeached: false, legacy: 'a builder' })
  assert.match(recap, /Term 2/)
  assert.match(recap, /41 → 55 → 68 %/)
  assert.match(recap, /Repairs finished: 14 · Council goals met: 5/)
  const removed = termRecap({ lang: 'bg', term: 1, history: [], fixed: 0, goals: 0, result: 'x', impeached: true, legacy: 'y' })
  assert.match(removed, /отстранен/)
  assert.doesNotMatch(removed, /Одобрение/)
})
