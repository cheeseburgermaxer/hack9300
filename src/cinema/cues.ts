import { useSyncExternalStore } from 'react'
import type { ActionId } from '../game/actions'
import type { DistrictId } from '../game/districts'
import type { EventKind, FalloutKind } from '../game/mayor'
import type { PolicyId } from '../game/progress'
import type { IssueCategory } from '../types'

// The game announces film moments here (a meeting, an event, a repair…); the screen that has a
// map plays them. Settings choose how many: all, only the big moments, or none.

export type CinemaCue =
  | { kind: 'action'; action: ActionId }
  | { kind: 'event'; event: EventKind; district?: DistrictId }
  | { kind: 'scandal'; fallout: FalloutKind }
  | { kind: 'repair'; category: IssueCategory; lat: number; lon: number; district?: DistrictId; urgent?: boolean }
  | { kind: 'repairsDone'; count: number; spots: { lat: number; lon: number; category: IssueCategory }[] }
  | { kind: 'policy'; policy: PolicyId; on: boolean }
  | { kind: 'levelUp'; level: number }
  /** The mayor's answer to a city event ("a" or "b") */
  | { kind: 'choice'; event: EventKind; option: string; district?: DistrictId }
  | { kind: 'week'; week: number; approval: number; budget: number }
  | { kind: 'term'; term: number }
  | { kind: 'goal' }

export type CinemaLevel = 'all' | 'major' | 'off'

/** Cues that always count as big moments. */
const MAJOR = new Set<CinemaCue['kind']>(['event', 'scandal', 'levelUp', 'term'])

const KEY = 'dobrich.cinematics'
const listeners = new Set<(cue: CinemaCue) => void>()
const levelListeners = new Set<() => void>()

function readLevel(): CinemaLevel {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'major' || v === 'off' ? v : 'all'
  } catch {
    return 'all'
  }
}

let level: CinemaLevel = typeof window === 'undefined' ? 'all' : readLevel()

export function setCinemaLevel(next: CinemaLevel) {
  level = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // The choice then lasts for this visit.
  }
  levelListeners.forEach((l) => l())
}

export function useCinemaLevel() {
  return useSyncExternalStore((l) => (levelListeners.add(l), () => levelListeners.delete(l)), () => level, () => 'all' as CinemaLevel)
}

/** Whether a cue plays with the current setting. */
export const wanted = (cue: CinemaCue) => level === 'all' || (level === 'major' && MAJOR.has(cue.kind))

export function emitCinema(cue: CinemaCue) {
  if (wanted(cue)) listeners.forEach((l) => l(cue))
}

export function onCinema(listener: (cue: CinemaCue) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
