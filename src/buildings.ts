import type { Geometry, Position } from 'geojson'
import type { LatLon } from './geo'
import type { Lang } from './types'
import { buildingHeight } from './map/heights'

/** Details of one building from OpenStreetMap (see scripts/fetch-buildings.mjs). Only known fields are present. */
export interface BuildingDetails {
  /** OpenStreetMap way id */
  id: number
  lat: number
  lon: number
  name?: string
  nameEn?: string
  /** OSM building=* value, e.g. apartments, house, school */
  type?: string
  levels?: number
  address?: string
  year?: string
  /** What is inside, e.g. "amenity=cafe" */
  use?: string
}

/** A building clicked on the map: its shape from the map tiles. */
export interface SelectedBuilding {
  /** Map feature id, used to color the building on the map */
  id: string | number
  center: LatLon
  height: number
  minHeight: number
  areaM2: number
  rings: Position[][]
}

// The details file is large, so it is loaded only when the first building is clicked.
let details: Promise<BuildingDetails[]> | null = null
let loaded: BuildingDetails[] | null = null
export function loadBuildingDetails() {
  details ??= import('./data/buildings.json').then((m) => (loaded = m.default as unknown as BuildingDetails[]))
  return details
}

/** The details if they are already loaded (for quick hover labels), else null. */
export const loadedBuildingDetails = () => loaded

/**
 * Turns a clicked map feature into a SelectedBuilding. The map tiles merge neighbouring
 * buildings of the same height into one feature, so keep only the shape under the click.
 */
export function buildingFromFeature(id: string | number, geometry: Geometry, props: Record<string, unknown>, at: LatLon): SelectedBuilding | null {
  const all = outerRings(geometry).filter((ring) => ring.length >= 4)
  if (!all.length) return null
  const centerOf = (ring: Position[]) => {
    const pts = ring.slice(0, -1)
    return { lon: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length }
  }
  // The click lands on the ground behind a tall wall, so fall back to the closest shape.
  const ring = all.find((r) => insideRing([at.lon, at.lat], r)) ??
    all.reduce((best, r) => (sqDist(centerOf(r), at) < sqDist(centerOf(best), at) ? r : best))
  const rings = [ring]
  const center = centerOf(ring)
  const height = buildingHeight(props, id)
  return {
    id,
    center,
    height,
    minHeight: Number(props.render_min_height) || 0,
    areaM2: rings.reduce((s, r) => s + ringArea(r), 0),
    rings,
  }
}

/** Finds the OpenStreetMap details whose point lies inside the clicked building. */
export function findDetails(list: BuildingDetails[], building: SelectedBuilding): BuildingDetails | null {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity
  for (const ring of building.rings) {
    for (const [lon, lat] of ring) {
      west = Math.min(west, lon); east = Math.max(east, lon)
      south = Math.min(south, lat); north = Math.max(north, lat)
    }
  }
  const near = list.filter((b) => b.lon >= west - 0.0002 && b.lon <= east + 0.0002 && b.lat >= south - 0.0002 && b.lat <= north + 0.0002)
  return near.find((b) => building.rings.some((ring) => insideRing([b.lon, b.lat], ring))) ?? null
}

/** Floors from OpenStreetMap, or estimated as about 3 m per floor. */
export function floorsOf(building: SelectedBuilding, info: BuildingDetails | null) {
  if (info?.levels) return { floors: info.levels, estimated: false }
  return { floors: Math.max(1, Math.round((building.height - building.minHeight) / 3)), estimated: true }
}

export function buildingTypeLabel(type: string | undefined, lang: Lang) {
  const label = type ? TYPES[type] : undefined
  return label ? label[lang === 'bg' ? 0 : 1] : null
}

export function buildingUseLabel(use: string | undefined, lang: Lang) {
  if (!use) return null
  const i = lang === 'bg' ? 0 : 1
  const label = USES[use]
  if (label) return label[i]
  const [key] = use.split('=')
  if (key === 'shop') return lang === 'bg' ? 'Магазин' : 'Shop'
  if (key === 'office') return lang === 'bg' ? 'Офис' : 'Office'
  if (key === 'craft') return lang === 'bg' ? 'Работилница' : 'Workshop'
  return null
}

function sqDist(a: LatLon, b: LatLon) {
  return (a.lat - b.lat) ** 2 + ((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) ** 2
}

function outerRings(geometry: Geometry): Position[][] {
  if (geometry.type === 'Polygon') return geometry.coordinates.slice(0, 1)
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((poly) => poly[0]).filter(Boolean)
  return []
}

/** Area in square meters (flat-earth approximation, fine at building scale). */
function ringArea(ring: Position[]) {
  if (ring.length < 4) return 0
  const lat0 = (ring[0][1] * Math.PI) / 180
  const mx = 111_320 * Math.cos(lat0)
  const my = 110_540
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[i + 1]
    sum += x1 * mx * (y2 * my) - x2 * mx * (y1 * my)
  }
  return Math.abs(sum / 2)
}

function insideRing([x, y]: number[], ring: Position[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** OSM building=* values: [Bulgarian, English] */
const TYPES: Record<string, [string, string]> = {
  house: ['Къща', 'House'],
  detached: ['Самостоятелна къща', 'Detached house'],
  semidetached_house: ['Къща близнак', 'Semi-detached house'],
  apartments: ['Жилищен блок', 'Apartment block'],
  residential: ['Жилищна сграда', 'Residential building'],
  garage: ['Гараж', 'Garage'],
  garages: ['Гаражи', 'Garages'],
  retail: ['Магазин', 'Shop'],
  shop: ['Магазин', 'Shop'],
  commercial: ['Търговска сграда', 'Commercial building'],
  office: ['Офис сграда', 'Office building'],
  industrial: ['Промишлена сграда', 'Industrial building'],
  manufacture: ['Производствена сграда', 'Factory'],
  warehouse: ['Склад', 'Warehouse'],
  school: ['Училище', 'School'],
  kindergarten: ['Детска градина', 'Kindergarten'],
  college: ['Колеж', 'College'],
  university: ['Университет', 'University'],
  public: ['Обществена сграда', 'Public building'],
  public_building: ['Обществена сграда', 'Public building'],
  civic: ['Обществена сграда', 'Civic building'],
  government: ['Държавна институция', 'Government building'],
  hospital: ['Болница', 'Hospital'],
  church: ['Църква', 'Church'],
  chapel: ['Параклис', 'Chapel'],
  mosque: ['Джамия', 'Mosque'],
  hotel: ['Хотел', 'Hotel'],
  train_station: ['Гара', 'Train station'],
  sports_hall: ['Спортна зала', 'Sports hall'],
  roof: ['Навес', 'Roof / shelter'],
  shed: ['Барака', 'Shed'],
  hangar: ['Хангар', 'Hangar'],
  greenhouse: ['Оранжерия', 'Greenhouse'],
  silo: ['Силоз', 'Silo'],
  storage_tank: ['Резервоар', 'Storage tank'],
  construction: ['В строеж', 'Under construction'],
  service: ['Техническа сграда', 'Service building'],
  farm_auxiliary: ['Стопанска постройка', 'Farm building'],
  allotment_house: ['Вилна постройка', 'Allotment house'],
}

/** What is inside: [Bulgarian, English] */
const USES: Record<string, [string, string]> = {
  'amenity=cafe': ['Кафене', 'Café'],
  'amenity=restaurant': ['Ресторант', 'Restaurant'],
  'amenity=fast_food': ['Бързо хранене', 'Fast food'],
  'amenity=bar': ['Бар', 'Bar'],
  'amenity=fuel': ['Бензиностанция', 'Fuel station'],
  'amenity=place_of_worship': ['Храм', 'Place of worship'],
  'amenity=public_building': ['Обществена институция', 'Public institution'],
  'amenity=pharmacy': ['Аптека', 'Pharmacy'],
  'amenity=bank': ['Банка', 'Bank'],
  'amenity=townhall': ['Община', 'Town hall'],
  'amenity=police': ['Полиция', 'Police'],
  'amenity=bus_station': ['Автогара', 'Bus station'],
  'amenity=theatre': ['Театър', 'Theatre'],
  'amenity=cinema': ['Кино', 'Cinema'],
  'amenity=library': ['Библиотека', 'Library'],
  'amenity=post_office': ['Поща', 'Post office'],
  'amenity=clinic': ['Поликлиника', 'Clinic'],
  'amenity=doctors': ['Лекарски кабинет', 'Doctor’s office'],
  'amenity=hospital': ['Болница', 'Hospital'],
  'amenity=community_centre': ['Читалище', 'Community centre'],
  'amenity=school': ['Училище', 'School'],
  'amenity=kindergarten': ['Детска градина', 'Kindergarten'],
  'amenity=college': ['Колеж', 'College'],
  'amenity=car_wash': ['Автомивка', 'Car wash'],
  'amenity=toilets': ['Обществена тоалетна', 'Public toilets'],
  'shop=supermarket': ['Супермаркет', 'Supermarket'],
  'shop=convenience': ['Хранителен магазин', 'Convenience store'],
  'shop=car_repair': ['Автосервиз', 'Car repair'],
  'shop=car': ['Автокъща', 'Car dealer'],
  'shop=car_parts': ['Авточасти', 'Car parts'],
  'shop=hardware': ['Железария', 'Hardware store'],
  'shop=doityourself': ['Строителни материали', 'DIY store'],
  'shop=clothes': ['Магазин за дрехи', 'Clothes shop'],
  'shop=mall': ['Търговски център', 'Shopping centre'],
  'shop=furniture': ['Мебели', 'Furniture'],
  'shop=electronics': ['Електроника', 'Electronics'],
  'shop=bakery': ['Пекарна', 'Bakery'],
  'shop=kiosk': ['Будка', 'Kiosk'],
  'tourism=hotel': ['Хотел', 'Hotel'],
  'tourism=museum': ['Музей', 'Museum'],
  'office=government': ['Държавна институция', 'Government office'],
  'leisure=sports_hall': ['Спортна зала', 'Sports hall'],
  'leisure=sports_centre': ['Спортен център', 'Sports centre'],
}
