import { BellRing, Building2, ClipboardCopy, Download, ExternalLink, Landmark, Mail, Send, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadBuildingDetails, type BuildingDetails } from '../buildings'
import { distanceMeters, nearestNamedPlace, placeName, roundMeters } from '../geo'
import { reportLinkHash } from '../data/reportLink'
import {
  composeReminder, composeSignal, daysSinceIso, followUpDue, mailtoUrl, MUNICIPALITY, publicReportUrl, REF_MAX,
  SEND_CHANNELS, sentToCity, useSentRecord, type SendChannel, type SentRecord, type SignalFacts,
} from '../data/sendToCity'
import { textIn, useLang } from '../i18n'
import type { Issue, Place } from '../types'

// The short e-mail / copy button, for places with no room for the full flow (the multiplayer map).
export { SendToCity, type SendableReport } from './SendToCityDraft'

/** Addresses in OpenStreetMap are sparse, so only a building this close names the spot. */
const ADDRESS_METERS = 60

function nearestAddress(issue: Issue, buildings: BuildingDetails[]) {
  let best: { address: string; meters: number } | null = null
  for (const b of buildings) {
    if (!b.address) continue
    const meters = distanceMeters(issue, b)
    if (meters <= ADDRESS_METERS && (!best || meters < best.meters)) best = { address: b.address, meters }
  }
  return best?.address
}

function useFacts(issue: Issue, places: Place[]): SignalFacts {
  const [address, setAddress] = useState<string | undefined>()
  useEffect(() => {
    let live = true
    loadBuildingDetails().then((list) => { if (live) setAddress(nearestAddress(issue, list)) }, () => {})
    return () => { live = false }
  }, [issue])
  return useMemo(() => {
    const near = nearestNamedPlace(issue, places, 250)
    const name = near && placeName(near.place, 'bg')
    const url = new URL(window.location.href)
    url.hash = reportLinkHash(issue)
    return {
      category: textIn('bg', `cat_${issue.category}`),
      lat: issue.lat,
      lon: issue.lon,
      ...(near && name ? { landmark: { name, meters: roundMeters(near.meters) } } : {}),
      ...(address ? { address } : {}),
      ...(issue.note ? { note: issue.note } : {}),
      votes: issue.votes,
      createdAt: issue.createdAt,
      hasPhoto: Boolean(issue.photo),
      reportUrl: publicReportUrl(url.href),
    }
  }, [issue, places, address])
}

function localDate(iso: string, lang: string) {
  return new Date(iso).toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** On a report card: send it to the city, or show when it was sent and offer a reminder. */
export function SendToCityBox({ issue, places }: { issue: Issue; places: Place[] }) {
  const { t, tf, lang } = useLang()
  const record = useSentRecord(issue.id)
  const [dialog, setDialog] = useState<'send' | 'remind' | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  // Read the clock once per card: the follow-up is counted in whole days.
  const [now] = useState(() => new Date())
  const close = () => {
    setDialog(null)
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
  }

  if (issue.demo) return <p className="send-city send-city-demo small muted"><Landmark size={13} aria-hidden /> {t('sendCityDemo')}</p>

  const days = record ? daysSinceIso(record.remindedAt ?? record.at, now) : 0
  const remind = record && issue.status !== 'fixed' && followUpDue(record, now)

  return (
    <section className={`send-city ${record ? 'is-sent' : ''}`} aria-label={t('sendCityHeading')}>
      {record ? (
        <>
          <p className="send-city-status">
            <Send size={14} aria-hidden /> {tf('sentToCity', { date: localDate(record.at, lang), channel: t(`channel_${record.channel}`) })}
            {record.ref && <> · {tf('sentRef', { ref: record.ref })}</>}
          </p>
          {record.remindedAt && <p className="small muted">{tf('sentReminded', { date: localDate(record.remindedAt, lang) })}</p>}
          {remind && <p className="send-city-follow small">{tf('sentFollowUp', { n: days })}</p>}
          <div className="btn-row">
            {remind && (
              <button ref={opener} type="button" className="btn btn-primary" onClick={() => setDialog('remind')}>
                <BellRing size={15} aria-hidden /> {t('sendReminder')}
              </button>
            )}
            <button type="button" className="link-btn small" onClick={() => { try { sentToCity.clear(issue.id) } catch { /* storage blocked: nothing to undo */ } }}>
              {t('sentUndo')}
            </button>
          </div>
        </>
      ) : (
        <>
          <h3><Landmark size={15} aria-hidden /> {t('sendCityHeading')}</h3>
          <p className="small">{t('sendCityWhy')}</p>
          <button ref={opener} type="button" className="btn btn-primary send-city-open" onClick={() => setDialog('send')}>
            <Send size={15} aria-hidden /> {t('sendCityButton')}
          </button>
        </>
      )}
      {dialog && <SendToCityDialog issue={issue} places={places} record={dialog === 'remind' ? record : undefined} onClose={close} />}
    </section>
  )
}

/** The letter, the official channels and "I sent it". With a record, it writes a reminder instead. */
function SendToCityDialog({ issue, places, record, onClose }: { issue: Issue; places: Place[]; record?: SentRecord; onClose: () => void }) {
  const { t, tf, lang } = useLang()
  const titleId = useId()
  const textId = useId()
  const closeBtn = useRef<HTMLButtonElement>(null)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const facts = useFacts(issue, places)
  const [today] = useState(() => new Date())
  const letter = useMemo(() => (record ? composeReminder(facts, record, today) : composeSignal(facts)), [facts, record, today])
  // The resident's own edits win over the generated text (which can still improve once the address loads).
  const [draft, setDraft] = useState<string | null>(null)
  const body = draft ?? letter.body
  const [copyState, setCopyState] = useState<'copied' | 'failed' | null>(null)
  const [channel, setChannel] = useState<SendChannel>(record?.channel ?? 'portal')
  const [ref, setRef] = useState('')
  const [saveError, setSaveError] = useState(false)

  useLayoutEffect(() => {
    closeBtn.current?.focus({ preventScroll: true })
  }, [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body)
      setCopyState('copied')
      return true
    } catch {
      setCopyState('failed')
      textArea.current?.focus()
      textArea.current?.select()
      return false
    }
  }

  const openPortal = () => {
    // Open the tab inside the click, before the clipboard promise, so pop-up blockers allow it.
    window.open(MUNICIPALITY.signalsPortal, '_blank', 'noopener')
    setChannel('portal')
    void copy()
  }

  const mark = () => {
    try {
      if (record) sentToCity.markReminder(issue.id)
      else sentToCity.mark(issue.id, channel, ref)
      onClose()
    } catch {
      setSaveError(true)
    }
  }

  const dialog = (
    <div className="news-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="panel help-dialog send-city-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          // Keep the app's single-key shortcuts out of the dialog.
          e.stopPropagation()
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          } else if (e.key === 'Tab') {
            // Keep keyboard focus inside the dialog.
            const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], textarea, input, select')]
            const first = items[0]
            const last = items[items.length - 1]
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
          }
        }}
      >
        <header className="panel-header">
          <span className="panel-icon" aria-hidden><Building2 size={16} /></span>
          <h2 id={titleId}>{t(record ? 'sendCityReminderTitle' : 'sendCityTitle')}</h2>
          <button ref={closeBtn} type="button" className="icon-btn" onClick={onClose} aria-label={t('close')}>
            <X size={16} aria-hidden />
          </button>
        </header>
        <div className="panel-body">
          <label className="send-city-label" htmlFor={textId}>{t('sendCityText')}</label>
          <p className="small muted">{t('sendCityCheck')}</p>
          <textarea
            id={textId}
            ref={textArea}
            className="send-city-text"
            lang="bg"
            rows={12}
            value={body}
            onChange={(e) => { setDraft(e.target.value); setCopyState(null) }}
          />

          <div className="send-city-ways">
            <div>
              <button type="button" className="btn btn-primary" onClick={openPortal}>
                <ExternalLink size={15} aria-hidden /> {t('sendCityPortal')}
              </button>
              <p className="small muted">{t('sendCityPortalHint')}</p>
            </div>
            <div>
              <a className="btn" href={mailtoUrl(MUNICIPALITY.email, letter.subject, body)} onClick={() => setChannel('email')}>
                <Mail size={15} aria-hidden /> {t('sendCityEmail')}
              </a>
              <p className="small muted">{tf('sendCityEmailHint', { email: MUNICIPALITY.email })}</p>
            </div>
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => void copy()}>
                <ClipboardCopy size={15} aria-hidden /> {t('sendCityCopy')}
              </button>
              {issue.photo && (
                <a className="btn" href={issue.photo} download={`signal-${issue.id.slice(0, 8)}.jpg`}>
                  <Download size={15} aria-hidden /> {t('sendCityPhoto')}
                </a>
              )}
            </div>
            <p className="small muted" role="status">
              {copyState === 'copied' ? t('sendCityCopied') : copyState === 'failed' ? t('sendCityCopyFailed') : ''}
            </p>
            <p className="small muted">{t('sendCityDesk')}</p>
          </div>

          <form className="send-city-mark" onSubmit={(e) => { e.preventDefault(); mark() }}>
            <h3>{t('sendCityMarkHeading')}</h3>
            {!record && (
              <div className="send-city-fields">
                <label>
                  {t('sendCityChannel')}
                  <select value={channel} onChange={(e) => setChannel(e.target.value as SendChannel)}>
                    {SEND_CHANNELS.map((c) => <option key={c} value={c}>{t(`channel_${c}`)}</option>)}
                  </select>
                </label>
                <label>
                  {t('sendCityRef')}
                  <input type="text" value={ref} maxLength={REF_MAX} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
                </label>
              </div>
            )}
            {saveError && <p className="error" role="alert">{t('sendCitySaveError')}</p>}
            <button type="submit" className="btn">
              <Send size={15} aria-hidden /> {t(record ? 'sendCityMarkReminder' : 'sendCityMark')}
            </button>
          </form>

          <p className="small muted send-city-source">
            <a href={MUNICIPALITY.contactsPage} target="_blank" rel="noreferrer">
              {tf('sendCitySource', { date: localDate(MUNICIPALITY.checkedOn, lang) })}
            </a>
          </p>
        </div>
      </div>
    </div>
  )
  return createPortal(dialog, document.body)
}
