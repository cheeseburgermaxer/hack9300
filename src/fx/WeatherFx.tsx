import { useEffect, useRef, useSyncExternalStore } from 'react'
import { weatherKind } from '../hooks/useWeather'
import type { Weather } from '../hooks/useWeather'
import { useMotion } from '../motion'
import './weatherFx.css'

const KEY = 'dobrich.weatherfx'
const listeners = new Set<() => void>()
let enabled = readEnabled()

function readEnabled() {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

function setEnabled(on: boolean) {
  if (enabled === on) return
  enabled = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Keep the setting for this visit if storage is unavailable.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// oxlint-disable-next-line react/only-export-components -- The toggle is part of the overlay's public API.
export function useWeatherFx(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, () => enabled, () => true), setEnabled]
}

type Precipitation = 'snow' | 'rain' | 'storm'
type Effect = Precipitation | 'fog'

function activeEffect(weather: Weather | null): Effect | null {
  const override = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('weather')
  const kind = weather ? weatherKind(weather.code) : null
  for (const candidate of [override, kind]) {
    if (candidate === 'snow' || candidate === 'rain' || candidate === 'storm' || candidate === 'fog') {
      return candidate
    }
  }
  return null
}

interface Particle {
  x: number
  y: number
  depth: number
  phase: number
}

const PIXELS_PER_PARTICLE = { snow: 6500, rain: 4700, storm: 3000 }
const MARGIN = 48
const CIRCLE = Math.PI * 2

function makeParticles(kind: Precipitation, width: number, height: number, calm: boolean): Particle[] {
  const density = calm ? 0.28 : 1
  const count = Math.min(350, Math.round(width * height * density / PIXELS_PER_PARTICLE[kind]))
  return Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    depth: Math.random(),
    phase: Math.random() * CIRCLE,
  }))
}

function paintPrecipitation(
  context: CanvasRenderingContext2D,
  kind: Precipitation,
  particles: Particle[],
  width: number,
  height: number,
  elapsed: number,
  dt: number,
  calm: boolean,
) {
  const snow = kind === 'snow'
  const storm = kind === 'storm'
  const slant = storm ? 0.29 : 0.2
  const opacity = calm ? 0.6 : 1
  context.fillStyle = '#eef1ff'
  context.strokeStyle = storm ? '#b5c8ef' : '#c1d7ed'

  for (const particle of particles) {
    const { depth, phase } = particle
    if (snow) {
      particle.x += (7 + Math.sin(elapsed * (0.8 + depth * 0.4) + phase) * (8 + depth * 15)) * dt
      particle.y += (13 + depth * 35) * dt
      context.globalAlpha = (0.22 + depth * 0.55) * opacity
      context.beginPath()
      context.arc(particle.x, particle.y, 0.65 + depth * depth * 2.5, 0, CIRCLE)
      context.fill()
    } else {
      const speed = (storm ? 560 : 350) + depth * 500
      const length = (storm ? 19 : 10) + depth * 18
      particle.x += speed * slant * dt
      particle.y += speed * dt
      context.globalAlpha = (0.15 + depth * 0.3) * opacity
      context.lineWidth = 0.55 + depth * 0.85
      context.beginPath()
      context.moveTo(particle.x, particle.y)
      context.lineTo(particle.x - length * slant, particle.y - length)
      context.stroke()
    }

    if (particle.y > height + MARGIN) {
      particle.y = -4
      particle.x = Math.random() * (width + MARGIN) - MARGIN
    } else if (particle.x > width + MARGIN) {
      particle.x = -MARGIN
    } else if (particle.x < -MARGIN) {
      particle.x = width + MARGIN
    }
  }
  context.globalAlpha = 1
}

// Reuse a soft gradient so fog does not allocate gradients every frame.
function makeFogTexture() {
  const texture = document.createElement('canvas')
  texture.width = 256
  texture.height = 256
  const context = texture.getContext('2d')
  if (!context) return null

  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(201, 211, 226, 0.24)')
  gradient.addColorStop(0.46, 'rgba(184, 197, 216, 0.16)')
  gradient.addColorStop(0.78, 'rgba(173, 186, 208, 0.055)')
  gradient.addColorStop(1, 'rgba(173, 186, 208, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 256, 256)
  return texture
}

const FOG_BANKS = [
  [0.12, 0.77, 1.05, 0.56],
  [0.72, 0.84, 1.25, 0.54],
  [0.44, 0.57, 0.9, 0.45],
  [0.94, 0.41, 0.74, 0.46],
  [0.18, 0.29, 0.75, 0.42],
] as const

function paintFog(
  context: CanvasRenderingContext2D,
  texture: HTMLCanvasElement,
  width: number,
  height: number,
  elapsed: number,
) {
  FOG_BANKS.forEach(([x, y, w, h], index) => {
    const start = index * 1.5
    const phase = start + elapsed * (0.045 + index * 0.009)
    const driftX = (Math.sin(phase) - Math.sin(start)) * width * 0.085
    const driftY = (Math.cos(phase) - Math.cos(start)) * height * 0.04
    const blobWidth = width * w
    const blobHeight = height * h
    context.drawImage(texture, x * width + driftX - blobWidth / 2, y * height + driftY - blobHeight / 2, blobWidth, blobHeight)
  })
}

export function WeatherFx({ weather }: { weather: Weather | null }) {
  const [on] = useWeatherFx()
  const motion = useMotion()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const kind = on ? activeEffect(weather) : null

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !kind) return
    const context = canvas.getContext('2d')
    if (!context) return

    const calm = motion === 'calm'
    const fogTexture = kind === 'fog' ? makeFogTexture() : null
    let width = -1
    let height = -1
    let dpr = 0
    let particles: Particle[] = []
    let elapsed = 0
    let lastFrame: number | undefined
    let frame = 0
    let nextFlash = 6 + Math.random() * 8
    let flashUntil = 0

    const paint = (dt: number) => {
      if (width <= 0 || height <= 0) return
      context.clearRect(0, 0, width, height)
      if (kind === 'fog') {
        if (fogTexture) paintFog(context, fogTexture, width, height, elapsed)
        return
      }
      paintPrecipitation(context, kind, particles, width, height, elapsed, dt, calm)

      if (kind !== 'storm' || calm) return
      if (elapsed >= nextFlash) {
        flashUntil = elapsed + 0.18
        nextFlash = elapsed + 6 + Math.random() * 8
      }
      if (elapsed < flashUntil) {
        context.globalAlpha = 0.13 * ((flashUntil - elapsed) / 0.18) ** 2
        context.fillStyle = '#dce8ff'
        context.fillRect(0, 0, width, height)
        context.globalAlpha = 1
      }
    }

    function tick(now: number) {
      if (document.hidden) return
      const dt = lastFrame === undefined ? 0 : Math.min((now - lastFrame) / 1000, 0.06)
      lastFrame = now
      elapsed += dt
      paint(dt)
      frame = requestAnimationFrame(tick)
    }

    function syncVisibility() {
      cancelAnimationFrame(frame)
      lastFrame = undefined
      if (document.hidden) return
      if (calm) paint(0)
      else frame = requestAnimationFrame(tick)
    }

    const resize = () => {
      const nextWidth = canvas.clientWidth
      const nextHeight = canvas.clientHeight
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2)
      if (nextWidth === width && nextHeight === height && nextDpr === dpr) return
      width = nextWidth
      height = nextHeight
      dpr = nextDpr
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      context.setTransform(canvas.width / Math.max(width, 1), 0, 0, canvas.height / Math.max(height, 1), 0, 0)
      if (kind !== 'fog') particles = makeParticles(kind, width, height, calm)
      if (!document.hidden) paint(0)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [kind, motion])

  if (!kind) return null
  return (
    <div className={`weather-fx weather-fx--${kind}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}
