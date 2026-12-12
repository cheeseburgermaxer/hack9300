import { useMemo, type CSSProperties } from 'react'

// The title screen's horizon: a night town like Dobrich, drawn as one SVG, no images.
// Back to front: hazy far blocks; panel blocks ("блокове") with balconies, lit stairwells,
// antennas, dishes and water tanks, and old houses with smoking chimneys; then the landmarks –
// a floodlit Orthodox church, a clock tower that shows the real time, a hotel with a neon
// sign, a pharmacy cross and a lattice TV mast with aviation lights; and the street, with
// lamps and cars drawing light trails. Windows switch on and off; a few glow with television.

const W = 1600
const H = 460
const GROUND = 426

type Tone = 'warm' | 'pale' | 'amber' | 'dim' | 'stair'

interface Win {
  x: number
  y: number
  w: number
  h: number
  tone: Tone
  /** Twinkle group 0–5; -1 stays on */
  group: number
}

interface Tv {
  x: number
  y: number
  w: number
  h: number
  delay: number
}

interface Point {
  x: number
  y: number
  delay: number
  /** Radius, for beacons */
  r?: number
}

const r = (n: number) => Math.round(n * 10) / 10
const rect = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}z`
/** A window with a round top */
const arch = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y + h)}v${r(-(h - w / 2))}a${r(w / 2)} ${r(w / 2)} 0 0 1 ${r(w)} 0v${r(h - w / 2)}z`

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

// Where the landmarks stand (viewBox x). The left third sits under the menu, so they are on the right.
const CHURCH = 930
const PHARMACY = 1046
const TOWER = 1196
const HOTEL = 1298
const HOTEL_W = 101
const HOTEL_TOP = GROUND - 271
const PHARMACY_TOP = GROUND - 94
const MAST = 1508
const MAST_TOP = GROUND - 312
const VIEW = `0 0 ${W} ${H}`

/** Aviation lights on the hotel roof and up the mast */
const LANDMARK_BEACONS: Point[] = [
  { x: HOTEL + 4, y: HOTEL_TOP - 2, r: 2, delay: 0 },
  { x: HOTEL + HOTEL_W - 4, y: HOTEL_TOP - 2, r: 2, delay: -1.1 },
  { x: MAST, y: MAST_TOP - 34, r: 3.2, delay: 0 },
  { x: MAST - 9, y: GROUND - 240, r: 2.4, delay: -0.7 },
  { x: MAST + 9, y: GROUND - 240, r: 2.4, delay: -0.7 },
  { x: MAST - 13, y: GROUND - 150, r: 2.4, delay: -1.4 },
  { x: MAST + 13, y: GROUND - 150, r: 2.4, delay: -1.4 },
]

function town() {
  const rand = seeded(9300)
  const far: string[] = []
  const farWins: Win[] = []
  const mid: string[] = []
  const balconies: string[] = []
  const rims: string[] = []
  const rigging: string[] = []
  const wins: Win[] = []
  const tvs: Tv[] = []
  const beacons: Point[] = []
  const puffs: Point[] = []

  const light = (x: number, y: number, w: number, h: number) => {
    const p = rand()
    if (p > 0.91) {
      tvs.push({ x, y, w, h, delay: -rand() * 4 })
      return
    }
    const tone: Tone = p < 0.42 ? 'warm' : p < 0.62 ? 'pale' : p < 0.8 ? 'amber' : 'dim'
    wins.push({ x, y, w, h, tone, group: rand() < 0.78 ? -1 : Math.floor(rand() * 6) })
  }

  // Far: low, hazy blocks along the whole horizon, a window here and there.
  for (let x = -20; x < W + 20;) {
    const w = 40 + rand() * 80
    const h = 60 + rand() * 100
    far.push(rect(x, GROUND - h, w, h + 40))
    if (rand() < 0.3) rigging.push(`M${r(x + w * 0.5)} ${r(GROUND - h)}v${r(-10 - rand() * 18)}`)
    for (let wy = GROUND - h + 8; wy < GROUND - 12; wy += 11) {
      for (let wx = x + 5; wx < x + w - 6; wx += 9) {
        if (rand() < 0.08) farWins.push({ x: wx, y: wy, w: 3, h: 4, tone: 'pale', group: -1 })
      }
    }
    x += w + rand() * 4
  }

  // Middle: panel blocks and rows of old houses.
  for (let x = 90; x < W + 20;) {
    if (rand() < 0.64) {
      const floors = 6 + Math.floor(rand() * 10)
      const cols = 4 + Math.floor(rand() * 7)
      const w = cols * 13 + 10
      const h = floors * 15 + 16
      const top = GROUND - h
      mid.push(rect(x, top, w, h + 40))
      // Moonlight catches the right edge and the roof line
      rims.push(rect(x + w - 2.5, top, 2.5, h), rect(x, top, w, 1.2))
      const stair = cols >= 6 && rand() < 0.6 ? Math.floor(cols / 2) : -1
      const balcony = rand() < 0.55
      for (let f = 0; f < floors; f++) {
        const fy = top + 10 + f * 15
        if (balcony) balconies.push(rect(x + 3, fy + 10, w - 6, 1.6))
        for (let c = 0; c < cols; c++) {
          const cx = x + 7 + c * 13
          if (c === stair) {
            // The stairwell: a column of small, cold landing lights
            if (rand() < 0.8) wins.push({ x: cx + 1.5, y: fy, w: 4, h: 9, tone: 'stair', group: -1 })
            continue
          }
          if (rand() < 0.36) light(cx, fy, 7, 8)
        }
      }
      // On the roof: a lift room, antennas, a dish, a water tank
      if (rand() < 0.5) mid.push(rect(x + w * (0.2 + rand() * 0.4), top - 9, 14 + rand() * 12, 9))
      if (rand() < 0.55) {
        const ax = x + 6 + rand() * (w - 12)
        const ah = 16 + rand() * 16
        rigging.push(`M${r(ax)} ${r(top)}v${r(-ah)}M${r(ax - 6)} ${r(top - ah + 5)}h12M${r(ax - 4)} ${r(top - ah + 10)}h8`)
      }
      if (rand() < 0.4) {
        const dx = x + 8 + rand() * (w - 22)
        rigging.push(`M${r(dx)} ${r(top - 1)}a7 7 0 0 1 10 -8M${r(dx + 5)} ${r(top - 4)}l4 -4`)
      }
      if (rand() < 0.22) {
        const tx = x + w - 24
        mid.push(rect(tx, top - 17, 15, 10))
        rigging.push(`M${r(tx + 2)} ${r(top - 7)}v7M${r(tx + 13)} ${r(top - 7)}v7`)
      }
      if (h > 180) beacons.push({ x: x + w / 2, y: top - 4, delay: -rand() * 2.2 })
      x += w + 6 + rand() * 16
    } else {
      const n = 2 + Math.floor(rand() * 3)
      for (let i = 0; i < n; i++) {
        const w = 34 + rand() * 18
        const h = 24 + rand() * 14
        const roof = 14 + rand() * 8
        mid.push(`M${r(x)} ${r(GROUND - h)}l${r(w / 2)} ${r(-roof)}l${r(w / 2)} ${r(roof)}v${r(h + 40)}h${r(-w)}z`)
        rims.push(`M${r(x + w / 2)} ${r(GROUND - h - roof)}l${r(w / 2)} ${r(roof)}l-1.6 0.8l${r(-w / 2 + 1.6)} ${r(-roof + 1)}z`)
        if (rand() < 0.55) {
          const cx = x + w * 0.66
          const cy = GROUND - h - roof * 0.42
          mid.push(rect(cx, cy - 10, 5, 14))
          if (x > 760 && puffs.length < 5) puffs.push({ x: cx + 2.5, y: cy - 11, delay: -rand() * 7 })
        }
        if (rand() < 0.75) wins.push({ x: x + w * 0.2, y: GROUND - h + 8, w: 7, h: 8, tone: 'warm', group: Math.floor(rand() * 6) })
        if (rand() < 0.5) wins.push({ x: x + w * 0.6, y: GROUND - h + 8, w: 7, h: 8, tone: 'amber', group: -1 })
        x += w + 3
      }
      x += 10 + rand() * 16
    }
  }

  return { far, farWins, mid, balconies, rims, rigging, wins, tvs, beacons, puffs }
}

/** The hotel's lit windows, from their own seed so they never shift when the town changes. */
function hotelWindows() {
  const rand = seeded(42)
  const list: Win[] = []
  const tvs: Tv[] = []
  const top = GROUND - 271
  for (let f = 0; f < 17; f++) {
    for (let c = 0; c < 7; c++) {
      const p = rand()
      const x = HOTEL + 7 + c * 13
      const y = top + 12 + f * 15
      if (p < 0.05) tvs.push({ x, y, w: 7, h: 8, delay: -rand() * 4 })
      else if (p < 0.48) list.push({ x, y, w: 7, h: 8, tone: p < 0.3 ? 'pale' : 'warm', group: rand() < 0.85 ? -1 : Math.floor(rand() * 6) })
    }
  }
  return { list, tvs }
}

/** Where the clock's hands point right now, in degrees */
function clockAngles() {
  const d = new Date()
  const minutes = d.getMinutes() + d.getSeconds() / 60
  return { hour: ((d.getHours() % 12) + minutes / 60) * 30, minute: minutes * 6 }
}

// Cars on two lanes: headlights heading west, tail lights heading east.
const CARS: { dir: 'west' | 'east'; dur: number; delay: number }[] = [
  { dir: 'west', dur: 9, delay: -1 },
  { dir: 'west', dur: 13, delay: -7 },
  { dir: 'west', dur: 11, delay: -4.5 },
  { dir: 'west', dur: 16, delay: -12 },
  { dir: 'east', dur: 10, delay: -2 },
  { dir: 'east', dur: 14, delay: -9 },
  { dir: 'east', dur: 12, delay: -5.5 },
]

const LAMPS = Array.from({ length: 16 }, (_, i) => 560 + i * 66)

/** The night town along the bottom of the title screen. */
export function MenuSkyline() {
  const t = useMemo(() => town(), [])
  const hotel = useMemo(() => hotelWindows(), [])
  const clock = useMemo(() => clockAngles(), [])

  return (
    <>
      <div className="nx-moon" aria-hidden />
      {/* A plane crossing high over the town, its lights blinking */}
      <div className="nx-plane" aria-hidden />
      {/* Premiere-night searchlights, sweeping up from behind the town */}
      <div className="nx-beams" aria-hidden>
        <span className="nx-beam nx-beam-a" />
        <span className="nx-beam nx-beam-b" />
        <span className="nx-beam nx-beam-c" />
      </div>
      {/* Low clouds: dark against the sky, lit up where a searchlight or the moon catches them */}
      <div className="nx-clouds" aria-hidden>
        <i className="nx-cloud-far" />
        <i className="nx-cloud-near" />
      </div>
      {/* Three stacked layers, so what moves every frame never makes the browser redraw the rest:
          the town itself (with its glowing, filtered windows) only changes when a window or a
          television flicks; smoke, beacons and signs pulse on their own layer; the cars on theirs. */}
      <div className="nx-skyline" aria-hidden>
        <svg viewBox={VIEW} preserveAspectRatio="xMaxYMax slice" focusable="false">
          <Defs />
          <rect x="0" y={GROUND - 260} width={W} height="300" fill="url(#nx-sky-glow)" />

          {/* Far */}
          <path d={t.far.join('')} fill="url(#nx-far)" />
          <Windows list={t.farWins} className="nx-far-windows" />
          <rect x="0" y={GROUND - 90} width={W} height="90" fill="url(#nx-haze)" />

          {/* Middle */}
          <path d={t.rigging.join('')} className="nx-rigging" />
          <path d={t.mid.join('')} fill="url(#nx-mid)" />
          <path d={t.balconies.join('')} fill="#18203a" />
          <path d={t.rims.join('')} className="nx-rim" />
          <Windows list={t.wins} />
          <Tvs list={t.tvs} />

          {/* Landmarks */}
          <Church />
          <Pharmacy />
          <ClockTower hour={clock.hour} minute={clock.minute} />
          <Hotel windows={hotel.list} tvs={hotel.tvs} />
          <Mast />

          <Street />
        </svg>
        {/* What changes every frame (smoke, beacons) has no blur filter and a layer of its own, so
            the glowing neon signs below are only redrawn when they themselves flick. */}
        <svg viewBox={VIEW} preserveAspectRatio="xMaxYMax slice" focusable="false" className="nx-sky-layer nx-sky-live">
          {t.puffs.map((p, i) => (
            <g key={i}>
              {[0, 1, 2].map((k) => (
                <circle key={k} cx={p.x} cy={p.y} r="5" className="nx-puff" style={{ animationDelay: `${p.delay - k * 2.3}s` }} />
              ))}
            </g>
          ))}
          {[...t.beacons, ...LANDMARK_BEACONS].map((b, i) => (
            <Beacon key={i} {...b} />
          ))}
        </svg>
        <svg viewBox={VIEW} preserveAspectRatio="xMaxYMax slice" focusable="false" className="nx-sky-layer nx-sky-signs">
          <PharmacyCross />
          <HotelSign />
          <circle cx={MAST} cy={MAST_TOP - 34} r="1.6" className="nx-strobe" />
        </svg>
        <svg viewBox={VIEW} preserveAspectRatio="xMaxYMax slice" focusable="false" className="nx-sky-layer">
          <Cars />
        </svg>
      </div>
      {/* Warm haze rolling through the streets */}
      <div className="nx-fog" aria-hidden>
        <i />
        <i />
      </div>
    </>
  )
}

function Defs() {
  return (
    <defs>
      <linearGradient id="nx-sky-glow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff9a4a" stopOpacity="0" />
        <stop offset="0.75" stopColor="#ff9a4a" stopOpacity="0.16" />
        <stop offset="1" stopColor="#ffb35c" stopOpacity="0.32" />
      </linearGradient>
      <linearGradient id="nx-far" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1d2744" />
        <stop offset="1" stopColor="#151c33" />
      </linearGradient>
      <linearGradient id="nx-haze" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3a3550" stopOpacity="0" />
        <stop offset="1" stopColor="#5a4040" stopOpacity="0.55" />
      </linearGradient>
      <linearGradient id="nx-mid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0d1428" />
        <stop offset="0.7" stopColor="#080c1b" />
        <stop offset="1" stopColor="#100d15" />
      </linearGradient>
      <linearGradient id="nx-front" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#0d1324" />
        <stop offset="1" stopColor="#05060b" />
      </linearGradient>
      {/* Floodlights from below: warm at the foot, back to night at the top */}
      <linearGradient id="nx-flood" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#7a4e2a" />
        <stop offset="0.35" stopColor="#3b2a2a" />
        <stop offset="0.75" stopColor="#151a2c" />
        <stop offset="1" stopColor="#0d1222" />
      </linearGradient>
      <radialGradient id="nx-flood-glow">
        <stop offset="0" stopColor="#ffb35c" stopOpacity="0.5" />
        <stop offset="1" stopColor="#ffb35c" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-lamp">
        <stop offset="0" stopColor="#ffe6b0" stopOpacity="0.95" />
        <stop offset="0.3" stopColor="#ffc070" stopOpacity="0.35" />
        <stop offset="1" stopColor="#ffb060" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-pool">
        <stop offset="0" stopColor="#ffc47a" stopOpacity="0.4" />
        <stop offset="1" stopColor="#ffc47a" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-puff-fill">
        <stop offset="0" stopColor="#b9c2d8" stopOpacity="0.5" />
        <stop offset="1" stopColor="#b9c2d8" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-neon-spill">
        <stop offset="0" stopColor="#5fe6ff" stopOpacity="0.35" />
        <stop offset="1" stopColor="#5fe6ff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-green-spill">
        <stop offset="0" stopColor="#4dff8a" stopOpacity="0.35" />
        <stop offset="1" stopColor="#4dff8a" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="nx-trail-head" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fffaf0" stopOpacity="0.95" />
        <stop offset="1" stopColor="#ffe9c0" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="nx-trail-tail" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#ff3b2e" stopOpacity="0" />
        <stop offset="1" stopColor="#ff4a3a" stopOpacity="0.95" />
      </linearGradient>
      {/* Soft halos drawn as gradients: blur filters would be redrawn on every frame of an animation */}
      <radialGradient id="nx-beacon-halo">
        <stop offset="0" stopColor="#ff4d3d" stopOpacity="0.75" />
        <stop offset="0.35" stopColor="#ff4d3d" stopOpacity="0.3" />
        <stop offset="1" stopColor="#ff4d3d" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-headlight-halo">
        <stop offset="0" stopColor="#fff4dc" stopOpacity="0.9" />
        <stop offset="0.4" stopColor="#fff4dc" stopOpacity="0.3" />
        <stop offset="1" stopColor="#fff4dc" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="nx-taillight-halo">
        <stop offset="0" stopColor="#ff3b2e" stopOpacity="0.9" />
        <stop offset="0.4" stopColor="#ff3b2e" stopOpacity="0.3" />
        <stop offset="1" stopColor="#ff3b2e" stopOpacity="0" />
      </radialGradient>
      <filter id="nx-neon-glow"x="-30%" y="-80%" width="160%" height="260%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  )
}

const winRect = (l: Win, i: number) => <rect key={i} x={r(l.x)} y={r(l.y)} width={l.w} height={l.h} rx="0.8" className={`nx-win nx-t-${l.tone}`} />

/** Lit windows. Those that switch on and off share one animated group per twinkle group:
 *  a handful of animations instead of one per window, each costing style work every frame. */
function Windows({ list, className = 'nx-windows' }: { list: Win[]; className?: string }) {
  return (
    <g className={className}>
      {list.filter((l) => l.group < 0).map(winRect)}
      {[0, 1, 2, 3, 4, 5].map((group) => {
        const lights = list.filter((l) => l.group === group)
        return lights.length ? <g key={group} className={`nx-win-${group}`}>{lights.map(winRect)}</g> : null
      })}
    </g>
  )
}

/** Televisions change picture in step with one of a few neighbours, for the same reason */
const TV_CHANNELS = 4

/** Windows lit by a television: a cold light that jumps with the picture */
function Tvs({ list }: { list: Tv[] }) {
  return (
    <g>
      {Array.from({ length: TV_CHANNELS }, (_, channel) => {
        const sets = list.filter((_, i) => i % TV_CHANNELS === channel)
        return sets.length ? (
          <g key={channel} className="nx-tv" style={{ animationDelay: `${r((-channel * 1.7) / TV_CHANNELS - 0.3)}s` }}>
            {sets.map((tv, i) => <rect key={i} x={r(tv.x)} y={r(tv.y)} width={tv.w} height={tv.h} rx="0.8" />)}
          </g>
        ) : null
      })}
    </g>
  )
}

/** A floodlit Orthodox church: a big onion dome on a drum, two small bell towers, gold crosses. */
function Church() {
  const cx = CHURCH
  const G = GROUND
  const dome = (left: number, right: number, base: number, peak: number) => {
    const mid = (left + right) / 2
    const half = (right - left) / 2
    return `M${left} ${base}C${left - half * 0.15} ${base - (base - peak) * 0.55} ${mid - half * 0.55} ${peak + (base - peak) * 0.25} ${mid} ${peak}C${mid + half * 0.55} ${peak + (base - peak) * 0.25} ${right + half * 0.15} ${base - (base - peak) * 0.55} ${right} ${base}z`
  }
  const body = [
    rect(cx - 50, G - 80, 100, 120),
    rect(cx - 64, G - 118, 22, 158),
    rect(cx + 42, G - 118, 22, 158),
    dome(cx - 66, cx - 40, G - 118, G - 146),
    dome(cx + 40, cx + 66, G - 118, G - 146),
    rect(cx - 25, G - 108, 50, 30),
    dome(cx - 30, cx + 30, G - 108, G - 162),
    `M${cx - 54} ${G - 80}L${cx} ${G - 98}L${cx + 54} ${G - 80}z`,
  ].join('')
  const crosses = [
    rect(cx - 1.5, G - 186, 3, 26), rect(cx - 8, G - 178, 16, 2.6), rect(cx - 5, G - 170, 10, 2),
    rect(cx - 54, G - 160, 2.4, 15), rect(cx - 58, G - 155, 10, 2),
    rect(cx + 51.6, G - 160, 2.4, 15), rect(cx + 48, G - 155, 10, 2),
  ].join('')
  const glass = [
    arch(cx - 33, G - 62, 9, 30), arch(cx - 6, G - 70, 12, 40), arch(cx + 24, G - 62, 9, 30),
    arch(cx - 16, G - 100, 6, 14), arch(cx - 3, G - 100, 6, 14), arch(cx + 10, G - 100, 6, 14),
    arch(cx - 56.5, G - 108, 7, 16), arch(cx + 49.5, G - 108, 7, 16),
  ].join('')
  return (
    <g>
      <ellipse cx={cx} cy={G - 10} rx="110" ry="70" fill="url(#nx-flood-glow)" className="nx-flood" />
      <path d={body} fill="url(#nx-flood)" />
      <path d={glass} className="nx-church-glass" />
      <path d={crosses} className="nx-gold" />
    </g>
  )
}

/** A low block with a green pharmacy cross on its roof */
function Pharmacy() {
  const x = PHARMACY
  const top = PHARMACY_TOP
  const lit = [[0, 0], [2, 0], [1, 1], [3, 1], [0, 2], [1, 3], [3, 3], [2, 4]]
  return (
    <g>
      <path d={rect(x, top, 62, 140)} fill="url(#nx-front)" />
      <path d={rect(x + 59.5, top, 2.5, 94)} className="nx-rim" />
      <Windows list={lit.map(([c, f]) => ({ x: x + 7 + c * 13, y: top + 12 + f * 15, w: 7, h: 8, tone: 'warm', group: -1 }))} />
      <ellipse cx={x + 31} cy={top - 12} rx="34" ry="24" fill="url(#nx-green-spill)" />
      <path d={`M${x + 31} ${top - 4}v4`} className="nx-rigging" />
    </g>
  )
}

/** The pharmacy's green cross, pulsing on the animated layer */
function PharmacyCross() {
  const x = PHARMACY
  const top = PHARMACY_TOP
  return <path d={`${rect(x + 28, top - 22, 6, 18)}${rect(x + 22, top - 16, 18, 6)}`} className="nx-cross" />
}

/** A red aviation light with a soft halo; only its opacity animates. */
function Beacon({ x, y, r: radius = 2.2, delay }: Point) {
  return (
    <g className="nx-beacon" style={delay ? { animationDelay: `${delay}s` } : undefined}>
      <circle cx={x} cy={y} r={radius * 3.2} fill="url(#nx-beacon-halo)" />
      <circle cx={x} cy={y} r={radius} />
    </g>
  )
}

/** The clock tower; its clock shows the time it is now and keeps going */
function ClockTower({ hour, minute }: { hour: number; minute: number }) {
  const cx = TOWER
  const G = GROUND
  const cy = G - 170
  const shape = [
    rect(cx - 17, G - 206, 34, 250),
    rect(cx - 21, G - 216, 42, 10),
    `M${cx - 21} ${G - 216}L${cx} ${G - 266}L${cx + 21} ${G - 216}z`,
    rect(cx - 1, G - 282, 2, 18),
  ].join('')
  const hand = (angle: number, length: number, width: number, period: number) => (
    <line
      x1={cx}
      y1={cy}
      x2={cx}
      y2={cy - length}
      className="nx-hand"
      strokeWidth={width}
      style={{ '--a': `${r(angle)}deg`, '--period': `${period}s`, transformOrigin: `${cx}px ${cy}px` } as CSSProperties}
    />
  )
  return (
    <g>
      <path d={shape} fill="url(#nx-front)" />
      <path d={`${rect(cx + 14.5, G - 206, 2.5, 206)}${rect(cx + 18.5, G - 216, 2.5, 10)}`} className="nx-rim" />
      <path d={`${arch(cx - 11, G - 202, 8, 16)}${arch(cx + 3, G - 202, 8, 16)}`} className="nx-church-glass" />
      <path d={`${rect(cx - 2, G - 140, 4, 9)}${rect(cx - 2, G - 112, 4, 9)}${rect(cx - 2, G - 84, 4, 9)}`} className="nx-win nx-t-dim" />
      <circle cx={cx} cy={cy} r="12" className="nx-clock" />
      {[0, 90, 180, 270].map((a) => (
        <circle key={a} cx={r(cx + Math.sin((a * Math.PI) / 180) * 9.2)} cy={r(cy - Math.cos((a * Math.PI) / 180) * 9.2)} r="0.9" className="nx-clock-tick" />
      ))}
      {hand(hour, 6, 1.8, 43200)}
      {hand(minute, 9.5, 1.2, 3600)}
      <circle cx={cx} cy={cy} r="1.2" className="nx-clock-tick" />
    </g>
  )
}

/** A tall block with a neon "ДОБРИЧ" on its roof */
function Hotel({ windows, tvs }: { windows: Win[]; tvs: Tv[] }) {
  const x = HOTEL
  const w = HOTEL_W
  const top = HOTEL_TOP
  return (
    <g>
      <ellipse cx={x + w / 2} cy={top - 20} rx="80" ry="42" fill="url(#nx-neon-spill)" />
      <path d={`${rect(x, top, w, 320)}${rect(x + 14, top - 8, 30, 8)}`} fill="url(#nx-front)" />
      <path d={`${rect(x + w - 2.5, top, 2.5, 271)}${rect(x, top, w, 1.2)}`} className="nx-rim" />
      {/* Sign frame */}
      <path d={`M${x + 18} ${top}v-14M${x + w - 18} ${top}v-14M${x + 10} ${top - 14}h${w - 20}`} className="nx-rigging" />
      <Windows list={windows} />
      <Tvs list={tvs} />
    </g>
  )
}

/** The hotel's neon sign, humming on the animated layer; one letter is on its last legs */
function HotelSign() {
  const letters = [...'ДОБРИЧ']
  return (
    <text x={HOTEL + HOTEL_W / 2} y={HOTEL_TOP - 19} textAnchor="middle" className="nx-neon">
      {letters.map((ch, i) => (
        <tspan key={i} className={i === 3 ? 'nx-neon-bad' : undefined}>{ch}</tspan>
      ))}
    </text>
  )
}

/** A lattice TV mast with aviation lights at three heights */
function Mast() {
  const cx = MAST
  const G = GROUND
  const foot = G + 10
  const topY = MAST_TOP
  const at = (y: number, side: -1 | 1) => cx + side * (22 - (19 * (foot - y)) / (foot - topY))
  const brace: string[] = []
  for (let y = foot; y > topY + 20; y -= 24) {
    const up = y - 24
    brace.push(`M${r(at(y, -1))} ${y}L${r(at(up, 1))} ${up}M${r(at(y, 1))} ${y}L${r(at(up, -1))} ${up}`)
  }
  const platform = (y: number) => `M${r(at(y, -1) - 5)} ${y}H${r(at(y, 1) + 5)}`
  return (
    <g>
      <path d={`M${cx - 22} ${foot}L${cx - 3} ${topY}M${cx + 22} ${foot}L${cx + 3} ${topY}${platform(G - 150)}${platform(G - 240)}M${cx} ${topY}V${topY - 34}`} className="nx-mast" />
      <path d={brace.join('')} className="nx-mast-brace" />
    </g>
  )
}

/** The street: a pavement edge and a row of lamps (the cars drive on a layer of their own) */
function Street() {
  const G = GROUND
  return (
    <g>
      <rect x="0" y={G} width={W} height={H - G} fill="#04060b" />
      <rect x="0" y={G} width={W} height="1.4" fill="#ffb35c" opacity="0.18" />
      <rect x="0" y={G + 16} width={W} height="0.8" fill="#ffe2b0" opacity="0.08" />
      {LAMPS.map((x) => (
        <g key={x}>
          <ellipse cx={x + 7} cy={G + 7} rx="28" ry="6" fill="url(#nx-pool)" />
          <path d={`M${x} ${G}v-30h7`} className="nx-lamp-post" />
          <rect x={x + 4.5} y={G - 31.5} width="5" height="2.2" rx="1" fill="#fff1d0" />
          <circle cx={x + 7} cy={G - 29} r="13" fill="url(#nx-lamp)" />
        </g>
      ))}
    </g>
  )
}

/** Cars drawing light trails along the street */
function Cars() {
  const G = GROUND
  return (
    <>
      {CARS.map((car, i) =>
        car.dir === 'west' ? (
          <g key={i} className="nx-car nx-car-west" style={{ '--dur': `${car.dur}s`, animationDelay: `${car.delay}s` } as CSSProperties}>
            <rect x="0" y={G + 10.6} width="80" height="2.6" rx="1.3" fill="url(#nx-trail-head)" />
            <circle cx="1" cy={G + 11.9} r="6" fill="url(#nx-headlight-halo)" />
            <circle cx="1" cy={G + 11.9} r="2" fill="#fffaf0" />
          </g>
        ) : (
          <g key={i} className="nx-car nx-car-east" style={{ '--dur': `${car.dur}s`, animationDelay: `${car.delay}s` } as CSSProperties}>
            <rect x="-80" y={G + 20.6} width="80" height="2.4" rx="1.2" fill="url(#nx-trail-tail)" />
            <circle cx="-1" cy={G + 21.8} r="5.5" fill="url(#nx-taillight-halo)" />
            <circle cx="-1" cy={G + 21.8} r="1.7" fill="#ff5040" />
          </g>
        ),
      )}
    </>
  )
}
