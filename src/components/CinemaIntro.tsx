import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { playCinematic, type CinemaSound } from '../game/sound'
import { useLang } from '../i18n'

// The title screen's cold open, like the start of a film:
// a film-leader countdown (3, 2 and the "2-pop"), the studio credit, three trailer cards,
// then the title slams in on a low brass hit and punches through the camera into the menu.
// Any key, click or tap skips it. Not shown with calm motion.

/** The timeline, in milliseconds from the start. The stylesheet reads these as CSS variables. */
const T = {
  three: 200,
  two: 750,
  pop: 1300,
  presents: 1700,
  card1: 3000,
  card2: 3550,
  card3: 4100,
  whoosh: 4600,
  title: 5000,
  punch: 6300,
  end: 6900,
}

/** How long the quick fade takes when the intro is skipped */
const SKIP_MS = 380

const CUES: [number, CinemaSound][] = [
  [T.pop, 'pop'],
  [T.card1, 'drum'],
  [T.card2, 'drum'],
  [T.card3, 'drum'],
  [T.whoosh, 'whoosh'],
  [T.title, 'braam'],
  [T.title, 'hit'],
]

interface Props {
  /** The menu below may start its own entrance: the title is punching through. */
  onReveal: () => void
  /** The intro is gone. */
  onDone: () => void
}

export function CinemaIntro({ onReveal, onDone }: Props) {
  const { t } = useLang()
  const [skipped, setSkipped] = useState(false)
  const handlers = useRef({ onReveal, onDone })

  useEffect(() => {
    handlers.current = { onReveal, onDone }
  })

  useEffect(() => {
    let over = false
    const timers = CUES.map(([at, sound]) => setTimeout(() => playCinematic(sound), at))
    timers.push(setTimeout(() => handlers.current.onReveal(), T.punch))
    timers.push(setTimeout(() => {
      over = true
      handlers.current.onDone()
    }, T.end))

    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      if (over) return
      over = true
      timers.forEach(clearTimeout)
      setSkipped(true)
      handlers.current.onReveal()
      timers.push(setTimeout(() => handlers.current.onDone(), SKIP_MS))
    }
    window.addEventListener('keydown', skip, true)
    window.addEventListener('pointerdown', skip, true)
    return () => {
      timers.forEach(clearTimeout)
      window.removeEventListener('keydown', skip, true)
      window.removeEventListener('pointerdown', skip, true)
    }
  }, [])

  const vars = Object.fromEntries(Object.entries(T).map(([k, v]) => [`--${k}`, `${v}ms`])) as CSSProperties
  const [lead, ...rest] = t('appName').split(' ')

  return (
    <div className={`nx-cold ${skipped ? 'nx-cold-skipped' : ''}`} style={vars} aria-hidden>
      {/* Film leader */}
      <div className="nx-leader">
        <div className="nx-leader-sweep" />
        <svg className="nx-leader-rings" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="92" />
          <circle cx="100" cy="100" r="74" />
          <line x1="100" y1="0" x2="100" y2="200" />
          <line x1="0" y1="100" x2="200" y2="100" />
        </svg>
        <span className="nx-leader-n" style={{ '--at': 'var(--three)' } as CSSProperties}>3</span>
        <span className="nx-leader-n" style={{ '--at': 'var(--two)' } as CSSProperties}>2</span>
        <div className="nx-leader-flicker" />
      </div>

      {/* Studio credit */}
      <p className="nx-cold-credit"><i />{t('menuPresents')}<i /></p>

      {/* Trailer cards */}
      <p className="nx-cold-card" style={{ '--at': 'var(--card1)' } as CSSProperties}>{t('introCard1')}</p>
      <p className="nx-cold-card" style={{ '--at': 'var(--card2)' } as CSSProperties}>{t('introCard2')}</p>
      <p className="nx-cold-card nx-cold-card-last" style={{ '--at': 'var(--card3)' } as CSSProperties}>{t('introCard3')}</p>

      {/* The title */}
      <div className="nx-cold-stage">
        <div className="nx-cold-glow" />
        <div className="nx-cold-title-wrap">
          <div className="nx-cold-title">
            <span className="nx-cold-lead">{lead}</span> <span className="nx-cold-rest">{rest.join(' ')}</span>
          </div>
        </div>
        <div className="nx-cold-streak" />
      </div>
      <div className="nx-cold-flash" />

      <span className="nx-cold-skip">{t('introSkip')} <kbd>Esc</kbd></span>
    </div>
  )
}
