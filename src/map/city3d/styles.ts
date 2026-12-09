// Shared numbers for the 3D city: building kinds (same order as scripts/fetch-city3d.mjs),
// facade and roof texture layers and their real-world sizes in meters.

export const KINDS = ['house', 'apartments', 'hotel', 'garage', 'roof', 'shed', 'tank', 'retail', 'office', 'industrial', 'public', 'church', 'construction'] as const
export type Kind = (typeof KINDS)[number]

/** Facade texture layers. Each texture shows 4 bays side by side and 2 floors. */
export const F = {
  panel: 0, // prefab concrete panel block
  panelNew: 1, // panel block with new insulation and PVC windows
  brick: 2, // plastered brick / monolithic block with balconies
  modern: 3, // 2000s apartments with big windows and glass railings
  house: 4,
  houseOld: 5,
  office: 6,
  glass: 7,
  metal: 8, // corrugated steel hall
  industrial: 9, // concrete hall with factory windows
  garage: 10,
  shop: 11, // shop windows at street level
  public: 12, // school, town hall
  church: 13,
  shed: 14,
  blockGround: 15, // ground floor of a block: entrances and small windows
} as const
export const FACADE_COUNT = 16
/** Width of one bay (one window and the wall around it), meters */
export const BAY = [3.0, 3.0, 3.3, 3.6, 3.6, 3.2, 3.0, 1.6, 5.0, 6.0, 3.0, 4.6, 3.8, 5.0, 4.0, 3.0]

export const R = { clay: 0, clayOld: 1, metal: 2, membrane: 3, bitumen: 4, gravel: 5, corrugated: 6 } as const
export const ROOF_COUNT = 7
/** Meters covered by one repeat of each roof texture */
export const ROOF_SIZE = [3.2, 3.2, 6, 14, 12, 9, 8]

export const TEXTURE_SIZE = 512
