import { BadgePercent, Gavel, Lightbulb, Lock, Megaphone, RadioTower, Recycle, Truck, Vote, X, type LucideIcon } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useLang, type TKey } from '../i18n'
import { euro } from './mayor'
import { POLICIES, POLICY_IDS, policyLevel, policySlots, repairsForLevel, type PolicyId } from './progress'
import type { Mayor } from './useMayor'

const ICONS: Record<PolicyId, LucideIcon> = {
  lights: Lightbulb,
  roads: Truck,
  clean: Recycle,
  voice: Megaphone,
  taxes: BadgePercent,
  people: Vote,
  smart: RadioTower,
}

/** City policies, like a city builder's policy window: switch them on and off, within the free slots. */
export function PoliciesDialog({ mayor, onClose }: { mayor: Mayor; onClose: () => void }) {
  const { t, tf, lang } = useLang()
  const titleId = useId()
  const closeBtn = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const state = mayor.state
  // The notice under the cards; a level lock names the level the policy needs.
  const [notice, setNotice] = useState<{ key: TKey; level?: number } | null>(null)
  const noticeText = notice && (notice.key === 'policyLevelLocked' && notice.level
    ? tf('policyLevelLocked', { level: notice.level, need: repairsForLevel(notice.level) })
    : t(notice.key))

  useLayoutEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
  }, [])

  if (!state) return null
  const slots = policySlots(state.level)
  const full = state.policies.length >= slots

  return (
    <div className="news-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={dialog}
        className="panel policies-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          } else if (e.key === 'Tab') {
            // Keep focus inside the dialog
            const items = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
            const first = items[0]
            const last = items[items.length - 1]
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault()
              last?.focus()
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault()
              first?.focus()
            }
          }
        }}
      >
        <header className="panel-header">
          <span className="panel-icon" aria-hidden><Gavel size={16} /></span>
          <h2 id={titleId}>{t('policies')}</h2>
          {slots > 0 && <span className="policies-slots">{tf('policySlotsUsed', { used: state.policies.length, total: slots })}</span>}
          <button ref={closeBtn} type="button" className="icon-btn" onClick={onClose} aria-label={t('close')}>
            <X size={16} aria-hidden />
          </button>
        </header>
        <div className="panel-body">
          <p className={slots ? 'muted small' : 'policies-locked'}>
            {!slots && <Lock size={14} aria-hidden />} {t(slots ? 'policiesIntro' : 'policiesLocked')}
          </p>
          <ul className="policy-grid">
            {POLICY_IDS.map((id) => {
              const policy = POLICIES[id]
              const on = state.policies.includes(id)
              const Icon = ICONS[id]
              const needs = policyLevel(id)
              const tooLow = state.level < needs
              const blocked = !on && (full || state.over || tooLow)
              return (
                <li key={id} className={`policy-card ${on ? 'on' : ''} ${slots && !tooLow ? '' : 'locked'}`}>
                  <span className="policy-icon" aria-hidden><Icon size={20} /></span>
                  <div className="policy-text">
                    <h3>{t(`policy_${id}_name` as TKey)}</h3>
                    <p>{t(`policy_${id}_desc` as TKey)}</p>
                    <span className="policy-upkeep">
                      {policy.upkeep ? tf('policyUpkeep', { amount: `−${euro(policy.upkeep, lang)}` }) : t('policyFree')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-small policy-toggle ${on ? 'btn-primary' : ''}`}
                    aria-pressed={on}
                    aria-disabled={blocked}
                    onClick={() => {
                      if (blocked) {
                        setNotice({ key: state.over ? 'termOver' : !slots ? 'policiesLocked' : tooLow ? 'policyLevelLocked' : 'noPolicySlot', level: needs })
                        return
                      }
                      const result = mayor.policy(id)
                      setNotice(result ? { key: result, level: needs } : null)
                    }}
                  >
                    {on ? t('policyOn') : tooLow ? <><Lock size={12} aria-hidden /> {tf('policyNeedsLevel', { level: needs })}</> : t('policyOff')}
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="policies-notice small" role="status">{noticeText}</p>
        </div>
      </div>
    </div>
  )
}
