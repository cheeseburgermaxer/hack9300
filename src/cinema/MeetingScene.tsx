import type { CSSProperties, ReactNode } from 'react'
import './meeting.css'

// A meeting filmed like a scene from a movie: a room built from layers at real depths (CSS 3D),
// a camera that pushes in, dollies or orbits through it, warm practical lights, light beams,
// dust in the air and blurred foreground heads. Only transforms and opacity animate, so the
// GPU moves ready-drawn layers and the frame rate holds on integrated graphics.

export type SceneKind = 'press' | 'hall' | 'dinner' | 'office'

const SKIN = ['#e9c3a0', '#d8a982', '#f2d2b6', '#c79270']
const COAT = ['#1d2433', '#2a2230', '#23303a', '#33261f', '#1f2a24', '#2b2b2b']

/** A person seen from the front (or the back), lit from behind with a warm rim. */
function Person({ x, y, s = 1, back = false, i = 0, pose }: { x: number; y: number; s?: number; back?: boolean; i?: number; pose?: 'hand' | 'glass' | 'gesture' | 'phone' }) {
  const skin = SKIN[i % SKIN.length]
  const coat = COAT[i % COAT.length]
  const style = { left: `${x}%`, top: `${y}%`, '--s': s, '--d': `${-((i * 0.37) % 2)}s` } as CSSProperties
  return (
    <svg className={`mt-person ${pose ? `mt-pose-${pose}` : ''}`} style={style} viewBox="-40 -100 80 120" aria-hidden>
      <g className="mt-breathe">
        <path d="M-30 20 C-30 -10 -22 -28 0 -30 C22 -28 30 -10 30 20 Z" fill={coat} className="mt-rim" />
        {!back && <path d="M-6 -30 L0 -18 L6 -30 Z" fill="#e8e2d6" />}
        <circle cy="-46" r="15" fill={back ? '#1a1410' : skin} className="mt-rim" />
        {back && <path d="M-15 -50 C-12 -64 12 -64 15 -50" fill="#2a1f18" />}
        {pose === 'hand' && <path className="mt-arm" d="M22 -14 L30 -62" stroke={coat} strokeWidth="9" strokeLinecap="round" />}
        {pose === 'glass' && (
          <g className="mt-arm">
            <path d="M22 -14 L30 -44" stroke={coat} strokeWidth="9" strokeLinecap="round" />
            <path d="M26 -58 L36 -58 L33 -46 L29 -46 Z" fill="rgba(255,230,170,0.85)" />
          </g>
        )}
        {pose === 'gesture' && <path className="mt-arm" d="M-22 -14 L-40 -40" stroke={coat} strokeWidth="9" strokeLinecap="round" />}
        {pose === 'phone' && (
          <g className="mt-arm">
            <path d="M18 -10 L20 -58" stroke={coat} strokeWidth="9" strokeLinecap="round" />
            <rect x="14" y="-76" width="14" height="22" rx="2" fill="#0d0f14" stroke="#9fd8ff" strokeWidth="1" />
          </g>
        )}
      </g>
    </svg>
  )
}

function Window({ x, w }: { x: number; w: number }) {
  return (
    <div className="mt-window" style={{ left: `${x}%`, width: `${w}%` }}>
      <div className="mt-sky" />
      <div className="mt-town" />
      <div className="mt-mullions" />
    </div>
  )
}

function Flags() {
  return (
    <div className="mt-flags">
      <i className="mt-flag mt-flag-bg" />
      <i className="mt-flag mt-flag-eu" />
    </div>
  )
}

function Layer({ z, className = '', children }: { z: number; className?: string; children?: ReactNode }) {
  // Pushed back by z and scaled up again, so every layer still fills the frame.
  const scale = 1 + -z / 1200
  return <div className={`mt-layer ${className}`} style={{ transform: `translateZ(${z}px) scale(${scale})` }}>{children}</div>
}

function Press() {
  return (
    <>
      <Layer z={-700} className="mt-wall">
        <Window x={6} w={26} />
        <Window x={68} w={26} />
        <Flags />
        <div className="mt-emblem" />
        <div className="mt-backdrop-banner" />
      </Layer>
      <Layer z={-520} className="mt-beams" />
      <Layer z={-380}>
        <Person x={50} y={44} s={1.35} pose="gesture" i={1} />
        <div className="mt-podium"><i /><i /><i /><i /></div>
      </Layer>
      <Layer z={-120}>
        {[14, 30, 46, 62, 78].map((x, i) => <Person key={x} x={x} y={74} s={1.7} back pose={i % 2 ? 'phone' : undefined} i={i + 2} />)}
      </Layer>
      <Layer z={140} className="mt-foreground">
        {[8, 36, 70, 94].map((x, i) => <Person key={x} x={x} y={88} s={2.8} back i={i + 5} />)}
      </Layer>
    </>
  )
}

function Hall() {
  return (
    <>
      <Layer z={-760} className="mt-wall mt-wall-hall">
        <Window x={4} w={18} />
        <Window x={78} w={18} />
        <Flags />
        <div className="mt-stage" />
      </Layer>
      <Layer z={-560} className="mt-beams" />
      <Layer z={-520}>
        <Person x={50} y={46} s={1.1} pose="gesture" i={0} />
        <div className="mt-lectern" />
      </Layer>
      {[-360, -220, -80].map((z, row) => (
        <Layer key={z} z={z}>
          {Array.from({ length: 7 - row }, (_, i) => (
            <Person key={i} x={8 + i * (84 / (6 - row)) + (row % 2) * 4} y={62 + row * 7} s={1.2 + row * 0.35} back pose={(i + row) % 3 === 0 ? 'hand' : undefined} i={i + row * 3} />
          ))}
        </Layer>
      ))}
      <Layer z={160} className="mt-foreground">
        {[12, 52, 88].map((x, i) => <Person key={x} x={x} y={92} s={3} back i={i + 9} />)}
      </Layer>
    </>
  )
}

function Dinner() {
  return (
    <>
      <Layer z={-760} className="mt-wall mt-wall-dinner">
        <Window x={30} w={40} />
        <div className="mt-painting" />
      </Layer>
      <Layer z={-600} className="mt-chandelier" />
      <Layer z={-420}>
        <div className="mt-table" />
        {[22, 34, 46, 58, 70, 82].map((x, i) => <Person key={x} x={x} y={i % 2 ? 50 : 54} s={1.15} pose={i % 2 ? 'glass' : undefined} i={i} />)}
      </Layer>
      <Layer z={-160}>
        {[18, 40, 62, 84].map((x, i) => <Person key={x} x={x} y={76} s={1.8} back pose={i === 1 || i === 2 ? 'glass' : undefined} i={i + 6} />)}
      </Layer>
      <Layer z={160} className="mt-foreground">
        <div className="mt-glass-front" />
      </Layer>
    </>
  )
}

function Office() {
  return (
    <>
      <Layer z={-760} className="mt-wall mt-wall-office">
        <Window x={18} w={64} />
        <Flags />
      </Layer>
      <Layer z={-560} className="mt-beams" />
      <Layer z={-360}>
        <Person x={50} y={50} s={1.4} pose="gesture" i={3} />
        <div className="mt-desk"><i className="mt-papers" /><i className="mt-lamp" /></div>
      </Layer>
      <Layer z={140} className="mt-foreground">
        <div className="mt-door" />
      </Layer>
    </>
  )
}

export function MeetingScene({ kind, phase }: { kind: SceneKind; phase: 'in' | 'hold' | 'out' }) {
  return (
    <div className={`mt-scene mt-${kind} mt-phase-${phase}`} aria-hidden>
      <div className="mt-stagebox">
        <div className="mt-camera">
          {kind === 'press' && <Press />}
          {kind === 'hall' && <Hall />}
          {kind === 'dinner' && <Dinner />}
          {kind === 'office' && <Office />}
        </div>
      </div>
      <div className="mt-dust">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 90}%`, animationDelay: `${-i * 0.7}s` }} />)}</div>
      <div className="mt-grade" />
      <div className="mt-bloom" />
      <div className="mt-iris" />
    </div>
  )
}
