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
import { AgendaDots, CityMeters } from './Meters'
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
  const [purpose, setPurpose] = useState<Purpose>('all')
  const state = mayor.state

  useLayoutEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
  }, [])

  if (!state) return null
  const net = preview ? netEffect(preview) : undefined
  // Repairs that an extra shift would finish a week earlier
  const sooner = state.works.filter((w) => w.due > state.week).length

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
            <b aria-hidden>{state.agenda}/{AGENDA} {t('meetingsUnit')}</b>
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
          <p className={`policies-notice actions-notice small ${notice?.ok ? 'ok' : ''}`} role="status">{notice && t(notice.key)}</p>
        </div>
        {/* Stays in place while the cards scroll */}
        <div className="actions-filter-row">
          <p className="muted small">{t('actionsIntro')}</p>
          <div className="actions-filter" role="group" aria-label={t('actionsFilter')}>
            {PURPOSES.map((p) => (
              <button
                key={p}
                type="button"
                className={`filter-chip ${purpose === p ? 'active' : ''}`}
                aria-pressed={purpose === p}
                onClick={() => {
                  setPurpose(p)
                  setPreview(null)
                }}
              >
                {t(`purpose_${p}` as TKey)}
              </button>
            ))}
          </div>
        </div>
        <div className="panel-body">
          <ul className="action-grid">
            {ACTION_IDS.filter((id) => servesPurpose(id, purpose)).map((id) => {
              const Icon = ICONS[id]
              const { cost, effect } = ACTIONS[id]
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
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPreview((p) => (p === id ? null : p))
                  }}
                >
                  <span className="action-icon" aria-hidden><Icon size={20} /></span>
                  <div className="action-text">
                    <h3>{t(`action_${id}_name` as TKey)}</h3>
                    <p>{t(`action_${id}_desc` as TKey)}</p>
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
                      className="btn btn-small action-do"
                      aria-disabled={Boolean(problem)}
                      aria-label={`${t('actionDo')} · ${t(`action_${id}_name` as TKey)}`}
                      onClick={() => {
                        const result = mayor.act(id)
                        setNotice(result ? { key: result, ok: result === 'actionDone' } : null)
                      }}
                    >
                      {wait > 0 ? <><Clock size={12} aria-hidden /> {tf('actionCooldownLeft', { n: wait })}</> : t('actionDo')}
                    </button>
                  </div>
                  <div className="action-chips" aria-label={t('actionGives')}>
                    {/* A pure cost is already shown on the right; chips show what the action changes. */}
                    {(['power', 'opinion', 'trust', 'morale'] as MeterId[]).map((m) => effects[m] && (m === 'opinion' || m === 'trust' || effect[m]) ? (
                      <Chip key={m} meter={m} value={effects[m]} label={t(METER_LOOK[m].label)} short={t(`meterShort_${m}` as TKey)} />
                    ) : null)}
                    {ACTIONS[id].speedsRepairs && sooner > 0 ? (
                      <span className="action-chip up"><HardHat size={11} aria-hidden /> {tf('actionSooner', { n: sooner })}</span>
                    ) : null}
                    {effects.money && effect.money ? (
                      <span className={`action-chip money ${effects.money > 0 ? 'up' : 'down'}`}>
                        <Coins size={11} aria-hidden /> {effects.money > 0 ? '+' : '−'}{euro(Math.abs(effects.money), lang)}
                      </span>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </div>
  )
}

type Purpose = 'all' | 'approval' | 'budget' | 'repairs'
const PURPOSES: Purpose[] = ['all', 'approval', 'budget', 'repairs']

/** Which actions help with what: approval and budget by their net effect, repairs by speeding them up. */
function servesPurpose(id: ActionId, purpose: Purpose) {
  if (purpose === 'all') return true
  if (purpose === 'repairs') return Boolean(ACTIONS[id].speedsRepairs)
  const net = netEffect(id)
  return purpose === 'approval' ? (net.opinion ?? 0) > 0 : (net.money ?? 0) > 0
}

function Chip({ meter, value, label, short }: { meter: MeterId; value: number; label: string; short: string }) {
  const { icon: Icon, color } = METER_LOOK[meter]
  return (
    <span className={`action-chip ${value > 0 ? 'up' : 'down'}`} style={{ '--m': color } as CSSProperties} title={label}>
      <Icon size={11} aria-hidden /> <span className="chip-name" aria-hidden>{short}</span> {value > 0 ? '+' : '−'}{Math.abs(value)}
      <span className="sr-only"> {label}</span>
    </span>
  )
}
