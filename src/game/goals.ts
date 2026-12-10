import type { TKey } from '../i18n'
import type { Issue, IssueCategory } from '../types'
import { districtMoods, districtOf, type DistrictId } from './districts'

// The council's goal for the week: one small, concrete task with a reward, so every
// week has something to aim for besides "fix what you can". Reaching it pays at once;
// missing it costs a little of the council's backing at the end of the week.
// Plain data and small functions, easy to tweak.

export type GoalKind = 'district' | 'category' | 'loud' | 'approval' | 'meetings'

export interface Goal {
  kind: GoalKind
  week: number
  /** Repairs, meetings, or the approval (%) to reach */
  target: number
  progress: number
  done: boolean
  district?: DistrictId
  category?: IssueCategory
  issueId?: string
}

export interface GoalReward {
  money: number
  power: number
  mood: number
}

export const GOAL_REWARDS: Record<GoalKind, GoalReward> = {
  district: { money: 450, power: 4, mood: 2 },
  category: { money: 400, power: 3, mood: 0 },
  loud: { money: 250, power: 2, mood: 2 },
  approval: { money: 600, power: 3, mood: 0 },
  meetings: { money: 0, power: 8, mood: 0 },
}

/** Council backing lost when the week's goal is missed. */
export const GOAL_MISS_POWER = 3

const GOAL_KINDS: GoalKind[] = ['district', 'category', 'loud', 'approval', 'meetings']

/**
 * Picks next week's goal from what the city needs now. `avoid` is the kind of the goal
 * just finished, so two weeks in a row ask for different things.
 */
export function pickGoal(week: number, issues: Issue[], approvalNow: number, random: () => number, avoid?: GoalKind): Goal {
  const open = issues.filter((issue) => issue.status === 'new')
  const base = { week, progress: 0, done: false }
  const options: Goal[] = []

  const district = districtMoods(issues).find((row) => row.open >= 2)
  if (district) options.push({ ...base, kind: 'district', target: 2, district: district.id })

  const counts = new Map<IssueCategory, number>()
  for (const issue of open) counts.set(issue.category, (counts.get(issue.category) ?? 0) + 1)
  const categories = [...counts].filter(([, n]) => n >= 2).map(([c]) => c)
  if (categories.length) options.push({ ...base, kind: 'category', target: 2, category: categories[Math.floor(random() * categories.length)] })

  const loud = open.reduce<Issue | null>((top, issue) => (!top || issue.votes > top.votes ? issue : top), null)
  if (loud && loud.votes >= 8) options.push({ ...base, kind: 'loud', target: 1, issueId: loud.id })

  if (approvalNow < 92) options.push({ ...base, kind: 'approval', target: Math.min(95, approvalNow + 4) })
  options.push({ ...base, kind: 'meetings', target: 2 })

  const fresh = options.filter((goal) => goal.kind !== avoid)
  const pool = fresh.length ? fresh : options
  // Goals about the city's problems come up more often than the others.
  const weight = (goal: Goal) => (goal.kind === 'meetings' ? 1 : goal.kind === 'approval' ? 1.5 : 2.5)
  let roll = random() * pool.reduce((sum, goal) => sum + weight(goal), 0)
  for (const goal of pool) {
    roll -= weight(goal)
    if (roll <= 0) return goal
  }
  return pool[pool.length - 1]
}

/** Does starting a repair on this report count towards the goal? */
export function goalCounts(goal: Goal | null | undefined, issue: Pick<Issue, 'id' | 'category' | 'lat' | 'lon'>) {
  if (!goal || goal.done) return false
  if (goal.kind === 'district') return districtOf(issue) === goal.district
  if (goal.kind === 'category') return issue.category === goal.category
  if (goal.kind === 'loud') return issue.id === goal.issueId
  return false
}

export function isGoalKind(kind: unknown): kind is GoalKind {
  return typeof kind === 'string' && (GOAL_KINDS as string[]).includes(kind)
}

export const goalKey = (goal: Goal) => `goal_${goal.kind}` as TKey
