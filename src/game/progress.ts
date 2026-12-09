import type { TKey } from '../i18n'
import type { IssueCategory } from '../types'

// Progress in Mayor mode: milestones (levels) that unlock new tools, city policies
// with a weekly upkeep, and the first-time tutorial. Plain data and small functions.

// ---------- Milestones ----------

export interface Level {
  /** Finished repairs needed (counted over all terms) */
  need: number
  /** One-time grant from the region when the level is reached */
  reward: number
  /** What the level unlocks, shown in the level-up story and the milestone bar */
  unlock: TKey | null
}

export const LEVELS: Level[] = [
  { need: 0, reward: 0, unlock: null },
  { need: 3, reward: 1_500, unlock: 'unlock_urgent' },
  { need: 10, reward: 2_000, unlock: 'unlock_policies' },
  { need: 25, reward: 3_000, unlock: 'unlock_slot' },
  { need: 60, reward: 4_000, unlock: 'unlock_slot' },
]

export const MAX_LEVEL = LEVELS.length

/** Level 1–5 for a number of finished repairs. */
export function levelFor(repairsDone: number) {
  let level = 1
  LEVELS.forEach((l, i) => {
    if (repairsDone >= l.need) level = i + 1
  })
  return level
}

export const levelName = (level: number) => `level_${Math.min(Math.max(level, 1), MAX_LEVEL)}` as TKey

export const urgentUnlocked = (level: number) => level >= 2
export const policySlots = (level: number) => Math.max(0, level - 2)

// ---------- Policies ----------

export type PolicyId = 'lights' | 'roads' | 'clean' | 'voice' | 'taxes'

export interface Policy {
  /** Paid at the end of every week */
  upkeep: number
  /** Permanent approval bonus while the policy is on */
  mood: number
  /** Repairs of these categories cost half */
  halfPrice?: IssueCategory[]
  /** Repairs of these categories take one week less (at least one) */
  faster?: IssueCategory[]
  /** Half of the new reports of these categories never happen */
  fewer?: IssueCategory[]
  /** Taxes are multiplied by this */
  taxes?: number
}

export const POLICIES: Record<PolicyId, Policy> = {
  lights: { upkeep: 200, mood: 0, halfPrice: ['streetlight', 'traffic'] },
  roads: { upkeep: 400, mood: 0, faster: ['road', 'water', 'playground'] },
  clean: { upkeep: 300, mood: 2, fewer: ['trash', 'greenery'] },
  voice: { upkeep: 250, mood: 4 },
  taxes: { upkeep: 0, mood: 6, taxes: 0.75 },
}

export const POLICY_IDS = Object.keys(POLICIES) as PolicyId[]

export function isPolicyId(id: unknown): id is PolicyId {
  return typeof id === 'string' && Object.hasOwn(POLICIES, id)
}

export const policyMood = (policies: PolicyId[]) => policies.reduce((sum, id) => sum + POLICIES[id].mood, 0)
export const policyUpkeep = (policies: PolicyId[]) => policies.reduce((sum, id) => sum + POLICIES[id].upkeep, 0)
export const taxRate = (policies: PolicyId[]) => policies.reduce((rate, id) => rate * (POLICIES[id].taxes ?? 1), 1)

export const halfPrice = (policies: PolicyId[], category: IssueCategory) =>
  policies.some((id) => POLICIES[id].halfPrice?.includes(category))
export const faster = (policies: PolicyId[], category: IssueCategory) =>
  policies.some((id) => POLICIES[id].faster?.includes(category))
export const fewer = (policies: PolicyId[], category: IssueCategory) =>
  policies.some((id) => POLICIES[id].fewer?.includes(category))

// ---------- Tutorial ----------

export type TutorialEvent = 'select' | 'repair' | 'week' | 'level'

/** The four first steps, in order. `target` is the CSS hook that pulses on screen. */
export const TUTORIAL: { event: TutorialEvent; reward: number }[] = [
  { event: 'select', reward: 0 },
  { event: 'repair', reward: 300 },
  { event: 'week', reward: 500 },
  { event: 'level', reward: 1_000 },
]

/** Moves the tutorial on when `event` is the step it waits for. Returns the reward paid (0 if none). */
export function tutorialStep<T extends { tutorial: number | null; budget: number }>(state: T, event: TutorialEvent): { state: T; reward: number } {
  const step = state.tutorial === null ? undefined : TUTORIAL[state.tutorial]
  if (!step || step.event !== event) return { state, reward: 0 }
  const next = state.tutorial! + 1
  return {
    state: { ...state, tutorial: next < TUTORIAL.length ? next : null, budget: state.budget + step.reward },
    reward: step.reward,
  }
}
