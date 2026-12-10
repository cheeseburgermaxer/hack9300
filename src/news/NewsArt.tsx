import { useId, useMemo } from 'react'
import type { NewsKind } from './news'

// The illustration at the top of a news pop-up: a city skyline drawn in SVG,
// with sky, weather and details that change with the kind of story.
// No image files needed.

const W = 560
const H = 210
const GROUND = 178

interface Palette {
  skyTop: string
  skyBottom: string
  city: string
  window: string
  glow?: { x: number; y: number; r: number; color: string }
}

const PALETTES: Record<NewsKind, Palette> = {
  welcome: { skyTop: '#152a52', skyBottom: '#f29a4a', city: '#0d1626', window: '#ffd27a', glow: { x: 400, y: 112, r: 30, color: '#ffd36b' } },
  briefing: { skyTop: '#1f5d9c', skyBottom: '#9fd3f0', city: '#16304a', window: '#cfe9ff', glow: { x: 110, y: 58, r: 22, color: '#fff3c4' } },
  ice: { skyTop: '#050d1d', skyBottom: '#1f4470', city: '#08121f', window: '#8fe3ff', glow: { x: 455, y: 46, r: 18, color: '#e6f4ff' } },
  snow: { skyTop: '#33445c', skyBottom: '#a9b8ca', city: '#1c2737', window: '#ffe2a8' },
  rain: { skyTop: '#111a27', skyBottom: '#3a4c63', city: '#0c141f', window: '#ffd27a' },
  storm: { skyTop: '#07090f', skyBottom: '#28294a', city: '#06080e', window: '#c9b8ff' },
  fixed: { skyTop: '#2e2361', skyBottom: '#ffc96b', city: '#141530', window: '#fff0b0', glow: { x: 300, y: 96, r: 34, color: '#ffe08a' } },
  progress: { skyTop: '#2a1f3d', skyBottom: '#ff9a4d', city: '#1a1424', window: '#ffc27a', glow: { x: 130, y: 104, r: 26, color: '#ffb35c' } },
  trending: { skyTop: '#121a40', skyBottom: '#5a4fb0', city: '#0c1027', window: '#b9c6ff' },
  milestone: { skyTop: '#060a18', skyBottom: '#1d2b55', city: '#070c1a', window: '#ffe39a' },
  levelUp: { skyTop: '#2a1550', skyBottom: '#d9824b', city: '#140c28', window: '#ffe29a', glow: { x: 300, y: 96, r: 34, color: '#ffd36b' } },
  mayorIntro: { skyTop: '#1b2350', skyBottom: '#e8a456', city: '#10142a', window: '#ffd98a', glow: { x: 430, y: 112, r: 30, color: '#ffd36b' } },
  week: { skyTop: '#0e2a3d', skyBottom: '#3f8fb0', city: '#0a1a26', window: '#bfe7ff', glow: { x: 130, y: 84, r: 18, color: '#fff1c1' } },
  term: { skyTop: '#0b0820', skyBottom: '#3b2a6b', city: '#08061a', window: '#ffe39a' },
  subsidy: { skyTop: '#123a2a', skyBottom: '#7fd1a0', city: '#0b2218', window: '#e9ffd8', glow: { x: 120, y: 60, r: 22, color: '#fff6c8' } },
  stormDamage: { skyTop: '#07090f', skyBottom: '#263a2c', city: '#06080e', window: '#c9ffb8' },
  festival: { skyTop: '#1a0b2e', skyBottom: '#7a2e6b', city: '#120720', window: '#ffb3e6' },
  petition: { skyTop: '#2b1a12', skyBottom: '#c0643a', city: '#1a0f0a', window: '#ffd0a0', glow: { x: 140, y: 120, r: 26, color: '#ffb35c' } },
  frost: { skyTop: '#06101f', skyBottom: '#2b5884', city: '#08121f', window: '#8fe3ff', glow: { x: 120, y: 46, r: 16, color: '#e6f4ff' } },
  donor: { skyTop: '#1d2f5c', skyBottom: '#f0c070', city: '#111a33', window: '#ffe7a8', glow: { x: 130, y: 104, r: 26, color: '#ffd36b' } },
  envelope: { skyTop: '#0a0b12', skyBottom: '#3b2a1a', city: '#07070c', window: '#ffb35c', glow: { x: 420, y: 70, r: 14, color: '#ffe2a8' } },
  statue: { skyTop: '#2a1a08', skyBottom: '#e0a040', city: '#1a1006', window: '#ffe29a', glow: { x: 280, y: 90, r: 40, color: '#ffd36b' } },
  cheapAsphalt: { skyTop: '#1a1a1f', skyBottom: '#6a5a4a', city: '#111114', window: '#ffcf8a' },
  fireworks: { skyTop: '#07041a', skyBottom: '#3a1450', city: '#06040f', window: '#ffb3e6' },
  parkSale: { skyTop: '#16261a', skyBottom: '#8a8a7a', city: '#0e140f', window: '#d8ffd0' },
  cousin: { skyTop: '#0b0f1a', skyBottom: '#4a3a2a', city: '#080a10', window: '#ffd27a', glow: { x: 150, y: 80, r: 18, color: '#ffcf8a' } },
  protest: { skyTop: '#1c0f14', skyBottom: '#b0473a', city: '#12080c', window: '#ffc08a', glow: { x: 160, y: 120, r: 28, color: '#ff8a5c' } },
  falloutEnvelope: { skyTop: '#1a0508', skyBottom: '#6b1a22', city: '#0c0306', window: '#ff8a8a' },
  falloutAsphalt: { skyTop: '#151517', skyBottom: '#4a4038', city: '#0b0b0c', window: '#ffb37a' },
  falloutCousin: { skyTop: '#1a0508', skyBottom: '#5a2a1a', city: '#0c0306', window: '#ff9a7a' },
  falloutFireworks: { skyTop: '#0c0a14', skyBottom: '#3a3350', city: '#08070d', window: '#c9b8ff' },
  falloutStatue: { skyTop: '#2b3340', skyBottom: '#9aa3b0', city: '#161b22', window: '#ffe2a8' },
  impeached: { skyTop: '#12030a', skyBottom: '#7a1020', city: '#080205', window: '#ff6a6a', glow: { x: 280, y: 96, r: 30, color: '#ff4d4d' } },
}

const STARS = new Set<NewsKind>(['levelUp', 'ice', 'milestone', 'storm', 'trending', 'term', 'festival', 'frost', 'stormDamage', 'envelope', 'fireworks', 'impeached'])
const FIREWORKS = new Set<NewsKind>(['milestone', 'term', 'festival', 'levelUp', 'fireworks'])
const BARS = new Set<NewsKind>(['trending', 'petition', 'protest'])
const COINS = new Set<NewsKind>(['week', 'subsidy', 'donor', 'envelope', 'cousin'])
const HALL = new Set<NewsKind>(['mayorIntro', 'term', 'impeached', 'statue'])
const CRYSTALS = new Set<NewsKind>(['ice', 'frost'])
const LIGHTNING = new Set<NewsKind>(['storm', 'stormDamage', 'falloutEnvelope', 'falloutCousin'])

/** Small deterministic random generator, so each kind always gets the same skyline. */
function seeded(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

interface Building {
  x: number
  w: number
  h: number
  windows: { x: number; y: number }[]
}

function skyline(seed: string): Building[] {
  const rand = seeded(seed)
  const out: Building[] = []
  let x = -10
  while (x < W + 10) {
    const w = 18 + rand() * 30
    const tall = rand() > 0.82
    const h = tall ? 95 + rand() * 45 : 35 + rand() * 60
    const windows: Building['windows'] = []
    for (let wy = GROUND - h + 8; wy < GROUND - 8; wy += 10) {
      for (let wx = x + 4; wx < x + w - 6; wx += 8) {
        if (rand() > 0.62) windows.push({ x: wx, y: wy })
      }
    }
    out.push({ x, w, h, windows })
    x += w + 1 + rand() * 3
  }
  return out
}

export function NewsArt({ kind }: { kind: NewsKind }) {
  const p = PALETTES[kind]
  const buildings = useMemo(() => skyline(kind), [kind])
  const dots = useMemo(() => {
    const rand = seeded(`${kind}-fx`)
    return Array.from({ length: 70 }, () => ({ x: rand() * W, y: rand() * GROUND, r: 0.8 + rand() * 1.8 }))
  }, [kind])
  const id = useId()
  // The weekly report's banner is shallow: its coins stand higher so the crop keeps them.
  const coinLift = kind === 'week' ? 30 : 0

  return (
    <svg className="news-art-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.skyTop} />
          <stop offset="1" stopColor={p.skyBottom} />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor={p.glow?.color ?? '#fff'} stopOpacity="0.95" />
          <stop offset="0.35" stopColor={p.glow?.color ?? '#fff'} stopOpacity="0.45" />
          <stop offset="1" stopColor={p.glow?.color ?? '#fff'} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
      </defs>

      <rect width={W} height={H} fill={`url(#${id}-sky)`} />

      {/* Stars at night */}
      {STARS.has(kind) &&
        dots.slice(0, 40).map((d, i) => <circle key={i} cx={d.x} cy={d.y * 0.6} r={d.r * 0.5} fill="#fff" opacity={0.35 + (i % 3) * 0.15} />)}

      {/* Sun or moon */}
      {p.glow && (
        <>
          <circle cx={p.glow.x} cy={p.glow.y} r={p.glow.r * 3.2} fill={`url(#${id}-glow)`} />
          <circle cx={p.glow.x} cy={p.glow.y} r={p.glow.r * 0.55} fill={p.glow.color} />
        </>
      )}

      {/* Fireworks for milestones */}
      {FIREWORKS.has(kind) &&
        [
          { x: 140, y: 60, c: '#ffd36b' },
          { x: 300, y: 40, c: '#7fe3ff' },
          { x: 440, y: 70, c: '#ff8ad1' },
        ].map((f, i) => (
          <g key={i} stroke={f.c} strokeWidth="2" strokeLinecap="round">
            {Array.from({ length: 12 }, (_, k) => {
              const a = (k / 12) * Math.PI * 2
              return <line key={k} x1={f.x + Math.cos(a) * 8} y1={f.y + Math.sin(a) * 8} x2={f.x + Math.cos(a) * 26} y2={f.y + Math.sin(a) * 26} opacity="0.9" />
            })}
            <circle cx={f.x} cy={f.y} r="3" fill={f.c} />
          </g>
        ))}

      {/* Rising data columns for a trending report */}
      {BARS.has(kind) &&
        [40, 70, 55, 100, 130].map((h, i) => (
          <rect key={i} x={360 + i * 30} y={GROUND - h - 30} width="16" height={h} rx="2" fill={i === 4 ? '#ff7a1a' : '#3ab4e6'} opacity="0.9" />
        ))}

      {/* A crane for "work started" */}
      {kind === 'progress' && (
        <g stroke="#0d0a14" strokeWidth="4" fill="none">
          <line x1="420" y1={GROUND} x2="420" y2="40" />
          <line x1="360" y1="44" x2="520" y2="44" />
          <line x1="420" y1="40" x2="380" y2="44" strokeWidth="2" />
          <line x1="500" y1="44" x2="500" y2="96" strokeWidth="2" />
          <rect x="490" y="96" width="20" height="12" fill="#ffb35c" stroke="none" />
        </g>
      )}

      {/* Skyline */}
      <g>
        {buildings.map((b, i) => (
          <g key={i}>
            <rect x={b.x} y={GROUND - b.h} width={b.w} height={b.h} fill={p.city} />
            {kind === 'snow' && <rect x={b.x} y={GROUND - b.h - 3} width={b.w} height="4" rx="2" fill="#eef4fb" />}
            {b.windows.map((w, k) => (
              <rect key={k} x={w.x} y={w.y} width="3.5" height="4.5" fill={p.window} opacity={0.55 + ((k * 7) % 5) * 0.09} />
            ))}
          </g>
        ))}
      </g>
      <rect y={GROUND} width={W} height={H - GROUND} fill={p.city} />

      {/* City hall with a flag, for the mayor's stories */}
      {HALL.has(kind) && (
        <g>
          <rect x="215" y={GROUND - 62} width="130" height="62" fill={p.city} />
          <polygon points={`205,${GROUND - 62} 280,${GROUND - 96} 355,${GROUND - 62}`} fill={p.city} />
          <polygon points={`222,${GROUND - 66} 280,${GROUND - 90} 338,${GROUND - 66}`} fill={p.window} opacity="0.25" />
          {[0, 1, 2, 3, 4, 5].map((c) => (
            <rect key={c} x={226 + c * 21} y={GROUND - 56} width="7" height="50" fill={p.window} opacity="0.55" />
          ))}
          <rect x="203" y={GROUND - 6} width="154" height="6" fill={p.window} opacity="0.35" />
          <line x1="280" y1={GROUND - 96} x2="280" y2={GROUND - 132} stroke={p.window} strokeWidth="2" />
          <polygon points={`281,${GROUND - 132} 306,${GROUND - 125} 281,${GROUND - 118}`} fill="#ff5a4e" />
        </g>
      )}

      {/* Piles of gold coins for money stories */}
      {COINS.has(kind) &&
        [
          { x: 400, n: 5 },
          { x: 436, n: 8 },
          { x: 472, n: 3 },
        ].map((pile) =>
          Array.from({ length: pile.n }, (_, k) => (
            <ellipse key={`${pile.x}-${k}`} cx={pile.x} cy={GROUND - 4 - k * 6 - coinLift} rx="15" ry="5" fill="#ffcc4d" stroke="#a8761b" strokeWidth="1.2" />
          )),
        )}

      {/* Weather */}
      {kind === 'snow' && dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#fff" opacity="0.85" />)}
      {kind === 'rain' && (
        <g stroke="#a9c7e8" strokeWidth="1.2" opacity="0.6">
          {dots.map((d, i) => <line key={i} x1={d.x} y1={d.y} x2={d.x - 5} y2={d.y + 14} />)}
        </g>
      )}
      {CRYSTALS.has(kind) && (
        <g stroke="#bfefff" strokeWidth="1.4" strokeLinecap="round" opacity="0.8">
          {dots.slice(0, 14).map((d, i) => (
            <g key={i} transform={`translate(${d.x} ${d.y * 0.85}) scale(${0.6 + d.r * 0.3})`}>
              <line x1="-6" y1="0" x2="6" y2="0" />
              <line x1="-3" y1="-5.2" x2="3" y2="5.2" />
              <line x1="-3" y1="5.2" x2="3" y2="-5.2" />
            </g>
          ))}
          <rect y={GROUND - 2} width={W} height="6" fill="#bfefff" opacity="0.35" stroke="none" />
        </g>
      )}
      {LIGHTNING.has(kind) && (
        <polygon points="300,10 270,92 296,92 262,170 340,72 310,72 338,10" fill="#ffe66b" opacity="0.95" />
      )}

      <rect width={W} height={H} fill={`url(#${id}-fade)`} />
    </svg>
  )
}
