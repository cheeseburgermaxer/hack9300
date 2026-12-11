import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { playCinematic } from '../game/sound'
import type { MapTime } from '../map/mapTime'
import { isCalm } from '../motion'
import { CineEffect, type EffectKind } from './CineEffect'
import { MeetingScene, type SceneKind } from '../cinema/MeetingScene'

// Film-style sequences over the real 3D city: the camera flies from shot to shot while title
// cards rise in between letterbox bars, with grain, a vignette and a sound hit on every cut.
// With calm motion the camera cuts instead of flying.

export interface Shot {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  /** How long the shot holds after the camera arrives (ms) */
  hold: number
  /** Degrees the camera turns while it holds: a slow orbit */
  orbit?: number
  kicker?: string
  title?: string
  subtitle?: string
  tone?: 'gold' | 'red' | 'blue' | 'white'
  /** Big centered title (an opening or a finale) instead of a lower third */
  card?: boolean
  sound?: 'braam' | 'hit' | 'whoosh' | 'drum'
  /** An effect over the shot: a protesting crowd, flashes, confetti, coins, weather, a stamp… */
  effect?: EffectKind
  chants?: string[]
  stamp?: string
  /** A room filmed in 3D (press conference, town hall meeting, dinner, office) instead of the map */
  scene?: SceneKind
}

export interface CinematicPlan {
  id: string
  time: MapTime
  shots: Shot[]
}

const FLY_MS = 2200

export function Cinematic({ plan, map, onDone, skipLabel }: { plan: CinematicPlan; map: RefObject<MapLibreMap | null>; onDone: () => void; skipLabel: string }) {
  const [index, setIndex] = useState(-1)
  const [showText, setShowText] = useState(false)
  const [scenePhase, setScenePhase] = useState<'in' | 'hold' | 'out'>('in')
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)))
    const calm = isCalm()
    const run = async () => {
      // Wait for the map (it may still be loading when the sequence starts).
      for (let i = 0; i < 60 && !map.current; i++) await wait(100)
      const m = map.current
      if (!m || cancelled) return done.current()
      // Start once the 3D city is drawn (a tab that just opened may still be loading it), at most 8 s.
      for (let i = 0; i < 80 && !cancelled && !(m.loaded() && m.getLayer('city-3d')); i++) await wait(100)
      const interactions = [m.dragPan, m.scrollZoom, m.dragRotate, m.keyboard, m.doubleClickZoom, m.touchZoomRotate]
      interactions.forEach((h) => h.disable())
      m.resize()
      await wait(450)
      for (let i = 0; i < plan.shots.length && !cancelled; i++) {
        const shot = plan.shots[i]
        setShowText(false)
        if (shot.scene) {
          // A room scene: a bloom of light into the room, the camera move, an iris out to black.
          setScenePhase('in')
          setIndex(i)
          if (shot.sound) playCinematic(shot.sound)
          await wait(calm ? 100 : 950)
          if (cancelled) break
          setScenePhase('hold')
          setShowText(true)
          if (shot.effect === 'protest') for (let beat = 700; beat < shot.hold; beat += 700) timers.push(window.setTimeout(() => playCinematic('drum'), beat))
          await wait(shot.hold)
          if (cancelled) break
          setShowText(false)
          setScenePhase('out')
          await wait(calm ? 100 : 850)
          continue
        }
        setIndex(i)
        if (shot.sound) playCinematic(shot.sound)
        if (calm) m.jumpTo({ center: shot.center, zoom: shot.zoom, pitch: shot.pitch, bearing: shot.bearing })
        else m.flyTo({ center: shot.center, zoom: shot.zoom, pitch: shot.pitch, bearing: shot.bearing, duration: i === 0 ? 2600 : FLY_MS, curve: 1.6, essential: true })
        await wait(calm ? 200 : (i === 0 ? 2600 : FLY_MS) * 0.55)
        if (cancelled) break
        setShowText(true)
        await wait(calm ? 0 : (i === 0 ? 2600 : FLY_MS) * 0.45)
        if (!calm && shot.orbit) m.easeTo({ bearing: shot.bearing + shot.orbit, duration: shot.hold, easing: (t) => t, essential: true })
        // A protest keeps its drums going while the crowd marches.
        if (shot.effect === 'protest') for (let beat = 700; beat < shot.hold; beat += 700) timers.push(window.setTimeout(() => playCinematic('drum'), beat))
        await wait(shot.hold)
      }
      interactions.forEach((h) => h.enable())
      if (!cancelled) {
        setShowText(false)
        await wait(400)
        done.current()
      }
    }
    void run()
    return () => {
      cancelled = true
      timers.forEach((t) => window.clearTimeout(t))
      const m = map.current
      if (m) [m.dragPan, m.scrollZoom, m.dragRotate, m.keyboard, m.doubleClickZoom, m.touchZoomRotate].forEach((h) => h.enable())
    }
  }, [plan, map])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') done.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shot = plan.shots[index]
  return (
    <div className={`cine ${index >= 0 ? 'cine-on' : ''}`} role="dialog" aria-modal="true" aria-live="polite">
      <div className="cine-bar cine-bar-top" />
      <div className="cine-bar cine-bar-bottom" />
      <div className="cine-vignette" aria-hidden />
      {shot?.scene && <MeetingScene key={`scene-${plan.id}-${index}`} kind={shot.scene} phase={scenePhase} />}
      <div className="cine-grain" aria-hidden />
      {shot?.effect && showText && <div key={`fx-${plan.id}-${index}`} className="cine-fx" aria-hidden><CineEffect kind={shot.effect} chants={shot.chants} stamp={shot.stamp} /></div>}
      {shot && (
        <div key={`${plan.id}-${index}`} className={`cine-text ${shot.card ? 'cine-card' : 'cine-third'} cine-${shot.tone ?? 'gold'} ${showText ? 'is-shown' : ''}`}>
          {shot.kicker && <span className="cine-kicker">{shot.kicker}</span>}
          {shot.title && <span className="cine-title">{shot.title}</span>}
          {shot.subtitle && <span className="cine-subtitle">{shot.subtitle}</span>}
        </div>
      )}
      <div className="cine-progress" aria-hidden>
        {plan.shots.map((_, i) => <i key={i} className={i <= index ? 'is-done' : ''} />)}
      </div>
      <button type="button" className="cine-skip" onClick={() => done.current()}>{skipLabel} ⏭</button>
    </div>
  )
}
