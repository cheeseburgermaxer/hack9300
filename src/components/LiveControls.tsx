import { useState, useSyncExternalStore } from 'react'
import { useLang } from '../i18n'
import { liveIssueStore, type LiveIssue } from '../data/liveStore'
import type { Issue, IssueStatus } from '../types'

// Under a real report: the municipality's message for everyone, and for the mayor's office
// (unlocked in #admin) the status, a message to residents, photo approval and hiding.

export function LiveControls({ issue }: { issue: Issue }) {
  const { lang } = useLang()
  const bg = lang === 'bg'
  const live = issue as LiveIssue
  const staff = useSyncExternalStore(liveIssueStore.subscribe, () => liveIssueStore.staff)
  const [message, setMessage] = useState(live.message ?? '')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const change = async (patch: Parameters<typeof liveIssueStore.update>[1]) => {
    setBusy(true)
    setFailed(false)
    try {
      await liveIssueStore.update(issue.id, patch)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const status: [IssueStatus, string][] = bg
    ? [['new', 'Нов'], ['in_progress', 'Ремонтът започна'], ['fixed', 'Решен']]
    : [['new', 'New'], ['in_progress', 'Repair started'], ['fixed', 'Fixed']]
  const local = issue.id.startsWith('local-')

  return (
    <div className="live-controls">
      {live.message && (
        <p className="live-message"><b>{bg ? 'Общината:' : 'The municipality:'}</b> {live.message}</p>
      )}
      {!staff && live.review === undefined && issue.photo === null && (
        <p className="live-hint">{bg ? 'Снимката и описанието се показват след проверка от общината.' : 'The photo and note appear after the municipality checks them.'}</p>
      )}
      {staff && !local && (
        <section className="live-office">
          <h4>{bg ? 'Кметство' : "Mayor's office"}</h4>
          <div className="live-status">
            {status.map(([s, label]) => (
              <button key={s} type="button" className={`btn ${issue.status === s ? 'btn-primary' : ''}`} disabled={busy} aria-pressed={issue.status === s} onClick={() => void change({ status: s })}>{label}</button>
            ))}
          </div>
          <label className="live-msg">
            <span>{bg ? 'Съобщение до жителите' : 'Message to residents'}</span>
            <input value={message} maxLength={200} placeholder={bg ? 'напр. Ремонтът започва в понеделник' : 'e.g. The repair starts on Monday'} onChange={(e) => setMessage(e.target.value)} />
          </label>
          <div className="live-status">
            <button type="button" className="btn" disabled={busy || message === (live.message ?? '')} onClick={() => void change({ message })}>{bg ? 'Публикувай съобщението' : 'Publish the message'}</button>
            {live.review === 'pending' && (
              <>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void change({ review: 'approved' })}>{bg ? 'Одобри снимка и текст' : 'Approve photo and note'}</button>
                <button type="button" className="btn" disabled={busy} onClick={() => void change({ review: 'redacted' })}>{bg ? 'Премахни ги' : 'Remove them'}</button>
              </>
            )}
            <button type="button" className="btn" disabled={busy} onClick={() => void change({ hidden: !live.hidden })}>{live.hidden ? (bg ? 'Покажи сигнала' : 'Show the report') : (bg ? 'Скрий сигнала' : 'Hide the report')}</button>
          </div>
          {failed && <p className="live-error">{bg ? 'Не успя. Влезте отново в таблото (#admin).' : 'That did not work. Unlock the dashboard again (#admin).'}</p>}
        </section>
      )}
    </div>
  )
}
