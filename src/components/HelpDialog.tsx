import { Keyboard, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import { useLang, type TKey } from '../i18n'

const SHORTCUTS: { keys: string[]; label: TKey }[] = [
  { keys: ['W', 'A', 'S', 'D'], label: 'sc_move' },
  { keys: ['Q'], label: 'sc_zoomIn' },
  { keys: ['E'], label: 'sc_zoomOut' },
  { keys: ['1', '–', '5'], label: 'sc_views' },
  { keys: ['N'], label: 'sc_report' },
  { keys: ['M'], label: 'sc_role' },
  { keys: ['T'], label: 'sc_endWeek' },
  { keys: ['R'], label: 'sc_actions' },
  { keys: ['Space', 'P'], label: 'sc_pause' },
  { keys: ['F', '/'], label: 'sc_search' },
  { keys: ['B'], label: 'sc_news' },
  { keys: ['I'], label: 'sc_assistant' },
  { keys: ['K'], label: 'sc_photo' },
  { keys: ['C'], label: 'sc_camera' },
  { keys: ['H', '?'], label: 'sc_help' },
  { keys: ['Esc'], label: 'sc_escape' },
]

/** Keyboard shortcuts and a few tips. Opened with "?" in the bottom bar or the H key. */
export function HelpDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLang()
  const titleId = useId()
  const closeBtn = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div className="news-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="panel help-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          } else if (e.key === 'Tab') {
            e.preventDefault()
            const next = document.activeElement === closeBtn.current ? body.current : closeBtn.current
            next?.focus({ preventScroll: true })
          }
        }}
      >
        <header className="panel-header">
          <span className="panel-icon" aria-hidden>
            <Keyboard size={16} />
          </span>
          <h2 id={titleId}>{t('help')}</h2>
          <button ref={closeBtn} type="button" className="icon-btn" onClick={onClose} aria-label={t('close')}>
            <X size={16} aria-hidden />
          </button>
        </header>
        <div ref={body} className="panel-body" tabIndex={0}>
          <h3>{t('shortcuts')}</h3>
          <dl className="shortcut-list">
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="shortcut-row">
                <dt>
                  {s.keys.map((k) => (k === '–' ? <span key={k}> – </span> : <kbd key={k}>{k}</kbd>))}
                </dt>
                <dd>{t(s.label)}</dd>
              </div>
            ))}
          </dl>
          <h3>{t('helpTips')}</h3>
          <ul className="tips">
            <li>{t('helpTip1')}</li>
            <li>{t('helpTip2')}</li>
            <li>{t('helpTip3')}</li>
            <li>{t('helpTip4')}</li>
            <li>{t('helpTip5')}</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
