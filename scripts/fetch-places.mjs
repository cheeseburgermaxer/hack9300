// Downloads real places in Dobrich from OpenStreetMap (Overpass API)
// and saves them to src/data/places.json, so the app works offline at the demo.
//
// Run again to refresh the data:   npm run fetch-places

import { writeFile, mkdir } from 'node:fs/promises'

// Dobrich city area: south, west, north, east
const BBOX = '43.535,27.780,43.600,27.890'

// kind -> Overpass filters
const KINDS = {
  playground: ['leisure=playground'],
  park: ['leisure=park', 'leisure=garden'],
  bus_stop: ['highway=bus_stop', 'public_transport=platform][bus=yes'],
  school: ['amenity=school', 'amenity=kindergarten'],
  health: ['amenity=hospital', 'amenity=clinic', 'amenity=pharmacy', 'amenity=doctors'],
  culture: ['amenity=library', 'amenity=theatre', 'tourism=museum', 'amenity=arts_centre', 'amenity=cinema'],
  sport: ['leisure=sports_centre', 'leisure=stadium', 'leisure=fitness_station'],
}

// One small query per kind: busy public servers refuse big ones.
function queryFor(filters) {
  const parts = filters.map((f) => `nwr[${f}](${BBOX});`).join('')
  return `[out:json][timeout:30];(${parts});out center tags;`
}

function kindOf(tags) {
  for (const [kind, filters] of Object.entries(KINDS)) {
    for (const f of filters) {
      const conditions = f.split('][').map((c) => c.split('='))
      if (conditions.every(([k, v]) => tags[k] === v)) return kind
    }
  }
  return null
}

// Public Overpass servers get busy: try several, with growing waits between rounds.
const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

async function download(query) {
  let wait = 5000
  for (let round = 1; round <= 9; round++) {
    for (const url of SERVERS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'hack9300-city-map/0.1' },
          body: 'data=' + encodeURIComponent(query),
        })
        if (res.ok) {
          const json = await res.json()
          // Some public mirrors lag months behind OpenStreetMap: skip them.
          const base = Date.parse(json.osm3s?.timestamp_osm_base ?? '')
          if (!Number.isFinite(base) || Date.now() - base < 3 * 86_400_000) return json
          console.warn(`${url} has data from ${new Date(base).toISOString().slice(0, 10)}, trying the next server...`)
          continue
        }
        console.warn(`${url} answered ${res.status}, trying the next server...`)
      } catch (err) {
        console.warn(`${url} failed (${err.message}), trying the next server...`)
      }
    }
    console.warn(`All servers busy, waiting ${wait / 1000}s (round ${round})...`)
    await new Promise((r) => setTimeout(r, wait))
    wait = Math.min(wait * 2, 30000)
  }
  throw new Error('Could not reach any Overpass server. Try again later; the existing places.json still works.')
}

const elements = []
for (const [kind, filters] of Object.entries(KINDS)) {
  const json = await download(queryFor(filters))
  console.log(`${kind}: ${json.elements.length} found`)
  elements.push(...json.elements)
  await new Promise((r) => setTimeout(r, 4000))
}

const seen = new Set()
const places = []
for (const el of elements) {
  const lat = el.lat ?? el.center?.lat
  const lon = el.lon ?? el.center?.lon
  const tags = el.tags ?? {}
  const kind = kindOf(tags)
  if (!kind || lat == null || lon == null) continue
  // Unnamed gardens are mostly small courtyard plots between blocks: they clutter the map.
  if (tags.leisure === 'garden' && !tags.name) continue
  const id = `${el.type}/${el.id}`
  if (seen.has(id)) continue
  seen.add(id)
  places.push({
    id,
    kind,
    name: tags['name:bg'] ?? tags.name ?? null,
    nameEn: tags['name:en'] ?? null,
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    wheelchair: tags.wheelchair ?? null,
  })
}

await mkdir(new URL('../src/data/', import.meta.url), { recursive: true })
await writeFile(new URL('../src/data/places.json', import.meta.url), JSON.stringify(places, null, 1) + '\n')

const counts = {}
for (const p of places) counts[p.kind] = (counts[p.kind] ?? 0) + 1
console.log(`Saved ${places.length} places from OpenStreetMap:`, counts)
