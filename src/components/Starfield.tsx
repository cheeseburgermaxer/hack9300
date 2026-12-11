import { useEffect, useRef } from 'react'
import { useMotion } from '../motion'

// The night sky behind the main menu: twinkling stars that drift a little with the mouse,
// and now and then a shooting star. Drawn on one canvas; a single still frame with calm motion.

const COOL = '#e9eefc'
const WARM = '#ffd9a0'

/** A round star, drawn once and then copied (scaled) for every star in every frame */
function dot(color: string) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 16
  const g = sprite.getContext('2d')
  if (g) {
    g.fillStyle = color
    g.beginPath()
    g.arc(8, 8, 7.5, 0, Math.PI * 2)
    g.fill()
  }
  return sprite
}

interface Star {
  x: number
  y: number
  r: number
  depth: number
  phase: number
  speed: number
  warm: boolean
}

interface Meteor {
  x: number
  y: number
  vx: number
  vy: number
  life: number
}

export function Starfield({ density = 1, animated = true }: { density?: number; animated?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const motion = useMotion()

  useEffect(() => {
    const el = canvas.current
    const g = el?.getContext('2d')
    if (!el || !g) return
    const still = !animated || motion === 'calm'
    const coolDot = dot(COOL)
    const warmDot = dot(WARM)
    let stars: Star[] = []
    let meteor: Meteor | null = null
    let nextMeteor = performance.now() + 2500
    let w = 0
    let h = 0
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 }

    const resize = () => {
      // Sharp but cheap: on the Low graphics preset the stars are drawn at 1×.
      const dpr = document.documentElement.dataset.graphics === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round(((w * h) / 5200) * density)
      stars = Array.from({ length: count }, () => {
        const depth = Math.random()
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.35 + depth * depth * 1.5,
          depth,
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 1.8,
          warm: Math.random() < 0.18,
        }
      })
    }

    const draw = (now: number) => {
      g.clearRect(0, 0, w, h)
      mouse.x += (mouse.tx - mouse.x) * 0.04
      mouse.y += (mouse.ty - mouse.y) * 0.04
      const t = now / 1000
      for (const s of stars) {
        const twinkle = still ? 0.8 : 0.55 + 0.45 * Math.sin(t * s.speed + s.phase)
        const x = s.x - mouse.x * (4 + s.depth * 18)
        const y = s.y - mouse.y * (3 + s.depth * 12)
        g.globalAlpha = (0.25 + s.depth * 0.75) * twinkle
        // A copy of a ready-made dot: the GPU draws hundreds of these in one go, while hundreds of
        // tiny round paths each cost it a path render (most of the menu's GPU time on a laptop chip).
        g.drawImage(s.warm ? warmDot : coolDot, x - s.r, y - s.r, s.r * 2, s.r * 2)
        // The brightest stars get a small cross of light.
        if (s.r > 1.5 && twinkle > 0.8) {
          g.globalAlpha *= 0.35
          g.fillStyle = s.warm ? WARM : COOL
          g.fillRect(x - s.r * 3, y - 0.3, s.r * 6, 0.6)
          g.fillRect(x - 0.3, y - s.r * 3, 0.6, s.r * 6)
        }
      }
      if (!still) {
        if (!meteor && now > nextMeteor) {
          meteor = { x: w * (0.15 + Math.random() * 0.6), y: h * Math.random() * 0.35, vx: 9 + Math.random() * 5, vy: 3 + Math.random() * 3, life: 1 }
          nextMeteor = now + 5000 + Math.random() * 7000
        }
        if (meteor) {
          const m = meteor
          const grad = g.createLinearGradient(m.x, m.y, m.x - m.vx * 14, m.y - m.vy * 14)
          grad.addColorStop(0, `rgba(255, 236, 200, ${m.life})`)
          grad.addColorStop(1, 'rgba(255, 236, 200, 0)')
          g.globalAlpha = 1
          g.strokeStyle = grad
          g.lineWidth = 1.4
          g.beginPath()
          g.moveTo(m.x, m.y)
          g.lineTo(m.x - m.vx * 14, m.y - m.vy * 14)
          g.stroke()
          m.x += m.vx * 2
          m.y += m.vy * 2
          m.life -= 0.036
          if (m.life <= 0 || m.x > w + 200 || m.y > h + 200) meteor = null
        }
      }
      g.globalAlpha = 1
    }

    let frame = 0
    let last = 0
    const loop = (now: number) => {
      if (!document.hidden && now - last >= 1000 / 30 - 2) {
        draw(now)
        last = now
      }
      frame = requestAnimationFrame(loop)
    }
    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / window.innerWidth - 0.5
      mouse.ty = e.clientY / window.innerHeight - 0.5
    }
    resize()
    if (still) draw(0)
    else frame = requestAnimationFrame(loop)
    const observer = new ResizeObserver(() => {
      resize()
      if (still) draw(0)
    })
    observer.observe(el)
    if (!still) window.addEventListener('pointermove', onMove)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('pointermove', onMove)
    }
  }, [density, animated, motion])

  return <canvas ref={canvas} className="nx-stars" aria-hidden />
}
