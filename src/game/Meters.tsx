import { useState, type CSSProperties } from 'react'
import { useLang } from '../i18n'
import { euro, type MayorState } from './mayor'
import { AGENDA, METERS, moraleWeeks, powerIncome, type MeterId } from './actions'
import { METER_LOOK } from './meterLook'
import './meters.css'

/** Meetings left in this week's mayoral agenda. */
export function AgendaDots({ left }: { left: number }) {
  return (
    <span className="agenda-dots" aria-hidden>
      {Array.from({ length: AGENDA }, (_, i) => <i key={i} className={i < left ? 'on' : ''} />)}
    </span>
  )
}

/** The four meters' current values. */
function meterValues(state: MayorState, approval: number): Record<MeterId, number> {
  return { power: state.power, opinion: approval, trust: 100 - state.scandal, morale: state.morale }
}

/**
 * The four forces of the city as bars. `preview` shows what an action would change:
 * a lighter ghost part of the bar and a +/− number beside the value.
 */
export function CityMeters({ state, approval, preview, compact = false }: {
  state: MayorState
  approval: number
  preview?: Partial<Record<MeterId, number>>
  compact?: boolean
}) {
  const { t, tf, lang } = useLang()
  const values = meterValues(state, approval)
  // At the week's turn, approval's change is told from the last weekly checkpoint, like the report and the chart.
  const weekChange = state.history.length > 1 ? state.history[state.history.length - 1] - state.history[state.history.length - 2] : undefined
  const scandalLevel = state.scandal >= 75 ? 'scandalCritical' : state.scandal >= 45 ? 'scandalHot' : state.scandal >= 15 ? 'scandalRumours' : null
  const notes: Partial<Record<MeterId, string>> = {
    power: tf('powerIncome', { amount: `${powerIncome(state.power) < 0 ? '−' : '+'}${euro(Math.abs(powerIncome(state.power)), lang)}` }),
    opinion: t('approvalGoalShort'),
    trust: scandalLevel ? t(scandalLevel) : undefined,
    morale: moraleWeeks(state.morale) < 0 ? t('moraleFast') : moraleWeeks(state.morale) > 0 ? t('moraleSlow') : undefined,
  }
  return (
    <div className={`city-meters ${compact ? 'compact' : ''}`} role="group" aria-label={t('meters')}>
      {METERS.map((id) => (
        <Meter
          key={id}
          id={id}
          value={values[id]}
          delta={preview?.[id]}
          note={compact ? undefined : notes[id]}
          week={state.week}
          weekChange={id === 'opinion' ? weekChange : undefined}
        />
      ))}
    </div>
  )
}

function Meter({ id, value, delta, note, week, weekChange }: { id: MeterId; value: number; delta?: number; note?: string; week: number; weekChange?: number }) {
  const { t } = useLang()
  const { icon: Icon, color, label, hint } = METER_LOOK[id]
  // A number floats up when the value changes (React's "adjust state during render" pattern).
  const [shown, setShown] = useState({ value, week, change: 0, key: 0 })
  if (shown.value !== value || shown.week !== week) {
    const change = shown.week !== week && weekChange !== undefined ? weekChange : value - shown.value
    setShown({ value, week, change, key: shown.key + 1 })
  }
  const after = delta ? Math.min(100, Math.max(0, value + delta)) : value
  const low = value < 25
  return (
    <div className={`meter meter-${id} ${low ? 'is-low' : ''}`} style={{ '--m': color } as CSSProperties} title={t(hint)}>
      <div className="meter-head">
        <span className="meter-icon" aria-hidden><Icon size={13} /></span>
        <span className="meter-label">{t(label)}</span>
        {delta ? (
          <span className={`meter-delta ${delta > 0 ? 'up' : 'down'}`} aria-hidden>{delta > 0 ? '+' : '−'}{Math.abs(delta)}</span>
        ) : null}
        {/* A reserved slot: the last change floats up here, never over the label or the number */}
        <span className="meter-slot" aria-hidden>
          {shown.change !== 0 && (
            <span key={shown.key} className={`meter-float ${shown.change > 0 ? 'up' : 'down'}`}>
              {shown.change > 0 ? '+' : '−'}{Math.abs(shown.change)}
            </span>
          )}
        </span>
        <b className="meter-value">
          {value}{id === 'opinion' && <small className="meter-unit">%</small>}
        </b>
      </div>
      <div className="meter-bar" role="meter" aria-label={t(label)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <span className="meter-fill" style={{ width: `${Math.min(value, after)}%` }} />
        {delta ? (
          <span
            className={`meter-ghost ${delta > 0 ? 'up' : 'down'}`}
            style={{ left: `${Math.min(value, after)}%`, width: `${Math.abs(after - value)}%` }}
          />
        ) : null}
        <i style={{ left: '25%' }} />
        <i style={{ left: '50%' }} />
        <i style={{ left: '75%' }} />
        {/* The 80% approval the top grade needs */}
        {id === 'opinion' && <span className="meter-target" style={{ left: '80%' }} title={t('approvalTarget')} />}
      </div>
      {note && <p className="meter-note">{note}</p>}
    </div>
  )
}
