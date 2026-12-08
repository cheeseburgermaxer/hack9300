import type { ExpressionSpecification } from 'maplibre-gl'

// How tall each building is, and how it is split into a ground floor, the storeys above and a
// cornice. OpenStreetMap gives most small buildings no height at all, and the tiles then say 5 m
// for every one of them, so whole neighbourhoods came out the same. Those get one to three
// storeys here, picked from the building's id, so a street gets a natural mix of heights.

/** The height the tiles give a building with no height or levels in OpenStreetMap */
const UNTAGGED = 5
const VARIANTS = [4.2, 4.2, 5.6, 5.6, 5.6, 5.6, 6.8, 6.8, 6.8, 8.2, 8.2]

/** From this height a building is a block of flats or a tower: it gets a shop floor and a cornice */
export const TALL = 9
/** The ground floor of blocks and towers */
export const SHOP_FLOOR = 3.6
/** The stone or concrete socle of a house */
const SOCLE = 0.6
/** The cornice band at the top of blocks and towers */
export const CORNICE = 0.7

const RAW: ExpressionSpecification = ['coalesce', ['get', 'render_height'], 6]
const MIN: ExpressionSpecification = ['coalesce', ['get', 'render_min_height'], 0]

/** The building's height in metres, as a style expression. */
export const HEIGHT: ExpressionSpecification = [
  'case',
  ['all', ['==', RAW, UNTAGGED], ['==', MIN, 0]],
  ['at', ['%', ['abs', ['to-number', ['id'], 0]], VARIANTS.length], ['literal', VARIANTS]],
  RAW,
]

/** The same height, worked out for a feature in code (shadows, roofs, the building card). */
export function buildingHeight(props: Record<string, unknown> | null | undefined, id: unknown): number {
  const raw = Number(props?.render_height) || 6
  const min = Number(props?.render_min_height) || 0
  if (raw !== UNTAGGED || min !== 0) return raw
  const n = Math.abs(Number(id) || 0)
  return VARIANTS[n % VARIANTS.length]
}

/** Where the main walls start: above the shop floor or the socle, or where the tiles say. */
export const BODY_BASE: ExpressionSpecification = [
  'case',
  ['>', MIN, 0], MIN,
  ['>=', RAW, TALL], SHOP_FLOOR,
  ['>=', HEIGHT, 4], SOCLE,
  0,
]

/** Where the main walls stop: under the cornice on blocks and towers. */
export const BODY_TOP: ExpressionSpecification = ['case', ['>=', RAW, TALL], ['-', RAW, CORNICE], HEIGHT]

/** The ground floor (or socle) under the walls. */
export const PLINTH_TOP: ExpressionSpecification = ['case', ['>=', RAW, TALL], SHOP_FLOOR, SOCLE]

/** Only whole buildings standing on the ground, tall enough for a plinth. */
export const PLINTH_FILTER: ExpressionSpecification = ['all', ['==', MIN, 0], ['>=', HEIGHT, 4]]
export const CORNICE_FILTER: ExpressionSpecification = ['>=', RAW, TALL]

/** Which variant of a design a building gets, independent of its colour. */
export function designOf(count: number): ExpressionSpecification {
  return ['to-string', ['%', ['floor', ['/', ['abs', ['to-number', ['id'], 0]], 7]], count]]
}
