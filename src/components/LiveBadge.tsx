import { useSyncExternalStore } from 'react'
import { useLang } from '../i18n'
import { liveIssueStore } from '../data/liveStore'

/** "LIVE · Real Dobrich": real reports from residents, updated every few seconds. */
export function LiveBadge({ onExit }: { onExit: () => void }) {
  const { lang } = useLang()
  const bg = lang === 'bg'
  const offline = useSyncExternalStore(liveIssueStore.subscribe, () => liveIssueStore.offline)
  const staff = useSyncExternalStore(liveIssueStore.subscribe, () => liveIssueStore.staff)
  return (
    <div className={`live-badge ${offline ? 'is-offline' : ''}`} role="status">
      <span className="live-dot" aria-hidden />
      <b>{bg ? 'НА ЖИВО' : 'LIVE'}</b>
      <span>{bg ? 'Реален Добрич' : 'Real Dobrich'}{staff ? (bg ? ' · кметство' : " · mayor's office") : ''}{offline ? (bg ? ' · няма връзка' : ' · offline') : ''}</span>
      <button type="button" onClick={onExit} aria-label={bg ? 'Към играта' : 'Back to the game'} title={bg ? 'Към играта' : 'Back to the game'}>×</button>
    </div>
  )
}
