import { useSyncExternalStore } from 'react'
import type { TKey } from '../i18n'

// The Collection: achievements drawn as stars on a night-sky map. Stars of one group make a
// constellation; its lines light up between stars that are both unlocked. Saved in localStorage,
// shared by every term and every visit. Secret achievements show "???" until they are earned.

export type AchievementId =
  // Explorer: looking around the city
  | 'firstLook' | 'tourist' | 'architect' | 'nightOwl' | 'stormWatcher' | 'photographer'
  // Citizen: reports and votes
  | 'reporter' | 'voter' | 'loudVoice'
  // Mayor: playing well
  | 'sworn' | 'firstRepair' | 'builder' | 'fullTerm' | 'legend' | 'cleanHands' | 'richMayor'
  // Rogue: the bad decisions (secret)
  | 'envelope' | 'bronze' | 'parking' | 'impeached'

export type Group = 'explorer' | 'citizen' | 'mayor' | 'rogue'

export interface Achievement {
  id: AchievementId
  group: Group
  /** Position on the sky, 0–100 in both directions */
  x: number
  y: number
  /** Joined to these stars in its constellation */
  links?: AchievementId[]
  secret?: boolean
  /** Bigger, brighter star */
  major?: boolean
}

export const ACHIEVEMENTS: Achievement[] = [
  // Explorer: a kite shape, top left
  { id: 'firstLook', group: 'explorer', x: 10, y: 22, links: ['tourist'] },
  { id: 'tourist', group: 'explorer', x: 20, y: 12, links: ['architect', 'nightOwl'] },
  { id: 'architect', group: 'explorer', x: 30, y: 20, links: ['photographer'], major: true },
  { id: 'nightOwl', group: 'explorer', x: 22, y: 32, links: ['stormWatcher'] },
  { id: 'stormWatcher', group: 'explorer', x: 33, y: 38 },
  { id: 'photographer', group: 'explorer', x: 40, y: 28, links: ['stormWatcher'] },
  // Citizen: a short line, bottom left
  { id: 'reporter', group: 'citizen', x: 12, y: 70, links: ['voter'] },
  { id: 'voter', group: 'citizen', x: 24, y: 78, links: ['loudVoice'] },
  { id: 'loudVoice', group: 'citizen', x: 36, y: 68, major: true },
  // Mayor: a crown, top right
  { id: 'sworn', group: 'mayor', x: 56, y: 30, links: ['firstRepair'] },
  { id: 'firstRepair', group: 'mayor', x: 62, y: 14, links: ['builder'] },
  { id: 'builder', group: 'mayor', x: 70, y: 26, links: ['legend'] },
  { id: 'legend', group: 'mayor', x: 78, y: 10, links: ['fullTerm'], major: true },
  { id: 'fullTerm', group: 'mayor', x: 86, y: 26, links: ['cleanHands'] },
  { id: 'cleanHands', group: 'mayor', x: 92, y: 12 },
  { id: 'richMayor', group: 'mayor', x: 72, y: 40, links: ['builder'] },
  // Rogue: a jagged shape, bottom right, all secret
  { id: 'envelope', group: 'rogue', x: 60, y: 72, links: ['bronze'], secret: true },
  { id: 'bronze', group: 'rogue', x: 70, y: 62, links: ['parking'], secret: true },
  { id: 'parking', group: 'rogue', x: 80, y: 76, links: ['impeached'], secret: true },
  { id: 'impeached', group: 'rogue', x: 90, y: 64, secret: true, major: true },
]

export const GROUPS: Group[] = ['explorer', 'citizen', 'mayor', 'rogue']
export const nameKey = (id: AchievementId) => `ach_${id}` as TKey
export const descKey = (id: AchievementId) => `ach_${id}_desc` as TKey
export const groupKey = (group: Group) => `achGroup_${group}` as TKey

// ---------- Store ----------

const KEY = 'dobrich.achievements'
const COUNTERS_KEY = 'dobrich.achievements.counters'

interface Saved {
  /** id -> date unlocked (ISO) */
  unlocked: Partial<Record<AchievementId, string>>
}

/** Counters that grow towards an achievement: votes cast, buildings opened, views seen. */
type Counters = { votes: number; buildings: string[]; views: string[] }

let saved: Saved = readSaved()
let counters: Counters = readCounters()
const listeners = new Set<() => void>()
/** Called with each new achievement, for the "new star" banner. */
const unlockListeners = new Set<(id: AchievementId) => void>()

function readSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    if (raw && typeof raw.unlocked === 'object' && raw.unlocked) {
      const known = new Set(ACHIEVEMENTS.map((a) => a.id))
      const unlocked: Saved['unlocked'] = {}
      for (const [id, date] of Object.entries(raw.unlocked)) {
        if (known.has(id as AchievementId) && typeof date === 'string') unlocked[id as AchievementId] = date
      }
      return { unlocked }
    }
  } catch {
    // Start empty.
  }
  return { unlocked: {} }
}

function readCounters(): Counters {
  try {
    const raw = JSON.parse(localStorage.getItem(COUNTERS_KEY) ?? 'null') as Partial<Counters> | null
    return {
      votes: typeof raw?.votes === 'number' && raw.votes >= 0 ? Math.floor(raw.votes) : 0,
      buildings: Array.isArray(raw?.buildings) ? raw.buildings.filter((b) => typeof b === 'string').slice(0, 50) : [],
      views: Array.isArray(raw?.views) ? raw.views.filter((v) => typeof v === 'string').slice(0, 10) : [],
    }
  } catch {
    return { votes: 0, buildings: [], views: [] }
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
    localStorage.setItem(COUNTERS_KEY, JSON.stringify(counters))
  } catch {
    // Achievements still work for this visit.
  }
}

export function unlock(id: AchievementId) {
  if (saved.unlocked[id]) return
  saved = { unlocked: { ...saved.unlocked, [id]: new Date().toISOString() } }
  persist()
  listeners.forEach((l) => l())
  unlockListeners.forEach((l) => l(id))
}

/** Counts towards the "many" achievements. */
export function countVote() {
  counters = { ...counters, votes: counters.votes + 1 }
  persist()
  if (counters.votes >= 5) unlock('voter')
}

export function countBuilding(key: string) {
  if (counters.buildings.includes(key)) return
  counters = { ...counters, buildings: [...counters.buildings, key].slice(-50) }
  persist()
  if (counters.buildings.length >= 10) unlock('architect')
}

export function countView(view: string, all: number) {
  if (counters.views.includes(view)) return
  counters = { ...counters, views: [...counters.views, view] }
  persist()
  if (counters.views.length >= all) unlock('tourist')
}

export function progressOf(id: AchievementId): { done: number; need: number } | null {
  if (id === 'voter') return { done: Math.min(counters.votes, 5), need: 5 }
  if (id === 'architect') return { done: Math.min(counters.buildings.length, 10), need: 10 }
  if (id === 'tourist') return { done: counters.views.length, need: 5 }
  return null
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAchievements() {
  return useSyncExternalStore(subscribe, () => saved).unlocked
}

export function onUnlock(listener: (id: AchievementId) => void) {
  unlockListeners.add(listener)
  return () => {
    unlockListeners.delete(listener)
  }
}

/** For "Clear all data" in Settings. */
export function resetAchievements() {
  saved = { unlocked: {} }
  counters = { votes: 0, buildings: [], views: [] }
  persist()
  listeners.forEach((l) => l())
}
