import {
  Baby,
  Bus,
  CircleQuestionMark,
  Construction,
  Cross,
  Droplets,
  Dumbbell,
  Landmark,
  Lightbulb,
  School,
  Trash,
  TreeDeciduous,
  Trees,
  TriangleExclamationPoint,
  type LucideIcon,
} from 'lucide-react'
import type { IssueCategory, IssueStatus, PlaceKind } from './types'

/** Dobrich city centre and the area the camera may move in. */
export const CITY = {
  center: [27.8295, 43.5705] as [number, number],
  bounds: [
    [27.73, 43.5],
    [27.94, 43.64],
  ] as [[number, number], [number, number]],
  zoom: 15.4,
  pitch: 58,
  bearing: -24,
}

/**
 * The area the detailed 3D city covers (west, south, east, north): the camera's bounds and about
 * 2 km beyond them for the horizon. Must match BBOX in scripts/fetch-city3d.mjs. Buildings outside
 * it, seen far off in a tilted view, are drawn as simple blocks from the base map instead.
 */
export const CITY3D_AREA: [number, number, number, number] = [27.7, 43.48, 27.97, 43.66]

/** Colors and icon names (lucide-react) for each issue category. */
export const CATEGORIES: Record<IssueCategory, { color: string; icon: LucideIcon }> = {
  streetlight: { color: '#ffd23f', icon: Lightbulb },
  road: { color: '#ff7a1a', icon: Construction },
  trash: { color: '#a0d911', icon: Trash },
  greenery: { color: '#2fd27a', icon: TreeDeciduous },
  playground: { color: '#ff5ca8', icon: Baby },
  water: { color: '#2fb6ff', icon: Droplets },
  traffic: { color: '#ff4d4f', icon: TriangleExclamationPoint },
  other: { color: '#b8c4d6', icon: CircleQuestionMark },
}

export const STATUS_COLORS: Record<IssueStatus, string> = {
  new: '#ff5a4e',
  in_progress: '#ffb020',
  fixed: '#3ddc84',
}

export const PLACE_KINDS: Record<PlaceKind, { color: string; icon: LucideIcon }> = {
  playground: { color: '#ff5ca8', icon: Baby },
  park: { color: '#2fd27a', icon: Trees },
  bus_stop: { color: '#2fb6ff', icon: Bus },
  school: { color: '#ffd23f', icon: School },
  health: { color: '#ff4d6a', icon: Cross },
  culture: { color: '#b07cff', icon: Landmark },
  sport: { color: '#ff9a3c', icon: Dumbbell },
}

export const WHEELCHAIR_COLORS: Record<string, string> = {
  yes: '#3ddc84',
  limited: '#ffb020',
  no: '#ff5a4e',
  unknown: '#5d6b7e',
}
