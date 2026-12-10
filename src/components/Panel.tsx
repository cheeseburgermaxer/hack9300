import { ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useLang } from '../i18n'

interface PanelProps {
  title: string
  icon?: ReactNode
  className?: string
  children: ReactNode
  onClose?: () => void
  /** Shows a collapse arrow in the header */
  collapsible?: boolean
  /** With collapsible: remember open/closed in this browser under this name */
  rememberAs?: string
  /** With collapsible: start closed until the user opens it */
  startClosed?: boolean
  focusHeading?: boolean
  /** Name of the close button (default "Close") */
  closeLabel?: string
}

/** The dark glass window used for every panel, with a header bar like a city-builder info window. */
export function Panel({ title, icon, className = '', children, onClose, collapsible, rememberAs, startClosed, focusHeading, closeLabel }: PanelProps) {
  const { t } = useLang()
  const [open, setOpenState] = useState(() => {
    const saved = rememberAs ? readSaved(rememberAs) : null
    return saved ?? !startClosed
  })
  const setOpen = (update: (open: boolean) => boolean) => setOpenState((current) => {
    const next = update(current)
    if (rememberAs) {
      try {
        localStorage.setItem(`panel:${rememberAs}`, next ? 'open' : 'closed')
      } catch {
        // Still works for this visit.
      }
    }
    return next
  })
  const titleId = useId()
  const bodyId = useId()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (focusHeading) heading.current?.focus({ preventScroll: true })
  }, [focusHeading])

  return (
    <section className={`panel ${className}`} aria-labelledby={titleId}>
      {/* A collapsible panel opens and closes from anywhere on its header bar (the arrow is the keyboard control). */}
      <header
        className={`panel-header ${collapsible ? 'panel-header-toggle' : ''}`}
        onClick={collapsible ? (e) => { if (!(e.target as HTMLElement).closest('button, a, input, select')) setOpen((isOpen) => !isOpen) } : undefined}
      >
        {icon && <span className="panel-icon" aria-hidden="true">{icon}</span>}
        <h2 id={titleId} ref={heading} tabIndex={focusHeading ? -1 : undefined}>{title}</h2>
        {collapsible && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setOpen((isOpen) => !isOpen)}
            aria-expanded={open}
            aria-controls={bodyId}
            aria-label={`${t(open ? 'collapsePanel' : 'expandPanel')} · ${title}`}
          >
            <ChevronDown size={16} className="panel-chevron" aria-hidden="true" />
          </button>
        )}
        {onClose && (
          <button type="button" className="icon-btn panel-close" onClick={onClose} aria-label={closeLabel ?? t('close')} title={closeLabel ?? t('close')}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="panel-body" id={bodyId} hidden={!open}>{children}</div>
    </section>
  )
}

/** A label/value row like "Population ...... 135,695". */
export function StatRow({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return (
    <div className="stat-row">
      <span className="stat-label">
        {color && <i className="swatch" style={{ background: color }} />}
        {label}
      </span>
      <span className="stat-value">{value}</span>
    </div>
  )
}

/** A horizontal bar split into colored parts, like an age-distribution bar. */
export function DistributionBar({ parts }: { parts: { value: number; color: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  return (
    <div className="dist-bar" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
      {parts.map((p) =>
        p.value > 0 ? <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.value}`} /> : null,
      )}
    </div>
  )
}

function readSaved(name: string) {
  try {
    const value = localStorage.getItem(`panel:${name}`)
    return value === 'open' ? true : value === 'closed' ? false : null
  } catch {
    return null
  }
}
