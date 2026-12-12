import { ArrowLeft, CircleCheck, Clock, HardHat, Link, Locate, Lock, MapPin, MapPinned, Megaphone, MessageSquareQuote, Target, ThumbsUp, Zap } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { CATEGORIES, STATUS_COLORS } from '../config'
import { reportLinkHash } from '../data/reportLink'
import { nearestNamedPlace, placeName, roundMeters } from '../geo'
import { dueText, euro, repairDueWeek, repairPrice, TERM_WEEKS } from '../game/mayor'
import { tutorialReward, urgentUnlocked } from '../game/progress'
import { districtName, districtOf } from '../game/districts'
import { goalCounts } from '../game/goals'
import type { Mayor } from '../game/useMayor'
import { useLang, type TKey } from '../i18n'
import { SendToCity } from './SendToCity'
import { LiveControls } from './LiveControls'
import type { Issue, IssueCategory, IssueStatus, Place } from '../types'
import { Panel } from './Panel'

interface Props {
  /** Live mode: real reports; the mayor's office gets status controls */
  live?: boolean
  issues: Issue[]
  places: Place[]
  onCopyLink: (issue: Issue) => void
  selectedId: string | null
  sharedIssue: Issue | null
  hasVoted: (id: string) => boolean
  /** Set in Mayor mode: repairs replace the status buttons */
  mayor: Mayor | null
  onSelect: (id: string | null) => void
  onFocus: (issue: Issue) => void
  onVote: (id: string) => void
  onRepair: (issue: Issue, urgent: boolean) => void
  actionError?: TKey | null
  /** The report the tutorial suggests starting with */
  suggestedId?: string | null
}

type Sort = 'newest' | 'votes'

/** On a phone the list starts as a slim tray over the map; a tap opens it. */
const PHONE = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 760px)').matches

/** Right window: the list of issues, or the details of the selected one. */
export function IssuePanel({ issues, places, onCopyLink, selectedId, sharedIssue, hasVoted, mayor, onSelect, onFocus, onVote, onRepair, actionError, suggestedId, live = false }: Props) {
  const { t, lang, issueTitle } = useLang()
  const [category, setCategory] = useState<IssueCategory | 'all'>('all')
  const [status, setStatus] = useState<IssueStatus | 'all'>('all')
  const [sortChoice, setSortChoice] = useState<Sort | null>(null)
  const sort = sortChoice ?? (mayor ? 'votes' : 'newest')
  const rowId = useId()
  const backButton = useRef<HTMLButtonElement>(null)
  const sortSelect = useRef<HTMLSelectElement>(null)
  const previousIssueId = useRef<string | null>(null)

  const selected = useMemo(() => (selectedId ? issues.find((i) => i.id === selectedId) : null) ?? sharedIssue, [issues, selectedId, sharedIssue])
  const openIssueId = selected?.id ?? null
  const shown = useMemo(() => {
    if (openIssueId) return []
    return issues
      .filter((i) => (category === 'all' || i.category === category) && (status === 'all' || i.status === status))
      .sort((a, b) => (sort === 'votes' ? b.votes - a.votes : b.createdAt.localeCompare(a.createdAt)))
  }, [issues, category, status, sort, openIssueId])

  // Keep keyboard focus in the panel when its list is replaced by details or vice versa.
  useEffect(() => {
    if (openIssueId) {
      backButton.current?.focus({ preventScroll: true })
    } else if (previousIssueId.current) {
      const returnTarget = document.getElementById(`${rowId}-${previousIssueId.current}`) ?? sortSelect.current
      returnTarget?.focus()
    }
    previousIssueId.current = openIssueId
  }, [openIssueId, rowId])

  if (selected) {
    return (
      <Panel key="details" title={issueTitle(selected)} icon={<CategoryIcon category={selected.category} />} className="issue-panel">
        <IssueDetails
          key={selected.id}
          issue={selected}
          voted={hasVoted(selected.id)}
          shared={selected === sharedIssue}
          places={places}
          onCopyLink={onCopyLink}
          mayor={mayor}
          onBack={() => onSelect(null)}
          backButtonRef={backButton}
          onFocus={onFocus}
          onVote={onVote}
          onRepair={onRepair}
          actionError={actionError}
        />
        {live && <LiveControls issue={selected} />}
      </Panel>
    )
  }

  return (
    <Panel key="list" title={`${t('issues')} (${shown.length})`} icon={<Megaphone size={16} />} className="issue-panel" collapsible startClosed={PHONE} rememberAs={PHONE ? 'phone-issues' : undefined}>
      <div className="filters">
        <label>
          {t('category')}
          <select value={category} onChange={(e) => setCategory(e.target.value as IssueCategory | 'all')}>
            <option value="all">{t('all')}</option>
            {(Object.keys(CATEGORIES) as IssueCategory[]).map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}
          </select>
        </label>
        <label>
          {t('status')}
          <select value={status} onChange={(e) => setStatus(e.target.value as IssueStatus | 'all')}>
            <option value="all">{t('all')}</option>
            {(Object.keys(STATUS_COLORS) as IssueStatus[]).map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}
          </select>
        </label>
        <label>
          {t('sort')}
          <select ref={sortSelect} value={sort} onChange={(e) => setSortChoice(e.target.value as Sort)}>
            <option value="newest">{t('sortNewest')}</option>
            <option value="votes">{t('sortVotes')}</option>
          </select>
        </label>
      </div>

      <ul className="issue-list">
        {shown.length === 0 && <li className="muted empty">{t('noIssues')}</li>}
        {shown.map((i) => {
          const title = issueTitle(i)
          return (
            <li key={i.id}>
              <button
                type="button"
                id={`${rowId}-${i.id}`}
                className={`issue-row ${i.id === suggestedId ? 'is-suggested' : ''}`}
                onClick={() => {
                  onSelect(i.id)
                  onFocus(i)
                }}
              >
                <CategoryIcon category={i.category} />
                <span className="issue-row-text">
                  <span className="issue-row-title" title={title}>{title}</span>
                  {i.id === suggestedId && <span className="suggested-tag">{t('suggestedTag')}</span>}
                  <span className="issue-row-meta">
                    <StatusBadge status={i.status} /> · {shortDate(i.createdAt, lang)}
                    {mayor && i.status === 'new' && <span className="cost-chip">{euro(repairPrice(i, false, mayor.state?.policies), lang)}</span>}
                    {mayor && i.status === 'in_progress' && <HardHat size={12} className="work-icon" aria-label={t('status_in_progress')} />}
                    {mayor && i.status === 'new' && !mayor.state?.over && goalCounts(mayor.state?.goal, i) && (
                      <Target size={12} className="goal-icon" aria-label={t('goalChip')}><title>{t('goalChip')}</title></Target>
                    )}
                  </span>
                </span>
                <span className="issue-row-votes" title={t(i.votes === 1 ? 'vote' : 'votes')}>
                  <ThumbsUp size={12} aria-hidden="true" /> {i.votes}<span className="sr-only"> {t(i.votes === 1 ? 'vote' : 'votes')}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function IssueDetails({
  issue,
  voted,
  shared,
  places,
  onCopyLink,
  mayor,
  onBack,
  backButtonRef,
  onFocus,
  onVote,
  onRepair,
  actionError,
}: {
  issue: Issue
  voted: boolean
  shared: boolean
  places: Place[]
  onCopyLink: (issue: Issue) => void
  mayor: Mayor | null
  onBack: () => void
  backButtonRef: Ref<HTMLButtonElement>
  onFocus: (issue: Issue) => void
  onVote: (id: string) => void
  onRepair: (issue: Issue, urgent: boolean) => void
  actionError?: TKey | null
}) {
  const { t, tf, lang } = useLang()
  const landmark = nearestNamedPlace(issue, places)
  const daysOpen = daysSince(issue.createdAt)
  const isOpen = issue.status !== 'fixed'
  const openAge = daysOpen === 0 ? t('openToday') : daysOpen === 1 ? t('openForOneDay') : tf('openFor', { n: daysOpen })
  const supportLabel = t(voted ? 'supported' : 'support')
  const [manualLink, setManualLink] = useState<string | null>(null)
  const manualLinkInput = useRef<HTMLInputElement>(null)
  const copying = useRef(false)

  useEffect(() => {
    if (manualLink) manualLinkInput.current?.focus()
  }, [manualLink])

  const copyLink = async () => {
    if (copying.current) return
    const url = new URL(window.location.href)
    url.hash = reportLinkHash(issue)
    copying.current = true
    try {
      await navigator.clipboard.writeText(url.href)
    } catch {
      if (manualLink === url.href) manualLinkInput.current?.focus()
      else setManualLink(url.href)
      return
    } finally {
      copying.current = false
    }

    setManualLink(null)
    onCopyLink(issue)
  }
  return (
    <div className="issue-details">
      <button ref={backButtonRef} className="link-btn" onClick={onBack}>
        <ArrowLeft size={14} /> {t('issues')}
      </button>

      {issue.photo && <img className="issue-photo" src={issue.photo} alt={t('issuePhoto')} />}

      <div className="issue-meta">
        <StatusBadge status={issue.status} />
        {issue.demo && <span className="badge badge-demo">{t('demo')}</span>}
        <span className="muted small">
          {t('reported')}: {new Date(issue.createdAt).toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB')}
        </span>
      </div>

      {issue.note && (
        <blockquote className="issue-note" lang={/[а-яА-Я]/.test(issue.note) ? 'bg' : undefined}>
          <MessageSquareQuote size={14} aria-hidden />
          <p>{issue.note}</p>
        </blockquote>
      )}

      {mayor && <RepairBox issue={issue} mayor={mayor} onRepair={onRepair} />}

      {(landmark || isOpen || mayor) && (
        <ul className="issue-facts">
          {mayor && (
            <li>
              <MapPinned size={13} aria-hidden /> {tf('issueDistrict', { district: t(districtName(districtOf(issue))) })}
            </li>
          )}
          {landmark && (
            <li>
              <MapPin size={13} aria-hidden /> {t('near')} {placeName(landmark.place, lang) ?? t('unnamed')} ·{' '}
              {tf('metersAway', { n: roundMeters(landmark.meters) })}
            </li>
          )}
          {isOpen && (
            <li className={daysOpen >= 14 ? 'fact-warn' : ''}>
              <Clock size={13} aria-hidden /> {openAge}
            </li>
          )}
        </ul>
      )}

      {shared && <p className="muted small">{t('sharedReportSnapshot')}</p>}
      {actionError && <p className="error" role="alert">{t(actionError)}</p>}
      <div className="btn-row">
        {!shared && <button
          className={`btn ${voted ? 'btn-done' : mayor ? '' : 'btn-primary'}`}
          onClick={() => { if (!voted) onVote(issue.id) }}
          aria-disabled={voted}
          aria-label={`${supportLabel} · ${issue.votes} ${t(issue.votes === 1 ? 'vote' : 'votes')}`}
        >
          <ThumbsUp size={15} /> {supportLabel} · {issue.votes}
        </button>}
        <button className="btn" onClick={() => onFocus(issue)}>
          <Locate size={15} /> {t('showOnMap')}
        </button>
        {!mayor && <button type="button" className="btn" onClick={() => void copyLink()}>
          <Link size={15} aria-hidden /> {t('copyLink')}
        </button>}
      </div>

      {/* The report can go to the real municipality, filled in and ready */}
      <SendToCity report={{ ...issue, place: landmark ? placeName(landmark.place, lang) : null }} />

      {manualLink && (
        <label className="copy-link-field">
          <span>{t('copyLinkManually')}</span>
          <input
            ref={manualLinkInput}
            type="text"
            readOnly
            spellCheck={false}
            value={manualLink}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}

    </div>
  )
}

/** Mayor mode: price and time of the repair, and the buttons to start it. */
function RepairBox({ issue, mayor, onRepair }: { issue: Issue; mayor: Mayor; onRepair: (issue: Issue, urgent: boolean) => void }) {
  const { t, tf, lang } = useLang()
  const reasonId = useId()
  const statusRef = useRef<HTMLParagraphElement>(null)
  const actionFocus = useRef<HTMLButtonElement | null>(null)
  const state = mayor.state
  useLayoutEffect(() => {
    if (issue.status === 'new') return
    const previous = actionFocus.current
    if (previous && !previous.isConnected && document.activeElement === document.body) statusRef.current?.focus()
    actionFocus.current = null
  }, [issue.status])

  if (!state) return null
  const work = mayor.workFor(issue.id)

  if (issue.status === 'fixed') {
    return <p ref={statusRef} tabIndex={-1} className="repair-box repair-done"><CircleCheck size={16} aria-hidden /> {t('repairDoneNote')}</p>
  }
  if (issue.status === 'in_progress') {
    return (
      <p ref={statusRef} tabIndex={-1} className="repair-box repair-underway">
        <HardHat size={16} aria-hidden /> {tf('repairDue', { when: dueText(work?.due ?? state.week + 1, state, t, tf) })}
      </p>
    )
  }

  // While the tutorial waits for the first repair, starting one also pays its reward.
  const tutorReward = tutorialReward(state.tutorial, 'repair')
  // "Finished at the end of week 3": the same calendar the week report uses
  const finishText = (due: number) => (due > TERM_WEEKS ? t('dueNextTerm') : tf('plannedWeek', { week: due }))
  const sharedReason = state.over ? 'termOver' : repairPrice(issue, false, state.policies) > state.budget ? 'notEnoughMoney' : null
  const forGoal = !state.over && goalCounts(state.goal, issue)
  return (
    <div className={`repair-box ${urgentUnlocked(state.level) ? '' : 'repair-single'}`}>
      <h3><HardHat size={15} aria-hidden /> {t('repair')}{forGoal && <span className="goal-chip"><Target size={12} aria-hidden /> {t('goalChip')}</span>}</h3>
      <div className="repair-options">
        {[false, true].map((urgent) => {
          const price = repairPrice(issue, urgent, state.policies)
          const locked = urgent && !urgentUnlocked(state.level)
          const reason = sharedReason ?? (locked ? 'urgentLocked' : price > state.budget ? 'notEnoughMoney' : null)
          const ownReasonId = `${reasonId}-urgent`
          const Icon = urgent ? Zap : HardHat
          // Not unlocked yet: a quiet line, so the one usable button stands out.
          if (locked) {
            return (
              <p className="repair-locked-line small" key="urgent" title={t('urgentLocked')}>
                <Lock size={12} aria-hidden /> {t('urgentRepair')} · {t('urgentLockedShort')}
              </p>
            )
          }
          return (
            <div className="repair-option" key={String(urgent)}>
              <button
                type="button"
                className={`btn repair-action ${urgent ? 'btn-urgent' : 'btn-standard'} ${locked ? 'locked' : ''}`}
                aria-disabled={Boolean(reason)}
                aria-describedby={reason ? (sharedReason ? reasonId : ownReasonId) : undefined}
                onClick={(event) => {
                  if (reason) return
                  actionFocus.current = document.activeElement === event.currentTarget ? event.currentTarget : null
                  onRepair(issue, urgent)
                }}
              >
                <span className="repair-action-title">{locked ? <Lock size={15} aria-hidden /> : <Icon size={15} aria-hidden />} {t(urgent ? 'urgentRepair' : 'startRepair')}</span>
                <strong>{locked ? t('urgentLockedShort') : euro(price, lang)}</strong>
                <span className="repair-timing">{finishText(repairDueWeek(state.week, issue, urgent, state.policies, state.morale))}</span>
              </button>
              {!reason && (
                <p className="repair-after small">
                  {tutorReward > 0 ? (
                    <>
                      <span className="down">{tf('repairCost', { amount: `−${euro(price, lang)}` })}</span>
                      <span className="up">{tf('tutReward', { amount: `+${euro(tutorReward, lang)}` })}</span>
                      <span>{tf('budgetAfter', { amount: euro(state.budget - price + tutorReward, lang) })}</span>
                    </>
                  ) : tf('budgetAfter', { amount: euro(state.budget - price, lang) })}
                </p>
              )}
              {!sharedReason && reason && <p id={ownReasonId} className="repair-reason small">{t(reason)}</p>}
            </div>
          )
        })}
      </div>
      {sharedReason && <p id={reasonId} className="repair-reason small">{t(sharedReason)}</p>}
    </div>
  )
}

export function CategoryIcon({ category, size = 16 }: { category: IssueCategory; size?: number }) {
  const { icon: Icon, color } = CATEGORIES[category]
  return (
    <span className="cat-icon" style={{ background: `${color}22`, color, borderColor: `${color}66` }} aria-hidden="true">
      <Icon size={size} />
    </span>
  )
}

export function StatusBadge({ status }: { status: IssueStatus }) {
  const { t } = useLang()
  return (
    <span className="badge" style={{ color: STATUS_COLORS[status], borderColor: `${STATUS_COLORS[status]}88` }}>
      {t(`status_${status}`)}
    </span>
  )
}

const DATE_OPTIONS = { day: 'numeric', month: 'short' } as const
const SHORT_DATES = { bg: new Intl.DateTimeFormat('bg-BG', DATE_OPTIONS), en: new Intl.DateTimeFormat('en-GB', DATE_OPTIONS) }

function shortDate(iso: string, lang: string) {
  const date = new Date(iso)
  const formatter = lang === 'bg' ? SHORT_DATES.bg : SHORT_DATES.en
  return Number.isNaN(date.getTime()) ? date.toLocaleDateString(formatter.resolvedOptions().locale, DATE_OPTIONS) : formatter.format(date)
}

/** Whole days between a date and now. */
function daysSince(iso: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))
}
