import { useState, type CSSProperties } from 'react'
import { ACHIEVEMENTS, GROUPS, descKey, groupKey, nameKey, progressOf, useAchievements, type Achievement, type Group } from '../game/achievements'
import { useLang } from '../i18n'
import './collection.css'

/** Where each constellation's name is written on the sky. */
const GROUP_LABEL: Record<Group, { x: number; y: number }> = {
  explorer: { x: 8, y: 4 },
  citizen: { x: 8, y: 90 },
  mayor: { x: 56, y: 4 },
  rogue: { x: 58, y: 90 },
}

/** The Collection: every achievement is a star; earned ones shine and join into constellations. */
export function CollectionSky() {
  const { t, lang } = useLang()
  const unlocked = useAchievements()
  const [picked, setPicked] = useState<Achievement>(() => ACHIEVEMENTS.find((a) => unlocked[a.id]) ?? ACHIEVEMENTS[0])
  const count = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length
  const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]))
  const has = (a: Achievement) => Boolean(unlocked[a.id])
  const hidden = (a: Achievement) => a.secret && !has(a)
  const progress = progressOf(picked.id)
  const date = unlocked[picked.id]

  return (
    <div className="ach">
      <p className="ach-count">
        <b>{count}</b> / {ACHIEVEMENTS.length} <span>{t('achStars')}</span>
      </p>

      <div className="ach-sky" role="group" aria-label={t('menuCollection')}>
        <svg className="ach-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {ACHIEVEMENTS.flatMap((a) => (a.links ?? []).map((id) => {
            const b = byId.get(id)
            if (!b) return null
            const lit = has(a) && has(b)
            return (
              <line
                key={`${a.id}-${id}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                pathLength={1}
                className={`${lit ? 'lit' : ''} ach-${a.group}`}
                vectorEffect="non-scaling-stroke"
              />
            )
          }))}
        </svg>

        {GROUPS.map((g) => (
          <span key={g} className={`ach-group ach-${g}`} style={{ left: `${GROUP_LABEL[g].x}%`, top: `${GROUP_LABEL[g].y}%` }}>
            {t(groupKey(g))}
          </span>
        ))}

        {ACHIEVEMENTS.map((a, i) => (
          <button
            key={a.id}
            type="button"
            className={`ach-star ach-${a.group} ${has(a) ? 'on' : ''} ${a.major ? 'major' : ''} ${picked.id === a.id ? 'picked' : ''}`}
            style={{ left: `${a.x}%`, top: `${a.y}%`, '--d': `${(i % 7) * 0.4}s` } as CSSProperties}
            aria-label={`${hidden(a) ? t('achSecret') : t(nameKey(a.id))}${has(a) ? ` · ${t('achEarned')}` : ''}`}
            aria-pressed={picked.id === a.id}
            onClick={() => setPicked(a)}
            onMouseEnter={() => setPicked(a)}
            onFocus={() => setPicked(a)}
          >
            <i />
          </button>
        ))}
      </div>

      <div className={`ach-card ach-${picked.group} ${has(picked) ? 'on' : ''}`} aria-live="polite">
        <span className="ach-card-group">{t(groupKey(picked.group))}</span>
        <h3>{hidden(picked) ? t('achSecret') : t(nameKey(picked.id))}</h3>
        <p>{hidden(picked) ? t('achSecretHint') : t(descKey(picked.id))}</p>
        <p className="ach-card-meta">
          {date
            ? `${t('achEarned')} · ${new Date(date).toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
            : progress
              ? `${progress.done} / ${progress.need}`
              : t('achLocked')}
        </p>
      </div>
    </div>
  )
}
