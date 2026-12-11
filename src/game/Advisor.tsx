import { ArrowRight, Briefcase, ChevronDown, Gift, Lightbulb, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLang, type TKey } from '../i18n'
import { useMotion } from '../motion'
import type { Issue } from '../types'
import { districtName } from './districts'
import { adviceFor, type Tip } from './advice'
import { euro } from './mayor'
import { TUTORIAL, type TutorialHint } from './progress'
import type { Mayor } from './useMayor'

/** Where each step's part of the screen is, so it can be scrolled into view (the panels scroll). */
const HINT_TARGET: Record<TutorialHint, string> = {
  goal: '.mayor-stats',
  select: '.issue-row.is-suggested',
  repair: '.btn-standard',
  works: '.works-list',
  week: '.end-week-btn',
  meters: '.city-meters',
  level: '.milestone',
}

/**
 * The first-time tutorial: the mayor's advisor explains one step at a time.
 * The part of the screen the step talks about pulses (CSS, via body[data-tutorial]) and is
 * scrolled into view. Explanations wait for "Next"; the other steps wait for the player to act.
 */
export function Advisor({ mayor, issues, onFirstReport, onPolicies, onActions, onPickIssue }: {
  mayor: Mayor
  issues: Issue[]
  onFirstReport?: () => void
  onPolicies: () => void
  onActions: () => void
  onPickIssue: (issue: Issue) => void
}) {
  const { t, tf, lang } = useLang()
  const motion = useMotion()
  const state = mayor.state
  const step = state && !state.over ? state.tutorial : null
  const current = step === null ? undefined : TUTORIAL[step]
  const explains = current?.event === 'next'
  // Phones: steps that wait for the player fold to one line until tapped; explanations stay open.
  const [unfolded, setUnfolded] = useState<number | null>(null)
  const folded = step !== null && step > 0 && !explains && unfolded !== step

  const hint = current?.hint
  useEffect(() => {
    if (!hint) return
    document.body.dataset.tutorial = hint
    // After the panels have updated, bring the part of the screen this step is about into view.
    const frame = requestAnimationFrame(() => {
      document.querySelector(HINT_TARGET[hint])?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: motion === 'calm' ? 'auto' : 'smooth' })
    })
    return () => {
      cancelAnimationFrame(frame)
      delete document.body.dataset.tutorial
    }
  }, [hint, motion])

  if (step === null || !current) {
    return state ? <AdvisorTip key={`${state.term}:${state.week}`} tip={adviceFor(state, issues)} issues={issues} onPolicies={onPolicies} onActions={onActions} onPickIssue={onPickIssue} /> : null
  }
  const { reward } = current
  return (
    <aside key={step} className={`advisor ${folded ? 'is-folded' : ''}`} aria-label={t('tutAdvisor')}>
      <span className="advisor-avatar" aria-hidden>{lang === 'bg' ? 'В' : 'V'}</span>
      <div className="advisor-body">
        <p className="advisor-name">
          <b>{t('tutAdvisor')}</b>
          <span>{tf('tutStep', { n: step + 1, total: TUTORIAL.length })}</span>
        </p>
        <p className="advisor-text" aria-live="polite">
          <b className="advisor-full advisor-heading">{t(`tutShort_${step}` as TKey)}</b>
          <span className="advisor-full">{t(`tut_${step}` as TKey)}</span>
          <span className="advisor-short">{t(`tutShort_${step}` as TKey)}</span>
        </p>
        {step > 0 && !explains && (
          <button
            type="button"
            className="advisor-unfold"
            onClick={() => setUnfolded(folded ? step : null)}
            aria-expanded={!folded}
            aria-label={t(folded ? 'advisorMore' : 'advisorLess')}
          >
            <ChevronDown size={18} aria-hidden />
          </button>
        )}
        {(explains || (hint === 'select' && onFirstReport)) && (
          <div className="advisor-actions">
            {explains && (
              <button type="button" className="btn btn-small btn-gold" onClick={() => mayor.tutorial('next')}>
                {t('tutNext')} <ArrowRight size={14} aria-hidden />
              </button>
            )}
            {hint === 'meters' && (
              <button type="button" className="btn btn-small" onClick={onActions}>
                <Briefcase size={14} aria-hidden /> {t('mayorActions')}
              </button>
            )}
            {hint === 'select' && onFirstReport && (
              <button type="button" className="btn btn-small btn-gold" onClick={onFirstReport}>{t('firstMayorReport')}</button>
            )}
          </div>
        )}
        <div className="advisor-foot">
          <span className="advisor-dots" aria-hidden>
            {TUTORIAL.map((_, i) => <i key={i} className={i < step ? 'done' : i === step ? 'now' : ''} />)}
          </span>
          {reward > 0 && <span className="reward-chip"><Gift size={12} aria-hidden /> {tf('tutReward', { amount: `+${euro(reward, lang)}` })}</span>}
        </div>
      </div>
      <button type="button" className="icon-btn advisor-skip" onClick={mayor.skipTutorial} aria-label={t('tutSkip')} title={t('tutSkip')}>
        <X size={15} aria-hidden />
      </button>
    </aside>
  )
}

/**
 * One tip from the advisor after the tutorial. Keyed by the week, so a tip closed
 * with × stays away until next week.
 */
function AdvisorTip({ tip, issues, onPolicies, onActions, onPickIssue }: {
  tip: Tip | null
  issues: Issue[]
  onPolicies: () => void
  onActions: () => void
  onPickIssue: (issue: Issue) => void
}) {
  const { t, tf, lang, issueTitle } = useLang()
  const [closed, setClosed] = useState<string[]>([])
  if (!tip || closed.includes(tip.id)) return null
  const issue = tip.issueId ? issues.find((item) => item.id === tip.issueId) : undefined
  if (tip.action === 'issue' && !issue) return null
  const text = tip.id === 'loud' && issue ? tf('tip_loud', { title: issueTitle(issue), votes: tip.votes ?? issue.votes })
    : tip.id === 'district' && tip.district ? tf('tip_district', { district: t(districtName(tip.district)), n: tip.open ?? 0 })
    : t(`tip_${tip.id}` as TKey)
  const go = () => {
    setClosed((list) => [...list, tip.id])
    if (tip.action === 'policies') onPolicies()
    else if (tip.action === 'actions') onActions()
    else if (issue) onPickIssue(issue)
  }
  return (
    <aside className="advisor advisor-tip" aria-label={t('tutAdvisor')}>
      <span className="advisor-avatar" aria-hidden>{lang === 'bg' ? 'В' : 'V'}</span>
      <div className="advisor-body">
        <p className="advisor-name">
          <b>{t('tutAdvisor')}</b>
          <span><Lightbulb size={11} aria-hidden /> {t('tipLabel')}</span>
        </p>
        <p className="advisor-text" aria-live="polite">{text}</p>
        <button type="button" className="btn btn-small btn-gold" onClick={go}>{t(`tipGo_${tip.action}` as TKey)}</button>
      </div>
      <button type="button" className="icon-btn advisor-skip" onClick={() => setClosed((list) => [...list, tip.id])} aria-label={t('tipClose')} title={t('tipClose')}>
        <X size={15} aria-hidden />
      </button>
    </aside>
  )
}
