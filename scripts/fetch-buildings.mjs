// Downloads building details in Dobrich from OpenStreetMap (Overpass API)
// and saves them to src/data/buildings.json: name, type, floors, address, year, what is inside.
// The 3D shapes come from the map tiles; this file only adds the details shown when a building is clicked.
//
// Run again to refresh the data:   npm run fetch-buildings

import { writeFile, mkdir } from 'node:fs/promises'

// The same area as the 3D city (scripts/fetch-city3d.mjs), so every 3D building can have its details:
// south, west, north, east
const BBOX = '43.480,27.700,43.660,27.970'
const QUERY = `[out:json][timeout:90];way[building](${BBOX});out center tags;`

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
  throw new Error('Could not reach any Overpass server. Try again later; the existing buildings.json still works.')
}

// What is inside, from the most telling tag.
function insideOf(tags) {
  for (const key of ['amenity', 'shop', 'office', 'tourism', 'leisure', 'healthcare', 'craft']) {
    if (tags[key]) return `${key}=${tags[key]}`
  }
  return null
}

const round = (n) => Math.round(n * 1e6) / 1e6
const json = await download(QUERY)
const buildings = []
for (const el of json.elements) {
  const tags = el.tags ?? {}
  const c = el.center
  if (!c) continue
  const street = tags['addr:street']
  const number = tags['addr:housenumber']
  const entry = {
    id: el.id,
    lat: round(c.lat),
    lon: round(c.lon),
    name: tags['name:bg'] ?? tags.name ?? null,
    nameEn: tags['name:en'] ?? null,
    type: tags.building !== 'yes' ? tags.building : null,
    levels: tags['building:levels'] ? Number.parseInt(tags['building:levels'], 10) || null : null,
    address: street ? (number ? `${street} ${number}` : street) : null,
    year: tags.start_date?.match(/\d{4}/)?.[0] ?? null,
    use: insideOf(tags),
  }
  // Keep only buildings that have something to tell.
  if (!entry.name && !entry.type && !entry.levels && !entry.address && !entry.year && !entry.use) continue
  for (const key of Object.keys(entry)) if (entry[key] === null) delete entry[key]
  buildings.push(entry)
}

await mkdir(new URL('../src/data/', import.meta.url), { recursive: true })
await writeFile(new URL('../src/data/buildings.json', import.meta.url), JSON.stringify(buildings) + '\n')
console.log(`Saved ${buildings.length} of ${json.elements.length} buildings with details from OpenStreetMap.`)
