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
  { need: 25, reward: 3_000, unlock: 'unlock_people' },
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

export type PolicyId = 'lights' | 'roads' | 'clean' | 'voice' | 'taxes' | 'people' | 'smart'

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
  /** Level needed before the policy can be switched on (default: policies unlocked) */
  minLevel?: number
  /** Residents choose one repair every week and the city pays for it (participatory budget) */
  peoplesChoice?: boolean
}

export const POLICIES: Record<PolicyId, Policy> = {
  lights: { upkeep: 200, mood: 0, halfPrice: ['streetlight', 'traffic'] },
  roads: { upkeep: 400, mood: 0, faster: ['road', 'water', 'playground'] },
  clean: { upkeep: 300, mood: 2, fewer: ['trash', 'greenery'] },
  voice: { upkeep: 250, mood: 4 },
  taxes: { upkeep: 0, mood: 6, taxes: 0.75 },
  // Bold: residents pick the most supported waiting problem and it is repaired for free
  // every week, but a share of the taxes goes into the residents' fund.
  people: { upkeep: 0, mood: 3, taxes: 0.85, minLevel: 4, peoplesChoice: true },
  // Bold, for a legend: sensors on the pipes, lamps and crossings catch faults before residents
  // do, so half of those reports never happen and their repairs are quicker. Very costly to run.
  smart: {
    upkeep: 900,
    mood: 2,
    fewer: ['streetlight', 'water', 'traffic'],
    faster: ['streetlight', 'water', 'traffic'],
    minLevel: 5,
  },
}

/** The level a policy needs: 3 for most, more for the bold ones. */
export const policyLevel = (id: PolicyId) => POLICIES[id].minLevel ?? 3
/** Finished repairs needed to reach a level. */
export const repairsForLevel = (level: number) => LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1].need
export const peoplesChoice = (policies: PolicyId[]) => policies.some((id) => POLICIES[id].peoplesChoice)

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

/** What the player does to finish a step; "next" is the advisor's Next button. */
export type TutorialEvent = 'select' | 'repair' | 'week' | 'level' | 'next'
/** The part of the screen a step talks about: it pulses (CSS, body[data-tutorial]) and scrolls into view. */
export type TutorialHint = 'goal' | 'select' | 'repair' | 'works' | 'week' | 'meters' | 'level'

/**
 * The first steps, in order. Explanations (event "next") sit between the things to do, so each
 * new part of the screen is introduced right when it starts to matter.
 */
export const TUTORIAL: { hint: TutorialHint; event: TutorialEvent; reward: number }[] = [
  { hint: 'goal', event: 'next', reward: 0 },
  { hint: 'select', event: 'select', reward: 0 },
  { hint: 'repair', event: 'repair', reward: 300 },
  { hint: 'works', event: 'next', reward: 0 },
  { hint: 'week', event: 'week', reward: 500 },
  { hint: 'meters', event: 'next', reward: 0 },
  { hint: 'level', event: 'level', reward: 1_000 },
]

/** The reward `event` would pay now (0 if the tutorial is not waiting for it). */
export function tutorialReward(tutorial: number | null, event: TutorialEvent) {
  return tutorialStep({ tutorial, budget: 0 }, event).reward
}

/** Saves from before version 2 count steps in the old four-step tutorial. */
export const TUTORIAL_VERSION = 2
const FROM_VERSION_1 = [0, 2, 4, 6]

/** The step a saved game is on, in today's tutorial. */
export function loadTutorialStep(step: unknown, version: unknown): number | null {
  if (typeof step !== 'number' || !Number.isSafeInteger(step) || step < 0) return null
  const now = version === TUTORIAL_VERSION ? step : FROM_VERSION_1[step]
  return now !== undefined && now < TUTORIAL.length ? now : null
}

/**
 * Moves the tutorial on when `event` is the step it waits for. Returns the reward paid (0 if none).
 * A player who goes ahead and does the next thing skips the explanations in between. Reaching a
 * level is not something the player does, so it never skips them.
 */
export function tutorialStep<T extends { tutorial: number | null; budget: number }>(state: T, event: TutorialEvent): { state: T; reward: number } {
  if (state.tutorial === null) return { state, reward: 0 }
  let at = state.tutorial
  if (event !== 'next' && event !== 'level') while (TUTORIAL[at]?.event === 'next') at++
  const step = TUTORIAL[at]
  if (!step || step.event !== event) return { state, reward: 0 }
  const next = at + 1
  return {
    state: { ...state, tutorial: next < TUTORIAL.length ? next : null, budget: state.budget + step.reward },
    reward: step.reward,
  }
}
