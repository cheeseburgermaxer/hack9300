import { useMemo } from 'react'

// Effects layered over a film shot: a protesting crowd, camera flashes, confetti, falling coins,
// lightning and rain, snow, fireworks and a rubber stamp. Plain DOM and SVG moved with
// transforms and opacity only, so the 3D map under them keeps its frame rate.

export type EffectKind = 'protest' | 'flashes' | 'confetti' | 'money' | 'lightning' | 'snow' | 'fireworks' | 'stamp' | 'construction' | 'done'

function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SIGN_COLORS = ['#ffffff', '#ffe08a', '#ffffff', '#ffd1c4', '#e8f4ff']

function Crowd({ chants }: { chants: string[] }) {
  // Rows from the back (small, high) to the front (big, low), as if seen from the square.
  const people = useMemo(() => {
    const r = seeded(9300)
    const list: { x: number; y: number; s: number; delay: number; sign: boolean; color: string; skin: string; coat: string }[] = []
    const rows = [
      { y: 190, n: 22, s: 0.55 }, { y: 225, n: 20, s: 0.7 }, { y: 265, n: 17, s: 0.85 }, { y: 312, n: 14, s: 1.05 }, { y: 365, n: 11, s: 1.3 },
    ]
    for (const row of rows) {
      for (let i = 0; i < row.n; i++) {
        list.push({
          x: 40 + (i + r() * 0.8) * (920 / row.n),
          y: row.y + r() * 14,
          s: row.s * (0.9 + r() * 0.2),
          delay: -r() * 1.2,
          sign: r() < 0.38,
          color: SIGN_COLORS[Math.floor(r() * SIGN_COLORS.length)],
          skin: ['#e9c3a0', '#d8a982', '#f2d2b6', '#b98664'][Math.floor(r() * 4)],
          coat: ['#2a3550', '#5a2a2a', '#3c4a2e', '#1f2633', '#6a4a2a', '#33284a'][Math.floor(r() * 6)],
        })
      }
    }
    return list
  }, [])
  const flares = useMemo(() => {
    const r = seeded(17)
    return Array.from({ length: 6 }, () => ({ x: 80 + r() * 840, y: 200 + r() * 140, d: -r() * 1 }))
  }, [])
  return (
    <div className="fx-protest">
      <div className="fx-protest-glow" />
      <svg className="fx-crowd" viewBox="0 0 1000 420" preserveAspectRatio="xMidYMax meet" aria-hidden>
        {flares.map((f, i) => (
          <g key={`f${i}`} transform={`translate(${f.x} ${f.y})`}>
            <circle r="46" className="fx-flare" style={{ animationDelay: `${f.d}s` }} />
          </g>
        ))}
        {people.map((p, i) => (
          <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`}>
            <g className={p.sign ? 'fx-marcher fx-waver' : 'fx-marcher'} style={{ animationDelay: `${p.delay}s` }}>
              {p.sign && (
                <g className="fx-sign">
                  <line x1="10" y1="-62" x2="10" y2="-20" stroke="#5b4630" strokeWidth="2.5" />
                  <rect x="-12" y="-88" width="44" height="28" rx="2" fill={p.color} stroke="#222" strokeWidth="1" />
                  <rect x="-6" y="-80" width="32" height="3" fill="#c0392b" />
                  <rect x="-6" y="-73" width="24" height="3" fill="#333" />
                </g>
              )}
              <rect x="-11" y="-30" width="22" height="34" rx="9" fill={p.coat} />
              <circle cy="-38" r="8.5" fill={p.skin} />
              {!p.sign && <path d="M8 -24 L18 -48" stroke={p.coat} strokeWidth="5" strokeLinecap="round" className="fx-fist" />}
            </g>
          </g>
        ))}
      </svg>
      <div className="fx-chants">
        {chants.map((c, i) => <span key={i} style={{ left: `${12 + ((i * 29) % 70)}%`, animationDelay: `${i * 0.9}s` }}>{c}</span>)}
      </div>
    </div>
  )
}

function Pieces({ kind, count }: { kind: 'confetti' | 'money' | 'snow' | 'rain'; count: number }) {
  const items = useMemo(() => {
    const r = seeded(kind.length * 31)
    return Array.from({ length: count }, (_, i) => ({ x: r() * 100, d: -r() * 3, t: 1.6 + r() * 2.4, s: 0.6 + r() * 0.9, h: Math.floor(r() * 360), i }))
  }, [kind, count])
  return (
    <div className={`fx-fall fx-${kind}`}>
      {items.map((p) => (
        <i key={p.i} style={{ left: `${p.x}%`, animationDelay: `${p.d}s`, animationDuration: `${p.t}s`, ['--s' as string]: p.s, ['--h' as string]: p.h }} />
      ))}
    </div>
  )
}

function Flashes() {
  const spots = useMemo(() => {
    const r = seeded(5)
    return Array.from({ length: 9 }, () => ({ x: 10 + r() * 80, y: 30 + r() * 45, d: r() * 2.4 }))
  }, [])
  return (
    <div className="fx-flashes">
      {spots.map((s, i) => <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }} />)}
    </div>
  )
}

function Fireworks() {
  const bursts = useMemo(() => {
    const r = seeded(77)
    return Array.from({ length: 7 }, () => ({ x: 10 + r() * 80, y: 12 + r() * 35, d: r() * 2.6, h: Math.floor(r() * 360) }))
  }, [])
  return (
    <div className="fx-fireworks">
      {bursts.map((b, i) => (
        <span key={i} style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${b.d}s`, ['--h' as string]: b.h }}>
          {Array.from({ length: 12 }, (_, k) => <i key={k} style={{ ['--a' as string]: `${k * 30}deg` }} />)}
        </span>
      ))}
    </div>
  )
}

/** A repair site: a crane swinging its load, cones, welding sparks, dust and hazard tape. */
function Construction() {
  return (
    <div className="fx-build">
      <svg className="fx-crane" viewBox="0 0 400 420" aria-hidden>
        <rect x="190" y="80" width="16" height="330" fill="#f2b632" />
        {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M190 ${100 + i * 28} L206 ${114 + i * 28}`} stroke="#8a6410" strokeWidth="3" />)}
        <g className="fx-jib">
          <rect x="40" y="70" width="320" height="12" fill="#f2b632" />
          <rect x="300" y="82" width="36" height="22" fill="#55606e" />
          <line x1="90" y1="82" x2="90" y2="210" stroke="#222" strokeWidth="2" />
          <rect x="72" y="210" width="36" height="20" fill="#7a8796" stroke="#333" />
        </g>
        <rect x="176" y="404" width="44" height="12" fill="#444" />
      </svg>
      <div className="fx-cones">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div>
      <div className="fx-sparks">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${-80 + i * 12}deg`, animationDelay: `${(i % 5) * 0.13}s` }} />)}</div>
      <div className="fx-dust">{Array.from({ length: 6 }, (_, i) => <i key={i} style={{ left: `${20 + i * 12}%`, animationDelay: `${i * 0.5}s` }} />)}</div>
      <div className="fx-tape" />
    </div>
  )
}

/** Work finished: a bright sweep and rising sparkles. */
function Done() {
  return (
    <div className="fx-done">
      <div className="fx-done-sweep" />
      <Pieces kind="confetti" count={40} />
    </div>
  )
}

export function CineEffect({ kind, chants = [], stamp }: { kind: EffectKind; chants?: string[]; stamp?: string }) {
  switch (kind) {
    case 'protest': return <Crowd chants={chants} />
    case 'flashes': return <Flashes />
    case 'confetti': return <Pieces kind="confetti" count={70} />
    case 'money': return <Pieces kind="money" count={46} />
    case 'snow': return <Pieces kind="snow" count={90} />
    case 'lightning': return <><div className="fx-lightning" /><Pieces kind="rain" count={110} /></>
    case 'fireworks': return <Fireworks />
    case 'stamp': return <div className="fx-stamp"><span>{stamp}</span></div>
    case 'construction': return <Construction />
    case 'done': return <Done />
  }
}
