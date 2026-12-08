import { Crown, HardHat, ShieldCheck, Smile, type LucideIcon } from 'lucide-react'
import type { TKey } from '../i18n'
import type { MeterId } from './actions'

/** Icon, colour and texts of each of the four meters. */
export const METER_LOOK: Record<MeterId, { icon: LucideIcon; color: string; label: TKey; hint: TKey }> = {
  power: { icon: Crown, color: '#b98cff', label: 'meter_power', hint: 'meter_power_hint' },
  opinion: { icon: Smile, color: '#ffb35c', label: 'meter_opinion', hint: 'meter_opinion_hint' },
  trust: { icon: ShieldCheck, color: '#5fd0ff', label: 'meter_trust', hint: 'meter_trust_hint' },
  morale: { icon: HardHat, color: '#7be08a', label: 'meter_morale', hint: 'meter_morale_hint' },
}
