import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { playCinematic } from '../game/sound'
import type { MapTime } from '../map/mapTime'
import { isCalm } from '../motion'
import type { EffectKind } from './CineEffect'
import { MeetingScene, type SceneKind } from '../cinema/MeetingScene'

// The real 3D rooms load Three.js only when the first meeting film plays; the layered room shows meanwhile.
const Room3D = lazy(() => import('../cinema/three/Room3D'))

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
  /** A 3D prop on the map at the shot's place (a crowd, a crane, street lamps…); wins over effect */
  prop?: import('../cinema/three/mapProps').PropKind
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

const FLY_MS = 3000
const FIRST_MS = 3400
/** The slow turn while a shot holds is a third of what the shot asks: calm, never dizzy. */
const ORBIT = 0.35
const smooth = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2

export function Cinematic({ plan, map, onDone, skipLabel }: { plan: CinematicPlan; map: RefObject<MapLibreMap | null>; onDone: () => void; skipLabel: string }) {
  const [index, setIndex] = useState(-1)
  const [showText, setShowText] = useState(false)
  const [scenePhase, setScenePhase] = useState<'in' | 'hold' | 'out'>('in')
  const [rush, setRush] = useState(false)
  const [fadeIn, setFadeIn] = useState(0)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)))
    const calm = isCalm()
    // Film props are real 3D objects on the map, at the shot's place (loaded with Three.js on first use).
    const PROP: Partial<Record<EffectKind, import('../cinema/three/mapProps').PropKind>> = {
      protest: 'protest', construction: 'construction', done: 'done', confetti: 'done', fireworks: 'fireworks',
      snow: 'snow', lightning: 'lightning', money: 'money', flashes: 'flashes', stamp: 'flashes',
    }
    let removeProps: (() => void) | null = null
    const run = async () => {
      // Wait for the map (it may still be loading when the sequence starts).
      for (let i = 0; i < 60 && !map.current; i++) await wait(100)
      const m = map.current
      if (!m || cancelled) return done.current()
      // Start once the 3D city layer is on the map (a tab that just opened may still be adding it), at most 2 s.
      for (let i = 0; i < 20 && !cancelled && !m.getLayer('city-3d'); i++) await wait(100)
      const interactions = [m.dragPan, m.scrollZoom, m.dragRotate, m.keyboard, m.doubleClickZoom, m.touchZoomRotate]
      interactions.forEach((h) => h.disable())
      m.resize()
      await wait(450)
      for (let i = 0; i < plan.shots.length && !cancelled; i++) {
        const shot = plan.shots[i]
        setShowText(false)
        setRush(false)
        removeProps?.()
        removeProps = null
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
          // Out of the room: the map fades back in from black.
          setFadeIn((n) => n + 1)
          continue
        }
        // Before a room, the camera rushes at the building with light streaking past.
        const nextIsRoom = Boolean(plan.shots[i + 1]?.scene)
        setIndex(i)
        if (shot.sound) playCinematic(shot.sound)
        const prop = shot.prop ?? (shot.effect ? PROP[shot.effect] : undefined)
        let center = shot.center
        let bearing = shot.bearing
        if (prop) {
          try {
            const { showProps, openSpot, clearBearing } = await import('../cinema/three/mapProps')
            // The prop stands on open ground near the place, and the camera looks at it there over the roofs.
            center = openSpot(m, prop, shot.center)
            bearing = clearBearing(m, center, shot.pitch, shot.bearing, calm ? 0 : (shot.orbit ?? 0) * ORBIT)
            if (!cancelled) removeProps = showProps(m, prop, center, shot.chants, calm ? 0 : i === 0 ? FIRST_MS : FLY_MS)
          } catch (error) {
            // Without WebGL props the film still plays.
            console.warn('film props', error)
          }
        }
        if (calm) m.jumpTo({ center, zoom: shot.zoom, pitch: shot.pitch, bearing })
        else m.flyTo({ center, zoom: shot.zoom, pitch: shot.pitch, bearing, duration: i === 0 ? FIRST_MS : FLY_MS, curve: 1.15, easing: smooth, essential: true })
        await wait(calm ? 200 : (i === 0 ? FIRST_MS : FLY_MS) * 0.55)
        if (cancelled) break
        setShowText(true)
        await wait(calm ? 0 : (i === 0 ? FIRST_MS : FLY_MS) * 0.45)
        if (!calm && shot.orbit) m.easeTo({ bearing: bearing + shot.orbit * ORBIT, duration: shot.hold + 600, easing: smooth, essential: true })
        if (nextIsRoom && !calm) {
          setRush(true)
          m.easeTo({ zoom: shot.zoom + 1.6, pitch: Math.min(80, shot.pitch + 8), duration: shot.hold + 300, easing: (t) => t * t * t, essential: true })
        }
        // A protest keeps its drums going while the crowd marches.
        if (shot.effect === 'protest') for (let beat = 700; beat < shot.hold; beat += 700) timers.push(window.setTimeout(() => playCinematic('drum'), beat))
        await wait(shot.hold)
      }
      removeProps?.()
      removeProps = null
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
      removeProps?.()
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
      {rush && !shot?.scene && <div className="cine-rush" aria-hidden />}
      {fadeIn > 0 && !shot?.scene && <div key={`fade-${fadeIn}`} className="cine-fadein" aria-hidden />}
      {shot?.scene && (
        <Suspense key={`scene-${plan.id}-${index}`} fallback={<MeetingScene kind={shot.scene} phase={scenePhase} />}>
          <Room3D kind={shot.scene} phase={scenePhase} duration={shot.hold + 1800} />
        </Suspense>
      )}
      <div className="cine-grain" aria-hidden />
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
