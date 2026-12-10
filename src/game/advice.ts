import type { Issue } from '../types'
import { AGENDA } from './actions'
import { repairPrice, type MayorState } from './mayor'
import { policySlots } from './progress'
import { districtMoods, PROTEST_MOOD, type DistrictId } from './districts'

// After the tutorial, Vera, the mayor's advisor, comes back with one short tip
// when something needs attention. Plain rules, checked in order of urgency.

export type TipId = 'scandal' | 'morale' | 'policySlot' | 'broke' | 'district' | 'loud' | 'meetings'

export interface Tip {
  id: TipId
  /** What the tip's button opens */
  action: 'policies' | 'actions' | 'issue'
  issueId?: string
  votes?: number
  district?: DistrictId
  open?: number
}

/** Votes at which a waiting report becomes worth a reminder. */
export const LOUD_VOTES = 30

export function adviceFor(state: MayorState, issues: Issue[]): Tip | null {
  if (state.over || state.tutorial !== null) return null
  const open = issues.filter((issue) => issue.status === 'new')
  if (state.scandal >= 45) return { id: 'scandal', action: 'actions' }
  if (state.morale < 25) return { id: 'morale', action: 'actions' }
  if (state.policies.length < policySlots(state.level)) return { id: 'policySlot', action: 'policies' }
  if (open.length && open.every((issue) => repairPrice(issue, false, state.policies) > state.budget)) return { id: 'broke', action: 'actions' }
  const loud = open.reduce<Issue | null>((top, issue) => (!top || issue.votes > top.votes ? issue : top), null)
  if (loud && loud.votes >= LOUD_VOTES) return { id: 'loud', action: 'issue', issueId: loud.id, votes: loud.votes }
  // A district close to protesting: open its loudest report.
  const angry = districtMoods(issues)[0]
  if (angry && angry.loudest && angry.open >= 3 && angry.mood <= PROTEST_MOOD + 10) {
    return { id: 'district', action: 'issue', issueId: angry.loudest.id, district: angry.id, open: angry.open }
  }
  if (state.week >= 3 && state.agenda === AGENDA) return { id: 'meetings', action: 'actions' }
  return null
}
