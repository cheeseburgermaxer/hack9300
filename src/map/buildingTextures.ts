import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'

// Facade textures for the 3D buildings, drawn on a canvas when the map asks for them,
// so there are no image files. The building's height picks the texture:
// garages and sheds are plain, houses have a few big windows, blocks a grid, towers glass bands.

const HEIGHT: ExpressionSpecification = ['coalesce', ['get', 'render_height'], 6]

// Wall colors taken from what Dobrich really looks like: plastered houses in cream, beige and
// light ochre (some white or pale peach), panel blocks in concrete grey and off-white with a few
// renovated ones in pale yellow, peach or blue, and newer buildings in glass. Each building gets one by its id.
const HOUSE_WALLS = ['#e3d6bd', '#d9c29c', '#cfb48a', '#ece4d4', '#e2c1a8', '#c9b9a0']
const BLOCK_WALLS = ['#c9c6bf', '#dcd8ce', '#b8b5ad', '#e3d3a8', '#e6c3a6', '#b9c7d3', '#d4d0c4']
const TOWER_WALLS = ['#7f97ab', '#8aa2a6', '#9aa3b0']

type Kind = 'house' | 'block' | 'tower'
const VARIANTS: Record<Kind, string[]> = { house: HOUSE_WALLS, block: BLOCK_WALLS, tower: TOWER_WALLS }

const variant = (count: number): ExpressionSpecification => ['to-string', ['%', ['abs', ['to-number', ['id'], 0]], count]]

/** Which texture a building gets: by height for the kind, by id for the color. */
export const textureExpression: ExpressionSpecification = [
  'step', HEIGHT,
  'tex-shed',
  4, ['concat', 'tex-house-', variant(HOUSE_WALLS.length)],
  9, ['concat', 'tex-block-', variant(BLOCK_WALLS.length)],
  26, ['concat', 'tex-tower-', variant(TOWER_WALLS.length)],
]

/** Roof colors: red clay tiles on houses, light grey flat roofs on blocks. */
export const roofColor: ExpressionSpecification = ['step', HEIGHT, '#7a7d80', 4, '#a65a43', 9, '#8e8f8c', 26, '#7d8186']

interface Spec {
  size: number
  wall: string
  cols: number
  rows: number
  win: { w: number; h: number }
  /** Horizontal band between floors (towers) */
  band?: string
  glass?: boolean
}

function specFor(name: string): Spec | null {
  if (name === 'tex-shed') return { size: 16, wall: '#7d8592', cols: 0, rows: 0, win: { w: 0, h: 0 } }
  const m = /^tex-(house|block|tower)-(\d+)$/.exec(name)
  if (!m) return null
  const kind = m[1] as Kind
  const wall = VARIANTS[kind][Number(m[2])]
  if (!wall) return null
  if (kind === 'house') return { size: 32, wall, cols: 2, rows: 2, win: { w: 0.42, h: 0.42 } }
  if (kind === 'block') return { size: 32, wall, cols: 4, rows: 4, win: { w: 0.5, h: 0.42 } }
  return { size: 32, wall, cols: 4, rows: 5, win: { w: 0.8, h: 0.52 }, band: shade(wall, -0.25), glass: true }
}

/** Makes a hex color lighter (amount > 0) or darker (amount < 0). */
function shade(hex: string, amount: number) {
  const n = Number.parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)
  const r = mix(n >> 16), g = mix((n >> 8) & 255), b = mix(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

/** Lit windows: more of them in the evening and at night (Dobrich time). */
function litShare() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Sofia' }).format(new Date()))
  if (hour >= 17 || hour < 7) return 0.4
  return 0.05
}

function draw(name: string) {
  const s = specFor(name)
  if (!s) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = s.size
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = s.wall
  g.fillRect(0, 0, s.size, s.size)
  if (!s.cols) {
    // Plain wall with a faint panel line.
    g.fillStyle = 'rgba(255,255,255,0.12)'
    g.fillRect(0, s.size / 2, s.size, 1)
    return g.getImageData(0, 0, s.size, s.size)
  }
  const lit = litShare()
  const cw = s.size / s.cols
  const rh = s.size / s.rows
  // Same "random" windows every time, so textures don't flicker between loads.
  let seed = [...name].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7) % 2147483647 || 1
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let r = 0; r < s.rows; r++) {
    if (s.band) {
      g.fillStyle = s.band
      g.fillRect(0, r * rh + rh * 0.84, s.size, rh * 0.16)
    } else {
      // A slightly darker floor line between storeys.
      g.fillStyle = shade(s.wall, -0.12)
      g.fillRect(0, r * rh + rh - 1, s.size, 1)
    }
    for (let c = 0; c < s.cols; c++) {
      const x = c * cw + (cw * (1 - s.win.w)) / 2
      const y = r * rh + rh * 0.22
      const w = cw * s.win.w
      const h = rh * s.win.h
      const on = rand() < lit
      // White PVC frame, then the glass: dark with a sky reflection on top, or warm light at night.
      g.fillStyle = '#f2f2ee'
      g.fillRect(x - 0.6, y - 0.6, w + 1.2, h + 1.2)
      if (on) {
        g.fillStyle = rand() < 0.5 ? '#ffd27a' : '#ffe6a6'
        g.fillRect(x, y, w, h)
      } else {
        const glass = g.createLinearGradient(0, y, 0, y + h)
        glass.addColorStop(0, s.glass ? '#a9c9de' : '#6f879c')
        glass.addColorStop(1, s.glass ? '#4f7189' : '#2c3a48')
        g.fillStyle = glass
        g.fillRect(x, y, w, h)
      }
      // Balcony slab or sill under each window.
      g.fillStyle = 'rgba(0,0,0,0.18)'
      g.fillRect(x - 1, y + h + 0.6, w + 2, 1)
    }
  }
  return g.getImageData(0, 0, s.size, s.size)
}

/** Lets the map create a texture the first time a layer needs it. */
export function provideTextures(map: MapLibreMap) {
  map.on('styleimagemissing', (e) => {
    const id = e.id
    if (!id.startsWith('tex-') || map.hasImage(id)) return
    const image = draw(id)
    if (image) map.addImage(id, image)
  })
}
