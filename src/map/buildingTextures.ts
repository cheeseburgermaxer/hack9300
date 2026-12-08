import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { designOf, HEIGHT } from './heights'

// Facade textures are drawn on demand. They repeat up the whole building, so every
// row is an ordinary storey, with details that vary from one building to the next.


// Dobrich has cream and ochre plaster, weathered concrete panels, and renovated blocks
// in soft yellow, peach and blue. Keep the finishes subdued under the dusk light.
const HOUSE_WALLS = ['#d3c4a8', '#c6b18f', '#bfa17e', '#ddd6c5', '#ccad98', '#bbb09c', '#d0bbb4', '#cebd9c']
const BLOCK_WALLS = ['#b5b2ab', '#cbc7ba', '#a6a6a0', '#cebd99', '#c7ad9c', '#aab8bf', '#bbb8ac', '#a8a2a0', '#b9bbaf']
const TOWER_WALLS = ['#778c9c', '#819596', '#939aa6', '#8a8b91']
const SHUTTERS = ['#596354', '#685447', '#626a73', '#73725c']
const CURTAINS = ['#c2af9c', '#a88f88', '#8e9b91', '#a2a9b5', '#b4aa95']
// After dark the textures carry their own lighting: walls in blue shadow, rooms lit warm.
// (The map's light can only darken a colour, so lit windows have to be painted bright.)
const NIGHT_TINT = '#4a5370'
const ROOM_LIGHTS = ['#ffd38c', '#ffe2ad', '#ffc677', '#ffdca0', '#ffb866', '#d9e4ff']
const FLAT_ROOFS = ['#8f908b', '#7e817f', '#9a968c', '#77797c', '#868a86']
const TILE_ROOFS = ['#8a4f3f', '#94604c', '#7b4838', '#9c5a45']
// Red clay brick, and the yellow and grey brick common on older Dobrich houses.
const BRICKS = ['#9a5640', '#b8946a', '#a8654a', '#c2a27a', '#9b9488', '#b07656', '#a88866']
const GLASS = ['#4f7f9e', '#3f6f73', '#5d7a95', '#46607d']
const FRAMES = ['#3b3f44', '#eae6dc', '#5a4333', '#2c3136']
/** Designs per kind of building; design 0 is the classic one, the others are drawn by drawDesign. */
const DESIGNS = 4

type Kind = 'house' | 'block' | 'tower'
const VARIANTS: Record<Kind, string[]> = { house: HOUSE_WALLS, block: BLOCK_WALLS, tower: TOWER_WALLS }

const variant = (count: number): ExpressionSpecification => ['to-string', ['%', ['abs', ['to-number', ['id'], 0]], count]]

/** Which wall texture a building gets: by height for the kind, by id for the color; lit rooms at night. */
export function wallPattern(night: boolean): ExpressionSpecification {
  const n = night ? '-n' : ''
  return [
    'step', HEIGHT,
    `tex-shed${n}`,
    4, ['concat', 'tex-house-', variant(HOUSE_WALLS.length), '-', designOf(DESIGNS), n],
    9, ['concat', 'tex-block-', variant(BLOCK_WALLS.length), '-', designOf(DESIGNS), n],
    26, ['concat', 'tex-tower-', variant(TOWER_WALLS.length), '-', designOf(DESIGNS), n],
  ]
}

/** The ground floor: shopfronts and entrances under blocks and towers, a stone socle under houses. */
export function plinthPattern(night: boolean): ExpressionSpecification {
  const n = night ? '-n' : ''
  return ['case', ['>=', HEIGHT, 9], ['concat', 'base-shop-', designOf(SHOPFRONTS.length), n], ['concat', 'base-socle-', variant(SOCLES.length), n]]
}

/** Roof textures: clay tiles on low buildings, gravel and membrane on flat roofs. */
export function roofPattern(night: boolean): ExpressionSpecification {
  const n = night ? '-n' : ''
  return [
    'step', HEIGHT,
    ['concat', 'roof-flat-', variant(FLAT_ROOFS.length), n],
    4, ['concat', 'roof-tile-', variant(TILE_ROOFS.length), n],
    9, ['concat', 'roof-flat-', variant(FLAT_ROOFS.length), n],
  ]
}


interface Spec {
  kind: Kind | 'shed'
  design: number
  size: number
  wall: string
  cols: number
  rows: number
  width: number
  height: number
}

function specFor(name: string): Spec | null {
  if (name === 'tex-shed') return { kind: 'shed', design: 0, size: 16, wall: '#858782', cols: 0, rows: 0, width: 0, height: 0 }
  const m = /^tex-(house|block|tower)-(\d+)(?:-(\d+))?$/.exec(name)
  if (!m) return null
  const kind = m[1] as Kind
  const wall = VARIANTS[kind][Number(m[2])]
  const design = Number(m[3] ?? 0) % DESIGNS
  if (!wall) return null
  if (kind === 'house') return { kind, design, size: 32, wall, cols: 2, rows: 2, width: 6, height: 7 }
  if (kind === 'block') return { kind, design, size: 32, wall, cols: 3, rows: 4, width: 4, height: 4 }
  return { kind, design, size: 32, wall, cols: 4, rows: 5, width: 6, height: 4 }
}

/** Makes a hex color lighter (amount > 0) or darker (amount < 0). */
function shade(hex: string, amount: number) {
  const n = Number.parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)
  const r = mix(n >> 16), g = mix((n >> 8) & 255), b = mix(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

function randomFor(name: string) {
  // Seed the details by texture name so every request paints the same wear and fittings.
  let seed = 2_166_136_261
  for (const ch of name) seed = Math.imul(seed ^ ch.charCodeAt(0), 16_777_619)
  return () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
    return seed / 4_294_967_296
  }
}

function drawWall(g: CanvasRenderingContext2D, s: Spec, rand: () => number) {
  g.fillStyle = s.wall
  g.fillRect(0, 0, s.size, s.size)
  if (s.kind === 'tower') return

  // A few faded streaks and fine speckles keep the plaster and concrete from looking flat.
  g.fillStyle = 'rgba(77, 61, 43, 0.07)'
  for (let i = 0; i < 7; i++) {
    g.fillRect(Math.floor(rand() * s.size), Math.floor(rand() * s.size), 1 + Math.floor(rand() * 2), 2 + Math.floor(rand() * 4))
  }
  for (const color of ['rgba(50, 45, 37, 0.065)', 'rgba(255, 246, 225, 0.10)']) {
    g.fillStyle = color
    for (let i = 0; i < s.size * 3; i++) g.fillRect(Math.floor(rand() * s.size), Math.floor(rand() * s.size), 1, 1)
  }
}

function drawWindow(g: CanvasRenderingContext2D, kind: Kind, x: number, y: number, w: number, h: number, on: boolean, rand: () => number) {
  g.fillStyle = kind === 'tower' ? '#566573' : '#908c81'
  g.fillRect(x - 1, y - 1, w + 2, h + 2)
  g.fillStyle = kind === 'tower' ? '#99a5ad' : '#d7d2c4'
  g.fillRect(x - 0.5, y - 0.5, w + 1, h + 1)
  const warm = rand() < 0.5 ? '#e8c993' : '#ffd9a0'
  if (on) {
    g.fillStyle = warm
  } else {
    const glass = g.createLinearGradient(0, y, 0, y + h)
    glass.addColorStop(0, kind === 'tower' ? '#829fba' : '#6c8190')
    glass.addColorStop(1, kind === 'tower' ? '#45617a' : '#37434d')
    g.fillStyle = glass
  }
  g.fillRect(x, y, w, h)

  if (kind !== 'tower' && rand() < 0.82) {
    // Curtains cover a different amount of glass and pick up the room's light.
    const width = w * (0.25 + 0.3 * rand())
    g.globalAlpha = on ? 0.38 : 0.64
    g.fillStyle = CURTAINS[Math.floor(rand() * CURTAINS.length)]
    g.fillRect(rand() < 0.5 ? x : x + w - width, y, width, h)
    g.globalAlpha = 1
  }
  g.fillStyle = on ? 'rgba(90, 71, 54, 0.34)' : 'rgba(212, 219, 218, 0.36)'
  g.fillRect(x + w * 0.5, y, 0.6, h)
}

function drawShutters(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  for (const side of [x - 3, x + w + 1]) {
    g.fillStyle = color
    g.fillRect(side, y, 2, h)
    g.fillStyle = 'rgba(255, 244, 224, 0.22)'
    for (let slat = 1; slat < h; slat += 2) g.fillRect(side, y + slat, 2, 0.6)
  }
}

function drawBalcony(g: CanvasRenderingContext2D, x: number, y: number, w: number, wall: string) {
  // A light slab edge and dark underside give the railing some depth at this scale.
  g.fillStyle = 'rgba(53, 48, 44, 0.27)'
  g.fillRect(x - 1, y + 2, w + 2, 1)
  g.fillStyle = shade(wall, 0.15)
  g.fillRect(x - 1, y + 1, w + 2, 1)
  g.fillStyle = '#5c5b55'
  g.fillRect(x - 1, y - 1, w + 2, 0.7)
  for (let bar = x - 1; bar <= x + w; bar += 2) g.fillRect(bar, y - 0.5, 0.65, 1.8)
}

function drawAirConditioner(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = 'rgba(58, 53, 48, 0.33)'
  g.fillRect(x, y + 1, 2, 2)
  g.fillStyle = '#d1cec0'
  g.fillRect(x, y, 2, 2)
  g.fillStyle = '#747972'
  g.fillRect(x + 0.5, y + 0.5, 1, 1)
}

/** Darkens the whole picture into night: multiplies it by the night tint. */
function nightfall(g: CanvasRenderingContext2D, size: number) {
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = NIGHT_TINT
  g.fillRect(0, 0, size, size)
  g.globalCompositeOperation = 'source-over'
}

/** A lit room: warm light, brighter under the ceiling, a curtain, and a faint halo on the wall. */
function drawLitRoom(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rand: () => number, office: boolean) {
  // Offices in towers are lit cool white; homes warm, now and then the blue of a television.
  const light = office ? (rand() < 0.7 ? '#eef3ff' : '#ffe9c4') : ROOM_LIGHTS[Math.floor(rand() * ROOM_LIGHTS.length)]
  g.fillStyle = 'rgba(255, 186, 110, 0.16)'
  g.fillRect(x - 1, y - 1, w + 2, h + 2)
  const room = g.createLinearGradient(0, y, 0, y + h)
  room.addColorStop(0, light)
  room.addColorStop(1, shade(light, -0.28))
  g.fillStyle = room
  g.fillRect(x, y, w, h)
  if (rand() < 0.6) {
    const width = w * (0.2 + 0.3 * rand())
    g.fillStyle = 'rgba(150, 92, 50, 0.45)'
    g.fillRect(rand() < 0.5 ? x : x + w - width, y, width, h)
  }
  g.fillStyle = 'rgba(70, 45, 25, 0.5)'
  g.fillRect(x + w * 0.5, y, 0.6, h)
}

function drawRoof(name: string) {
  const m = /^roof-(flat|tile)-(\d+)(-n)?$/.exec(name)
  if (!m) return null
  const tile = m[1] === 'tile'
  const base = (tile ? TILE_ROOFS : FLAT_ROOFS)[Number(m[2])]
  if (!base) return null
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) return null
  const rand = randomFor(name.replace(/-n$/, ''))
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  if (tile) {
    // Rows of clay tiles: a dark gap under each row, staggered joints, sun-bleached and mossy ones.
    for (let y = 0; y < size; y += 4) {
      g.fillStyle = shade(base, -0.28)
      g.fillRect(0, y + 3, size, 1)
      g.fillStyle = shade(base, 0.1)
      g.fillRect(0, y, size, 1)
      for (let x = (y / 4) % 2 ? 0 : 2; x < size; x += 4) {
        g.fillStyle = shade(base, -0.18)
        g.fillRect(x, y, 0.7, 3)
        const r = rand()
        if (r < 0.12) {
          g.fillStyle = shade(base, 0.16)
          g.fillRect(x + 0.7, y, 3.3, 3)
        } else if (r < 0.2) {
          g.fillStyle = 'rgba(70, 72, 50, 0.35)'
          g.fillRect(x + 0.7, y + 1, 3.3, 2)
        }
      }
    }
  } else {
    // Bitumen and gravel: speckles, membrane seams, patched repairs, a vent or an air-conditioning unit.
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(40, 40, 38, 0.16)' : 'rgba(255, 252, 240, 0.12)'
      g.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1)
    }
    g.fillStyle = 'rgba(30, 30, 30, 0.12)'
    for (let x = 0; x < size; x += 8) g.fillRect(x, 0, 1, size)
    for (let i = 0; i < 2; i++) {
      g.fillStyle = `rgba(35, 36, 38, ${0.1 + rand() * 0.12})`
      g.fillRect(Math.floor(rand() * 24), Math.floor(rand() * 24), 4 + Math.floor(rand() * 6), 3 + Math.floor(rand() * 5))
    }
    if (rand() < 0.7) {
      const x = 4 + Math.floor(rand() * 22), y = 4 + Math.floor(rand() * 22)
      g.fillStyle = 'rgba(20, 20, 22, 0.4)'
      g.fillRect(x + 1, y + 1, 4, 3)
      g.fillStyle = '#c9c7bf'
      g.fillRect(x, y, 4, 3)
      g.fillStyle = '#8f918d'
      g.fillRect(x + 1, y + 1, 2, 1)
    }
  }
  if (m[3]) nightfall(g, size)
  return g.getImageData(0, 0, size, size)
}

function draw(name: string) {
  if (name.startsWith('roof-')) return drawRoof(name)
  if (name.startsWith('base-')) return drawPlinth(name)
  if (name.startsWith('ground-')) return drawGround(name)
  const night = name.endsWith('-n')
  const plain = night ? name.slice(0, -2) : name
  const s = specFor(plain)
  if (!s) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = s.size
  const g = canvas.getContext('2d')
  if (!g) return null
  // Day and night versions share their seed, so the same building keeps its windows and balconies.
  const rand = randomFor(plain)
  drawWall(g, s, rand)
  if (s.kind === 'shed') {
    g.fillStyle = 'rgba(255, 255, 255, 0.09)'
    g.fillRect(0, s.size / 2, s.size, 1)
    if (night) nightfall(g, s.size)
    return g.getImageData(0, 0, s.size, s.size)
  }

  const nightShare = (s.kind === 'house' ? 0.3 : 0.32) + rand() * 0.22
  const litShare = night ? nightShare : 0
  const litRooms: [number, number, number, number][] = []
  if (s.design > 0) {
    drawDesign(g, s, rand, litShare, litRooms)
    if (night) {
      nightfall(g, s.size)
      for (const [x, y, w, h] of litRooms) drawLitRoom(g, x, y, w, h, rand, s.kind === 'tower')
    }
    return g.getImageData(0, 0, s.size, s.size)
  }
  let remaining = s.cols * s.rows
  let lights = Math.round(remaining * litShare)
  const cw = s.size / s.cols
  const rh = s.size / s.rows
  const shutter = SHUTTERS[Math.floor(rand() * SHUTTERS.length)]
  const balconyColumn = Math.floor(rand() * s.cols)
  const { width: w, height: h } = s
  const house = s.kind === 'house'
  if (s.kind === 'block') {
    g.fillStyle = shade(s.wall, -0.06)
    for (let c = 0; c < s.cols; c++) g.fillRect(Math.round(c * cw), 0, 1, s.size)
  }
  for (let r = 0; r < s.rows; r++) {
    if (s.kind !== 'house') {
      g.fillStyle = shade(s.wall, s.kind === 'tower' ? -0.2 : -0.08)
      g.fillRect(0, Math.round(r * rh), s.size, 1)
    }
    for (let c = 0; c < s.cols; c++) {
      const x = Math.round(c * cw + (cw - w) / 2) + (house ? Math.floor(rand() * 3) - 1 : 0)
      const y = Math.round(r * rh) + (house ? 3 + Math.floor(rand() * 2) : 1)
      // Distribute a fixed number of lit rooms across the tile. The small house tiles
      // still get one lit window at night without turning into solid grids of light.
      const on = rand() * remaining < lights
      remaining--
      if (on) lights--
      const balcony = s.kind === 'block' && (c === balconyColumn || rand() < 0.22)
      if (balcony) {
        g.fillStyle = shade(s.wall, -0.19)
        g.fillRect(x - 2, y - 1, w + 4, h + 2)
      }
      drawWindow(g, s.kind, x, y, w, h, false, rand)
      if (on) litRooms.push([x, y, w, h])
      if (balcony) drawBalcony(g, x, y + h, w, s.wall)
      if (s.kind === 'block' && !balcony && rand() < 0.45) drawAirConditioner(g, x + w + 1, y + h - 1)
      if (!house) continue
      if (rand() < 0.74) drawShutters(g, x, y, w, h, shutter)
      g.fillStyle = shade(s.wall, -0.18)
      g.fillRect(x - 1, y + h + 1, w + 2, 1)
    }
  }
  if (night) {
    nightfall(g, s.size)
    for (const [x, y, lw, lh] of litRooms) drawLitRoom(g, x, y, lw, lh, rand, false)
  }
  return g.getImageData(0, 0, s.size, s.size)
}

/** Lets the map create a texture the first time a layer needs it. */
export function provideTextures(map: MapLibreMap) {
  // The resolver runs before the tile's image request is answered, so facades appear on the
  // very first tiles (the older 'styleimagemissing' event fired too late for them).
  map.setMissingStyleImageResolver((id) => {
    if (!/^(tex|roof|base|ground)-/.test(id) || map.hasImage(id)) return
    const image = draw(id)
    if (image) map.addImage(id, image)
  })
}

// ---------------------------------------------------------------------------------------------
// More designs. Houses: brick, wide windows with flower boxes, renovated with dark frames.
// Blocks: prefab panels with loggias, ribbon windows, brick with paired windows.
// Towers: glass curtain wall, vertical fins, horizontal bands of glass and concrete.

type Rooms = [number, number, number, number][]

/** Decides which windows are lit: the same share as the classic design, spread evenly. */
function lighting(count: number, share: number, rand: () => number) {
  let remaining = count
  let lights = Math.round(count * share)
  return () => {
    const on = rand() * remaining < lights
    remaining--
    if (on) lights--
    return on
  }
}

function glass(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: string, bottom: string) {
  const grad = g.createLinearGradient(0, y, 0, y + h)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  g.fillStyle = grad
  g.fillRect(x, y, w, h)
}

function bricks(g: CanvasRenderingContext2D, size: number, color: string, rand: () => number) {
  g.fillStyle = color
  g.fillRect(0, 0, size, size)
  for (let y = 0; y < size; y += 2) {
    g.fillStyle = 'rgba(225, 214, 196, 0.35)'
    g.fillRect(0, y + 1.4, size, 0.6)
    for (let x = (y / 2) % 2 ? 0 : 2; x < size; x += 4) {
      g.fillStyle = 'rgba(225, 214, 196, 0.3)'
      g.fillRect(x, y, 0.5, 1.4)
      const r = rand()
      if (r < 0.2) {
        g.fillStyle = shade(color, r < 0.1 ? -0.14 : 0.1)
        g.fillRect(x + 0.5, y, 3.5, 1.4)
      }
    }
  }
}

function drawDesign(g: CanvasRenderingContext2D, s: Spec, rand: () => number, share: number, lit: Rooms) {
  const size = s.size
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  if (s.kind === 'house') {
    const lightOn = lighting(4, share, rand)
    const brick = s.design === 1
    if (brick) bricks(g, size, pick(BRICKS), rand)
    const frame = s.design === 3 ? '#3a3d42' : brick ? '#efe9dd' : pick(FRAMES)
    const wide = s.design === 2
    const w = wide ? 10 : s.design === 3 ? 5 : 7
    const h = s.design === 3 ? 10 : wide ? 7 : 8
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const x = Math.round(c * 16 + (16 - w) / 2)
        const y = r * 16 + (s.design === 3 ? 3 : 4)
        g.fillStyle = shade(s.wall, -0.3)
        g.fillRect(x - 1, y - 1, w + 2, h + 2)
        g.fillStyle = frame
        g.fillRect(x - 0.6, y - 0.6, w + 1.2, h + 1.2)
        glass(g, x, y, w, h, '#7e93a0', '#3a4650')
        g.fillStyle = frame
        g.fillRect(x + w / 2 - 0.3, y, 0.6, h)
        if (rand() < 0.7) {
          g.fillStyle = pick(CURTAINS)
          g.globalAlpha = 0.6
          g.fillRect(x, y, w * 0.3, h)
          g.globalAlpha = 1
        }
        // A light stone sill under every window.
        g.fillStyle = shade(s.wall, 0.35)
        g.fillRect(x - 1, y + h + 0.6, w + 2, 1)
        if (wide && rand() < 0.6) {
          // Flower boxes on the sills.
          g.fillStyle = '#4c6a37'
          g.fillRect(x, y + h - 1, w, 1.6)
          for (let i = 0; i < 4; i++) {
            g.fillStyle = pick(['#d8434b', '#f1c440', '#f2f0ea', '#e36aa6'])
            g.fillRect(x + 1 + rand() * (w - 2), y + h - 1.6, 1, 1)
          }
        }
        if (lightOn()) lit.push([x, y, w, h])
      }
    }
    return
  }

  if (s.kind === 'block') {
    const rows = 4, cols = 3, rh = size / rows, cw = size / cols
    const lightOn = lighting(rows * cols, share, rand)
    if (s.design === 3) bricks(g, size, pick(BRICKS), rand)
    if (s.design === 1) {
      // Prefab concrete panels: joints between them, a lighter panel here and there.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.3) {
            g.fillStyle = shade(s.wall, rand() < 0.5 ? 0.08 : -0.06)
            g.fillRect(c * cw, r * rh, cw, rh)
          }
        }
      }
      g.fillStyle = shade(s.wall, -0.25)
      for (let r = 0; r < rows; r++) g.fillRect(0, Math.round(r * rh), size, 0.7)
      for (let c = 0; c < cols; c++) g.fillRect(Math.round(c * cw), 0, 0.7, size)
    }
    const loggia = Math.floor(rand() * cols)
    for (let r = 0; r < rows; r++) {
      const y = Math.round(r * rh)
      if (s.design === 2) {
        // A ribbon of windows across the whole floor.
        g.fillStyle = shade(s.wall, -0.32)
        g.fillRect(0, y + 1.4, size, 4.2)
        glass(g, 0, y + 1.8, size, 3.4, '#7d97a6', '#3c4954')
        g.fillStyle = '#d9d6cc'
        for (let x = 0; x < size; x += 4) g.fillRect(x, y + 1.8, 0.6, 3.4)
        for (let c = 0; c < cols; c++) if (lightOn()) lit.push([Math.round(c * cw) + 1, y + 2, Math.round(cw) - 2, 3])
        continue
      }
      for (let c = 0; c < cols; c++) {
        const x0 = Math.round(c * cw)
        if (s.design === 1 && c === loggia) {
          // A loggia: a dark recess with a solid concrete parapet across its lower half.
          g.fillStyle = '#2f3236'
          g.fillRect(x0 + 1, y + 1, Math.round(cw) - 2, rh - 2)
          glass(g, x0 + 2, y + 1.6, Math.round(cw) - 4, 2.6, '#6c808c', '#3b4650')
          g.fillStyle = shade(s.wall, 0.12)
          g.fillRect(x0 + 1, y + 4.4, Math.round(cw) - 2, 3)
          if (rand() < 0.4) {
            g.fillStyle = pick(['#c94f3e', '#e7d9b0', '#5b7f4a'])
            g.fillRect(x0 + 2 + rand() * 4, y + 3.6, 2, 0.8)
          }
          if (lightOn()) lit.push([x0 + 2, y + 1.6, Math.round(cw) - 4, 2.6])
          continue
        }
        const paired = s.design === 3
        const w = paired ? 3 : 5, h = 4
        const xs = paired ? [x0 + 2, x0 + 6] : [x0 + Math.round((cw - w) / 2)]
        const on = lightOn()
        for (const x of xs) {
          g.fillStyle = paired ? '#efe9dd' : shade(s.wall, -0.3)
          g.fillRect(x - 0.6, y + 1.4, w + 1.2, h + 1.2)
          glass(g, x, y + 2, w, h, '#78909e', '#36424c')
          if (on) lit.push([x, y + 2, w, h])
        }
      }
    }
    return
  }

  // Towers
  const rows = 5, cols = 4, rh = size / rows, cw = size / cols
  const lightOn = lighting(rows * cols, share, rand)
  if (s.design === 1) {
    // A curtain wall of tinted glass, with a soft diagonal reflection of the sky.
    const tint = GLASS[Math.floor(rand() * GLASS.length)]
    glass(g, 0, 0, size, size, shade(tint, 0.25), shade(tint, -0.25))
    const sheen = g.createLinearGradient(0, 0, size, size)
    sheen.addColorStop(0.3, 'rgba(255, 255, 255, 0)')
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.18)')
    sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0)')
    g.fillStyle = sheen
    g.fillRect(0, 0, size, size)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() < 0.15) {
          g.fillStyle = 'rgba(20, 30, 40, 0.18)'
          g.fillRect(c * cw, r * rh, cw, rh)
        }
        if (lightOn()) lit.push([Math.round(c * cw) + 0.6, Math.round(r * rh) + 0.6, Math.round(cw) - 1.2, Math.round(rh) - 1.2])
      }
    }
    g.fillStyle = 'rgba(210, 222, 230, 0.55)'
    for (let r = 0; r < rows; r++) g.fillRect(0, Math.round(r * rh), size, 0.6)
    for (let c = 0; c < cols; c++) g.fillRect(Math.round(c * cw), 0, 0.6, size)
    return
  }
  for (let r = 0; r < rows; r++) {
    const y = Math.round(r * rh)
    if (s.design === 3) {
      // Bands: concrete spandrel, then dark glass across the floor.
      glass(g, 0, y + 1.6, size, rh - 1.6, '#5c7286', '#2d3a46')
      g.fillStyle = 'rgba(200, 210, 220, 0.35)'
      for (let x = 0; x < size; x += 4) g.fillRect(x, y + 1.6, 0.5, rh - 1.6)
    }
    for (let c = 0; c < cols; c++) {
      const x0 = Math.round(c * cw)
      if (s.design === 2) {
        // Vertical fins between tall windows.
        glass(g, x0 + 1.6, y + 0.8, cw - 2.4, rh - 1.6, '#7f98aa', '#33414d')
        g.fillStyle = shade(s.wall, 0.15)
        g.fillRect(x0, 0, 1.4, size)
        if (lightOn()) lit.push([x0 + 1.6, y + 0.8, Math.round(cw - 2.4), Math.round(rh - 1.6)])
      } else if (lightOn()) {
        lit.push([x0, y + 1.6, Math.round(cw), Math.round(rh - 1.6)])
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The ground floor. Shopfronts: frames, plate glass, a door; lit displays at night.
// The texture repeats vertically, so everything runs top to bottom.

const SHOPFRONTS = ['#3a3d42', '#e8e3d8', '#5b3f2c', '#2b4a3f', '#7a2e2a']
const SOCLES = ['#8a867d', '#77736b', '#9a9488', '#6e6c68']

function drawPlinth(name: string) {
  const m = /^base-(shop|socle)-(\d+)(-n)?$/.exec(name)
  if (!m) return null
  const night = Boolean(m[3])
  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) return null
  const rand = randomFor(name.replace(/-n$/, ''))
  const lit: Rooms = []
  if (m[1] === 'socle') {
    const stone = SOCLES[Number(m[2])] ?? SOCLES[0]
    g.fillStyle = stone
    g.fillRect(0, 0, size, size)
    // Rough stone blocks with dark joints.
    for (let y = 0; y < size; y += 4) {
      g.fillStyle = 'rgba(30, 28, 25, 0.35)'
      g.fillRect(0, y, size, 0.6)
      for (let x = rand() * 6; x < size; x += 5 + rand() * 4) g.fillRect(x, y, 0.6, 4)
    }
    for (let i = 0; i < 120; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.1)'
      g.fillRect(rand() * size, rand() * size, 1, 1)
    }
  } else {
    const frame = SHOPFRONTS[Number(m[2])] ?? SHOPFRONTS[0]
    g.fillStyle = frame
    g.fillRect(0, 0, size, size)
    let x = 1
    while (x < size - 3) {
      const door = rand() < 0.22
      const w = door ? 4 : Math.min(size - 1 - x, 6 + Math.floor(rand() * 5))
      if (door) {
        g.fillStyle = shade(frame, -0.35)
        g.fillRect(x, 0, w, size)
        glass(g, x + 0.8, 0, w - 1.6, size, '#55646e', '#2e363c')
        g.fillStyle = '#c9c2b0'
        g.fillRect(x + w - 1.4, 0, 0.5, size)
      } else {
        glass(g, x, 0, w, size, '#6f8592', '#3b4851')
        // Goods in the window and a reflection.
        for (let i = 0; i < 3; i++) {
          g.fillStyle = `rgba(${150 + rand() * 100}, ${120 + rand() * 100}, ${90 + rand() * 100}, 0.35)`
          g.fillRect(x + rand() * (w - 2), 0, 1 + rand() * 2, size)
        }
        g.fillStyle = 'rgba(255, 255, 255, 0.12)'
        g.fillRect(x + 1, 0, 1, size)
      }
      if (rand() < 0.75) lit.push([x, 0, w, size])
      x += w + 1.2
    }
  }
  if (night) {
    nightfall(g, size)
    for (const [lx, ly, lw, lh] of lit) {
      g.fillStyle = rand() < 0.6 ? 'rgba(255, 226, 170, 0.92)' : 'rgba(236, 244, 255, 0.92)'
      g.fillRect(lx, ly, lw, lh)
      g.fillStyle = 'rgba(120, 80, 50, 0.3)'
      g.fillRect(lx + rand() * (lw - 1), ly, 1, lh)
    }
  }
  return g.getImageData(0, 0, size, size)
}

// ---------------------------------------------------------------------------------------------
// The ground: fine detail laid over the aerial photo, which is blurry this close up.

function drawGround(name: string) {
  const m = /^ground-(grass|asphalt|paving)(-n)?$/.exec(name)
  if (!m) return null
  const size = m[1] === 'grass' ? 64 : 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) return null
  const rand = randomFor(m[1])
  if (m[1] === 'grass') {
    g.fillStyle = '#4f6b35'
    g.fillRect(0, 0, size, size)
    // Patches of lusher and drier grass, then single blades.
    for (let i = 0; i < 18; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(90, 120, 50, 0.35)' : 'rgba(140, 135, 70, 0.25)'
      g.beginPath()
      g.arc(rand() * size, rand() * size, 3 + rand() * 7, 0, Math.PI * 2)
      g.fill()
    }
    for (let i = 0; i < 900; i++) {
      const r = rand()
      g.fillStyle = r < 0.4 ? '#3d5a29' : r < 0.75 ? '#62823f' : r < 0.95 ? '#7a9a4c' : '#a5a865'
      g.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1 + Math.floor(rand() * 2))
    }
  } else if (m[1] === 'asphalt') {
    g.fillStyle = '#4a4c4f'
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < 500; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(20, 20, 22, 0.3)' : 'rgba(160, 160, 155, 0.22)'
      g.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1)
    }
    // A patched repair and a few cracks.
    g.fillStyle = 'rgba(25, 26, 28, 0.25)'
    g.fillRect(rand() * 20, rand() * 20, 8 + rand() * 6, 5 + rand() * 6)
    g.fillStyle = 'rgba(15, 15, 15, 0.35)'
    for (let i = 0; i < 3; i++) g.fillRect(rand() * size, rand() * size, 0.6, 3 + rand() * 6)
  } else {
    // Concrete pavers in a running bond.
    g.fillStyle = '#a59f93'
    g.fillRect(0, 0, size, size)
    for (let y = 0; y < size; y += 4) {
      g.fillStyle = 'rgba(70, 66, 60, 0.45)'
      g.fillRect(0, y, size, 0.6)
      for (let x = (y / 4) % 2 ? 0 : 4; x < size; x += 8) g.fillRect(x, y, 0.6, 4)
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.12)'
      g.fillRect(rand() * size, rand() * size, 1, 1)
    }
  }
  if (m[2]) nightfall(g, size)
  return g.getImageData(0, 0, size, size)
}
