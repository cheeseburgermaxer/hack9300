import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useLang } from '../i18n'
import { Cinematic, type CinematicPlan } from '../multiplayer/Cinematic'
import '../multiplayer/mp.css'
import { onCinema } from './cues'
import { useGameFilms } from './films'

// Plays the game's film moments over the map: one at a time, at most three waiting, the camera
// back where it was afterwards. Nothing plays while the map is closed or in photo mode.

export function GameCinema({ map, enabled }: { map: RefObject<MapLibreMap | null>; enabled: boolean }) {
  const { lang } = useLang()
  const films = useGameFilms()
  const [queue, setQueue] = useState<CinematicPlan[]>([])
  const camera = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null)
  const filmsRef = useRef(films)
  filmsRef.current = films
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  useEffect(() => onCinema((cue) => {
    if (!enabledRef.current || !map.current) return
    const plan = filmsRef.current(cue)
    if (plan) setQueue((q) => (q.length >= 3 ? q : [...q, plan]))
  }), [map])

  const current = queue[0] ?? null
  useEffect(() => {
    const m = map.current
    if (!current || !m || camera.current) return
    const c = m.getCenter()
    camera.current = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() }
  }, [current, map])

  useEffect(() => {
    document.documentElement.classList.toggle('cine-playing', Boolean(current))
    return () => document.documentElement.classList.remove('cine-playing')
  }, [current])

  if (!current) return null
  const finish = () => {
    setQueue((q) => {
      const rest = q.slice(1)
      if (!rest.length && camera.current && map.current) {
        map.current.flyTo({ ...camera.current, duration: 1200, essential: true })
        camera.current = null
      }
      return rest
    })
  }
  return (
    <div className="cine-host">
      <Cinematic key={current.id} plan={current} map={map} onDone={finish} skipLabel={lang === 'bg' ? 'Пропусни' : 'Skip'} />
    </div>
  )
}
