import {
  Award,
  Briefcase,
  CalendarClock,
  ChevronsRight,
  FastForward,
  Gavel,
  HardHat,
  Landmark,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Smile,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { CategoryIcon } from '../components/IssuePanel'
import { Panel } from '../components/Panel'
import { useLang, type TKey } from '../i18n'
import type { Issue } from '../types'
import { approvalLevel, dueText, euro, grade, TERM_WEEKS, type MayorState } from './mayor'
import { LEVELS, levelName, policySlots } from './progress'
import { setMuted, useMuted } from './sound'
import { AGENDA } from './actions'
import { AgendaDots } from './ActionsDialog'
import { CityMeters } from './Meters'
import './meters.css'
import type { Mayor } from './useMayor'
import { DAYS, useWeekProgress, type Speed, type WeekClock } from './useWeekClock'

interface Props {
  mayor: Mayor
  clock: WeekClock
  issues: Issue[]
  onPickIssue: (issue: Issue) => void
  onPolicies: () => void
  onActions: () => void
}

/** End the week by hand: the day bar starts again. */
function endWeekNow(mayor: Mayor, clock: WeekClock) {
  if (mayor.endWeek()) clock.reset()
}

/** Left window in Mayor mode: the week, budget, approval and repairs, and the "End the week" button. */
export function MayorPanel({ mayor, clock, issues, onPickIssue, onPolicies, onActions }: Props) {
  const { t, tf, lang, issueTitle } = useLang()
  const { state } = mayor
  if (!state) return null
  const works = state.works
    .map((w) => ({ work: w, issue: issues.find((i) => i.id === w.issueId) }))
    .filter((x): x is { work: typeof x.work; issue: Issue } => Boolean(x.issue && x.issue.status === 'in_progress'))
    .sort((a, b) => a.work.due - b.work.due)

  return (
    <Panel title={t('mayorOffice')} icon={<Landmark size={16} />} className="mayor-panel" collapsible>
      <div className="mayor-content">
        <div className="mayor-week">
          <span>{state.over ? t('termOver') : tf('weekOf', { week: state.week, total: TERM_WEEKS })}</span>
          <WeekPips week={state.week} over={state.over} />
        </div>
        <Milestone state={state} />

        <div className="mayor-stats">
          <div className="mayor-stat">
            <span className="mayor-stat-label"><Wallet size={14} aria-hidden /> {t('budget')}</span>
            <MoneyValue amount={state.budget} />
          </div>
          {/* The meetings left this week; a click opens the mayor's actions. */}
          <button type="button" className="mayor-stat mayor-agenda" onClick={onActions} title={`${t('mayorActions')} (A)`}>
            <span className="mayor-stat-label"><CalendarClock size={14} aria-hidden /> {t('agenda')}</span>
            <AgendaDots left={state.over ? 0 : state.agenda} />
            <span className="sr-only">{tf('agendaLeft', { left: state.agenda, total: AGENDA })} · {t('mayorActions')}</span>
          </button>
        </div>
        <CityMeters state={state} approval={mayor.approval} />
        {!state.over && <p className="mayor-sub">{t('nextIncome')} <b>{mayor.nextIncome < 0 ? '−' : '+'}{euro(Math.abs(mayor.nextIncome), lang)}</b></p>}
        <div className="mayor-buttons">
          <button type="button" className="btn btn-small actions-btn" onClick={onActions} aria-keyshortcuts="A" title={`${t('mayorActions')} (A)`}>
            <Briefcase size={14} aria-hidden />
            <span>{t('mayorActions')}</span>
          </button>
          <PoliciesButton state={state} onClick={onPolicies} />
        </div>

        {state.over && <p className="mayor-grade">{t(grade(mayor.approval))}</p>}
        {state.history.length > 1 && <Sparkline values={state.history} label={t('approvalTrend')} />}

        <h3>{t('worksInProgress')}</h3>
        {works.length === 0 ? (
          <p className="muted small">{t('noWorks')}</p>
        ) : (
          <ul className="works-list">
            {works.map(({ work, issue }) => (
              <li key={work.issueId}>
                <button type="button" className="work-row" onClick={() => onPickIssue(issue)}>
                  <CategoryIcon category={issue.category} size={13} />
                  <span className="work-title">{issueTitle(issue)}</span>
                  <span className="work-due"><HardHat size={12} aria-hidden /> {dueText(work.due, state, t, tf)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mayor-controls">
        <PendingEvent mayor={mayor} />
        {!state.over && <TimeControls clock={clock} />}
        <AdvanceWeek mayor={mayor} clock={clock} />
      </div>
    </Panel>
  )
}

/** Compact version for phones, under the view menu. */
export function MayorStrip({ mayor, clock }: { mayor: Mayor; clock: WeekClock }) {
  const { t, tf, lang } = useLang()
  const { state } = mayor
  if (!state) return null
  return (
    <div className="mayor-strip" role="group" aria-label={t('mayorOffice')}>
      <span className="strip-week">
        <span className="sr-only">{state.over ? t('termOver') : tf('weekOf', { week: state.week, total: TERM_WEEKS })}</span>
        <span aria-hidden>{state.week}/{TERM_WEEKS}</span>
      </span>
      <span className="strip-money"><span className="sr-only">{t('budget')} </span><Wallet size={14} aria-hidden /> {euro(state.budget, lang)}</span>
      <span className={`strip-approval approval-${approvalLevel(mayor.approval)}`}><span className="sr-only">{t('approval')} </span><Smile size={14} aria-hidden /> {mayor.approval} %</span>
      {!state.over && <PlayToggle clock={clock} />}
      <AdvanceWeek mayor={mayor} clock={clock} compact />
      <PendingEvent mayor={mayor} />
    </div>
  )
}

function PendingEvent({ mayor }: { mayor: Mayor }) {
  const { t } = useLang()
  const noteId = useId()
  if (!mayor.state?.pending || mayor.weekBlocked) return null
  return (
    <div className="mayor-pending">
      <button type="button" className="btn btn-small" onClick={mayor.openPending} aria-describedby={noteId}>
        <ScrollText size={14} aria-hidden /> {t('pendingEvent')}
      </button>
      <p className="muted small" id={noteId}>{t('pendingDefault')}</p>
    </div>
  )
}

function AdvanceWeek({ mayor, clock, compact = false }: { mayor: Mayor; clock: WeekClock; compact?: boolean }) {
  const { t } = useLang()
  const reasonId = useId()
  const over = mayor.state?.over === true
  const reason = mayor.weekBlocked
  const shortcut = !over && !reason
  const label = t(over ? 'newTerm' : 'endWeek')
  return (
    <>
      <button
        type="button"
        className="end-week-btn"
        onClick={() => endWeekNow(mayor, clock)}
        aria-keyshortcuts={shortcut ? 'E' : undefined}
        aria-disabled={Boolean(reason)}
        aria-describedby={reason ? reasonId : undefined}
      >
        {over ? <RotateCcw size={16} aria-hidden /> : <ChevronsRight size={18} aria-hidden />}
        <span>{compact && !over ? t('endWeekShort') : label}</span>
        {!compact && shortcut && <kbd aria-hidden>E</kbd>}
      </button>
      {reason && <p className="advance-reason muted small" id={reasonId}>{t(reason)}</p>}
    </>
  )
}

/** Milestone: the level, its name and the progress to the next one. */
function Milestone({ state }: { state: MayorState }) {
  const { t, tf } = useLang()
  const next = LEVELS[state.level]
  const from = LEVELS[state.level - 1]?.need ?? 0
  const share = next ? Math.min(1, (state.repairsDone - from) / (next.need - from)) : 1
  return (
    <div className="milestone">
      <div className="milestone-head">
        <Award size={15} aria-hidden />
        <b>{tf('levelOf', { level: state.level, name: t(levelName(state.level)) })}</b>
      </div>
      <div className="milestone-bar" role="progressbar" aria-label={t(levelName(state.level))} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <span style={{ width: `${share * 100}%` }} />
      </div>
      <p className="small muted">
        {next
          ? <>{tf('levelProgress', { done: state.repairsDone, need: next.need })} · {tf('levelNext', { unlock: t(next.unlock as TKey) })}</>
          : t('levelMax')}
      </p>
    </div>
  )
}

function PoliciesButton({ state, onClick }: { state: MayorState; onClick: () => void }) {
  const { t, tf } = useLang()
  const slots = policySlots(state.level)
  return (
    <button type="button" className={`btn btn-small policies-btn ${slots ? '' : 'locked'}`} onClick={onClick}>
      {slots ? <Gavel size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
      <span>{t('policies')}</span>
      <span className="policies-count">{slots ? tf('policySlotsUsed', { used: state.policies.length, total: slots }) : t('policiesLockedShort')}</span>
    </button>
  )
}

const SPEEDS: { speed: Speed; label: TKey; Icon: typeof Play }[] = [
  { speed: 0, label: 'timePause', Icon: Pause },
  { speed: 1, label: 'timePlay', Icon: Play },
  { speed: 2, label: 'timeFast', Icon: FastForward },
]

/** Pause / play / fast, the day of the week, and the sound switch. */
function TimeControls({ clock }: { clock: WeekClock }) {
  const { t, tf } = useLang()
  const progress = useWeekProgress(clock)
  const muted = useMuted()
  const day = Math.min(DAYS, Math.floor(progress * DAYS) + 1)
  const running = clock.speed > 0 && !clock.hold
  return (
    <div className={`time-controls ${running ? 'running' : ''}`} role="group" aria-label={t('timeControls')}>
      <div className="time-buttons">
        {SPEEDS.map(({ speed, label, Icon }) => (
          <button
            key={speed}
            type="button"
            className="time-btn"
            aria-pressed={clock.speed === speed}
            aria-label={t(label)}
            title={speed === 0 ? `${t(label)} (Space)` : t(label)}
            onClick={() => clock.setSpeed(speed)}
          >
            <Icon size={14} aria-hidden />
          </button>
        ))}
      </div>
      <div className="day-track">
        <span className="day-label">{tf('dayOf', { day })}</span>
        <div className="day-bar" aria-hidden>
          <span style={{ width: `${progress * 100}%` }} />
          {Array.from({ length: DAYS - 1 }, (_, i) => <i key={i} style={{ left: `${((i + 1) / DAYS) * 100}%` }} />)}
        </div>
      </div>
      <button
        type="button"
        className="icon-btn sound-btn"
        aria-pressed={!muted}
        aria-label={t(muted ? 'soundOn' : 'soundOff')}
        title={t(muted ? 'soundOn' : 'soundOff')}
        onClick={() => setMuted(!muted)}
      >
        {muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
      </button>
    </div>
  )
}

/** Phones: one button that switches between pause and play. */
function PlayToggle({ clock }: { clock: WeekClock }) {
  const { t } = useLang()
  const progress = useWeekProgress(clock)
  const playing = clock.speed > 0
  return (
    <button
      type="button"
      className={`time-btn strip-play ${playing && !clock.hold ? 'running' : ''}`}
      aria-pressed={playing}
      aria-label={t(playing ? 'timePause' : 'timePlay')}
      onClick={() => clock.setSpeed(playing ? 0 : 1)}
      style={{ '--day': progress } as CSSProperties}
    >
      {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
    </button>
  )
}

/** The budget, with a "+1 960 €" that floats up whenever it changes. */
function MoneyValue({ amount }: { amount: number }) {
  const { lang } = useLang()
  const [shown, setShown] = useState({ amount, delta: 0, key: 0 })
  // Remember the change from the previous render (React's "adjust state during render" pattern).
  if (shown.amount !== amount) setShown({ amount, delta: amount - shown.amount, key: shown.key + 1 })
  return (
    <strong className="mayor-value money-value">
      {euro(amount, lang)}
      {shown.delta !== 0 && (
        <span key={shown.key} className={`money-float ${shown.delta > 0 ? 'up' : 'down'}`} aria-hidden>
          {shown.delta > 0 ? '+' : '−'}{euro(Math.abs(shown.delta), lang)}
        </span>
      )}
    </strong>
  )
}

function WeekPips({ week, over }: { week: number; over: boolean }) {
  return (
    <span className="week-pips" aria-hidden>
      {Array.from({ length: TERM_WEEKS }, (_, i) => (
        <i key={i} className={i + 1 < week || over ? 'done' : i + 1 === week ? 'now' : ''} />
      ))}
    </span>
  )
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const w = 220
  const h = 44
  const step = values.length > 1 ? w / (values.length - 1) : w
  const y = (v: number) => h - 4 - (v / 100) * (h - 8)
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const last = values[values.length - 1]
  return (
    <figure className="sparkline">
      <figcaption className="small muted">{label}</figcaption>
      <svg viewBox={`-4 0 ${w + 8} ${h}`} role="img" aria-label={`${label}: ${values.join(', ')} %`}>
        <line x1="0" x2={w} y1={y(50)} y2={y(50)} className="spark-mid" />
        <polyline points={`0,${h} ${points} ${w},${h}`} className="spark-area" />
        <polyline points={points} className="spark-line" />
        <circle cx={(values.length - 1) * step} cy={y(last)} r="3.5" className="spark-dot" />
      </svg>
    </figure>
  )
}
