import { useEffect, useState } from 'react'
import { ACHIEVEMENTS, nameKey, onUnlock, type AchievementId } from '../game/achievements'
import { playSound } from '../game/sound'
import { useLang } from '../i18n'
import './collection.css'

/** "A new star in your Collection": a banner that drops in at the top when an achievement unlocks. */
export function AchievementToast({ hold = false }: { /** Wait while a window (like the intro) is open */ hold?: boolean }) {
  const { t } = useLang()
  const [queue, setQueue] = useState<AchievementId[]>([])
  const current = hold ? undefined : queue[0]

  useEffect(() => onUnlock((id) => setQueue((q) => [...q, id])), [])

  useEffect(() => {
    if (!current) return
    playSound('success')
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), 2800)
    return () => clearTimeout(timer)
  }, [current])

  if (!current) return null
  const secret = ACHIEVEMENTS.find((a) => a.id === current)?.secret
  return (
    <div key={current} className={`ach-toast ${secret ? 'ach-toast-rogue' : ''}`} role="status">
      <span className="ach-toast-star" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      <span className="ach-toast-text">
        <small>{t(secret ? 'achToastSecret' : 'achToast')}</small>
        <b>{t(nameKey(current))}</b>
      </span>
    </div>
  )
}
