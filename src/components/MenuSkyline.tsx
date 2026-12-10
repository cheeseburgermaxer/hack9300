import { useMemo } from 'react'

// The title screen's horizon: a night silhouette of a Bulgarian town like Dobrich –
// rows of panel blocks, houses with pitched roofs, a church dome, a clock tower and a
// TV mast – with warm windows that slowly switch on and off. Pure SVG, no images.

const W = 1600
const H = 460
const GROUND = 440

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

interface Shape {
  d: string
  layer: 0 | 1 | 2
}

interface Light {
  x: number
  y: number
  w: number
  h: number
  /** Twinkle group 0–5; -1 stays on, -2 is the clock face */
  group: number
  /** Drawn over the front landmarks */
  front?: boolean
}

function town() {
  const rand = seeded(9300)
  const shapes: Shape[] = []
  const lights: Light[] = []
  const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`

  // Far layer: low, hazy blocks along the whole horizon.
  for (let x = -20; x < W + 20;) {
    const w = 40 + rand() * 70
    const h = 40 + rand() * 70
    shapes.push({ d: rect(x, GROUND - h, w, h + 20), layer: 0 })
    x += w + rand() * 6
  }

  // Middle layer: panel blocks (the city's "блокове") with a grid of windows, and houses.
  for (let x = 120; x < W + 20;) {
    if (rand() < 0.62) {
      const floors = 6 + Math.floor(rand() * 9)
      const cols = 4 + Math.floor(rand() * 7)
      const w = cols * 13 + 10
      const h = floors * 15 + 14
      const top = GROUND - h
      shapes.push({ d: rect(x, top, w, h + 20), layer: 1 })
      // A small roof box on some blocks
      if (rand() < 0.5) shapes.push({ d: rect(x + w * 0.3, top - 8, w * 0.22, 8), layer: 1 })
      for (let f = 0; f < floors; f++) {
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.34) lights.push({ x: x + 7 + c * 13, y: top + 9 + f * 15, w: 7, h: 8, group: rand() < 0.75 ? -1 : Math.floor(rand() * 6) })
        }
      }
      x += w + 6 + rand() * 18
    } else {
      // A row of houses with tiled roofs
      const n = 2 + Math.floor(rand() * 3)
      for (let i = 0; i < n; i++) {
        const w = 34 + rand() * 18
        const h = 24 + rand() * 14
        const roof = 14 + rand() * 8
        shapes.push({ d: `M${x} ${GROUND - h}l${w / 2} ${-roof}l${w / 2} ${roof}v${h + 20}h${-w}z`, layer: 1 })
        if (rand() < 0.7) lights.push({ x: x + w * 0.3, y: GROUND - h + 8, w: 7, h: 8, group: Math.floor(rand() * 6) })
        x += w + 3
      }
      x += 10 + rand() * 16
    }
  }

  // Landmarks in the front layer
  const church = 760
  shapes.push({
    d: `${rect(church - 46, GROUND - 74, 92, 94)}M${church - 34} ${GROUND - 74}a34 34 0 0 1 68 0z${rect(church - 2, GROUND - 140, 4, 34)}${rect(church - 10, GROUND - 128, 20, 3)}${rect(church - 3, GROUND - 112, 6, 6)}`,
    layer: 2,
  })
  lights.push(
    { x: church - 30, y: GROUND - 56, w: 8, h: 18, group: -1, front: true },
    { x: church + 22, y: GROUND - 56, w: 8, h: 18, group: -1, front: true },
    { x: church - 6, y: GROUND - 50, w: 12, h: 24, group: -1, front: true },
  )

  const tower = 1180
  shapes.push({ d: `${rect(tower - 16, GROUND - 190, 32, 210)}M${tower - 20} ${GROUND - 190}l20 -36l20 36z`, layer: 2 })

  const mast = 1450
  shapes.push({ d: `M${mast - 18} ${GROUND + 20}L${mast - 3} ${GROUND - 300}h6L${mast + 18} ${GROUND + 20}z`, layer: 2 })

  return { shapes, lights, clock: { x: tower, y: GROUND - 163 }, mast: { x: mast, y: GROUND - 300 } }
}

/** The night town along the bottom of the title screen. */
export function MenuSkyline() {
  const { shapes, lights, clock, mast } = useMemo(() => town(), [])
  const layers = [0, 1, 2].map((layer) => shapes.filter((s) => s.layer === layer).map((s) => s.d).join(''))
  return (
    <>
      <div className="nx-moon" aria-hidden />
      <div className="nx-skyline" aria-hidden>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMax slice" focusable="false">
          <defs>
            <linearGradient id="nx-sky-glow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff9a4a" stopOpacity="0" />
              <stop offset="0.75" stopColor="#ff9a4a" stopOpacity="0.16" />
              <stop offset="1" stopColor="#ffb35c" stopOpacity="0.3" />
            </linearGradient>
            <linearGradient id="nx-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0c1120" />
              <stop offset="1" stopColor="#05060b" />
            </linearGradient>
          </defs>
          <rect x="0" y={GROUND - 260} width={W} height="280" fill="url(#nx-sky-glow)" />
          <path d={layers[0]} fill="#141a2c" opacity="0.75" />
          <path d={layers[1]} fill="#0d1222" />
          <Windows lights={lights.filter((l) => !l.front)} />
          <path d={layers[2]} fill="url(#nx-front)" />
          <Windows lights={lights.filter((l) => l.front)} />
          <circle cx={clock.x} cy={clock.y} r="9" className="nx-clock" />
          <circle cx={mast.x} cy={mast.y} r="3.5" className="nx-beacon" />
        </svg>
      </div>
    </>
  )
}

function Windows({ lights }: { lights: Light[] }) {
  return (
    <g className="nx-windows">
      {lights.map((l, i) => (
        <rect key={i} x={l.x} y={l.y} width={l.w} height={l.h} rx="1" className={l.group >= 0 ? `nx-win nx-win-${l.group}` : 'nx-win'} />
      ))}
    </g>
  )
}
