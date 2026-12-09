import { distanceMeters, type LatLon } from './geo'

// Real street-level photos from Mapillary (free, crowd-sourced, works alongside OpenStreetMap).
// Needs a free access token in .env:  VITE_MAPILLARY_TOKEN=MLY|...
// Without a token the building card links to Mapillary's own viewer instead.

const TOKEN = import.meta.env.VITE_MAPILLARY_TOKEN as string | undefined
export const hasPhotoToken = Boolean(TOKEN)

export interface StreetPhoto {
  id: string
  thumb: string
  takenAt: string
  meters: number
}

interface ApiImage {
  id: string
  thumb_1024_url?: string
  captured_at?: number
  compass_angle?: number
  computed_compass_angle?: number
  geometry?: { coordinates: [number, number] }
}

/** Mapillary's viewer at a place; works without a token. */
export const mapillaryLink = (at: LatLon) => `https://www.mapillary.com/app/?lat=${at.lat}&lng=${at.lon}&z=18`
export const photoLink = (id: string) => `https://www.mapillary.com/app/?pKey=${id}`

/** Up to 3 photos taken near the building, preferring ones whose camera faces it. */
export async function streetPhotos(building: LatLon, signal?: AbortSignal): Promise<StreetPhoto[]> {
  if (!TOKEN) return []
  const dLat = 0.0006 // about 65 m
  const dLon = 0.0008
  const bbox = [building.lon - dLon, building.lat - dLat, building.lon + dLon, building.lat + dLat].map((n) => n.toFixed(6)).join(',')
  const fields = 'id,thumb_1024_url,captured_at,compass_angle,computed_compass_angle,geometry'
  const url = `https://graph.mapillary.com/images?access_token=${encodeURIComponent(TOKEN)}&fields=${fields}&bbox=${bbox}&limit=60`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Mapillary answered ${res.status}`)
  const json = (await res.json()) as { data?: ApiImage[] }

  return (json.data ?? [])
    .filter((img) => img.thumb_1024_url && img.geometry)
    .map((img) => {
      const [lon, lat] = img.geometry!.coordinates
      const meters = distanceMeters({ lat, lon }, building)
      const heading = img.computed_compass_angle ?? img.compass_angle
      const toBuilding = bearing({ lat, lon }, building)
      const off = heading === undefined ? 90 : Math.abs(((heading - toBuilding + 540) % 360) - 180)
      // Facing the building matters most, then being close to it.
      return { img, meters, score: meters + (off > 60 ? 200 : off) }
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(({ img, meters }) => ({
      id: img.id,
      thumb: img.thumb_1024_url!,
      takenAt: img.captured_at ? new Date(img.captured_at).toISOString() : '',
      meters,
    }))
}

/** Compass direction from a to b, in degrees. */
function bearing(a: LatLon, b: LatLon) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat))
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
