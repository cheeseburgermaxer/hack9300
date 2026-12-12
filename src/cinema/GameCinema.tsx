import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useLang } from '../i18n'
import type { CinematicPlan, Shot } from '../multiplayer/Cinematic'
import { onCinema } from './cues'
import { useGameFilms } from './films'
import type { PropKind } from './three/mapProps'
import './live.css'

// The game's moments happen on the map itself, never with the camera taken away: a protest
// marches in its street, fireworks go up over the city, snow falls and settles, the press waits
// at the town hall. The camera stays yours; a small notice fades in and out to say what happened.

const FROM_EFFECT: Record<string, PropKind> = {
  protest: 'protest', construction: 'construction', done: 'done', confetti: 'done', fireworks: 'fireworks',
  lightning: 'lightning', money: 'money', flashes: 'flashes', stamp: 'flashes',
}

/** How long each kind stays on the map (ms). */
const LIFE: Partial<Record<PropKind, number>> = { protest: 60000, snow: 90000, lightning: 40000, fireworks: 20000, done: 14000 }

interface Notice { id: string; kicker?: string; title?: string; tone?: Shot['tone'] }

export function GameCinema({ map, enabled }: { map: RefObject<MapLibreMap | null>; enabled: boolean }) {
  const { lang } = useLang()
  const films = useGameFilms()
  const filmsRef = useRef(films)
  filmsRef.current = films
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const [notices, setNotices] = useState<Notice[]>([])
  const live = useRef(new Set<() => void>())

  useEffect(() => onCinema((cue) => {
    const m = map.current
    if (!enabledRef.current || !m) return
    const plan: CinematicPlan | null = filmsRef.current(cue)
    if (!plan) return
    const words = [...plan.shots].reverse().find((s) => s.title) ?? plan.shots[0]
    const notice: Notice = { id: plan.id, kicker: words.kicker, title: words.title, tone: words.tone }
    void import('./three/mapProps').then(({ liveProp, openSpot }) => {
      const mm = map.current
      if (!mm) return
      // Every shot with something to show becomes a prop at its real place (each place once)
      const seen = new Set<string>()
      for (const shot of plan.shots) {
        const kind = shot.prop ?? (shot.effect ? FROM_EFFECT[shot.effect] : undefined)
        if (!kind || seen.has(`${kind}${shot.center}`)) continue
        seen.add(`${kind}${shot.center}`)
        const spot = openSpot(mm, kind, shot.center)
        const remove = liveProp(mm, kind, spot, { chants: shot.chants, ttl: LIFE[kind] ?? 25000 })
        live.current.add(remove)
        window.setTimeout(() => live.current.delete(remove), (LIFE[kind] ?? 25000) + 100)
      }
      setNotices((list) => [...list.slice(-2), { ...notice }])
    }, () => setNotices((list) => [...list.slice(-2), notice]))
  }), [map])

  useEffect(() => {
    if (!notices.length) return
    const timer = window.setTimeout(() => setNotices((list) => list.slice(1)), 6500)
    return () => window.clearTimeout(timer)
  }, [notices])

  useEffect(() => () => {
    live.current.forEach((remove) => remove())
    live.current.clear()
  }, [])

  if (!notices.length) return null
  return (
    <div className="live-notices" aria-live="polite">
      {notices.map((n) => (
        <div key={n.id} className={`live-notice tone-${n.tone ?? 'gold'}`}>
          <div className="live-notice-text">
            {n.kicker && <small>{n.kicker}</small>}
            {n.title && <strong>{n.title}</strong>}
          </div>
          <button type="button" className="live-notice-x" aria-label={lang === 'bg' ? 'Затвори' : 'Close'} onClick={() => setNotices((list) => list.filter((x) => x.id !== n.id))}>×</button>
        </div>
      ))}
    </div>
  )
}

/** The real weather in Dobrich, in 3D on the map for as long as it lasts: rain and storms. */
export function MapWeather({ map, kind }: { map: RefObject<MapLibreMap | null>; kind: string | null }) {
  // No snow: it did not look right. Rain and storms only.
  const prop: PropKind | null = kind === 'rain' ? 'rain' : kind === 'storm' ? 'lightning' : null
  useEffect(() => {
    const m = map.current
    if (!m || !prop) return
    let remove: (() => void) | null = null
    let active = true
    void import('./three/mapProps').then(({ liveProp }) => {
      if (active && map.current === m) remove = liveProp(m, prop, [m.getCenter().lng, m.getCenter().lat], { id: 'map-weather' })
    }, () => {})
    return () => {
      active = false
      remove?.()
    }
  }, [map, prop])
  return null
}
