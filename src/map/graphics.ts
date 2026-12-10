import { useSyncExternalStore } from 'react'

// Graphics preset, chosen in Settings. High (the default) draws the map at full quality.
// Low is for weak graphics chips: at 1080p on an Intel UHD chip it makes camera moves ~45% faster.
//  · the map canvas is drawn at 0.8× the screen resolution and scaled up by the browser;
//  · the 256 px satellite photos are treated as 320 px, so a zoomed-out, tilted view loads the next
//    zoom down (~55 photos instead of ~185); from zoom 17.3 in the sharpest photos are still used;
//  · street names along a line, re-laid out on the CPU every frame in a tilted view, repeat less often.

export type GraphicsPreset = 'high' | 'low'

const KEY = 'dobrich.graphics'
const listeners = new Set<() => void>()
let preset = readPreset()

function readPreset(): GraphicsPreset {
  try {
    return localStorage.getItem(KEY) === 'low' ? 'low' : 'high'
  } catch {
    return 'high'
  }
}

function setPreset(next: GraphicsPreset) {
  if (preset === next) return
  preset = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Keep the setting for this visit if storage is unavailable.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeGraphics(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useGraphicsPreset(): [GraphicsPreset, (preset: GraphicsPreset) => void] {
  return [useSyncExternalStore(subscribeGraphics, () => preset, () => 'high'), setPreset]
}

export interface GraphicsSettings {
  /** Pixel ratio of the map canvas */
  pixelRatio: number
  /** Tile size the satellite photos are declared with */
  satelliteTileSize: number
  /** Distance between repeats of a street name, in pixels */
  streetNameSpacing: number
}

export function graphicsSettings(): GraphicsSettings {
  const screen = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  return preset === 'low'
    ? { pixelRatio: Math.min(screen, 1) * 0.8, satelliteTileSize: 320, streetNameSpacing: 420 }
    : { pixelRatio: screen, satelliteTileSize: 256, streetNameSpacing: 250 }
}
