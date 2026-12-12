import type { Map as MapLibreMap } from 'maplibre-gl'
import { graphicsSettings } from './graphics'

// Dynamic resolution. Most of a frame's cost on a laptop graphics chip is filling pixels (photo,
// street detail, the lit ground, building walls), so the surest way to keep the map smooth on any
// screen is to draw fewer of them when it struggles. While the map redraws frame after frame, this
// watches how often frames actually come: under ~45 a second it lowers the canvas resolution a
// step (the browser scales the picture up), and after a run of fast frames it tries a step back up,
// never past a level that was too slow in the last half minute, so it settles instead of pumping.

/** Frames slower than this (ms) mean the resolution has to come down: ~45 fps. */
const SLOW_MS = 1000 / 45
/** Frames faster than this (ms) leave room to sharpen again: ~57 fps. */
const FAST_MS = 1000 / 57
/** Map frames judged at a time */
const WINDOW = 36
const STEP_DOWN = 0.85
const STEP_UP = 1.1
/** Fast windows in a row before trying a sharper picture */
const FAST_WINDOWS = 4
/** How long a resolution that was too slow stays off limits, ms */
const REMEMBER_MS = 30_000
/** Longer gaps are a pause, a hidden tab or a throttled window, not a slow frame. */
const PAUSE_MS = 200

export interface FrameGovernor {
  /** The graphics preset changed: start again from its full resolution. */
  reset: () => void
  stop: () => void
}

export function startFrameGovernor(map: MapLibreMap): FrameGovernor {
  let scale = 1
  let samples: number[] = []
  let fastWindows = 0
  let tooSlow = Infinity
  let tooSlowUntil = 0
  let rendered = false
  let lastTick = 0
  let loop = 0
  let idleTicks = 0
  /**
   * The browser's own frame interval, measured on frames where the map drew nothing. A 30 Hz screen,
   * a battery saver or a throttled window caps frames whatever the map does: that is no reason to blur it.
   */
  let clock = 1000 / 60

  const apply = () => {
    const { pixelRatio, minPixelRatio } = graphicsSettings()
    const ratio = Math.max(minPixelRatio, pixelRatio * scale)
    if (Math.abs(map.getPixelRatio() - ratio) > 0.005) map.setPixelRatio(ratio)
  }

  const judge = (now: number) => {
    samples.sort((a, b) => a - b)
    // The middle of the window: one slow frame (a tile arriving) does not cost resolution.
    const typical = samples[samples.length >> 1]
    samples = []
    const { pixelRatio, minPixelRatio } = graphicsSettings()
    const floor = minPixelRatio / pixelRatio
    if (typical > Math.max(SLOW_MS, clock * 1.3)) {
      fastWindows = 0
      if (scale <= floor + 1e-3) return
      tooSlow = scale
      tooSlowUntil = now + REMEMBER_MS
      scale = Math.max(floor, scale * STEP_DOWN)
      apply()
    } else if (typical < Math.max(FAST_MS, clock * 1.08) && scale < 1) {
      fastWindows++
      const next = Math.min(1, scale * STEP_UP)
      if (fastWindows < FAST_WINDOWS || (next >= tooSlow - 1e-3 && now < tooSlowUntil)) return
      fastWindows = 0
      scale = next
      apply()
    } else {
      fastWindows = 0
    }
  }

  // Frame timing comes from the browser's own frame clock. A map frame that takes too long delays the
  // next tick, while a map that only redraws now and then (the cars, 15 times a second) leaves
  // ticks in between that come on time, so only real slowness counts.
  const tick = (now: number) => {
    loop = 0
    const dt = now - lastTick
    lastTick = now
    if (dt > 0 && dt < PAUSE_MS && !document.hidden) {
      if (rendered) {
        samples.push(dt)
        if (samples.length >= WINDOW) judge(now)
      } else {
        // A running average, so one late idle frame (garbage collection) does not hide real slowness.
        clock = clock * 0.75 + dt * 0.25
      }
    }
    idleTicks = rendered ? 0 : idleTicks + 1
    rendered = false
    // Sleep once the map has been still for a few frames.
    if (idleTicks < 10) loop = requestAnimationFrame(tick)
  }

  const onRender = () => {
    rendered = true
    if (!loop) {
      lastTick = performance.now()
      idleTicks = 0
      loop = requestAnimationFrame(tick)
    }
  }
  map.on('render', onRender)

  return {
    reset: () => {
      scale = 1
      samples = []
      fastWindows = 0
      tooSlow = Infinity
      apply()
    },
    stop: () => {
      map.off('render', onRender)
      cancelAnimationFrame(loop)
      loop = 0
    },
  }
}
