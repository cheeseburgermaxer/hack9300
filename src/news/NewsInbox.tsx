import { CheckCheck, Newspaper, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import { useLang } from '../i18n'
import type { Issue } from '../types'
import type { NewsItem } from './news'
import { NEWS_ICONS, useNewsText } from './newsText'

interface Props {
  items: NewsItem[]
  issues: Issue[]
  popupsEnabled: boolean
  onTogglePopups: (on: boolean) => void
  onOpen: (id: string) => void
  onMarkAllRead: () => void
  onClose: () => void
}

/** The list of all city news, opened from the bottom bar. */
export function NewsInbox({ items, issues, popupsEnabled, onTogglePopups, onOpen, onMarkAllRead, onClose }: Props) {
  const { t, tf } = useLang()
  const toText = useNewsText()
  const titleId = useId()
  const closeButton = useRef<HTMLButtonElement>(null)
  const hasUnread = items.some((item) => !item.read)

  useLayoutEffect(() => {
    closeButton.current?.focus({ preventScroll: true })
  }, [])

  return (
    <section
      id="news-inbox"
      className="news-inbox panel"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <header className="panel-header">
        <span className="panel-icon" aria-hidden>
          <Newspaper size={16} />
        </span>
        <h2 id={titleId}>{t('newsInbox')}</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={hasUnread ? onMarkAllRead : undefined}
          aria-disabled={!hasUnread}
          aria-label={t('newsMarkRead')}
          title={t('newsMarkRead')}
        >
          <CheckCheck size={16} aria-hidden />
        </button>
        <button ref={closeButton} type="button" className="icon-btn" onClick={onClose} aria-label={t('close')} title={t('close')}>
          <X size={16} aria-hidden />
        </button>
      </header>

      <label className="switch-row">
        <input type="checkbox" checked={popupsEnabled} onChange={(e) => onTogglePopups(e.target.checked)} />
        <span className="switch" aria-hidden />
        {t('newsPopupsOn')}
      </label>

      <ul className="news-list">
        {items.length === 0 && <li className="muted empty">{t('newsEmpty')}</li>}
        {items.map((item) => {
          const Icon = NEWS_ICONS[item.kind]
          const text = toText(item, issues)
          return (
            <li key={item.id}>
              <button type="button" className={`news-row ${item.read ? '' : 'unread'}`} onClick={() => onOpen(item.id)}>
                <span className={`news-row-icon news-${item.kind}`} aria-hidden>
                  <Icon size={16} />
                </span>
                <span className="news-row-text">
                  <span className="news-row-title">{text.title}</span>
                  <time className="news-row-time" dateTime={item.createdAt}>{timeAgo(item.createdAt, t, tf)}</time>
                </span>
                {!item.read && <span className="unread-dot" aria-hidden />}
                {!item.read && <span className="sr-only">{t('newsUnreadItem')}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function timeAgo(iso: string, t: ReturnType<typeof useLang>['t'], tf: ReturnType<typeof useLang>['tf']) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (!Number.isFinite(minutes) || minutes < 1) return t('newsJustNow')
  if (minutes < 60) return tf('newsMinutesAgo', { n: minutes })
  if (minutes < 24 * 60) return tf('newsHoursAgo', { n: Math.floor(minutes / 60) })
  const days = Math.floor(minutes / 1440)
  return days === 1 ? t('newsDayAgo') : tf('newsDaysAgo', { n: days })
}
