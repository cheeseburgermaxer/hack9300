import { Gift, X } from 'lucide-react'
import { useEffect } from 'react'
import { useLang, type TKey } from '../i18n'
import { euro } from './mayor'
import { TUTORIAL } from './progress'
import type { Mayor } from './useMayor'

/**
 * The first-time tutorial: the mayor's advisor explains one step at a time.
 * The part of the screen the step talks about pulses (CSS, via body[data-tutorial]).
 */
export function Advisor({ mayor, onFirstReport }: { mayor: Mayor; onFirstReport?: () => void }) {
  const { t, tf, lang } = useLang()
  const state = mayor.state
  const step = state && !state.over ? state.tutorial : null

  useEffect(() => {
    if (step === null) return
    document.body.dataset.tutorial = TUTORIAL[step].event
    return () => {
      delete document.body.dataset.tutorial
    }
  }, [step])

  if (step === null) return null
  const { reward } = TUTORIAL[step]
  return (
    <aside className="advisor" aria-label={t('tutAdvisor')}>
      <span className="advisor-avatar" aria-hidden>{lang === 'bg' ? 'В' : 'V'}</span>
      <div className="advisor-body">
        <p className="advisor-name">
          <b>{t('tutAdvisor')}</b>
          <span>{tf('tutStep', { n: step + 1, total: TUTORIAL.length })}</span>
        </p>
        <p className="advisor-text" aria-live="polite">{t(`tut_${step}` as TKey)}</p>
        {step === 0 && onFirstReport && (
          <button type="button" className="btn btn-small btn-gold" onClick={onFirstReport}>{t('firstMayorReport')}</button>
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
