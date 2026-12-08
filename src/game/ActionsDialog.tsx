import {
  Briefcase,
  CalendarClock,
  Clock,
  Coins,
  FileSearch,
  HandCoins,
  Handshake,
  HardHat,
  Mic,
  PartyPopper,
  Receipt,
  Scissors,
  Skull,
  Trees,
  UserX,
  UtensilsCrossed,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useLang, type TKey } from '../i18n'
import { ACTION_IDS, ACTIONS, actionProblem, AGENDA, cooldownLeft, netEffect, type ActionId, type MeterId } from './actions'
import { euro } from './mayor'
import { CityMeters } from './Meters'
import { METER_LOOK } from './meterLook'
import type { Mayor } from './useMayor'

const ICONS: Record<ActionId, LucideIcon> = {
  press: Mic,
  townHall: Users,
  gala: PartyPopper,
  councilDinner: UtensilsCrossed,
  lobby: Handshake,
  volunteers: Trees,
  openBooks: FileSearch,
  ribbon: Scissors,
  emergencyFee: Receipt,
  staffBonus: HandCoins,
  overtime: HardHat,
  dirt: Skull,
  fireDeputy: UserX,
}

/** The mayor's desk: actions that trade money, power and morale for the four forces of the city. */
export function ActionsDialog({ mayor, onClose }: { mayor: Mayor; onClose: () => void }) {
  const { t, tf, lang } = useLang()
  const titleId = useId()
  const closeBtn = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<ActionId | null>(null)
  const [notice, setNotice] = useState<{ key: TKey; ok: boolean } | null>(null)
  const state = mayor.state

  useLayoutEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
  }, [])

  if (!state) return null
  const net = preview ? netEffect(preview) : undefined

  return (
    <div className="news-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={dialog}
        className="panel actions-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          } else if (e.key === 'Tab') {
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
          <span className="panel-icon" aria-hidden><Briefcase size={16} /></span>
          <h2 id={titleId}>{t('mayorActions')}</h2>
          <span className="agenda-pill" title={t('agenda')}>
            <CalendarClock size={13} aria-hidden />
            <AgendaDots left={state.agenda} />
            <span className="sr-only">{tf('agendaLeft', { left: state.agenda, total: AGENDA })}</span>
          </span>
          <button ref={closeBtn} type="button" className="icon-btn" onClick={onClose} aria-label={t('close')}>
            <X size={16} aria-hidden />
          </button>
        </header>
        <div className="actions-top">
          <CityMeters state={state} approval={mayor.approval} preview={net} compact />
          <div className="actions-budget">
            <span><Coins size={13} aria-hidden /> {t('budget')}</span>
            <b>{euro(state.budget, lang)}</b>
            {net?.money ? <em className={net.money > 0 ? 'up' : 'down'}>{net.money > 0 ? '+' : '−'}{euro(Math.abs(net.money), lang)}</em> : null}
          </div>
        </div>
        <div className="panel-body">
          <p className="muted small">{t('actionsIntro')}</p>
          <ul className="action-grid">
            {ACTION_IDS.map((id) => {
              const Icon = ICONS[id]
              const { cost } = ACTIONS[id]
              const problem = actionProblem(state, id)
              const wait = cooldownLeft(state, id)
              const effects = netEffect(id)
              const free = !cost.money && !cost.power && !cost.morale
              return (
                <li
                  key={id}
                  className={`action-card ${problem ? 'is-blocked' : ''} ${free ? 'is-free' : ''}`}
                  onMouseEnter={() => setPreview(id)}
                  onMouseLeave={() => setPreview((p) => (p === id ? null : p))}
                  onFocus={() => setPreview(id)}
                >
                  <span className="action-icon" aria-hidden><Icon size={20} /></span>
                  <div className="action-text">
                    <h3>{t(`action_${id}_name` as TKey)}</h3>
                    <p>{t(`action_${id}_desc` as TKey)}</p>
                    <div className="action-chips" aria-label={t('actionGives')}>
                      {(['power', 'opinion', 'trust', 'morale'] as MeterId[]).map((m) => effects[m] ? (
                        <Chip key={m} meter={m} value={effects[m]} label={t(METER_LOOK[m].label)} />
                      ) : null)}
                      {effects.money ? (
                        <span className={`action-chip money ${effects.money > 0 ? 'up' : 'down'}`}>
                          <Coins size={11} aria-hidden /> {effects.money > 0 ? '+' : '−'}{euro(Math.abs(effects.money), lang)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="action-side">
                    <span className={`action-cost ${free ? 'free' : ''}`}>
                      {free ? t('actionFree') : (
                        <>
                          {cost.money ? <span><Coins size={11} aria-hidden /> {euro(cost.money, lang)}</span> : null}
                          {cost.power ? <span style={{ color: METER_LOOK.power.color }}>{cost.power} {t('meter_power').toLowerCase()}</span> : null}
                          {cost.morale ? <span style={{ color: METER_LOOK.morale.color }}>{cost.morale} {t('meter_morale').toLowerCase()}</span> : null}
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-small action-do ${problem ? '' : 'btn-primary'}`}
                      aria-disabled={Boolean(problem)}
                      onClick={() => {
                        const result = mayor.act(id)
                        setNotice(result ? { key: result, ok: result === 'actionDone' } : null)
                      }}
                    >
                      {wait > 0 ? <><Clock size={12} aria-hidden /> {tf('actionCooldownLeft', { n: wait })}</> : t('actionDo')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className={`policies-notice small ${notice?.ok ? 'ok' : ''}`} role="status">{notice && t(notice.key)}</p>
        </div>
      </div>
    </div>
  )
}

function Chip({ meter, value, label }: { meter: MeterId; value: number; label: string }) {
  const { icon: Icon, color } = METER_LOOK[meter]
  return (
    <span className={`action-chip ${value > 0 ? 'up' : 'down'}`} style={{ '--m': color } as CSSProperties} title={label}>
      <Icon size={11} aria-hidden /> {value > 0 ? '+' : '−'}{Math.abs(value)}
      <span className="sr-only"> {label}</span>
    </span>
  )
}

/** Three little lamps: the mayor's meetings left this week. */
export function AgendaDots({ left }: { left: number }) {
  return (
    <span className="agenda-dots" aria-hidden>
      {Array.from({ length: AGENDA }, (_, i) => <i key={i} className={i < left ? 'on' : ''} />)}
    </span>
  )
}
