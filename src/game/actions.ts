// The mayor's four meters and the actions that move them.
//
//  · Political power  (state.power, 0–100): the council's backing. It brings extra money every
//    week when high (and costs money when low) and can be spent on actions such as lobbying.
//  · Public opinion   (the approval, 0–100): how residents feel. Actions move it through `mood`,
//    which fades a little every week.
//  · Trust            (100 − state.scandal): how honest the mayor looks. At 0 the council
//    removes the mayor (the existing suspicion rule).
//  · Staff morale     (state.morale, 0–100): the city workers. High morale finishes repairs a
//    week sooner, low morale makes them a week later.
//
// Every action takes one of the mayor's weekly meetings (AGENDA per week). Some also cost money,
// political power or morale; some are free. Each has a cooldown in weeks.
// Plain data and functions, so the balance is easy to tweak.

export const AGENDA = 3
export const POWER_START = 50
export const MORALE_START = 60

export type MeterId = 'power' | 'opinion' | 'trust' | 'morale'
export const METERS: MeterId[] = ['power', 'opinion', 'trust', 'morale']

export type ActionId =
  | 'press' | 'townHall' | 'gala' | 'councilDinner' | 'lobby' | 'volunteers' | 'openBooks'
  | 'ribbon' | 'emergencyFee' | 'staffBonus' | 'overtime' | 'dirt' | 'fireDeputy'

export interface ActionDef {
  /** What it takes: euro, political power, staff morale (meetings: always one) */
  cost: { money?: number; power?: number; morale?: number }
  /** What it does to the meters (opinion and trust in points) and to the budget */
  effect: Partial<Record<MeterId, number>> & { money?: number }
  /** Weeks before it can be used again */
  cooldown: number
  /** Brings every repair underway one week closer */
  speedsRepairs?: boolean
}

export const ACTIONS: Record<ActionId, ActionDef> = {
  // Free, and good for both power and opinion
  press: { cost: {}, effect: { power: 3, opinion: 4 }, cooldown: 2 },
  // Residents like it, the councillors feel bypassed
  townHall: { cost: { money: 200 }, effect: { opinion: 6, trust: 6, power: -4 }, cooldown: 2 },
  // Expensive, but everything goes up
  gala: { cost: { money: 900 }, effect: { power: 6, opinion: 5, trust: 3, morale: 3 }, cooldown: 3 },
  // Buys the council, costs some trust
  councilDinner: { cost: { money: 400 }, effect: { power: 12, trust: -5 }, cooldown: 2 },
  // Spends power to bring money from Sofia
  lobby: { cost: { power: 20 }, effect: { money: 3_000, opinion: 2 }, cooldown: 3 },
  // Free, and residents and workers both feel it
  volunteers: { cost: {}, effect: { opinion: 4, trust: 3, morale: 4 }, cooldown: 3 },
  // Transparency: more trust, less backroom power
  openBooks: { cost: { money: 300 }, effect: { trust: 12, power: -6 }, cooldown: 4 },
  // Free photo-op: popular, but it looks like PR
  ribbon: { cost: {}, effect: { opinion: 6, power: 2, trust: -4 }, cooldown: 2 },
  // Quick money, everyone is unhappy
  emergencyFee: { cost: {}, effect: { money: 2_500, opinion: -8, power: -4, trust: -3 }, cooldown: 4 },
  // Happy workers, grumbling taxpayers
  staffBonus: { cost: { money: 1_000 }, effect: { morale: 18, opinion: -2 }, cooldown: 3 },
  // Free: repairs move faster, the crews burn out
  overtime: { cost: { morale: 14 }, effect: { power: 2 }, cooldown: 3, speedsRepairs: true },
  // Free and dirty: power now, trust and opinion pay for it
  dirt: { cost: {}, effect: { power: 14, trust: -10, opinion: -3 }, cooldown: 4 },
  // A scapegoat: trust and opinion up, the party and the staff are shaken
  fireDeputy: { cost: {}, effect: { trust: 10, opinion: 3, power: -8, morale: -6 }, cooldown: 5 },
}

export const ACTION_IDS = Object.keys(ACTIONS) as ActionId[]

export function isActionId(id: unknown): id is ActionId {
  return typeof id === 'string' && Object.hasOwn(ACTIONS, id)
}

/** Euro per week from political power: the council adds money when it backs the mayor, holds it back when not. */
export const powerIncome = (power: number) => Math.round((power - 50) * 20)

/** Repairs one week faster with happy crews, one week slower with unhappy ones. */
export const moraleWeeks = (morale: number) => (morale >= 70 ? -1 : morale < 25 ? 1 : 0)

/** Meters slowly drift back towards the middle when nothing happens. */
export function drift(value: number, toward: number, share = 0.1) {
  return Math.round(value + (toward - value) * share)
}

export const clamp100 = (n: number) => Math.min(100, Math.max(0, Math.round(n)))

/** The parts of the game state actions read and change. */
export interface ActionState {
  over: boolean
  week: number
  budget: number
  mood: number
  scandal: number
  power: number
  morale: number
  agenda: number
  /** The week each action was last used */
  used: Partial<Record<ActionId, number>>
  works: { due: number }[]
}

export type ActionProblem = 'termOver' | 'noAgenda' | 'actionCooldown' | 'notEnoughMoney' | 'notEnoughPower' | 'notEnoughMorale'

/** Weeks left before the action can be used again (0 = ready). */
export function cooldownLeft(state: Pick<ActionState, 'week' | 'used'>, id: ActionId) {
  const last = state.used[id]
  if (last === undefined) return 0
  return Math.max(0, last + ACTIONS[id].cooldown - state.week)
}

export function actionProblem(state: ActionState, id: ActionId): ActionProblem | null {
  const { cost } = ACTIONS[id]
  if (state.over) return 'termOver'
  if (cooldownLeft(state, id) > 0) return 'actionCooldown'
  if (state.agenda <= 0) return 'noAgenda'
  if ((cost.money ?? 0) > state.budget) return 'notEnoughMoney'
  if ((cost.power ?? 0) > state.power) return 'notEnoughPower'
  if ((cost.morale ?? 0) > state.morale) return 'notEnoughMorale'
  return null
}

/** Applies an action. Returns null when it cannot be taken now. */
export function applyAction<S extends ActionState>(state: S, id: ActionId): S | null {
  if (actionProblem(state, id)) return null
  const { cost, effect, speedsRepairs } = ACTIONS[id]
  return {
    ...state,
    agenda: state.agenda - 1,
    used: { ...state.used, [id]: state.week },
    budget: state.budget - (cost.money ?? 0) + (effect.money ?? 0),
    power: clamp100(state.power - (cost.power ?? 0) + (effect.power ?? 0)),
    morale: clamp100(state.morale - (cost.morale ?? 0) + (effect.morale ?? 0)),
    mood: state.mood + (effect.opinion ?? 0),
    // Trust is the other side of suspicion.
    scandal: clamp100(state.scandal - (effect.trust ?? 0)),
    works: speedsRepairs ? state.works.map((w) => ({ ...w, due: Math.max(state.week, w.due - 1) })) : state.works,
  }
}

/** Every change an action makes, cost included, as one signed number per meter (for the cards). */
export function netEffect(id: ActionId): Partial<Record<MeterId | 'money', number>> {
  const { cost, effect } = ACTIONS[id]
  const out: Partial<Record<MeterId | 'money', number>> = {}
  const add = (key: MeterId | 'money', n = 0) => {
    if (n) out[key] = (out[key] ?? 0) + n
  }
  add('money', (effect.money ?? 0) - (cost.money ?? 0))
  add('power', (effect.power ?? 0) - (cost.power ?? 0))
  add('opinion', effect.opinion)
  add('trust', effect.trust)
  add('morale', (effect.morale ?? 0) - (cost.morale ?? 0))
  return out
}
