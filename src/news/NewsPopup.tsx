import { ChevronRight, Newspaper, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLang, type TKey } from '../i18n'
import type { Issue } from '../types'
import type { NewsAction, NewsItem } from './news'
import { NewsArt } from './NewsArt'
import { NEWS_ICONS, useNewsText } from './newsText'

interface Props {
  item: NewsItem
  issues: Issue[]
  position: { index: number; total: number }
  onAction: (action: NewsAction) => TKey | void
  onSkipAll: () => void
}

/**
 * A city news pop-up, in the style of strategy-game event windows:
 * illustration, dated headline, story, its effects on the city and a few choices.
 */
const HEADLINE = ['effect_approval', 'effect_budget', 'effect_repairs', 'effect_new']

export function NewsPopup({ item, issues, position, onAction, onSkipAll }: Props) {
  const { t, tf, lang } = useLang()
  const text = useNewsText()(item, issues)
  // The weekly report leads with its three results; the money lines follow below.
  const headline = item.kind === 'week'
    ? HEADLINE.flatMap((key) => text.effects.filter((e) => e.key === key))
    : item.kind === 'mayorIntro' ? text.effects : []
  const rest = text.effects.filter((e) => !headline.includes(e))
  const titleId = useId()
  const bodyId = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [actionError, setActionError] = useState<TKey | null>(null)
  const Icon = NEWS_ICONS[item.kind]
  const locale = lang === 'bg' ? 'bg-BG' : 'en-GB'

  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [item.id])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat && !e.nativeEvent.isComposing) onAction({ type: 'close' })
      return
    }
    if (e.key !== 'Tab' || !dialog.current) return
    const buttons = dialog.current.querySelectorAll<HTMLButtonElement>('button')
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (e.shiftKey && (document.activeElement === title.current || document.activeElement === first)) {
      e.preventDefault()
      last?.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first?.focus()
    }
  }

  return (
    <div className="news-backdrop">
      <div
        ref={dialog}
        className={`news-modal news-${item.kind}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={onKeyDown}
        key={item.id}
      >
        <div className="news-header">
          <span className="news-masthead">
            <Newspaper size={14} aria-hidden /> {t('newsDispatch')}
          </span>
          <span className="news-date">
            <time dateTime={item.createdAt}>
              {new Date(item.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Sofia' })}
            </time>{' · '}{t('city')}
          </span>
          {position.total > 1 && <span className="news-count">{tf('newsOf', position)}</span>}
          <button type="button" className="news-close icon-btn" aria-label={t('close')} onClick={() => onAction({ type: 'close' })}>
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="news-art">
          <NewsArt kind={item.kind} />
          <span className="news-seal" aria-hidden>
            <Icon size={26} />
          </span>
        </div>

        <div className="news-content">
          <h2 id={titleId} ref={title} className="news-title" tabIndex={-1}>
            {text.title}
          </h2>
          {headline.length > 0 && (
            <div className="news-headline">
              {headline.map((e) => {
                const [before, after] = e.value.split('→').map((v) => v.trim())
                const change = after !== undefined ? Number.parseInt(after, 10) - Number.parseInt(before, 10) : Number.NaN
                return (
                  <div key={e.key} className={`news-stat tone-${e.tone}`}>
                    <span className="news-stat-label">{e.label}</span>
                    <strong>{after ?? before}</strong>
                    {e.key === 'effect_repairs' && typeof item.vars.nextDue === 'number' && (
                      <span className="news-stat-from">{tf('nextRepairDue', { week: item.vars.nextDue })}</span>
                    )}
                    {after !== undefined && (
                      <span className="news-stat-from">
                        {e.key === 'effect_approval' && Number.isFinite(change) && change !== 0
                          ? <em>{change > 0 ? '+' : '−'}{Math.abs(change)} {t('pointsShort')}</em>
                          : null}
                        {' '}{tf('fromValue', { value: before })}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div id={bodyId} className="news-body">
            <p>{text.body}</p>
            {text.extra && <p>{text.extra}</p>}
          </div>

          {rest.length > 0 && (
            <div className="news-effects">
              <h3>{t(item.kind === 'week' ? 'newsWeekBreakdown' : 'newsEffects')}</h3>
              <ul>
                {rest.map((e) => (
                  <li key={e.label} className={`tone-${e.tone}`}>
                    <span>{e.label}</span>
                    <strong>{e.value}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="news-options">
            {text.options.map((o, i) => (
              <button
                key={i}
                type="button"
                className={`news-option ${i === 0 && !o.risky ? 'primary' : ''} ${o.risky ? 'risky' : ''}`}
                aria-disabled={Boolean(o.disabledReason)}
                onClick={() => { if (!o.disabledReason) setActionError(onAction(o.action) ?? null) }}
              >
                <span className="news-option-text">
                  <span className="news-option-label">
                    {o.label}
                    {o.risky && <span className="risky-tag">{t('riskyTag')}</span>}
                  </span>
                  {o.hint && <span className="news-option-hint">{o.hint}</span>}
                  {o.disabledReason && <span className="news-option-hint">{o.disabledReason}</span>}
                </span>
                <ChevronRight size={16} aria-hidden />
              </button>
            ))}
          </div>
          {actionError && <p className="error" role="alert">{t(actionError)}</p>}

          {position.total > 1 && (
            <button type="button" className="news-skip" onClick={onSkipAll}>
              {t('newsSkipAll')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
