// Facade and roof textures drawn on a canvas (no image files).
// Each facade texture is 4 bays wide and 2 floors tall at about 2.3 cm per pixel (1.2 cm at scale 2,
// the Max graphics preset). Its alpha channel says what each pixel is: 255 = wall (takes the
// building's paint colour), 128 = frames, doors, metal (kept as drawn), 0 = window glass (gets sky
// reflections and lights at night).
// Drawing code works in the 512 px layout below; `scale` only sharpens the canvas it lands on.
// Each layer is drawn on its own, so several workers can share them (see prepareCity.ts).

import { F, FACADE_COUNT, R, ROOF_COUNT, TEXTURE_SIZE } from './styles'

const W = TEXTURE_SIZE // facade width: 4 bays of 128 px
const H = TEXTURE_SIZE / 2 // facade height: 2 floors of 128 px
const BAY = W / 4
const FLOOR = H / 2

type Rand = () => number
/**
 * Park–Miller: s = s * 16807 mod (2^31 - 1). Schrage's method gives the same numbers in integer
 * arithmetic; a floating-point `%` here is a runtime call and was most of the texture time.
 */
function rng(seed: number): Rand {
  let s = seed % 2147483647 || 1
  return () => {
    const hi = (s / 127773) | 0
    s = 16807 * (s - hi * 127773) - 2836 * hi
    if (s < 0) s += 2147483647
    return s / 2147483647
  }
}

/** Draws colour and the mask (what each pixel is) side by side. */
class Painter {
  readonly c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  readonly m: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  /** Size in layout pixels, which the drawing code uses */
  readonly w: number
  readonly h: number
  /** Size of the image in texels */
  readonly pw: number
  readonly ph: number
  readonly rand: Rand
  constructor(w: number, h: number, rand: Rand, scale: number) {
    this.w = w
    this.h = h
    this.pw = w * scale
    this.ph = h * scale
    this.rand = rand
    const make = () => {
      let context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
      if (typeof document === 'undefined') {
        context = new OffscreenCanvas(this.pw, this.ph).getContext('2d', { willReadFrequently: true })
      } else {
        const canvas = document.createElement('canvas')
        canvas.width = this.pw
        canvas.height = this.ph
        context = canvas.getContext('2d', { willReadFrequently: true })
      }
      if (!context) throw new Error('Texture canvas unavailable')
      context.setTransform(scale, 0, 0, scale, 0, 0)
      return context
    }
    this.c = make()
    this.m = make()
  }
  /** mask: 255 wall, 128 detail, 0 glass. Pass null to paint colour only (shadows, dirt). */
  rect(x: number, y: number, w: number, h: number, color: string | CanvasGradient, mask: number | null = 128) {
    this.c.fillStyle = color
    this.c.fillRect(x, y, w, h)
    if (mask != null) {
      this.m.fillStyle = `rgb(${mask},${mask},${mask})`
      this.m.fillRect(x, y, w, h)
    }
  }
  /** A soft shade over what is there (colour only). */
  shade(x: number, y: number, w: number, h: number, alpha: number, dark = true) {
    this.c.fillStyle = dark ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`
    this.c.fillRect(x, y, w, h)
  }
  vgrad(y0: number, y1: number, stops: [number, string][]) {
    const g = this.c.createLinearGradient(0, y0, 0, y1)
    for (const [o, col] of stops) g.addColorStop(o, col)
    return g
  }
  /** Turns colour + mask into one RGBA image, with plaster grain and weathering on the walls. */
  // This loop touches every texel (4 million at scale 1, 16 million at scale 2), so it avoids
  // function calls per texel: the grain comes from an inline xorshift seeded by the painter's rand.
  finish(grain: number, stains = 0): Uint8Array {
    const { pw: w, ph: h, rand } = this
    const col = this.c.getImageData(0, 0, w, h).data
    const msk = this.m.getImageData(0, 0, w, h).data
    const out = new Uint8Array(w * h * 4)
    // Low-frequency blotches
    const gw = 9, gh = 9
    const blot = Array.from({ length: gw * gh }, () => rand())
    // Reuse horizontal interpolation coordinates for every row of this texture.
    const columns = new Uint8Array(w)
    const horizontalMix = new Float64Array(w)
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * (gw - 1)
      const ix = Math.min(gw - 2, Math.floor(fx))
      columns[x] = ix
      horizontalMix[x] = fx - ix
    }
    const blotRow = new Float64Array(gw)
    // Grain: uniform in [-grain / 2, grain / 2), weaker on frames and glass.
    const wallGrain = grain / 4294967296
    const detailGrain = wallGrain * 0.4
    let noise = (rand() * 4294967295) | 0 || 1
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * (gh - 1)
      const iy = Math.min(gh - 2, Math.floor(fy))
      const ty = fy - iy
      for (let k = 0; k < gw; k++) blotRow[k] = blot[iy * gw + k] * (1 - ty) + blot[(iy + 1) * gw + k] * ty
      // Rain streaks: a little darker below window sills, and towards the bottom.
      for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
        noise ^= noise << 13
        noise ^= noise >>> 17
        noise ^= noise << 5
        const mask = msk[i]
        const wall = mask > 200
        let f = 1 + noise * (wall ? wallGrain : detailGrain)
        if (wall && stains) {
          const at = columns[x]
          const tx = horizontalMix[x]
          f += (blotRow[at] * (1 - tx) + blotRow[at + 1] * tx - 0.5) * stains
        }
        // f stays positive (grain and stains are small), so only the top needs clamping.
        const r = col[i] * f, g = col[i + 1] * f, b = col[i + 2] * f
        out[i] = r > 255 ? 255 : r
        out[i + 1] = g > 255 ? 255 : g
        out[i + 2] = b > 255 ? 255 : b
        out[i + 3] = wall ? 255 : mask > 60 ? 128 : 0
      }
    }
    return out
  }
}

// ---------- Window parts ----------

const GLASS_TOP = ['#a9bccb', '#9fb2c2', '#b6c4cf', '#8fa5b8']
const GLASS_BOTTOM = ['#3b4b59', '#33424f', '#46525c', '#2c3946']

interface WinOpts {
  frame?: string
  frameW?: number
  split?: 'none' | 'v' | 't' | 'cross' | 'grid'
  sill?: boolean
  blind?: number // 0..1 of the glass covered by a roller blind from the top
  curtain?: boolean
  box?: boolean // roller shutter box above
  shutters?: string | null
  reveal?: number
}

function windowAt(p: Painter, x: number, y: number, w: number, h: number, o: WinOpts = {}) {
  const r = p.rand
  const frame = o.frame ?? '#f1f1ec'
  const fw = o.frameW ?? 4
  const reveal = o.reveal ?? 3
  // Shadow of the reveal around the opening (the wall is thick).
  p.shade(x - 2, y - 2, w + 4, h + 4, 0.18)
  if (o.box) {
    p.rect(x - 1, y - 12, w + 2, 11, '#e4e4de')
    p.shade(x - 1, y - 2, w + 2, 1, 0.2)
  }
  p.rect(x, y, w, h, frame)
  // Glass: sky reflection on top, darker room behind.
  const gi = Math.floor(r() * GLASS_TOP.length)
  const gx = x + fw, gy = y + fw, gw = w - fw * 2, gh = h - fw * 2
  p.rect(gx, gy, gw, gh, p.vgrad(gy, gy + gh, [[0, GLASS_TOP[gi]], [0.45, mixHex(GLASS_TOP[gi], GLASS_BOTTOM[gi], 0.55)], [1, GLASS_BOTTOM[gi]]]), 0)
  // Curtains and things inside
  if (o.curtain) {
    const cw = gw * (0.25 + r() * 0.3)
    const tone = ['#e6ddcc', '#d8cdb8', '#efe9df', '#cbb89c', '#c9d0d6'][Math.floor(r() * 5)]
    p.c.globalAlpha = 0.55
    p.rect(gx, gy, cw, gh, tone, 0)
    if (r() < 0.6) p.rect(gx + gw - cw * 0.8, gy, cw * 0.8, gh, tone, 0)
    p.c.globalAlpha = 1
  }
  // A diagonal glint
  p.c.save()
  p.c.beginPath()
  p.c.rect(gx, gy, gw, gh)
  p.c.clip()
  p.c.fillStyle = 'rgba(255,255,255,0.10)'
  p.c.beginPath()
  p.c.moveTo(gx + gw * 0.2, gy)
  p.c.lineTo(gx + gw * 0.55, gy)
  p.c.lineTo(gx + gw * 0.15, gy + gh)
  p.c.lineTo(gx - gw * 0.2, gy + gh)
  p.c.fill()
  p.c.restore()
  // Reveal shadow on the glass (top and left)
  p.shade(gx, gy, gw, reveal, 0.25)
  p.shade(gx, gy, reveal, gh, 0.15)
  // Mullions
  const bar = Math.max(2, fw - 1)
  const split = o.split ?? 'v'
  if (split === 'v' || split === 't' || split === 'cross') p.rect(x + w / 2 - bar / 2, y, bar, h, frame)
  if (split === 't') p.rect(x, y + h * 0.3, w, bar, frame)
  if (split === 'cross') p.rect(x, y + h * 0.45, w, bar, frame)
  if (split === 'grid') {
    for (let i = 1; i < 3; i++) p.rect(x + (w * i) / 3 - bar / 2, y, bar, h, frame)
    for (let i = 1; i < 3; i++) p.rect(x, y + (h * i) / 3 - bar / 2, w, bar, frame)
  }
  if (o.blind) {
    const bh = gh * o.blind
    p.rect(gx, gy, gw, bh, '#d9d9d2')
    for (let yy = gy + 3; yy < gy + bh; yy += 4) p.shade(gx, yy, gw, 1, 0.12)
  }
  if (o.shutters) {
    const sw = w * 0.5
    for (const sx of [x - sw - 3, x + w + 3]) {
      p.rect(sx, y - 2, sw, h + 4, o.shutters)
      for (let yy = y + 2; yy < y + h; yy += 5) p.shade(sx + 2, yy, sw - 4, 2, 0.22)
    }
  }
  if (o.sill !== false) {
    p.rect(x - 5, y + h, w + 10, 4, '#e2e0da')
    p.shade(x - 5, y + h + 4, w + 10, 3, 0.22)
    // A faint rain streak under the sill
    p.c.fillStyle = 'rgba(0,0,0,0.05)'
    p.c.fillRect(x, y + h + 7, w, 26)
  }
}

function mixHex(a: string, b: string, t: number) {
  const pa = Number.parseInt(a.slice(1), 16), pb = Number.parseInt(b.slice(1), 16)
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t)
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`
}

function door(p: Painter, x: number, y: number, w: number, h: number, color: string, glass = 0.4) {
  p.shade(x - 3, y - 3, w + 6, h + 3, 0.25)
  p.rect(x, y, w, h, color)
  if (glass > 0) {
    const gx = x + 5, gw = w - 10, gh = (h - 10) * glass
    p.rect(gx, y + 5, gw, gh, p.vgrad(y, y + gh, [[0, '#8fa3b3'], [1, '#2f3c48']]), 0)
  }
  p.rect(x + w - 9, y + h * 0.55, 4, 2, '#c8c8c0')
  p.rect(x - 4, y + h, w + 8, 3, '#bdbab2')
}

// ---------- Facades ----------

const WALL = '#d9d9d9' // neutral: the building colour is multiplied in

function panelBlock(p: Painter, renovated: boolean) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      const balcony = b === 1 || b === 2
      if (balcony) {
        // Loggia: a dark recess with a door and window, behind a parapet panel.
        const glazed = r() < (renovated ? 0.85 : 0.5)
        p.rect(x0 + 8, y0 + 14, BAY - 16, FLOOR - 16, '#5d5a55')
        p.shade(x0 + 8, y0 + 14, BAY - 16, 10, 0.35)
        if (glazed) {
          windowAt(p, x0 + 10, y0 + 16, BAY - 20, 58, { frame: r() < 0.8 ? '#f2f2ee' : '#8a6a4a', split: 't', sill: false, curtain: r() < 0.5, blind: r() < 0.2 ? 0.4 : 0 })
        } else {
          windowAt(p, x0 + 18, y0 + 22, 44, 64, { frame: '#efefe9', split: 'none', sill: false, curtain: true })
          windowAt(p, x0 + 70, y0 + 22, 40, 40, { frame: '#efefe9', split: 'none', sill: false, curtain: r() < 0.5 })
        }
        // Parapet panel
        const parapet = renovated ? WALL : '#cfcfcf'
        p.rect(x0 + 4, y0 + 74, BAY - 8, FLOOR - 74, parapet, 255)
        p.shade(x0 + 4, y0 + 74, BAY - 8, 3, 0.08, false)
        p.shade(x0 + 4, y0 + FLOOR - 4, BAY - 8, 4, 0.22)
        if (!renovated) {
          // Pebble-dash texture on old parapets
          for (let k = 0; k < 220; k++) p.shade(x0 + 4 + r() * (BAY - 8), y0 + 74 + r() * (FLOOR - 78), 2, 2, 0.06 + r() * 0.08, r() < 0.5)
        }
      } else {
        const ww = b === 0 ? 62 : 48
        windowAt(p, x0 + (BAY - ww) / 2, y0 + 30, ww, 56, {
          frame: renovated || r() < 0.75 ? '#f3f3ef' : '#7b5a3c',
          split: b === 0 ? 't' : 'v',
          curtain: r() < 0.7,
          blind: r() < 0.25 ? r() * 0.6 : 0,
          box: renovated,
        })
      }
      if (!renovated) {
        // Panel joints
        p.rect(x0, y0, 2, FLOOR, '#9a9a9a', 255)
        p.rect(x0, y0 + FLOOR - 2, BAY, 2, '#9a9a9a', 255)
      }
    }
  }
  if (renovated) {
    // Insulation boards leave a faint grid
    for (let y = 0; y < H; y += 32) p.shade(0, y, W, 1, 0.025)
  }
}

function brickBlock(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      if (b === 1) {
        // Open balcony with a slab and metal railing
        door(p, x0 + 22, y0 + 26, 36, FLOOR - 30, '#eeeeea', 0.75)
        windowAt(p, x0 + 66, y0 + 28, 44, 52, { split: 'v', sill: false, curtain: r() < 0.6 })
        p.rect(x0 + 2, y0 + FLOOR - 8, BAY - 4, 8, '#c9c7c1')
        p.shade(x0 + 2, y0 + FLOOR, BAY - 4, 4, 0.3)
        for (let x = x0 + 4; x < x0 + BAY - 4; x += 6) p.rect(x, y0 + 80, 2, FLOOR - 88, '#4c4f52')
        p.rect(x0 + 2, y0 + 78, BAY - 4, 4, '#3f4245')
      } else {
        const frame = r() < 0.7 ? '#f2f2ee' : '#7a5838'
        windowAt(p, x0 + 34, y0 + 28, 60, 60, { frame, split: r() < 0.5 ? 't' : 'v', curtain: r() < 0.7, blind: r() < 0.2 ? 0.5 : 0, box: frame !== '#7a5838' && r() < 0.5 })
      }
    }
    // A plaster band between floors
    p.shade(0, y0 + FLOOR - 3, W, 3, 0.1)
  }
}

function modernBlock(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    // Slab edge
    p.rect(0, y0 + FLOOR - 10, W, 10, '#e9e9e6', 255)
    p.shade(0, y0 + FLOOR, W, 3, 0.25)
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      const tall = b % 2 === 0
      windowAt(p, x0 + 12, y0 + (tall ? 14 : 22), BAY - 24, tall ? FLOOR - 26 : 64, {
        frame: '#4a4e52', frameW: 3, split: tall ? 't' : 'v', sill: !tall, curtain: r() < 0.5, blind: r() < 0.2 ? 0.3 : 0,
      })
      if (tall) {
        // Glass railing
        p.c.globalAlpha = 0.35
        p.rect(x0 + 8, y0 + 76, BAY - 16, FLOOR - 86, '#cfe0e8', 0)
        p.c.globalAlpha = 1
        p.rect(x0 + 8, y0 + 74, BAY - 16, 3, '#9aa0a4')
      }
    }
  }
}

function house(p: Painter, old: boolean) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      if (f === 0 && b === 2 && !old) {
        door(p, x0 + 40, y0 + 34, 46, FLOOR - 38, r() < 0.5 ? '#6b4a32' : '#f0f0ec', 0.35)
        continue
      }
      if (f === 0 && b === 1 && old) {
        door(p, x0 + 42, y0 + 36, 42, FLOOR - 40, '#5e4330', 0.3)
        continue
      }
      const ww = old ? 42 : 52, wh = old ? 54 : 62
      const frame = old ? (r() < 0.75 ? '#6a4b33' : '#e9e7e0') : r() < 0.8 ? '#f4f4f0' : '#6e4e36'
      windowAt(p, x0 + (BAY - ww) / 2, y0 + 30, ww, wh, {
        frame,
        frameW: old ? 5 : 4,
        split: old ? 'cross' : r() < 0.5 ? 'v' : 't',
        curtain: r() < 0.8,
        blind: !old && r() < 0.3 ? r() * 0.7 : 0,
        box: !old && r() < 0.4,
        shutters: old && r() < 0.45 ? (r() < 0.5 ? '#5a6f4c' : '#6b4b35') : null,
      })
    }
  }
  // Stone plinth at the bottom of the ground floor
  p.rect(0, H - 14, W, 14, old ? '#8f8a80' : '#a39f96')
  p.shade(0, H - 14, W, 2, 0.15, false)
  for (let x = 0; x < W; x += 22 + Math.floor(r() * 10)) p.shade(x, H - 14, 1, 14, 0.15)
  if (old) {
    // Patches where the plaster fell off show bricks.
    for (let k = 0; k < 4; k++) {
      const px = r() * (W - 40), py = 10 + r() * (H - 50)
      const pw = 14 + r() * 26, ph = 8 + r() * 14
      for (let yy = 0; yy < ph; yy += 4) for (let xx = 0; xx < pw; xx += 9) p.rect(px + xx + ((yy / 4) % 2) * 4, py + yy, 8, 3, r() < 0.5 ? '#a7644b' : '#9a5a43', 128)
    }
  }
}

function office(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    const gy = y0 + 22, gh = 78
    p.rect(0, gy, W, gh, '#5a6066')
    for (let x = 0; x < W; x += 64) {
      windowAt(p, x + 2, gy + 2, 60, gh - 4, { frame: '#6d7378', frameW: 2, split: 'none', sill: false, curtain: false, blind: r() < 0.3 ? r() * 0.5 : 0, reveal: 1 })
    }
    p.shade(0, gy + gh, W, 3, 0.2)
  }
}

function glassWall(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, '#7f8890')
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let x = 0; x < W; x += BAY / 2) {
      const tone = 0.85 + r() * 0.3
      p.rect(x + 2, y0 + 2, BAY / 2 - 4, FLOOR - 26, p.vgrad(y0, y0 + FLOOR, [[0, mixHex('#b9cad6', '#8aa3b4', 1 - tone + 0.5)], [1, '#2f4352']]), 0)
      // Spandrel (dark glass in front of the floor slab)
      p.rect(x + 2, y0 + FLOOR - 22, BAY / 2 - 4, 20, '#2e3a44', 128)
    }
    for (let x = 0; x <= W; x += BAY / 2) p.rect(x - 2, y0, 4, FLOOR, '#9aa3aa')
    p.rect(0, y0 + FLOOR - 24, W, 3, '#9aa3aa')
  }
}

function metalHall(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  // Vertical ribs of corrugated steel
  for (let x = 0; x < W; x += 8) {
    p.shade(x, 0, 3, H, 0.13)
    p.shade(x + 4, 0, 2, H, 0.1, false)
  }
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    // Strip of translucent windows high up
    p.rect(0, y0 + 10, W, 18, '#c9d0cf')
    for (let x = 0; x < W; x += 16) p.shade(x, y0 + 10, 1, 18, 0.2)
    p.shade(0, y0 + 28, W, 3, 0.2)
    if (f === 0) {
      // A sectional door and a side door
      const dx = BAY + 14
      p.rect(dx, y0 + 48, BAY - 28, FLOOR - 48, '#b8bcbd')
      for (let yy = y0 + 54; yy < y0 + FLOOR; yy += 10) p.shade(dx, yy, BAY - 28, 2, 0.2)
      p.shade(dx - 3, y0 + 45, BAY - 22, 3, 0.35)
      door(p, 3 * BAY + 40, y0 + 70, 30, FLOOR - 70, '#6f7a80', 0)
    }
  }
  p.shade(0, H - 8, W, 8, 0.12)
  // Rust and dirt streaks
  for (let k = 0; k < 10; k++) p.shade(r() * W, r() * H * 0.5, 3, 40 + r() * 80, 0.05)
}

function industrialHall(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let y = 0; y < H; y += 32) p.rect(0, y, W, 2, '#a5a5a5', 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      // Steel factory windows with many small panes
      const wx = x0 + 16, wy = y0 + 20, ww = BAY - 32, wh = 70
      p.shade(wx - 2, wy - 2, ww + 4, wh + 4, 0.2)
      p.rect(wx, wy, ww, wh, '#4b5155')
      const cols = 5, rows = 4
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const pw = (ww - 2) / cols, ph = (wh - 2) / rows
          const blocked = r() < 0.08
          p.rect(wx + 2 + i * pw, wy + 2 + j * ph, pw - 2, ph - 2, blocked ? '#8d8f88' : r() < 0.3 ? '#9fb0b8' : '#55656f', blocked ? 128 : 0)
        }
      }
      p.rect(wx - 3, wy + wh, ww + 6, 3, '#bdbbb5')
    }
  }
  for (let k = 0; k < 8; k++) p.shade(r() * W, r() * H * 0.6, 4, 50 + r() * 60, 0.05)
}

function garageRow(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  const colors = ['#8a8f93', '#6e5a48', '#5d7055', '#55697e', '#a9aaa4', '#c3c0b5', '#7c4f42', '#9a9586']
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      const col = colors[Math.floor(r() * colors.length)]
      const dx = x0 + 12, dy = y0 + 30, dw = BAY - 24, dh = FLOOR - 30
      p.shade(dx - 3, dy - 4, dw + 6, 4, 0.35)
      p.rect(dx, dy, dw, dh, col)
      for (let x = dx + 4; x < dx + dw - 2; x += 8) p.shade(x, dy, 2, dh, 0.16)
      p.shade(dx + dw / 2 - 1, dy, 2, dh, 0.3)
      // Rust at the bottom
      p.shade(dx, dy + dh - 10, dw, 10, 0.12)
      // Concrete lintel
      p.rect(x0, y0 + 18, BAY, 10, '#bdbbb4', 255)
    }
  }
}

function shopFront(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  const signs = ['#c8372d', '#1f5fa8', '#2f8a4a', '#e2a61b', '#5b2d82', '#e0e0e0', '#222', '#d4552a']
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      // Sign board
      const sign = signs[Math.floor(r() * signs.length)]
      p.rect(x0 + 4, y0 + 6, BAY - 8, 22, sign)
      for (let k = 0; k < 5; k++) p.rect(x0 + 18 + k * 18, y0 + 13, 12, 8, sign === '#e0e0e0' ? '#333' : '#f4f4f0')
      // Display window or door
      const gx = x0 + 6, gy = y0 + 34, gw = BAY - 12, gh = FLOOR - 36
      p.rect(gx, gy, gw, gh, '#3c4044')
      const isDoor = b === 1
      if (isDoor) {
        windowAt(p, gx + 4, gy + 4, gw * 0.45, gh - 4, { frame: '#5b6166', frameW: 3, split: 'none', sill: false, reveal: 1 })
        windowAt(p, gx + gw * 0.5 + 2, gy + 4, gw * 0.5 - 6, gh * 0.75, { frame: '#5b6166', frameW: 3, split: 'none', sill: false, reveal: 1 })
      } else {
        windowAt(p, gx + 3, gy + 3, gw - 6, gh - 14, { frame: '#5b6166', frameW: 3, split: r() < 0.5 ? 'v' : 'none', sill: false, reveal: 1 })
        // Goods behind the glass, warm light
        for (let k = 0; k < 6; k++) {
          p.c.globalAlpha = 0.35
          p.rect(gx + 8 + r() * (gw - 30), gy + gh * 0.45 + r() * gh * 0.35, 10 + r() * 14, 6 + r() * 10, ['#e8d2a8', '#b45a46', '#5d7aa0', '#e9e4da'][Math.floor(r() * 4)], 0)
          p.c.globalAlpha = 1
        }
      }
      // Awning on some
      if (r() < 0.35) {
        const aw = p.vgrad(y0 + 28, y0 + 44, [[0, sign], [1, mixHex(sign.length === 7 ? sign : '#444444', '#000000', 0.35)]])
        p.rect(x0 + 2, y0 + 28, BAY - 4, 14, aw)
        p.shade(x0 + 2, y0 + 42, BAY - 4, 6, 0.25)
      }
    }
    p.rect(0, y0 + FLOOR - 6, W, 6, '#8e8a82')
  }
}

function publicBuilding(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    // Cornice between floors
    p.rect(0, y0 + 2, W, 6, '#e8e6e0')
    p.shade(0, y0 + 8, W, 3, 0.18)
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      // Pilaster
      p.shade(x0, y0, 10, FLOOR, 0.05, false)
      p.shade(x0 + 10, y0, 2, FLOOR, 0.08)
      windowAt(p, x0 + 30, y0 + 22, 70, 86, { frame: '#f3f3ef', frameW: 5, split: 'grid', curtain: r() < 0.3 })
    }
  }
  p.rect(0, H - 16, W, 16, '#9c978d')
}

function church(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let y = 0; y < H; y += 16) {
    for (let x = (y / 16) % 2 ? 0 : 20; x < W; x += 40) p.shade(x, y, 1, 16, 0.05)
    p.shade(0, y, W, 1, 0.05)
  }
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      const wx = x0 + 46, wy = y0 + 26, ww = 36, wh = 86
      // Arched window
      p.c.save()
      p.c.beginPath()
      p.c.moveTo(wx, wy + wh)
      p.c.lineTo(wx, wy + ww / 2)
      p.c.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0)
      p.c.lineTo(wx + ww, wy + wh)
      p.c.closePath()
      p.c.fillStyle = '#d8d2c4'
      p.c.fill()
      p.m.save()
      p.m.beginPath()
      p.m.moveTo(wx + 4, wy + wh - 4)
      p.m.lineTo(wx + 4, wy + ww / 2)
      p.m.arc(wx + ww / 2, wy + ww / 2, ww / 2 - 4, Math.PI, 0)
      p.m.lineTo(wx + ww - 4, wy + wh - 4)
      p.m.closePath()
      p.m.fillStyle = '#000'
      p.m.fill()
      p.m.restore()
      p.c.beginPath()
      p.c.moveTo(wx + 4, wy + wh - 4)
      p.c.lineTo(wx + 4, wy + ww / 2)
      p.c.arc(wx + ww / 2, wy + ww / 2, ww / 2 - 4, Math.PI, 0)
      p.c.lineTo(wx + ww - 4, wy + wh - 4)
      p.c.closePath()
      p.c.fillStyle = p.vgrad(wy, wy + wh, [[0, '#7f95a3'], [1, '#2c3740']])
      p.c.fill()
      p.c.restore()
      p.rect(wx + ww / 2 - 1, wy + 10, 2, wh - 14, '#6f6252')
      p.rect(wx - 6, wy + wh, ww + 12, 5, '#cfc9bb')
      if (r() < 0.2) p.shade(wx, wy + wh + 5, ww, 30, 0.05)
    }
  }
}

function shed(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    windowAt(p, BAY + 44, y0 + 40, 36, 36, { frame: '#6b5440', split: 'cross', curtain: false })
    if (f === 0) door(p, 3 * BAY + 36, y0 + 38, 44, FLOOR - 38, '#6a5747', 0)
  }
  for (let k = 0; k < 14; k++) p.shade(r() * W, r() * H, 10 + r() * 40, 6 + r() * 20, 0.04)
  p.shade(0, H - 20, W, 20, 0.1)
}

function blockGround(p: Painter) {
  const r = p.rand
  p.rect(0, 0, W, H, WALL, 255)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR
    for (let b = 0; b < 4; b++) {
      const x0 = b * BAY
      if (b === 1) {
        // Entrance: canopy, glass door, house number light
        p.rect(x0 + 10, y0 + 20, BAY - 20, 8, '#c7c5bf')
        p.shade(x0 + 10, y0 + 28, BAY - 20, 6, 0.3)
        door(p, x0 + 34, y0 + 38, 60, FLOOR - 38, '#8d6a4a', 0.65)
        p.rect(x0 + 100, y0 + 44, 8, 8, '#f4f1e4')
      } else {
        windowAt(p, x0 + 32, y0 + 34, 64, 50, { frame: r() < 0.7 ? '#f2f2ee' : '#7a5838', split: 'v', curtain: r() < 0.7 })
        // Security bars
        if (r() < 0.6) for (let x = x0 + 36; x < x0 + 96; x += 8) p.rect(x, y0 + 32, 2, 54, '#3d4043')
      }
    }
    // Plinth
    p.rect(0, y0 + FLOOR - 18, W, 18, '#9b978e')
    p.shade(0, y0 + FLOOR - 18, W, 2, 0.12, false)
  }
}

// ---------- Roofs (512 x 512) ----------

function clayTiles(p: Painter, old: boolean) {
  const r = p.rand
  const size = p.w
  const rowH = 40, tileW = 30
  p.rect(0, 0, size, size, old ? '#6b4436' : '#7d3f2c', 255)
  for (let y = size - rowH; y > -rowH; y -= rowH) {
    const offset = ((y / rowH) % 2) * (tileW / 2)
    for (let x = -tileW; x < size + tileW; x += tileW) {
      const base = old
        ? [128 + r() * 40, 72 + r() * 25, 52 + r() * 15]
        : [168 + r() * 40, 78 + r() * 28, 50 + r() * 18]
      if (old && r() < 0.12) { base[0] -= 30; base[1] -= 10 }
      const tx = x + offset
      // Rounded tile: lighter crest, darker trough
      const g = p.c.createLinearGradient(tx, 0, tx + tileW, 0)
      g.addColorStop(0, shadeCol(base, 0.72))
      g.addColorStop(0.35, shadeCol(base, 1.12))
      g.addColorStop(0.6, shadeCol(base, 1.0))
      g.addColorStop(1, shadeCol(base, 0.66))
      p.rect(tx, y, tileW - 1, rowH + 6, g, 255)
      p.shade(tx, y, tileW - 1, 3, 0.1, false)
      if (old && r() < 0.15) {
        // Lichen
        p.c.fillStyle = `rgba(${130 + r() * 30},${130 + r() * 30},${90 + r() * 20},0.45)`
        p.c.beginPath()
        p.c.arc(tx + r() * tileW, y + r() * rowH, 3 + r() * 6, 0, Math.PI * 2)
        p.c.fill()
      }
    }
    // Shadow of the row above
    p.shade(0, y, size, 7, 0.3)
  }
}

function shadeCol(c: number[], f: number) {
  return `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * f)))).join(',')})`
}

function standingSeam(p: Painter) {
  const s = p.w
  p.rect(0, 0, s, s, '#9aa1a6', 255)
  for (let x = 0; x < s; x += 43) {
    p.shade(x, 0, 3, s, 0.25)
    p.shade(x + 3, 0, 3, s, 0.2, false)
  }
  for (let k = 0; k < 6; k++) p.shade(p.rand() * s, 0, 40, s, 0.03)
}

function membrane(p: Painter) {
  const r = p.rand
  const s = p.w
  p.rect(0, 0, s, s, '#b5b4ae', 255)
  for (let y = 0; y < s; y += 37) p.shade(0, y, s, 2, 0.12)
  for (let k = 0; k < 7; k++) p.shade(r() * s, r() * s, 30 + r() * 80, 20 + r() * 60, 0.05)
  // Vents and small chimneys
  for (let k = 0; k < 3; k++) {
    const x = r() * (s - 30), y = r() * (s - 30)
    p.shade(x + 6, y + 6, 22, 22, 0.35)
    p.rect(x, y, 20, 20, '#d0d0cc')
    p.shade(x, y + 14, 20, 6, 0.15)
  }
}

function bitumen(p: Painter) {
  const r = p.rand
  const s = p.w
  p.rect(0, 0, s, s, '#4c4d4f', 255)
  for (let y = 0; y < s; y += 42) p.shade(0, y, s, 3, 0.2)
  for (let k = 0; k < 12; k++) {
    const pw = 30 + r() * 90, ph = 20 + r() * 60
    p.rect(r() * s, r() * s, pw, ph, r() < 0.5 ? '#585a5c' : '#434446', 255)
  }
  for (let k = 0; k < 2; k++) {
    const x = r() * (s - 40), y = r() * (s - 40)
    p.shade(x + 8, y + 8, 30, 30, 0.4)
    p.rect(x, y, 28, 28, '#8c8a85')
  }
}

function gravel(p: Painter) {
  const r = p.rand
  const s = p.w
  p.rect(0, 0, s, s, '#8f8b82', 255)
  for (let k = 0; k < 9000; k++) {
    const v = 90 + r() * 110
    p.rect(r() * s, r() * s, 2 + r() * 2, 2 + r() * 2, `rgb(${v},${v * 0.97},${v * 0.9})`, 255)
  }
}

function corrugated(p: Painter) {
  const r = p.rand
  const s = p.w
  p.rect(0, 0, s, s, '#a7afb3', 255)
  for (let x = 0; x < s; x += 13) {
    p.shade(x, 0, 5, s, 0.16)
    p.shade(x + 6, 0, 3, s, 0.12, false)
  }
  // Panel overlaps and rust
  for (let y = 0; y < s; y += 170) p.shade(0, y, s, 4, 0.2)
  for (let k = 0; k < 10; k++) {
    p.c.fillStyle = `rgba(${120 + r() * 40},${70 + r() * 20},${40},0.12)`
    p.c.fillRect(r() * s, r() * s, 12 + r() * 30, 30 + r() * 120)
  }
}

export interface TextureImages {
  /** FACADE_COUNT layers of facadeSize */
  facades: Uint8Array[]
  facadeSize: [number, number]
  /** ROOF_COUNT layers of roofSize × roofSize */
  roofs: Uint8Array[]
  roofSize: number
}

export type TextureKind = 'facade' | 'roof'

/** One layer of a texture array: a facade or a roof */
export interface TextureJob {
  kind: TextureKind
  index: number
}

export function textureSizes(scale: number) {
  return { facadeSize: [W * scale, H * scale] as [number, number], roofSize: TEXTURE_SIZE * scale }
}

/** Every layer, the biggest first, with its relative cost (texels at scale 1) */
export function textureJobs(): (TextureJob & { cost: number })[] {
  const roofs = Array.from({ length: ROOF_COUNT }, (_, index) => ({ kind: 'roof' as const, index, cost: TEXTURE_SIZE * TEXTURE_SIZE }))
  const facades = Array.from({ length: FACADE_COUNT }, (_, index) => ({ kind: 'facade' as const, index, cost: W * H }))
  return [...roofs, ...facades]
}

/**
 * Draws all textures on this thread. At scale 1 this takes about a quarter of a second,
 * so the map normally gets them from workers instead (prepareCity.ts).
 */
export function drawTextures(scale = 1): TextureImages {
  return {
    ...textureSizes(scale),
    facades: Array.from({ length: FACADE_COUNT }, (_, i) => drawTextureLayer({ kind: 'facade', index: i }, scale)),
    roofs: Array.from({ length: ROOF_COUNT }, (_, i) => drawTextureLayer({ kind: 'roof', index: i }, scale)),
  }
}

/** Draws one layer: RGBA, facades W × H and roofs TEXTURE_SIZE square, times scale. */
export function drawTextureLayer({ kind, index: i }: TextureJob, scale: number): Uint8Array {
  if (kind === 'roof') {
    const S = TEXTURE_SIZE
    const roofDraw: Record<number, (p: Painter) => void> = {
      [R.clay]: (p) => clayTiles(p, false),
      [R.clayOld]: (p) => clayTiles(p, true),
      [R.metal]: standingSeam,
      [R.membrane]: membrane,
      [R.bitumen]: bitumen,
      [R.gravel]: gravel,
      [R.corrugated]: corrugated,
    }
    const p = new Painter(S, S, rng(5000 + i * 131), scale)
    roofDraw[i](p)
    return p.finish(i === R.gravel ? 0.04 : 0.06, i === R.membrane || i === R.bitumen ? 0.2 : 0.1)
  }
  const draw: Record<number, (p: Painter) => void> = {
    [F.panel]: (p) => panelBlock(p, false),
    [F.panelNew]: (p) => panelBlock(p, true),
    [F.brick]: brickBlock,
    [F.modern]: modernBlock,
    [F.house]: (p) => house(p, false),
    [F.houseOld]: (p) => house(p, true),
    [F.office]: office,
    [F.glass]: glassWall,
    [F.metal]: metalHall,
    [F.industrial]: industrialHall,
    [F.garage]: garageRow,
    [F.shop]: shopFront,
    [F.public]: publicBuilding,
    [F.church]: church,
    [F.shed]: shed,
    [F.blockGround]: blockGround,
  }
  const grain: Record<number, [number, number]> = {
    [F.panel]: [0.07, 0.16], [F.houseOld]: [0.09, 0.22], [F.shed]: [0.1, 0.25], [F.industrial]: [0.06, 0.18], [F.metal]: [0.03, 0.12],
    [F.glass]: [0.02, 0], [F.office]: [0.03, 0.05], [F.modern]: [0.03, 0.06], [F.panelNew]: [0.035, 0.08],
  }
  const p = new Painter(W, H, rng(1000 + i * 77), scale)
  draw[i](p)
  const [g, s] = grain[i] ?? [0.05, 0.12]
  return p.finish(g, s)
}
